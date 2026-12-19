import { randomBytes } from 'node:crypto';
import {
  createPublicClient,
  createWalletClient,
  custom,
  keccak256,
  parseUnits,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  TESTNET_CHAINS,
  ZERO_ADDRESS,
  calyxEscrowAbi,
  tokenAbi,
  voucherMemo,
  voucherTypes,
} from './constants.js';
import { createFlowAudit, type FlowAudit, type FlowRoute, type TransportMode } from './flows.js';
import {
  parseMode,
  parseOptionalAddress,
  parsePrivateKey,
  requireEnv,
  withAgentRuntime,
  type RuntimeResult,
} from './runtime.js';
import type { HttpTransport } from './transport.js';
import { createTransportProvider } from './auditFetch.js';

export interface E2EOptions {
  chainId: number;
  rpcUrl: string;
  escrow: Address;
  token: Address;
  requesterKey: Hex;
  workerKey?: Hex;
  workerAddress?: Address;
  mode: TransportMode;
  maxDeposit: bigint;
  cumulativeAmount: bigint;
  durationSeconds: bigint;
  skipMint: boolean;
  audit?: FlowAudit;
}

export interface E2EResult {
  chainId: number;
  route: FlowRoute;
  requester: Address;
  worker: Address;
  sessionId: Hex;
  approveTransaction: Hex;
  openTransaction: Hex;
  claimTransaction?: Hex;
  settlementTransaction: Hex;
  settledAmount: string;
  blockNumber: string;
  audit: ReturnType<FlowAudit['toJSON']>;
}

function providerFor(transport: HttpTransport, rpcUrl: string, audit: FlowAudit) {
  return createTransportProvider(transport, rpcUrl, audit) as never;
}

export async function executeE2E(
  transport: HttpTransport,
  options: E2EOptions,
): Promise<Omit<E2EResult, 'audit'>> {
  const chain = TESTNET_CHAINS[options.chainId];
  if (!chain) throw new Error('Calyx E2E scripts only run on supported testnets.');
  const audit = options.audit ?? createFlowAudit();
  const provider = providerFor(transport, options.rpcUrl, audit);
  const requester = privateKeyToAccount(options.requesterKey);
  const worker = options.workerKey ? privateKeyToAccount(options.workerKey) : null;
  const workerAddress = worker?.address ?? options.workerAddress;
  if (!workerAddress || workerAddress === ZERO_ADDRESS) {
    throw new Error('Provide CALYX_WORKER_PRIVATE_KEY or CALYX_WORKER_ADDRESS for the worker.');
  }
  if (workerAddress.toLowerCase() === requester.address.toLowerCase()) {
    throw new Error('Requester and worker must be different addresses.');
  }
  // The escrow only lets the worker submit a voucher below the full budget
  // (third-pass audit, Medium 1). Without a worker key, only a full-budget
  // release from the requester can settle.
  if (!worker && options.cumulativeAmount !== options.maxDeposit) {
    throw new Error(
      'A partial settlement must be submitted by the worker: set CALYX_WORKER_PRIVATE_KEY, or set CALYX_TEST_CUMULATIVE equal to CALYX_TEST_BUDGET.',
    );
  }

  // Build clients through viem with the transport-backed EIP-1193 provider.
  const pub = createPublicClient({ chain, transport: custom(provider) });

  const wallet = (account: typeof requester) =>
    createWalletClient({ account, chain, transport: custom(provider) });

  const rpcChainId = await pub.getChainId();
  if (rpcChainId !== options.chainId) {
    throw new Error(`RPC chain ID ${rpcChainId} does not match configured testnet ${options.chainId}.`);
  }

  if (!options.skipMint) {
    const mintHash = await wallet(requester).writeContract({
      address: options.token,
      abi: tokenAbi,
      functionName: '_mint',
      args: [requester.address, options.maxDeposit],
      account: requester,
      chain,
    });
    await pub.waitForTransactionReceipt({ hash: mintHash });
  }

  const approveHash = await wallet(requester).writeContract({
    address: options.token,
    abi: tokenAbi,
    functionName: 'approve',
    args: [options.escrow, options.maxDeposit],
    account: requester,
    chain,
  });
  await pub.waitForTransactionReceipt({ hash: approveHash });

  const sessionId = toHex(randomBytes(32));
  const taskHash = keccak256(toHex('CALYX_PRIVATE_AGENT_E2E'));
  const openHash = await wallet(requester).writeContract({
    address: options.escrow,
    abi: calyxEscrowAbi,
    functionName: 'openSession',
    args: [
      sessionId,
      worker ? ZERO_ADDRESS : workerAddress,
      options.token,
      options.maxDeposit,
      options.durationSeconds,
      taskHash,
    ],
    account: requester,
    chain,
  });
  await pub.waitForTransactionReceipt({ hash: openHash });

  let claimHash: Hex | undefined;
  if (worker) {
    claimHash = await wallet(worker).writeContract({
      address: options.escrow,
      abi: calyxEscrowAbi,
      functionName: 'claimSession',
      args: [sessionId],
      account: worker,
      chain,
    });
    await pub.waitForTransactionReceipt({ hash: claimHash });
  }

  const signature = await requester.signTypedData({
    domain: {
      name: 'CalyxEscrow',
      version: '1',
      chainId: options.chainId,
      verifyingContract: options.escrow,
    },
    types: voucherTypes,
    primaryType: 'Voucher',
    message: {
      sessionId,
      generation: 0,
      worker: workerAddress,
      cumulativeAmount: options.cumulativeAmount,
      isFinal: true,
      memoHash: keccak256(voucherMemo),
    },
  });

  // The worker cashes the voucher; the requester may only submit a full-budget one.
  const settler = worker ?? requester;
  const settleHash = await wallet(settler).writeContract({
    address: options.escrow,
    abi: calyxEscrowAbi,
    functionName: 'settleSession',
    args: [sessionId, options.cumulativeAmount, true, signature, voucherMemo],
    account: settler,
    chain,
  });
  const receipt = await pub.waitForTransactionReceipt({ hash: settleHash });

  return {
    chainId: options.chainId,
    route: transport.route,
    requester: requester.address,
    worker: workerAddress,
    sessionId,
    approveTransaction: approveHash,
    openTransaction: openHash,
    claimTransaction: claimHash,
    settlementTransaction: settleHash,
    settledAmount: options.cumulativeAmount.toString(),
    blockNumber: receipt.blockNumber.toString(),
  };
}

