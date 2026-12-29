import { toHex, type Address, type Hex, type PublicClient } from 'viem';
import { DEFAULT_CHAIN, getChain } from './chains';
import { calyxEscrowAbi, getContracts, getTokenMeta } from './contracts';
import { formatToken } from './session';
import { createShieldReadClient } from './shield';

const ZERO = '0x0000000000000000000000000000000000000000';
const PAGE = 40;

export type MarketStatus = 'open' | 'claimed' | 'expired' | 'settled' | 'refunded';

export type MarketSession = {
  chainId: number;
  chainName: string;
  escrow: Address;
  token: Address;
  tokenSymbol: string;
  decimals: number;
  sessionId: Hex;
  requester: Address;
  worker: Address;
  maxDeposit: bigint;
  claimedAmount: bigint;
  claimedAt: bigint;
  expiryTimestamp: bigint;
  state: number;
  taskHash: Hex;
  status: MarketStatus;
};

export type MarketCall = {
  to: Address;
  function: string;
  args: string[];
  available: boolean;
};

export type MarketSessionJson = {
  sessionId: Hex;
  requester: Address;
  worker: Address | null;
  token: Address;
  tokenSymbol: string;
  decimals: number;
  budget: string;
  budgetRaw: string;
  released: string;
  releasedRaw: string;
  claimedAtTimestamp: string;
  expiry: string;
  expiryTimestamp: string;
  state: MarketStatus;
  taskHash: Hex;
  url: string;
  claim: MarketCall;
  settle: MarketCall & {
    voucher: {
      memo: 'CALYX_RELEASE';
      sign: string;
    };
  };
  refund: MarketCall;
  cancel: MarketCall;
  resetStaleClaim: MarketCall;
};

export type MarketFeed = {
  chainId: number;
  chainName: string;
  configured: boolean;
  escrow: Address | null;
  token: Address | null;
  tokenSymbol: string;
  decimals: number;
  truncated: boolean;
  sessions: MarketSessionJson[];
  error?: string;
};

async function clientFor(chainId: number) {
  const chain = getChain(chainId);
  if (!chain?.testnet) return null;
  return createShieldReadClient(chainId);
}

const SETTLEMENT_GRACE_SECONDS = 3n * 24n * 60n * 60n; // CalyxEscrow.SETTLEMENT_GRACE
const CLAIM_TIMEOUT_SECONDS = 7n * 24n * 60n * 60n; // CalyxEscrow.CLAIM_TIMEOUT

function statusOf(state: number, worker: Address, expiry: bigint, now = BigInt(Math.floor(Date.now() / 1000))): MarketStatus {
  if (state === 2) return 'settled';
  if (state === 3) return 'refunded';
  if (state !== 1) return 'open';
  if (now > expiry + SETTLEMENT_GRACE_SECONDS) return 'expired';
  if (worker.toLowerCase() !== ZERO) return 'claimed';
  if (expiry <= now) return 'expired';
  return 'open';
}

function emptyFeed(chainId: number, extra: Partial<MarketFeed> = {}): MarketFeed {
  const chain = getChain(chainId);
  const contracts = chain ? getContracts(chainId) : null;
  return {
    chainId,
    chainName: chain?.name ?? `Chain ${chainId}`,
    configured: Boolean(contracts?.escrow && contracts?.token),
    escrow: contracts?.escrow ?? null,
    token: contracts?.token ?? null,
    tokenSymbol: contracts?.tokenSymbol ?? 'tUSD',
    decimals: contracts?.decimals ?? 6,
    truncated: false,
    sessions: [],
    ...extra,
  };
}

async function readSession(publicClient: PublicClient, escrow: Address, sessionId: Hex, meta: Omit<MarketSession, 'sessionId' | 'requester' | 'worker' | 'maxDeposit' | 'claimedAmount' | 'claimedAt' | 'expiryTimestamp' | 'state' | 'taskHash' | 'status'>): Promise<MarketSession | null> {
  const raw = (await publicClient.readContract({
    address: escrow,
    abi: calyxEscrowAbi,
    functionName: 'sessions',
    args: [sessionId],
  })) as readonly [Hex, Address, Address, Address, bigint, bigint, bigint, number, Hex, number, Address, number, bigint];
  if (Number(raw[7]) === 0) return null;
  const worker = raw[2];
  const expiryTimestamp = BigInt(raw[6]);
  const state = Number(raw[7]);
  const tokenMeta = getTokenMeta(meta.chainId, raw[3]);
  return {
    ...meta,
    sessionId: raw[0],
    requester: raw[1],
    worker,
    token: raw[3],
    tokenSymbol: tokenMeta?.symbol ?? meta.tokenSymbol,
    decimals: tokenMeta?.decimals ?? meta.decimals,
    maxDeposit: raw[4],
    claimedAmount: raw[5],
    claimedAt: BigInt(raw[12]),
    expiryTimestamp,
    state,
    taskHash: raw[8],
    status: statusOf(state, worker, expiryTimestamp),
  };
}

