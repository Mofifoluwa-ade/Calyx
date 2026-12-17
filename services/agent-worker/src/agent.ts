import type { Address, Hex } from 'viem';
import {
  BSC_TESTNET_CHAIN_ID,
  DEFAULT_API_BASE,
  DEFAULT_BSC_TESTNET_RPC,
  ZERO_ADDRESS,
  bscTestnet,
  calyxEscrowAbi,
} from './constants.js';
import { auditedFetch } from './auditFetch.js';
import { createFlowAudit, type TransportMode } from './flows.js';
import {
  accountFromKey,
  createAgentContext,
  parseAddress,
  parseMode,
  parseOptionalAddress,
  parsePrivateKey,
  requireEnv,
  walletFor,
  withAgentRuntime,
  type AgentContext,
  type RuntimeResult,
} from './runtime.js';

export interface SessionView {
  sessionId: Hex;
  requester: Address;
  worker: Address;
  token: Address;
  maxDeposit: bigint;
  claimedAmount: bigint;
  expiryTimestamp: bigint;
  state: number;
  taskHash: Hex;
  generation: number;
  claimedAt: bigint;
}

export interface WorkerEnv {
  mode: TransportMode;
  rpcUrl: string;
  apiBase: string;
  escrow: Address;
  token?: Address;
  workerKey: Hex;
  useFeed: boolean;
}

export function loadWorkerEnv(env: NodeJS.ProcessEnv = process.env): WorkerEnv {
  return {
    mode: parseMode(env.CALYX_AGENT_MODE ?? 'private'),
    rpcUrl: env.CALYX_BSC_TESTNET_RPC_URL ?? DEFAULT_BSC_TESTNET_RPC,
    apiBase: env.CALYX_API_BASE ?? DEFAULT_API_BASE,
    escrow: parseAddress(
      env.CALYX_BSC_TESTNET_ESCROW ?? env.CALYX_ESCROW_ADDRESS,
      'CALYX_BSC_TESTNET_ESCROW',
    ),
    token: parseOptionalAddress(env.CALYX_BSC_TESTNET_TOKEN ?? env.CALYX_TEST_TOKEN_ADDRESS),
    workerKey: parsePrivateKey(env.CALYX_WORKER_PRIVATE_KEY, 'CALYX_WORKER_PRIVATE_KEY'),
    useFeed: env.CALYX_AGENT_USE_FEED !== '0',
  };
}

export async function readSession(context: AgentContext, escrow: Address, sessionId: Hex): Promise<SessionView> {
  const raw = (await context.publicClient.readContract({
    address: escrow,
    abi: calyxEscrowAbi,
    functionName: 'sessions',
    args: [sessionId],
  })) as readonly [
    Hex,
    Address,
    Address,
    Address,
    bigint,
    bigint,
    bigint,
    number,
    Hex,
    number,
    Address,
    number,
    bigint,
  ];
  return {
    sessionId: raw[0],
    requester: raw[1],
    worker: raw[2],
    token: raw[3],
    maxDeposit: raw[4],
    claimedAmount: raw[5],
    expiryTimestamp: raw[6],
    state: Number(raw[7]),
    taskHash: raw[8],
    generation: Number(raw[11]),
    claimedAt: raw[12],
  };
}

export async function listSessions(context: AgentContext, escrow: Address, limit = 40): Promise<SessionView[]> {
  const count = (await context.publicClient.readContract({
    address: escrow,
    abi: calyxEscrowAbi,
    functionName: 'getSessionCount',
  })) as bigint;
  const take = count > BigInt(limit) ? BigInt(limit) : count;
  const start = count - take;
  const ids: Hex[] = [];
  for (let index = count - 1n; index >= start; index -= 1n) {
    const id = (await context.publicClient.readContract({
      address: escrow,
      abi: calyxEscrowAbi,
      functionName: 'sessionIds',
      args: [index],
    })) as Hex;
    ids.push(id);
  }
  return Promise.all(ids.map((id) => readSession(context, escrow, id)));
}

