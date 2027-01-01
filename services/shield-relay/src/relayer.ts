import { randomBytes, randomInt } from 'node:crypto';
import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  createWalletClient,
  defineChain,
  decodeFunctionData,
  encodeFunctionData,
  http,
  parseAbi,
  zeroAddress,
  zeroHash,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { parseRelayAction, type RelayAction } from '@usecalyx/shield-sdk';

/**
 * The transaction relayer. Workers sign EIP-712 authorizations with a fresh
 * per-session key that never holds gas; the relayer pays for the transaction.
 * Public chains only accept the four escrow *BySig functions. The optional
 * loopback Anvil runtime accepts only v4 Spend. Jobs expire after one hour.
 */

export const ESCROW_RELAY_ABI = parseAbi([
  'function claimSessionBySig(bytes32 sessionId, address worker, uint256 nonce, uint256 deadline, bytes workerSignature)',
  'function settleSessionBySig(bytes32 sessionId, uint256 totalCumulativeAmount, bool isFinal, bytes voucherSignature, bytes tip20Memo, uint256 nonce, uint256 deadline, bytes workerSignature)',
  'function releaseClaimBySig(bytes32 sessionId, uint256 nonce, uint256 deadline, bytes workerSignature)',
  'function withdrawClaimableBySig(address token, address account, address to, uint256 nonce, uint256 deadline, bytes accountSignature)',
  'error Error(string)',
]);

export interface RelayChainConfig {
  chainId: number;
  name: string;
  rpcUrl: string;
  escrow: Address;
  /** Use this runtime exclusively for the pinned local v4 pool. */
  localV4?: boolean;
  nativeCurrency?: { name: string; symbol: string; decimals: number };
}

export interface RelayerOptions {
  privateKey: Hex;
  chains: RelayChainConfig[];
  /** Latest deadline accepted, in seconds from now. */
  maxDeadlineSeconds?: number;
  /** Earliest deadline accepted, in seconds from now (room for the delay). */
  minDeadlineSeconds?: number;
  /** Random delay before sending, to decouple request time from inclusion time. */
  minDelayMs?: number;
  maxDelayMs?: number;
  /** Refuse actions whose estimated gas is above this. */
  gasCap?: bigint;
  /** Local-only sponsorship, including the 20% send margin. */
  localSpendGasCap?: bigint;
  /** Jobs queued or sending at once, over all chains. */
  maxPending?: number;
  /** Jobs queued or sending at once for one worker identity. */
  maxPendingPerClient?: number;
  /** Accepted actions per minute, over all clients. */
  perMinute?: number;
  /** Accepted actions per minute for one worker identity. */
  perClientPerMinute?: number;
  /** Test hook: use these clients in place of HTTP ones. */
  clients?: Record<number, { public: PublicClient; wallet: WalletClient }>;
}

export type JobState = 'queued' | 'sending' | 'submitted' | 'confirmed' | 'failed';

