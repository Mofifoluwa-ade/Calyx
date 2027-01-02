import {
  createPublicClient,
  createWalletClient,
  erc20Abi as standardErc20Abi,
  formatEther,
  http,
  isAddress,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem';
import { deriveShieldKeys, type ShieldKeys } from '@usecalyx/shield-sdk/keys';
import {
  createOhttpFetch,
  decodeKeyConfigList,
  type FetchLike,
  type KeyConfig,
} from '@usecalyx/shield-sdk/ohttp';
import {
  serializeRelayAction,
  signClaim,
  signRelease,
  signSettle,
  signWithdraw,
  type RelayAction,
} from '@usecalyx/shield-sdk/relay';
import { sessionWorkerAccount } from '@usecalyx/shield-sdk/sessionKeys';
import { encodeMetaAddress, metaAddressFromKeys } from '@usecalyx/shield-sdk/stealth';
import { getChain } from './chains';
import { calyxEscrowAbi } from './contracts';

/**
 * Browser wiring for Calyx Shield worker actions.
 *
 * Every request to the relayer is wrapped in Oblivious HTTP (RFC 9458) and
 * sent through the relay, so the relay sees the browser IP but only
 * ciphertext, and the gateway sees the action but only the relay IP. Both
 * NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL and
 * NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN must be set or this module fails
 * closed. Remote deployments must pin the gateway key config with
 * NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG. Only local development can
 * trust the loopback relay's /ohttp-keys endpoint.
 */

import { getShieldRelayConfig, localSponsorConfigured, readRelaySettings, type ShieldRelayConfig } from './shieldRelayConfig';
export { getShieldRelayConfig, type ShieldRelayConfig };

export type ShieldRelayJob = {
  id: string;
  kind: 'claim' | 'settle' | 'release' | 'withdraw' | 'shield-v4';
  chainId: number;
  state: 'queued' | 'sending' | 'submitted' | 'confirmed' | 'failed';
  txHash?: Hex;
  error?: string;
  createdAt: number;
  updatedAt: number;
};

export type ShieldRelayResult = {
  jobId: string;
  txHash: Hex;
};

export function shieldRelayConfigured(): boolean {
  return getShieldRelayConfig() !== null;
}

export function shieldRelayStatusLabel(): string {
  try {
    return readRelaySettings() ? 'OHTTP relay configured' : 'Relay not configured on this build';
  } catch {
    return 'Invalid relay configuration. Shield reads disabled.';
  }
}

export function shieldMetaAddressUri(keys: ShieldKeys): string {
  return encodeMetaAddress(
    metaAddressFromKeys(keys.stealthSpendingKey, keys.stealthViewingKey),
  ).uri;
}

export function shieldSessionWorker(
  keys: Pick<ShieldKeys, 'sessionSeed'>,
  options: { chainId: number; escrow: Address; sessionId: Hex },
) {
  return sessionWorkerAccount({
    sessionSeed: keys.sessionSeed,
    chainId: options.chainId,
    escrow: options.escrow,
    sessionId: options.sessionId,
  });
}

export function shieldSessionWorkerAddress(
  keys: Pick<ShieldKeys, 'sessionSeed'> | null | undefined,
  options: { chainId: number; escrow: Address | null | undefined; sessionId: Hex | null | undefined },
): Address | null {
  if (options.chainId === 97 || !keys || !options.escrow || !options.sessionId) return null;
  if (!/^0x[0-9a-fA-F]{64}$/.test(options.sessionId)) return null;
  try {
    return shieldSessionWorker(keys, {
      chainId: options.chainId,
      escrow: options.escrow,
      sessionId: options.sessionId,
    }).address;
  } catch {
    return null;
  }
}

const MAX_KEY_CONFIG_BYTES = 16 * 1024;
const KEY_CONFIG_TTL_MS = 5 * 60_000;
let ohttpFetchCache: { key: string; fetch: Promise<FetchLike>; expiresAt: number } | null = null;

async function readBounded(response: Response, limit: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > limit) throw new Error('Shield response is too large.');
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel().catch(() => undefined);
        throw new Error('Shield response is too large.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.length; }
  return out;
}

async function loadGatewayKeyConfig(config: ShieldRelayConfig): Promise<KeyConfig> {
  if (config.pinnedKeyConfig) {
    const pinned = config.pinnedKeyConfig;
    const bytes = new Uint8Array((pinned.length - 2) / 2);
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Number.parseInt(pinned.slice(2 + i * 2, 4 + i * 2), 16);
    }
    return decodeKeyConfigList(bytes);
  }
  let response: Response;
  try {
    response = await fetch(config.relayKeysUrl, {
      headers: { accept: 'application/ohttp-keys' },
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
  } catch {
    throw new Error('Could not reach the Shield relay for its gateway key config.');
  }
  if (!response.ok) {
    throw new Error(`Shield relay key config unavailable (HTTP ${response.status}).`);
  }
  return decodeKeyConfigList(await readBounded(response, MAX_KEY_CONFIG_BYTES));
}

async function getShieldFetch(config: ShieldRelayConfig): Promise<FetchLike> {
  const key = `${config.relayBaseUrl}|${config.gatewayOrigin}|${config.pinnedKeyConfig ?? 'fetched'}`;
  if (!ohttpFetchCache || ohttpFetchCache.key !== key || Date.now() >= ohttpFetchCache.expiresAt) {
    const load = (async () => {
      const keyConfig = await loadGatewayKeyConfig(config);
      return createOhttpFetch({
        relayUrl: config.relayActionUrl,
        keyConfig,
        gatewayOrigin: config.gatewayOrigin,
      });
    })();
    ohttpFetchCache = {
      key, fetch: load,
      expiresAt: config.pinnedKeyConfig ? Number.POSITIVE_INFINITY : Date.now() + KEY_CONFIG_TTL_MS,
    };
    // A failed key fetch should be retried on the next user action.
    load.catch(() => {
      if (ohttpFetchCache?.key === key && ohttpFetchCache.fetch === load) ohttpFetchCache = null;
    });
  }
  return ohttpFetchCache.fetch;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function jitterDelay(attempt: number): number {
  const lower = Math.min(900 + attempt * 150, 5_000);
  const spread = Math.min(900, lower);
  const random = new Uint32Array(1);
  crypto.getRandomValues(random);
  return lower + (random[0] % (spread + 1));
}

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function waitForShieldJob(
  config: ShieldRelayConfig,
  ohttpFetch: FetchLike,
  jobId: string,
  timeoutMs: number,
): Promise<ShieldRelayResult> {
  const deadline = Date.now() + timeoutMs;
  const jobUrl = new URL(`/relayer/actions/${jobId}`, config.gatewayOrigin).toString();
  let lastProblem = 'Shield relayer did not confirm the action.';
  let attempt = 0;
  while (Date.now() < deadline) {
    await sleep(jitterDelay(attempt++));
    try {
      const response = await ohttpFetch(jobUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(20_000),
      });
      const job = await readJson<ShieldRelayJob & { error?: string }>(response);
      if (!response.ok) {
        if (job?.error) lastProblem = job.error;
        if (response.status === 404) throw new Error('The Shield relayer forgot this job.');
        continue;
      }
      if (!job) continue;
      if (job.state === 'confirmed' && job.txHash) {
        return { jobId, txHash: job.txHash };
      }
      if (job.state === 'failed') {
        throw new Error(job.error || 'The Shield relayer transaction reverted.');
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('The Shield relayer')) throw error;
      lastProblem = error instanceof Error ? error.message : lastProblem;
    }
  }
  throw new Error(lastProblem);
}

export async function submitShieldAction(
  action: RelayAction | { kind: 'shield-v4'; chainId: 31337; pool: Address; data: Hex },
  options: { timeoutMs?: number } = {},
): Promise<ShieldRelayResult> {
  if (action.chainId === 97) throw Error('BSC Testnet does not use the Shield relay.');
  if (action.kind === 'shield-v4' && (process.env.NODE_ENV !== 'development' ||
      typeof window === 'undefined' || !['localhost', '127.0.0.1'].includes(location.hostname) ||
      !localSponsorConfigured() || action.chainId !== 31337 ||
      action.pool.toLowerCase() !== process.env.NEXT_PUBLIC_CALYX_ANVIL_SHIELD?.split(',')[0].toLowerCase())) {
    throw Error('Sponsorship requires the configured local pool and loopback relay.');
  }
  const config = readRelaySettings();
  if (!config) {
    throw new Error(
      'Calyx Shield relay is not configured on this build. Set NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL to use relayed worker actions.',
    );
  }
  const ohttpFetch = await getShieldFetch(config);
  const actionUrl = new URL('/relayer/actions', config.gatewayOrigin).toString();
  let response: Response;
  try {
    response = await ohttpFetch(actionUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: action.kind === 'shield-v4' ? JSON.stringify(action) : serializeRelayAction(action),
      signal: AbortSignal.timeout(45_000),
    });
  } catch (error) {
    if (error instanceof Error && /OHTTP|relay/i.test(error.message)) throw error;
    throw new Error('Could not submit the action through the Shield relay.');
  }
  const body = await readJson<ShieldRelayJob & { error?: string }>(response);
  if (!response.ok || !body?.id) {
    throw new Error(body?.error || `Shield relayer rejected the action (HTTP ${response.status}).`);
  }
  return waitForShieldJob(config, ohttpFetch, body.id, options.timeoutMs ?? 150_000);
}

/** Reads the on-chain session generation required by Claim/Release BySig authorizations. */
export async function readShieldSessionGeneration(options: {
  chainId: number;
  escrow: Address;
  sessionId: Hex;
}): Promise<number> {
  const chain = getChain(options.chainId);
  if (!chain?.testnet) throw new Error('Calyx only supports configured testnets.');
  const publicClient = await createShieldReadClient(options.chainId);
  const raw = (await publicClient.readContract({
    address: options.escrow,
    abi: calyxEscrowAbi,
    functionName: 'sessions',
    args: [options.sessionId],
  })) as readonly [Hex, Address, Address, Address, bigint, bigint, bigint, number, Hex, number, Address, number, bigint];
  return Number(raw[11]);
}

export async function claimSessionWithShield(options: {
  keys: ShieldKeys;
  chainId: number;
  escrow: Address;
  sessionId: Hex;
  generation?: number;
}): Promise<ShieldRelayResult> {
  const account = shieldSessionWorker(options.keys, options);
  const generation = options.generation ?? (await readShieldSessionGeneration(options));
  const action = await signClaim({
    account,
    chainId: options.chainId,
    escrow: options.escrow,
    sessionId: options.sessionId,
    generation,
  });
  return submitShieldAction(action);
}

export async function releaseClaimWithShield(options: {
  keys: ShieldKeys;
  chainId: number;
  escrow: Address;
  sessionId: Hex;
  generation?: number;
}): Promise<ShieldRelayResult> {
  const account = shieldSessionWorker(options.keys, options);
  const generation = options.generation ?? (await readShieldSessionGeneration(options));
  const action = await signRelease({
    account,
    chainId: options.chainId,
    escrow: options.escrow,
    sessionId: options.sessionId,
    generation,
  });
  return submitShieldAction(action);
}

export async function withdrawClaimableWithShield(options: {
  keys: ShieldKeys;
  chainId: number;
  escrow: Address;
  token: Address;
  sessionId: Hex;
  to: Address;
}): Promise<ShieldRelayResult> {
  if (!isAddress(options.to) || !/^0x[0-9a-fA-F]{40}$/.test(options.to)) {
    throw new Error('Recipient must be a valid EVM address.');
  }
  const account = shieldSessionWorker(options.keys, options);
  const action = await signWithdraw({
    account,
    chainId: options.chainId,
    escrow: options.escrow,
    token: options.token,
    to: options.to,
  });
  return submitShieldAction(action);
}

/**
 * Worker-side settle authorization. Requires the requester-signed EIP-712
 * voucher from the off-chain settlement handoff (`settlementVoucher.ts`); the
 * worker adds its own assigned-worker authorization, and the relayer submits
 * `settleSessionBySig`.
 */
export async function settleSessionWithShield(options: {
  keys: ShieldKeys;
  chainId: number;
  escrow: Address;
  sessionId: Hex;
  generation?: number;
  cumulativeAmount: bigint;
  isFinal: boolean;
  voucherSignature: Hex;
  memo?: Hex;
}): Promise<ShieldRelayResult> {
  const account = shieldSessionWorker(options.keys, options);
  const generation = options.generation ?? (await readShieldSessionGeneration(options));
  const action = await signSettle({
    account,
    chainId: options.chainId,
    escrow: options.escrow,
    sessionId: options.sessionId,
    generation,
    cumulativeAmount: options.cumulativeAmount,
    isFinal: options.isFinal,
    voucherSignature: options.voucherSignature,
    memo: options.memo,
  });
  return submitShieldAction(action);
}

/**
 * Browser read transport for `/app`. When the OHTTP relay and gateway are
 * configured, chain reads go through the gateway's `/rpc/<chainId>` route so
 * the upstream RPC sees only the gateway and the relay sees only ciphertext.
 * If the relay is configured but key loading fails, reads fail closed rather
 * than silently falling back to a direct RPC call that would reveal the
 * browser's IP. Builds without a configured relay keep the direct read path.
 */
export async function createShieldReadClient(chainId: number): Promise<PublicClient> {
  const chain = getChain(chainId);
  if (!chain?.testnet) throw new Error(`Calyx only supports configured testnets. Unsupported chain ${chainId}.`);
  // BSC browser escrow is public. Nym is separate and runs in the agent.
  return createPublicClient({ chain, transport: await readTransport(chainId) }) as PublicClient;
}

async function readTransport(chainId: number) {
  const config = chainId === 97 ? null : readRelaySettings();
  if (!config) return http();
  const ohttpFetch = await getShieldFetch(config);
  const rpcUrl = new URL(`/rpc/${chainId}`, config.gatewayOrigin).toString();
  // One encrypted request carries up to 20 calls, the gateway's batch limit, so
  // a long work history stays well inside the relay's per-client rate limit.
  return http(rpcUrl, { fetchFn: ohttpFetch, batch: { batchSize: 20, wait: 16 } });
}

/**
 * Moves tokens that were paid straight to a derived worker address. Anyone who
 * holds a full-budget voucher can call `settleSession`, which transfers to the
 * worker instead of crediting `claimable`, so the relayer cannot withdraw it.
 * The worker key signs a normal transfer, which needs gas at that address.
 */
export async function recoverWorkerTokens(options: {
  keys: ShieldKeys;
  chainId: number;
  escrow: Address;
  token: Address;
  sessionId: Hex;
  to: Address;
}): Promise<Hex> {
  if (!isAddress(options.to) || !BigInt(options.to)) throw new Error('Recipient must be a valid EVM address.');
  const chain = getChain(options.chainId);
  if (!chain?.testnet) throw new Error('Calyx only supports configured testnets.');
  // Tempo charges fees in stablecoins, so a full-balance transfer cannot pay for itself.
  if (options.chainId === 42431) throw new Error('Recovery is not available on Tempo yet. The tokens stay at this worker address.');
  const account = shieldSessionWorker(options.keys, options);
  const publicClient = await createShieldReadClient(options.chainId);
  const amount = (await publicClient.readContract({
    address: options.token, abi: standardErc20Abi, functionName: 'balanceOf', args: [account.address],
  })) as bigint;
  if (amount === 0n) throw new Error('This worker address holds no tokens.');
  const transfer = { address: options.token, abi: standardErc20Abi, functionName: 'transfer', args: [options.to, amount] } as const;
  const [estimated, fees, gasBalance, nonce] = await Promise.all([
    publicClient.estimateContractGas({ ...transfer, account: account.address }),
    publicClient.estimateFeesPerGas(),
    publicClient.getBalance({ address: account.address }),
    publicClient.getTransactionCount({ address: account.address }),
  ]);
  const gas = (estimated * 12n) / 10n;
  // Doubled to leave room for the data fee that rollups add.
  const needed = gas * fees.maxFeePerGas * 2n;
  if (gasBalance < needed) {
    throw new Error(
      `This worker address needs gas first. Send ${formatEther(needed)} ${chain.nativeCurrency.symbol} on ${chain.name} to ${account.address}, then recover again. The sender will be publicly linked to this worker.`,
    );
  }
  const walletClient = createWalletClient({ account, chain, transport: await readTransport(options.chainId) });
  const hash = await walletClient.writeContract({
    ...transfer, type: 'eip1559', gas, nonce,
    maxFeePerGas: fees.maxFeePerGas, maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('The recovery transfer reverted.');
  return hash;
}

export { deriveShieldKeys };
