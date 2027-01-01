import type { Address, Hex } from 'viem';
import {
  SHIELD_KEY_TYPED_DATA,
  decodeKeyConfigList,
  deriveShieldKeys,
  serializeRelayAction,
  sessionWorkerAccount,
  signClaim,
  signSettle,
  signWithdraw,
  type KeyConfig,
  type RelayAction,
} from '@usecalyx/shield-sdk';
import { TESTNET_CHAINS, ZERO_ADDRESS } from './constants.js';
import { createFlowAudit, type FlowAudit } from './flows.js';
import { RoutingBypassGuard, type GuardResult } from './leakGuard.js';
import { listSessions, pickClaimableSession, readSession, type SessionView } from './agent.js';
import { accountFromKey, createAgentContext, parseAddress, parsePrivateKey, type AgentContext } from './runtime.js';
import { createShieldTransport, type HttpTransport } from './transport.js';

/**
 * Calyx Shield worker mode for Calyx's four EVM privacy testnets:
 * Tempo Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia
 * (91342) and Elysium Testnet (99801). BSC testnet keeps Nym mode.
 *
 * - Network: every request (RPC reads and relayed actions) is Oblivious HTTP
 *   through a relay to the Calyx gateway. The guard blocks any other socket.
 * - Identity: the worker's wallet key never touches the chain. It signs one
 *   fixed message locally; the signature seeds a fresh worker address per
 *   session, which never holds gas. Claim, settle and withdraw are EIP-712
 *   authorizations that the relayer submits and pays for.
 */
export const SHIELD_CHAIN_IDS = [42431, 46630, 91342, 99801] as const;
export const GATEWAY_ORIGIN = 'https://gateway.calyx.invalid';

const SHIELD_ENV_PREFIX: Record<number, string> = {
  42431: 'TEMPO',
  46630: 'ROBINHOOD',
  91342: 'GIWA',
  99801: 'ELYSIUM',
};

export interface ShieldEnv {
  chainId: number;
  escrow: Address;
  relayUrl: string;
  /** Pinned gateway key config: never fetched through the relay, which could swap it. */
  keyConfig: KeyConfig;
  workerKey: Hex;
}

export function loadShieldEnv(env: NodeJS.ProcessEnv = process.env): ShieldEnv {
  const chainId = Number(env.CALYX_SHIELD_CHAIN_ID ?? 46630);
  if (!(SHIELD_CHAIN_IDS as readonly number[]).includes(chainId)) {
    throw new Error(`CALYX_SHIELD_CHAIN_ID must be one of ${SHIELD_CHAIN_IDS.join(', ')}.`);
  }
  const relayUrl = env.CALYX_SHIELD_RELAY_URL;
  if (!relayUrl) throw new Error('Set CALYX_SHIELD_RELAY_URL to the OHTTP relay endpoint, e.g. https://relay.example/ohttp');
  const relay = new URL(relayUrl);
  if (relay.protocol !== 'https:' && !['127.0.0.1', 'localhost', '[::1]'].includes(relay.hostname)) {
    throw new Error('CALYX_SHIELD_RELAY_URL must use https (http is allowed for localhost only).');
  }
  const keyConfigHex = env.CALYX_SHIELD_GATEWAY_KEY_CONFIG;
  if (!keyConfigHex || !/^0x[0-9a-fA-F]+$/.test(keyConfigHex)) {
    throw new Error('Set CALYX_SHIELD_GATEWAY_KEY_CONFIG to the gateway key config list (hex, from `calyx-shield-relay keygen`).');
  }
  const prefix = SHIELD_ENV_PREFIX[chainId];
  return {
    chainId,
    escrow: parseAddress(env[`CALYX_${prefix}_ESCROW`] ?? env.CALYX_SHIELD_ESCROW, `CALYX_${prefix}_ESCROW`),
    relayUrl,
    keyConfig: decodeKeyConfigList(Buffer.from(keyConfigHex.slice(2), 'hex')),
    workerKey: parsePrivateKey(env.CALYX_WORKER_PRIVATE_KEY, 'CALYX_WORKER_PRIVATE_KEY'),
  };
}

export interface ShieldContext extends AgentContext {
  env: ShieldEnv;
  sessionSeed: Hex;
  relayer: Address;
}

export interface ShieldRun<T> {
  result: T;
  audit: FlowAudit;
  guard: GuardResult;
}

/** Runs `fn` with the guard enforcing: only the relay host may be reached. */
export async function withShieldRuntime<T>(
  env: ShieldEnv,
  fn: (context: ShieldContext) => Promise<T>,
  options: { audit?: FlowAudit; transport?: HttpTransport } = {},
): Promise<ShieldRun<T>> {
  const relayHost = new URL(env.relayUrl).hostname.replace(/^\[|\]$/g, '');
  const guard = new RoutingBypassGuard({ allowHosts: [relayHost], networkLabel: 'the Calyx Shield relay' });
  guard.start();
  guard.setPhase('app');
  const audit = options.audit ?? createFlowAudit();
  try {
    const transport = options.transport ?? createShieldTransport({ relayUrl: env.relayUrl, keyConfig: env.keyConfig, gatewayOrigin: GATEWAY_ORIGIN });
    const chain = TESTNET_CHAINS[env.chainId];
    const agent = createAgentContext({ transport, audit, rpcUrl: `${GATEWAY_ORIGIN}/rpc/${env.chainId}`, chain });
    const rpcChainId = Number.parseInt((await agent.provider.request({ method: 'eth_chainId' })) as string, 16);
    if (rpcChainId !== env.chainId) throw new Error(`Gateway RPC answered chain ${rpcChainId}, expected ${env.chainId}.`);

    const info = await gatewayJson<{ relayer: Address; chains: Array<{ chainId: number; escrow: Address }> }>(agent, '/relayer');
    const served = info.chains.find((item) => item.chainId === env.chainId);
    if (!served || served.escrow.toLowerCase() !== env.escrow.toLowerCase()) {
      throw new Error(`The relayer does not serve escrow ${env.escrow} on chain ${env.chainId}.`);
    }

    // Local signature only; the wallet key is never used onchain in this mode.
    const signature = await accountFromKey(env.workerKey).signTypedData(SHIELD_KEY_TYPED_DATA as never);
    const sessionSeed = deriveShieldKeys(signature).sessionSeed;
    const result = await fn({ ...agent, env, sessionSeed, relayer: info.relayer });
    guard.stop();
    return { result, audit, guard: guard.assertNoBypass() };
  } catch (error) {
    guard.stop();
    throw error;
  }
}

