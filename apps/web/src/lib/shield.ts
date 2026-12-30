import {
  createPublicClient,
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
 * closed. The gateway key config can be pinned with
 * NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG; when omitted it is fetched
 * from the relay's /ohttp-keys endpoint, which is simpler but trusts the
 * relay not to substitute its own gateway key.
 */

export type ShieldRelayConfig = {
  /** Relay origin, e.g. https://relay.example (without /ohttp). */
  relayBaseUrl: string;
  /** Encapsulated request endpoint, e.g. https://relay.example/ohttp. */
  relayActionUrl: string;
  /** Gateway key config endpoint served by the relay. */
  relayKeysUrl: string;
  /** Logical origin used inside the binary HTTP request. */
  gatewayOrigin: string;
  /** Optional out-of-band pinned key config list (hex). */
  pinnedKeyConfig: Hex | null;
};

export type ShieldRelayJob = {
  id: string;
  kind: 'claim' | 'settle' | 'release' | 'withdraw';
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

function normalizeRelayBase(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  return trimmed.replace(/\/ohttp$/i, '');
}

function normalizeGatewayOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Shield gateway origin must be an http(s) URL.');
  }
  return url.origin;
}

/**
 * Reads the public browser configuration. Returns null when the relay is not
 * configured, so callers can fail closed and keep the direct wallet paths.
 */
export function getShieldRelayConfig(env: Record<string, string | undefined> = {
  NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL: process.env.NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL,
  NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN: process.env.NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN,
  NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG: process.env.NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG,
}): ShieldRelayConfig | null {
  const rawRelay = env.NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL?.trim();
  if (!rawRelay) return null;
  let relayBaseUrl: string;
  try {
    relayBaseUrl = normalizeRelayBase(rawRelay);
    const parsed = new URL(relayBaseUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  } catch {
    return null;
  }
  const rawGateway = env.NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN?.trim();
  if (!rawGateway) return null;
  let gatewayOrigin: string;
  try {
    gatewayOrigin = normalizeGatewayOrigin(rawGateway);
  } catch {
    return null;
  }
  const rawPin = env.NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG?.trim();
  const pinnedKeyConfig = rawPin && /^0x[0-9a-fA-F]+$/.test(rawPin) && rawPin.length % 2 === 0
    ? (rawPin as Hex)
    : null;
  return {
    relayBaseUrl,
    relayActionUrl: `${relayBaseUrl}/ohttp`,
    relayKeysUrl: `${relayBaseUrl}/ohttp-keys`,
    gatewayOrigin,
    pinnedKeyConfig,
  };
}

export function shieldRelayConfigured(): boolean {
  return getShieldRelayConfig() !== null;
}

export function shieldRelayStatusLabel(): string {
  return shieldRelayConfigured()
    ? 'OHTTP relay configured'
    : 'Relay not configured on this build';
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
  if (!keys || !options.escrow || !options.sessionId) return null;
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

let ohttpFetchCache: { key: string; fetch: Promise<FetchLike> } | null = null;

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
      cache: 'no-store',
    });
  } catch {
    throw new Error('Could not reach the Shield relay for its gateway key config.');
  }
  if (!response.ok) {
    throw new Error(`Shield relay key config unavailable (HTTP ${response.status}).`);
  }
  return decodeKeyConfigList(new Uint8Array(await response.arrayBuffer()));
}

async function getShieldFetch(config: ShieldRelayConfig): Promise<FetchLike> {
  const key = `${config.relayBaseUrl}|${config.gatewayOrigin}|${config.pinnedKeyConfig ?? 'fetched'}`;
  if (!ohttpFetchCache || ohttpFetchCache.key !== key) {
    const load = (async () => {
      const keyConfig = await loadGatewayKeyConfig(config);
      return createOhttpFetch({
        relayUrl: config.relayActionUrl,
        keyConfig,
        gatewayOrigin: config.gatewayOrigin,
      });
    })();
    ohttpFetchCache = { key, fetch: load };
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
  while (Date.now() < deadline) {
    await sleep(1200);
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
  action: RelayAction,
  options: { timeoutMs?: number } = {},
): Promise<ShieldRelayResult> {
  const config = getShieldRelayConfig();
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
      body: serializeRelayAction(action),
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
  const config = getShieldRelayConfig();
  if (!config) return createPublicClient({ chain, transport: http() }) as PublicClient;
  const ohttpFetch = await getShieldFetch(config);
  const rpcUrl = new URL(`/rpc/${chainId}`, config.gatewayOrigin).toString();
  return createPublicClient({
    chain,
    transport: http(rpcUrl, { fetchFn: ohttpFetch, batch: false }),
  }) as PublicClient;
}

export { deriveShieldKeys };