export interface Job {
  id: string;
  /** Internal worker-quota key; never returned in job status. */
  client?: string;
  kind: RelayAction['kind'] | 'shield-v4';
  chainId: number;
  state: JobState;
  txHash?: Hex;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export class RelayRejected extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

interface ChainRuntime {
  config: RelayChainConfig;
  public: PublicClient;
  wallet: WalletClient;
  chain: Chain;
  /** Sends are serialized per chain so nonces never collide. */
  queue: Promise<unknown>;
}

const JOB_TTL_MS = 60 * 60 * 1000;

const spendAbi = parseAbi([
  'function spend((uint32,bytes32,bytes32,bytes32,bytes32,uint256,address,address,uint64,string,bytes32,uint32,bytes32[],bytes),bytes[],(address,uint256,uint128,uint256,uint64,address))',
]);

// Only canonical fee-free Spend transactions. The pool checks the Groth16
// proof and action binding in both simulations. Never sponsor lock funding.
export function localSpend(raw: { pool?: unknown; chainId?: unknown; data?: unknown }) {
  if (raw.chainId !== 31337 || typeof raw.data !== 'string' || raw.data.length > 16386 ||
      !/^0x(?:[0-9a-fA-F]{2})+$/.test(raw.data)) throw Error('Invalid local spend.');
  const data = raw.data as Hex;
  const { args } = decodeFunctionData({ abi: spendAbi, data });
  const [e, messages, terms] = args;
  const words = e[12];
  if (encodeFunctionData({ abi: spendAbi, functionName: 'spend', args }).toLowerCase() !== data.toLowerCase() ||
      e[0] !== 1 || e[5] !== 31337n || e[6] !== e[7] || e[6].toLowerCase() !== String(raw.pool).toLowerCase() ||
      e[11] !== 4 || words.length !== 12 || words[1] === zeroHash || words[7] !== zeroHash || words[8] !== zeroHash ||
      e[13].length !== 514 || !/^(shield:spend|shield:mature|gift:redeem|escrow:settle):0x[0-9a-f]{64}$/.test(e[9]) ||
      messages.length > 2 || messages.some(m => m.length !== 444) || terms.some(t => t !== 0n && t !== zeroAddress)) {
    throw Error('Unsupported sponsored spend.');
  }
  return { kind: 'shield-v4' as const, chainId: 31337, escrow: e[6], data, deadline: e[8], nonce: BigInt(words[1]) };
}

export class Relayer {
  readonly account: PrivateKeyAccount;
  private readonly chains = new Map<number, ChainRuntime>();
  private readonly jobs = new Map<string, Job>();
  private readonly seen = new Map<string, number>();
  private readonly options: Required<Omit<RelayerOptions, 'clients' | 'privateKey' | 'chains'>>;
  private minuteWindow = 0;
  private minuteCount = 0;
  private minuteClients = new Map<string, number>();

  constructor(options: RelayerOptions) {
    this.account = privateKeyToAccount(options.privateKey);
    this.options = {
      maxDeadlineSeconds: options.maxDeadlineSeconds ?? 3600,
      minDeadlineSeconds: options.minDeadlineSeconds ?? 60,
      minDelayMs: options.minDelayMs ?? 1_000,
      maxDelayMs: options.maxDelayMs ?? 15_000,
      gasCap: options.gasCap ?? 800_000n,
      localSpendGasCap: options.localSpendGasCap ?? 5_000_000n,
      maxPending: options.maxPending ?? 50,
      maxPendingPerClient: options.maxPendingPerClient ?? 3,
      perMinute: options.perMinute ?? 60,
      perClientPerMinute: options.perClientPerMinute ?? 10,
    };
    if (this.options.maxDelayMs < this.options.minDelayMs) throw new Error('maxDelayMs must be >= minDelayMs.');
    if (this.options.minDeadlineSeconds * 1000 < this.options.maxDelayMs) {
      throw new Error('minDeadlineSeconds must cover maxDelayMs, or delayed actions could expire.');
    }
    for (const config of options.chains) {
      if (config.localV4 && (config.chainId !== 31337 || !/^http:\/\/127\.0\.0\.1:\d+\/?$/.test(config.rpcUrl))) {
        throw Error('Local v4 sponsorship requires loopback Anvil.');
      }
      const chain = defineChain({
        id: config.chainId,
        name: config.name,
        nativeCurrency: config.nativeCurrency ?? { name: 'Ether', symbol: 'ETH', decimals: 18 },
        rpcUrls: { default: { http: [config.rpcUrl] } },
      });
      const provided = options.clients?.[config.chainId];
      this.chains.set(config.chainId, {
        config,
        chain,
        public: provided?.public ?? (createPublicClient({ chain, transport: http(config.rpcUrl) }) as PublicClient),
        wallet: provided?.wallet ?? createWalletClient({ chain, account: this.account, transport: http(config.rpcUrl) }),
        queue: Promise.resolve(),
      });
    }
  }

  info() {
    return {
      relayer: this.account.address,
      chains: [...this.chains.values()].map(({ config }) => ({ chainId: config.chainId, name: config.name, escrow: config.escrow })),
      maxDeadlineSeconds: this.options.maxDeadlineSeconds,
      minDeadlineSeconds: this.options.minDeadlineSeconds,
    };
  }

  job(id: string): Job | undefined {
    this.prune();
    const job = this.jobs.get(id);
    if (!job) return undefined;
    const { client: _client, ...visible } = job;
    return visible;
  }