async function gatewayJson<T>(context: AgentContext, path: string, body?: string): Promise<T & { error?: string }> {
  const started = performance.now();
  const method = body ? 'POST' : 'GET';
  const flowId = `shield:${path.replace(/[0-9a-f]{32}$/, ':id')}`;
  let ok = false;
  try {
    const response = await context.transport.fetch(`${GATEWAY_ORIGIN}${path}`, {
      method,
      ...(body ? { headers: { 'content-type': 'application/json' }, body } : {}),
      signal: AbortSignal.timeout(60_000),
    });
    const payload = (await response.json()) as T & { error?: string };
    if (!response.ok) throw new Error(`Gateway ${path} answered ${response.status}: ${payload.error ?? 'error'}`);
    ok = true;
    return payload;
  } finally {
    context.audit.record({ id: flowId, method, destination: `gateway${path}`, route: context.transport.route, durationMs: performance.now() - started, ok });
  }
}

export interface RelayOutcome {
  jobId: string;
  state: string;
  txHash?: Hex;
}

/** Submits a signed action and waits until the relayer confirms or fails it. */
export async function relay(context: ShieldContext, action: RelayAction, timeoutMs = 180_000): Promise<RelayOutcome> {
  const queued = await gatewayJson<{ id: string; state: string }>(context, '/relayer/actions', serializeRelayAction(action));
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const job = await gatewayJson<{ state: string; txHash?: Hex; error?: string }>(context, `/relayer/actions/${queued.id}`);
    if (job.state === 'confirmed') return { jobId: queued.id, state: job.state, txHash: job.txHash };
    if (job.state === 'failed') throw new Error(`Relayed ${action.kind} failed: ${job.error ?? 'unknown error'}`);
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  throw new Error(`Relayed ${action.kind} did not confirm within ${timeoutMs / 1000}s (job ${queued.id}).`);
}

export function sessionAccount(context: ShieldContext, sessionId: Hex) {
  return sessionWorkerAccount({ sessionSeed: context.sessionSeed, chainId: context.env.chainId, escrow: context.env.escrow, sessionId });
}

/** Claims a session (given, or the first open unassigned one) with a fresh session address. */
export async function shieldClaim(context: ShieldContext, sessionId?: Hex) {
  let target: SessionView | null;
  if (sessionId) {
    target = await readSession(context, context.env.escrow, sessionId);
    if (target.state !== 1) throw new Error(`Session ${sessionId} is not open.`);
    if (target.worker.toLowerCase() !== ZERO_ADDRESS) throw new Error(`Session ${sessionId} already has a worker.`);
    if (target.expiryTimestamp <= BigInt(Math.floor(Date.now() / 1000))) throw new Error(`Session ${sessionId} has expired.`);
  } else {
    target = pickClaimableSession(await listSessions(context, context.env.escrow));
  }
  if (!target) return { claimed: false as const, reason: 'No open unassigned session before expiry.' };
  const account = sessionAccount(context, target.sessionId);
  const outcome = await relay(
    context,
    await signClaim({ account, chainId: context.env.chainId, escrow: context.env.escrow, sessionId: target.sessionId, generation: target.generation }),
  );
  return { claimed: true as const, sessionId: target.sessionId, sessionWorker: account.address, ...outcome };
}

/** Cashes a requester voucher. The worker's share is credited to the session address. */
export async function shieldSettle(
  context: ShieldContext,
  options: { sessionId: Hex; cumulativeAmount: bigint; isFinal: boolean; voucherSignature: Hex; memo?: Hex },
) {
  const session = await readSession(context, context.env.escrow, options.sessionId);
  const account = sessionAccount(context, options.sessionId);
  if (session.worker.toLowerCase() !== account.address.toLowerCase()) {
    throw new Error(`Session ${options.sessionId} is not assigned to this worker's session address.`);
  }
  const outcome = await relay(
    context,
    await signSettle({ account, chainId: context.env.chainId, escrow: context.env.escrow, generation: session.generation, ...options }),
  );
  return { sessionId: options.sessionId, sessionWorker: account.address, ...outcome };
}

/** Moves a session address's credited earnings to `to`. */
export async function shieldWithdraw(context: ShieldContext, options: { sessionId: Hex; token: Address; to: Address }) {
  const account = sessionAccount(context, options.sessionId);
  const outcome = await relay(
    context,
    await signWithdraw({ account, chainId: context.env.chainId, escrow: context.env.escrow, token: options.token, to: options.to }),
  );
  return { sessionId: options.sessionId, sessionWorker: account.address, to: options.to, ...outcome };
}
