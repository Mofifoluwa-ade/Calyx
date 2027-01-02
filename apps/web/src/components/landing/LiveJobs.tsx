'use client';

import Link from 'next/link';
import { formatToken } from '@/lib/session';
import { STATUS_LABEL, shortAddress, shortId } from '@/components/calyx/utils';
import type { MarketStatus } from '@/lib/market';
import { LandingStatusPill, type LandingPillVariant } from './LandingStatusPill';
import { useLandingFeed, type LandingSession } from './useLandingFeed';

const CHAIN_LOGOS: Record<number, { src: string; slug: string; label: string }> = {
  42431: { src: '/chains/tempo.svg', slug: 'tempo', label: 'Tempo Moderato' },
  46630: { src: '/chains/robinhood-feather.svg', slug: 'robinhood', label: 'Robinhood Chain Testnet' },
  91342: { src: '/chains/giwa.svg', slug: 'giwa', label: 'Giwa Sepolia' },
  99801: { src: '/chains/elysium.svg', slug: 'elysium', label: 'Elysium Testnet' },
  97: { src: '/chains/bnb.svg', slug: 'bnb', label: 'BNB Smart Chain Testnet' },
};

function pillVariant(state: MarketStatus): LandingPillVariant {
  if (state === 'claimed') return 'progress';
  if (state === 'settled') return 'settled';
  if (state === 'refunded') return 'refund';
  return 'held';
}

function expiryDate(session: LandingSession) {
  const date = new Date(Number(session.expiryTimestamp) * 1000);
  if (Number.isNaN(date.getTime())) return 'Unknown expiry';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function ChainStack({ chainId, chainName }: { chainId: number; chainName: string }) {
  const logo = CHAIN_LOGOS[chainId];
  return (
    <span className="chain-stack ss-chains" role="img" aria-label={`Network: ${chainName}`} title={chainName}>
      <span className={`chain ${logo?.slug ?? ''}`} title={chainName}>
        {logo ? <img src={logo.src} alt="" /> : null}
      </span>
    </span>
  );
}

export function LiveJobs() {
  const feed = useLandingFeed();
  const recent = feed.sessions.slice(0, 5);
  const heldLabel = feed.loading
    ? '—'
    : `${formatToken(feed.heldRaw, feed.heldDecimals)}${feed.mixedTokens ? '' : feed.tokenSymbols[0] ? ` ${feed.tokenSymbols[0]}` : ''}`;

  return (
    <>
      <div className="stats" id="stats-row" aria-label="Live testnet escrow totals">
        <div className="stat">
          <span
            className={`stat-value${feed.loading ? ' is-pending' : ''}`}
          >
            {heldLabel}
          </span>
          <span className="stat-label mono">Held in escrow</span>
        </div>
        <div className="stat">
          <span className={`stat-value${feed.loading ? ' is-pending' : ''}`}>
            {feed.loading ? '—' : feed.activeCount}
          </span>
          <span className="stat-label mono">Active sessions</span>
        </div>
        <div className="stat">
          <span className={`stat-value${feed.loading ? ' is-pending' : ''}`}>
            {feed.loading ? '—' : feed.settledCount}
          </span>
          <span className="stat-label mono">Settled</span>
        </div>
      </div>

      <div className="board-head">
        <span className="board-note">Recent escrow sessions</span>
        <span className="board-note live">{feed.loading ? 'Reading escrow' : 'Live from escrow'}</span>
      </div>

      {feed.loading ? (
        <div className="jobs-loading" aria-live="polite">
          <p>Reading sessions from the configured testnets.</p>
        </div>
      ) : feed.error ? (
        <div className="jobs-error" role="alert">
          <h3>Couldn’t read the escrow</h3>
          <p>{feed.error}</p>
          <Link href="/app/work" className="btn btn-secondary">
            Open the work board
          </Link>
        </div>
      ) : recent.length === 0 ? (
        <div className="jobs-empty">
          <h3>No sessions on the desk yet</h3>
          <p>The escrows are readable, and none of the configured testnets has a session to show. Post a job and it will appear here.</p>
          <Link href="/app/new" className="btn btn-primary">
            Post a job
          </Link>
        </div>
      ) : (
        <ul className="job-rows" id="job-rows">
          {recent.map((session, index) => (
            <li className="job-row session-strip" key={`${session.chainId}-${session.sessionId}`}>
              <Link
                href={`/app/work/${session.sessionId}?chain=${session.chainId}`}
                className="ss-link"
                aria-label={`${session.title}, ${STATUS_LABEL[session.state]}. ${session.budget} ${session.tokenSymbol} budget, ${session.released} released. Network: ${session.chainName}. Open session.`}
              >
                <span className="ss-stub" aria-hidden="true">
                  <img src="/calyx-mark.svg" alt="" width={28} height={28} />
                  <small>{String(index + 1).padStart(2, '0')}</small>
                </span>
                <div className="ss-body">
                  <div className="ss-top">
                    <LandingStatusPill variant={pillVariant(session.state)}>{STATUS_LABEL[session.state]}</LandingStatusPill>
                    <span className="ss-id">Session {shortId(session.sessionId)}</span>
                  </div>
                  <h3 className="ss-title">{session.title}</h3>
                  <p className="ss-desc">{session.description}</p>
                  <div className="ss-meta">
                    <span>From {shortAddress(session.requester)}</span>
                    <span>{session.worker ? `To ${shortAddress(session.worker)}` : 'No worker yet'}</span>
                    <span>{expiryDate(session)}</span>
                  </div>
                </div>
                <div className="ss-side">
                  <ChainStack chainId={session.chainId} chainName={session.chainName} />
                  <span className="ss-amount">{session.budget}</span>
                  <span className="ss-token">{session.tokenSymbol} budget</span>
                  <span className="ss-released">{session.released} released</span>
                </div>
                <span className="ss-arrow" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M7 17 17 7M7 7h10v10" />
                  </svg>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {feed.partialError ? (
        <p className="privacy-note">Some testnets did not answer. Totals include the networks that did.</p>
      ) : null}
      {feed.truncated ? (
        <p className="privacy-note">Totals use the latest sessions read from each escrow.</p>
      ) : null}
      {feed.mixedTokens && !feed.loading && !feed.error ? (
        <p className="privacy-note">Held total adds remaining balances across testnet tokens.</p>
      ) : null}
    </>
  );
}