  /** Validates and simulates an action, then queues it. Throws RelayRejected. */
  async submit(raw: unknown): Promise<Job> {
    this.prune();
    let action: RelayAction | ReturnType<typeof localSpend>;
    try {
      const json = typeof raw === 'string' ? raw : JSON.stringify(raw);
      const request = JSON.parse(json);
      action = request?.kind === 'shield-v4' ? localSpend(request) : parseRelayAction(json);
    } catch (error) {
      throw new RelayRejected(400, error instanceof Error ? error.message : 'Bad action.');
    }
    const runtime = this.chains.get(action.chainId);
    if (!runtime) throw new RelayRejected(400, `Chain ${action.chainId} is not served by this relayer.`);
    if (!!runtime.config.localV4 !== (action.kind === 'shield-v4')) throw new RelayRejected(400, 'Unsupported action.');
    if (action.escrow.toLowerCase() !== runtime.config.escrow.toLowerCase()) {
      throw new RelayRejected(400, 'Escrow is not the one this relayer serves on that chain.');
    }
    const now = runtime.config.localV4 ? (await runtime.public.getBlock()).timestamp : BigInt(Math.floor(Date.now() / 1000));
    if (action.deadline < now + BigInt(this.options.minDeadlineSeconds)) throw new RelayRejected(400, 'Deadline too soon.');
    if (action.deadline > now + BigInt(this.options.maxDeadlineSeconds)) throw new RelayRejected(400, 'Deadline too far ahead.');

    const clientKey = action.kind === 'shield-v4' ? 'local-pool' : action.worker.toLowerCase();
    const replayKey = `${action.chainId}:${clientKey}:${action.nonce}`;
    if (this.seen.has(replayKey)) throw new RelayRejected(409, 'This authorization was already submitted.');
    const active = [...this.jobs.values()].filter((job) => job.state === 'queued' || job.state === 'sending');
    if (active.length >= this.options.maxPending) throw new RelayRejected(503, 'Relayer busy.');
    if (active.filter((job) => job.client === clientKey).length >= this.options.maxPendingPerClient) {
      throw new RelayRejected(429, 'Too many pending actions for this client.');
    }
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== this.minuteWindow) {
      this.minuteWindow = minute;
      this.minuteCount = 0;
      this.minuteClients.clear();
    }
    if (this.minuteCount >= this.options.perMinute) throw new RelayRejected(429, 'Relayer rate limit reached.');
    if ((this.minuteClients.get(clientKey) ?? 0) >= this.options.perClientPerMinute) {
      throw new RelayRejected(429, 'Relayer per-client rate limit reached.');
    }

    const data = action.kind === 'shield-v4' ? action.data : encodeAction(action);
    // Reserve replay, pending and rate slots together before any RPC yields.
    this.minuteCount += 1;
    this.minuteClients.set(clientKey, (this.minuteClients.get(clientKey) ?? 0) + 1);
    this.seen.set(replayKey, Date.now());

    const job: Job = {
      id: randomBytes(16).toString('hex'),
      client: clientKey,
      kind: action.kind,
      chainId: action.chainId,
      state: 'queued',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.jobs.set(job.id, job);
    let gas: bigint;
    try {
      gas = await this.simulate(runtime, data);
    } catch (error) {
      this.jobs.delete(job.id);
      this.seen.delete(replayKey);
      if (this.minuteWindow === minute) {
        this.minuteCount--;
        const left = (this.minuteClients.get(clientKey) ?? 1) - 1;
        if (left) this.minuteClients.set(clientKey, left);
        else this.minuteClients.delete(clientKey);
      }
      throw error;
    }
    const delay = randomInt(this.options.minDelayMs, this.options.maxDelayMs + 1);
    setTimeout(() => {
      runtime.queue = runtime.queue.then(() => this.send(runtime, job, data, gas)).catch(() => undefined);
    }, delay).unref?.();
    const { client: _client, ...visible } = job;
    return visible;
  }

