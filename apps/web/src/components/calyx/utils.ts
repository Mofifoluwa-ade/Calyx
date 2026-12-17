import type { MarketSessionJson, MarketStatus } from '@/lib/market';
import { isChainMissingError, isWalletRejection, walletRawMessage } from '@/lib/chainSwitch';

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export const STATUS_LABEL: Record<MarketStatus, string> = {
  open: 'Open',
  claimed: 'Claimed',
  expired: 'Expired',
  settled: 'Settled',
  refunded: 'Refunded',
};

export const STATUS_TONE: Record<MarketStatus, string> = {
  open: 'cx-tone-open',
  claimed: 'cx-tone-claimed',
  expired: 'cx-tone-expired',
  settled: 'cx-tone-settled',
  refunded: 'cx-tone-refunded',
};

export function shortAddress(value?: string | null) {
  if (!value) return '—';
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export function shortId(value?: string | null) {
  if (!value) return '—';
  return `${value.slice(0, 10)}…${value.slice(-6)}`;
}

export function walletErrorMessage(error: unknown) {
  if (isWalletRejection(error)) {
    return 'The request was cancelled in your wallet. Try again when you are ready.';
  }
  if ((error as { code?: number })?.code === -32002) {
    return 'A wallet request is already open. Finish it in your wallet, then retry.';
  }
  if (isChainMissingError(error)) {
    return 'This testnet is not in your wallet yet. Choose the network again so your wallet can prompt you to add it.';
  }
  return walletRawMessage(error) || 'The wallet could not complete this request.';
}

export function isExpired(session: Pick<MarketSessionJson, 'expiryTimestamp'>) {
  return BigInt(session.expiryTimestamp) * 1000n <= BigInt(Date.now());
}

export function expiryLabel(session: Pick<MarketSessionJson, 'expiry' | 'expiryTimestamp'>) {
  const date = new Date(Number(session.expiryTimestamp) * 1000);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function relativeExpiry(session: Pick<MarketSessionJson, 'expiryTimestamp'>) {
  const target = Number(session.expiryTimestamp) * 1000;
  const delta = target - Date.now();
  if (!Number.isFinite(delta)) return '—';
  if (delta <= 0) return 'Expired';
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return `${minutes}m left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h left`;
  const days = Math.floor(hours / 24);
  return `${days}d left`;
}

export function isRequester(session: MarketSessionJson, address?: string | null) {
  return Boolean(address && session.requester.toLowerCase() === address.toLowerCase());
}

export function isWorker(session: MarketSessionJson, address?: string | null) {
  return Boolean(address && session.worker && session.worker.toLowerCase() === address.toLowerCase());
}

export function roleFor(session: MarketSessionJson, address?: string | null): 'requester' | 'worker' | 'observer' {
  if (isRequester(session, address)) return 'requester';
  if (isWorker(session, address)) return 'worker';
  return 'observer';
}

export function sessionAction(
  session: MarketSessionJson,
  address?: string | null,
): { kind: 'claim' | 'release' | 'refund'; label: string; note: string } | null {
  if (!address) return null;
  const requester = isRequester(session, address);
  const worker = isWorker(session, address);

  if (session.state === 'open' && !requester) {
    return {
      kind: 'claim',
      label: 'Claim this session',
      note: 'Claiming assigns you as the worker. The budget stays locked until the requester settles.',
    };
  }
  if (session.state === 'claimed' && requester) {
    return {
      kind: 'release',
      label: 'Settle and release',
      note: 'Signs a voucher for the full locked budget and settles the session on-chain.',
    };
  }
  if (session.state === 'expired') {
    if (!session.refund.available) return null;
    return {
      kind: 'refund',
      label: 'Refund the budget',
      note: 'The session expired and the settlement grace period passed. This returns the unclaimed budget to the requester.',
    };
  }
  if (session.state === 'claimed' && worker) {
    return null;
  }
  return null;
}

export type SecondaryAction = {
  kind: 'cancel' | 'reset' | 'releaseClaim';
  label: string;
  note: string;
};

/**
 * Remedy actions beside the primary one: requester cancel (before claim,
 * or once a claim is stale with no settlement), requester reset of a
 * stale claim, worker release of their own claim. Availability mirrors
 * the contract checks; the chain is the final word.
 */
export function secondaryActions(
  session: MarketSessionJson,
  address?: string | null,
): SecondaryAction[] {
  if (!address) return [];
  const actions: SecondaryAction[] = [];
  const unsettled = BigInt(session.releasedRaw) === 0n;
  if (isRequester(session, address) && unsettled && session.cancel.available) {
    actions.push({
      kind: 'cancel',
      label: 'Cancel and refund',
      note: session.worker
        ? 'The claim produced no settlement within 7 days. Cancelling refunds the full budget in one transaction.'
        : 'No worker has claimed yet. Cancelling refunds the full budget.',
    });
  }
  if (isRequester(session, address) && session.resetStaleClaim.available) {
    actions.push({
      kind: 'reset',
      label: 'Reset stale claim',
      note: 'Clears the worker so the session can be claimed again. The budget stays locked.',
    });
  }
  if (isWorker(session, address) && unsettled && (session.state === 'claimed' || session.state === 'open')) {
    actions.push({
      kind: 'releaseClaim',
      label: 'Release claim',
      note: 'Gives up the claim before any settlement. The session opens to another worker.',
    });
  }
  return actions;
}

export function actionHint(session: MarketSessionJson, address?: string | null) {
  if (!address) return 'Connect a wallet to claim, settle, or refund this session.';
  const role = roleFor(session, address);
  if (session.state === 'open') {
    return role === 'requester'
      ? 'A worker must claim this session before you can settle the budget.'
      : 'This session is open. Claim it to become the worker.';
  }
  if (session.state === 'claimed') {
    if (role === 'requester') return 'You opened this session. Settle to release the locked budget.';
    if (role === 'worker') return 'You are the worker. The requester settles the budget.';
    return 'A worker has claimed this session.';
  }
  if (session.state === 'expired') {
    return session.refund.available
      ? 'Expired sessions can be refunded to the requester.'
      : 'This session expired. Refunds open after the 3-day settlement grace period.';
  }
  if (session.state === 'settled') return 'The budget was settled to the worker.';
  if (session.state === 'refunded') return 'The locked budget was returned to the requester.';
  return 'This session is not open.';
}

export function explorerTxUrl(explorer?: string, hash?: string | null) {
  if (!explorer || !hash) return null;
  return `${explorer.replace(/\/$/, '')}/tx/${hash}`;
}

export function faucetLabel(chainId: number, symbol: string) {
  if (chainId === 42431) return 'Fund test wallet';
  if (chainId === 46630) return 'Get test USDG';
  if (chainId === 99801) return 'Get test USDC';
  if (chainId === 97) return 'Get test USDC';
  return `Get 1,000 ${symbol}`;
}