export function loadE2EEnv(env: NodeJS.ProcessEnv = process.env): E2EOptions {
  const chainId = Number(requireEnv(env, 'CALYX_TESTNET_CHAIN_ID'));
  if (!TESTNET_CHAINS[chainId]) throw new Error('Calyx E2E scripts only run on supported testnets.');
  const workerKey = env.CALYX_WORKER_PRIVATE_KEY
    ? parsePrivateKey(env.CALYX_WORKER_PRIVATE_KEY, 'CALYX_WORKER_PRIVATE_KEY')
    : undefined;
  const workerAddress = parseOptionalAddress(env.CALYX_WORKER_ADDRESS);
  if (!workerKey && !workerAddress) {
    throw new Error('Missing required environment variable: CALYX_WORKER_PRIVATE_KEY or CALYX_WORKER_ADDRESS');
  }
  return {
    chainId,
    rpcUrl: requireEnv(env, 'CALYX_TESTNET_RPC_URL'),
    escrow: requireEnv(env, 'CALYX_ESCROW_ADDRESS') as Address,
    token: requireEnv(env, 'CALYX_TEST_TOKEN_ADDRESS') as Address,
    requesterKey: parsePrivateKey(requireEnv(env, 'CALYX_REQUESTER_PRIVATE_KEY'), 'CALYX_REQUESTER_PRIVATE_KEY'),
    workerKey,
    workerAddress,
    mode: parseMode(env.CALYX_AGENT_MODE ?? 'private'),
    maxDeposit: parseUnits(env.CALYX_TEST_BUDGET ?? '10', 6),
    cumulativeAmount: parseUnits(env.CALYX_TEST_CUMULATIVE ?? '6', 6),
    durationSeconds: BigInt(env.CALYX_TEST_DURATION_SECONDS ?? '3600'),
    skipMint: env.CALYX_SKIP_MINT === '1',
  };
}

export async function runE2E(
  options: E2EOptions = loadE2EEnv(),
): Promise<RuntimeResult<Omit<E2EResult, 'audit'>>> {
  const audit = options.audit ?? createFlowAudit();
  return withAgentRuntime(
    options.mode,
    async ({ transport }) => executeE2E(transport, { ...options, audit: options.audit ?? audit }),
    audit,
  );
}