  /** Waits for a job to leave the queued/sending/submitted states (tests and CLI). */
  async waitFor(id: string, timeoutMs = 60_000): Promise<Job> {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const job = this.jobs.get(id);
      if (!job) throw new Error('Unknown job.');
      if (job.state === 'confirmed' || job.state === 'failed') {
        const { client: _client, ...visible } = job;
        return visible;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('Timed out waiting for relay job.');
  }

  private async simulate(runtime: ChainRuntime, data: Hex): Promise<bigint> {
    try {
      if (runtime.config.localV4) {
        const code = await runtime.public.getCode({ address: runtime.config.escrow });
        if (!code || code === '0x' || await runtime.public.getChainId() !== 31337) throw new RelayRejected(422, 'Local pool unavailable.');
      }
      await runtime.public.call({ account: this.account.address, to: runtime.config.escrow, data });
      const gas = await runtime.public.estimateGas({ account: this.account.address, to: runtime.config.escrow, data });
      if (runtime.config.localV4 ? gas * 12n > this.options.localSpendGasCap * 10n : gas > this.options.gasCap) {
        throw new RelayRejected(422, 'Action needs more gas than this relayer pays for.');
      }
      return gas;
    } catch (error) {
      if (error instanceof RelayRejected) throw error;
      throw new RelayRejected(422, `Simulation reverted: ${revertReason(error)}`);
    }
  }

  private async send(runtime: ChainRuntime, job: Job, data: Hex, estimate: bigint) {
    const update = (patch: Partial<Job>) => Object.assign(job, patch, { updatedAt: Date.now() });
    update({ state: 'sending' });
    try {
      // State can change during the delay: simulate again before paying gas.
      const gas = await this.simulate(runtime, data).catch((error) => {
        throw new Error(error instanceof Error ? error.message : 'Simulation failed.');
      });
      const limit = ((gas > estimate ? gas : estimate) * 12n) / 10n;
      const hash = await runtime.wallet.sendTransaction({
        account: this.account,
        chain: runtime.chain,
        to: runtime.config.escrow,
        data,
        gas: limit,
      });
      update({ state: 'submitted', txHash: hash });
      const receipt = await runtime.public.waitForTransactionReceipt({ hash, timeout: 120_000 });
      update({ state: receipt.status === 'success' ? 'confirmed' : 'failed', error: receipt.status === 'success' ? undefined : 'Transaction reverted.' });
    } catch (error) {
      update({ state: 'failed', error: error instanceof Error ? error.message.split('\n')[0] : 'Send failed.' });
    }
  }

  private prune() {
    const cutoff = Date.now() - JOB_TTL_MS;
    for (const [id, job] of this.jobs) if (job.updatedAt < cutoff) this.jobs.delete(id);
    const seenCutoff = Date.now() - (this.options.maxDeadlineSeconds * 1000 + JOB_TTL_MS);
    for (const [key, at] of this.seen) if (at < seenCutoff) this.seen.delete(key);
  }
}

export function encodeAction(action: RelayAction): Hex {
  switch (action.kind) {
    case 'claim':
      return encodeFunctionData({
        abi: ESCROW_RELAY_ABI,
        functionName: 'claimSessionBySig',
        args: [action.sessionId, action.worker, action.nonce, action.deadline, action.signature],
      });
    case 'settle':
      return encodeFunctionData({
        abi: ESCROW_RELAY_ABI,
        functionName: 'settleSessionBySig',
        args: [
          action.sessionId,
          action.cumulativeAmount,
          action.isFinal,
          action.voucherSignature,
          action.memo,
          action.nonce,
          action.deadline,
          action.signature,
        ],
      });
    case 'release':
      return encodeFunctionData({
        abi: ESCROW_RELAY_ABI,
        functionName: 'releaseClaimBySig',
        args: [action.sessionId, action.nonce, action.deadline, action.signature],
      });
    case 'withdraw':
      return encodeFunctionData({
        abi: ESCROW_RELAY_ABI,
        functionName: 'withdrawClaimableBySig',
        args: [action.token, action.worker, action.to, action.nonce, action.deadline, action.signature],
      });
  }
}

function revertReason(error: unknown): string {
  if (error instanceof BaseError) {
    const revert = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError && revert.reason) return revert.reason;
    const match = /reverted with reason string '([^']+)'|execution reverted: ([^\n"]+)/.exec(error.message);
    if (match) return match[1] ?? match[2];
    return error.shortMessage;
  }
  return error instanceof Error ? error.message.split('\n')[0] : 'unknown';
}