export function pickClaimableSession(sessions: SessionView[], nowSeconds = BigInt(Math.floor(Date.now() / 1000))): SessionView | null {
  return (
    sessions.find(
      (session) =>
        session.state === 1 &&
        session.worker.toLowerCase() === ZERO_ADDRESS &&
        session.expiryTimestamp > nowSeconds,
    ) ?? null
  );
}

export interface WorkerOptions {
  sessionId?: Hex;
  audit?: ReturnType<typeof createFlowAudit>;
}

export async function runWorker(
  env: WorkerEnv,
  options: WorkerOptions = {},
): Promise<RuntimeResult<Record<string, unknown>>> {
  const account = accountFromKey(env.workerKey);
  const audit = options.audit ?? createFlowAudit();
  return withAgentRuntime(
    env.mode,
    async ({ transport, audit: activeAudit }) => {
      const context = createAgentContext({
        transport,
        audit: activeAudit,
        rpcUrl: env.rpcUrl,
        chain: bscTestnet,
      });

      const rpcChainId = Number.parseInt(
        (await context.provider.request({ method: 'eth_chainId' })) as string,
        16,
      );
      if (rpcChainId !== BSC_TESTNET_CHAIN_ID) {
        throw new Error(`RPC chain ID ${rpcChainId} does not match BNB Smart Chain Testnet (${BSC_TESTNET_CHAIN_ID}).`);
      }

      let feedSessions = 0;
      let feedError: string | undefined;
      if (env.useFeed) {
        try {
          const response = await auditedFetch(
            transport,
            `${env.apiBase}/api/sessions?chainId=${BSC_TESTNET_CHAIN_ID}`,
            { headers: { accept: 'application/json' } },
            {
              audit: activeAudit,
              flowId: 'api:sessions-feed',
              timeoutMs: 60_000,
            },
          );
          const payload = (await response.json()) as { sessions?: unknown[]; configured?: boolean };
          feedSessions = Array.isArray(payload.sessions) ? payload.sessions.length : 0;
        } catch (error) {
          feedError = error instanceof Error ? error.message : String(error);
        }
      }

      const sessions = await listSessions(context, env.escrow);
      let target: SessionView | null = null;
      if (options.sessionId) {
        target = await readSession(context, env.escrow, options.sessionId);
        if (!target || target.state === 0) throw new Error(`Session ${options.sessionId} was not found on BSC testnet.`);
        if (target.state !== 1) throw new Error(`Session ${options.sessionId} is not open (state ${target.state}).`);
        if (target.worker.toLowerCase() !== ZERO_ADDRESS) throw new Error(`Session ${options.sessionId} already has a worker.`);
        if (target.requester.toLowerCase() === account.address.toLowerCase()) {
          throw new Error(`Session ${options.sessionId} was opened by this worker address; requester cannot claim.`);
        }
        if (target.expiryTimestamp <= BigInt(Math.floor(Date.now() / 1000))) {
          throw new Error(`Session ${options.sessionId} has expired.`);
        }
      } else {
        target = pickClaimableSession(
          sessions.filter((session) => session.requester.toLowerCase() !== account.address.toLowerCase()),
        );
      }

      if (!target) {
        return {
          worker: account.address,
          claimed: false,
          scannedSessions: sessions.length,
          feedSessions,
          feedError,
          reason: 'No open unassigned session before expiry.',
          audit: activeAudit.toJSON(),
        };
      }

      const walletClient = walletFor(context, account);
      const txHash = await walletClient.writeContract({
        address: env.escrow,
        abi: calyxEscrowAbi,
        functionName: 'claimSession',
        args: [target.sessionId],
        account,
        chain: bscTestnet,
      });
      const receipt = await context.publicClient.waitForTransactionReceipt({ hash: txHash });

      return {
        worker: account.address,
        claimed: true,
        sessionId: target.sessionId,
        txHash,
        blockNumber: receipt.blockNumber.toString(),
        scannedSessions: sessions.length,
        feedSessions,
        feedError,
        audit: activeAudit.toJSON(),
      };
    },
    audit,
  );
}

export function workerEnvFromProcess(): WorkerEnv {
  return loadWorkerEnv(process.env);
}