export function toMarketJson(session: MarketSession): MarketSessionJson {
  const now = BigInt(Math.floor(Date.now() / 1000));
  const graceEnd = session.expiryTimestamp + SETTLEMENT_GRACE_SECONDS;
  const assigned = session.worker.toLowerCase() !== ZERO;
  const claimable = session.status === 'open' && now <= session.expiryTimestamp;
  const settleable = session.status === 'claimed' && now <= graceEnd;
  const refundable = session.status === 'expired' && now > graceEnd;
  const staleClaim = assigned && session.claimedAmount === 0n && now > session.claimedAt + CLAIM_TIMEOUT_SECONDS;
  const cancellable = session.state === 1 && session.claimedAmount === 0n && (!assigned || staleClaim);
  return {
    sessionId: session.sessionId,
    requester: session.requester,
    worker: assigned ? session.worker : null,
    token: session.token,
    tokenSymbol: session.tokenSymbol,
    decimals: session.decimals,
    budget: formatToken(session.maxDeposit, session.decimals),
    budgetRaw: session.maxDeposit.toString(),
    released: formatToken(session.claimedAmount, session.decimals),
    releasedRaw: session.claimedAmount.toString(),
    claimedAtTimestamp: session.claimedAt.toString(),
    expiry: new Date(Number(session.expiryTimestamp) * 1000).toISOString(),
    expiryTimestamp: session.expiryTimestamp.toString(),
    state: session.status,
    taskHash: session.taskHash,
    url: `/jobs/${session.sessionId}?chain=${session.chainId}`,
    claim: { to: session.escrow, function: 'claimSession', args: [session.sessionId], available: claimable },
    settle: {
      to: session.escrow,
      function: 'settleSession',
      args: [session.sessionId, session.maxDeposit.toString(), 'true', '<requester signature>', toHex('CALYX_RELEASE')],
      available: settleable,
      voucher: {
        memo: 'CALYX_RELEASE',
        sign: 'EIP-712 typed data (domain CalyxEscrow v1, chainId, verifyingContract); Voucher(sessionId, generation, worker, cumulativeAmount, isFinal, memoHash). Read generation and worker from the session.',
      },
    },
    refund: { to: session.escrow, function: 'refundExpiredSession', args: [session.sessionId], available: refundable },
    cancel: { to: session.escrow, function: 'cancelSession', args: [session.sessionId], available: cancellable },
    resetStaleClaim: { to: session.escrow, function: 'resetStaleClaim', args: [session.sessionId], available: staleClaim },
  };
}

export async function listMarketSessions(chainId = DEFAULT_CHAIN.id): Promise<MarketFeed> {
  const chain = getChain(chainId);
  if (!chain?.testnet) return emptyFeed(chainId, { configured: false, error: 'Calyx only lists sessions on a configured testnet.' });
  const contracts = getContracts(chainId);
  if (!contracts?.escrow || !contracts.token) return emptyFeed(chainId);
  let publicClient: PublicClient | null;
  try {
    publicClient = await clientFor(chainId);
  } catch (error) {
    return emptyFeed(chainId, { configured: true, error: error instanceof Error ? error.message : 'Could not load the Shield read transport.' });
  }
  if (!publicClient) return emptyFeed(chainId);

  try {
    const count = (await publicClient.readContract({
      address: contracts.escrow,
      abi: calyxEscrowAbi,
      functionName: 'getSessionCount',
    })) as bigint;
    const take = count > BigInt(PAGE) ? BigInt(PAGE) : count;
    const start = count - take;
    const indexes: bigint[] = [];
    for (let index = count - 1n; index >= start; index -= 1n) indexes.push(index);
    const ids = await Promise.all(indexes.map((index) => publicClient.readContract({
      address: contracts.escrow!,
      abi: calyxEscrowAbi,
      functionName: 'sessionIds',
      args: [index],
    }) as Promise<Hex>));
    const meta = {
      chainId,
      chainName: chain.name,
      escrow: contracts.escrow,
      token: contracts.token,
      tokenSymbol: contracts.tokenSymbol,
      decimals: contracts.decimals,
    };
    const sessions = (await Promise.all(ids.map((id) => readSession(publicClient, contracts.escrow!, id, meta)))).filter((session): session is MarketSession => Boolean(session));
    return { ...emptyFeed(chainId), configured: true, truncated: count > BigInt(PAGE), sessions: sessions.map(toMarketJson) };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not read sessions from this testnet.';
    return emptyFeed(chainId, { configured: true, error: message });
  }
}

export async function getMarketSession(chainId: number, sessionId: Hex): Promise<MarketFeed & { session: MarketSessionJson | null }> {
  const feed = emptyFeed(chainId);
  const chain = getChain(chainId);
  const contracts = getContracts(chainId);
  if (!chain?.testnet || !contracts?.escrow || !contracts.token) return { ...feed, session: null };
  let publicClient: PublicClient | null;
  try {
    publicClient = await clientFor(chainId);
  } catch (error) {
    return { ...feed, configured: true, session: null, error: error instanceof Error ? error.message : 'Could not load the Shield read transport.' };
  }
  if (!publicClient) return { ...feed, session: null };
  try {
    const session = await readSession(publicClient, contracts.escrow, sessionId, {
      chainId,
      chainName: chain.name,
      escrow: contracts.escrow,
      token: contracts.token,
      tokenSymbol: contracts.tokenSymbol,
      decimals: contracts.decimals,
    });
    return {
      ...feed,
      configured: true,
      sessions: session ? [toMarketJson(session)] : [],
      session: session ? toMarketJson(session) : null,
    };
  } catch (error) {
    return { ...feed, configured: true, session: null, error: error instanceof Error ? error.message : 'Could not read this session.' };
  }
}

export function isSessionId(value: string): value is Hex {
  return /^0x[0-9a-fA-F]{64}$/.test(value);
}
