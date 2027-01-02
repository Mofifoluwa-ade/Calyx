'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Briefcase, Plus, Search } from 'lucide-react';
import type { MarketStatus } from '@/lib/market';
import { useCalyx } from './CalyxProvider';
import { PaymentTools } from './PaymentTools';
import { ClaimMethod } from './ClaimMethod';
import { EmptyState, SessionTicket } from './CalyxBits';
import { STATUS_LABEL } from './utils';

const filters: Array<'all' | MarketStatus> = [
  'all',
  'open',
  'claimed',
  'expired',
  'settled',
  'refunded',
];

export function WorkBoard() {
  const { feed, feedLoading, chain, chainId, notes } = useCalyx();
  const [filter, setFilter] = useState<'all' | MarketStatus>('all');
  const [query, setQuery] = useState('');

  const sessions = useMemo(() => {
    const rows = feed?.sessions ?? [];
    const needle = query.trim().toLowerCase();
    return rows.filter((session) => {
      if (filter !== 'all' && session.state !== filter) return false;
      if (!needle) return true;
      const note = notes[session.sessionId.toLowerCase()];
      return [
        session.sessionId,
        session.requester,
        session.worker ?? '',
        note?.title ?? '',
        note?.description ?? '',
      ].some((value) => value.toLowerCase().includes(needle));
    });
  }, [feed, filter, notes, query]);

  const counts = useMemo(() => {
    const rows = feed?.sessions ?? [];
    return {
      open: rows.filter((session) => session.state === 'open').length,
      claimed: rows.filter((session) => session.state === 'claimed').length,
    };
  }, [feed]);

  return (
    <main className="cx-page">
      <header className="cx-page-head">
        <div className="cx-page-head-copy">
          <h1 className="cx-title">Work and <em>earnings.</em></h1>
          <p className="cx-lead">
            Every ticket is a budget already locked on {chain?.name ?? 'this testnet'}. The requester releases it after reviewing the work.
          </p>
        </div>
        <div className="cx-head-actions">
          <Link href="/app/new" className="cx-btn cx-btn-primary">
            <Plus size={16} /> New session
          </Link>
        </div>
      </header>

      <PaymentTools label="Public board" sections={['proofs']}>
      <ClaimMethod />
      <div className="cx-toolbar">
        <div className="cx-chipbar" role="group" aria-label="Filter sessions by status">
          {filters.map((item) => (
            <button
              key={item}
              type="button"
              className={filter === item ? 'cx-chip active' : 'cx-chip'}
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
            >
              {item === 'all' ? 'All' : STATUS_LABEL[item]}
            </button>
          ))}
        </div>

        <label className="cx-search">
          <Search size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Session, address or brief"
            aria-label="Search sessions"
          />
        </label>
      </div>

      {feed?.error && (
        <div className="cx-alert" role="alert">
          <p>{feed.error}</p>
        </div>
      )}

      {!feedLoading && feed && !feed.configured && (
        <EmptyState
          icon={<Briefcase size={19} />}
          title={`No escrow on ${feed.chainName} yet`}
          description="The network is supported, but this build has no escrow address configured for it. Sessions appear after deployment is verified."
        />
      )}

      {feedLoading && !feed ? (
        <div className="cx-skeleton" aria-label="Loading sessions"><i /><i /><i /><i /></div>
      ) : feed?.configured && sessions.length > 0 ? (
        <>
          <p className="cx-list-note">
            <span>
              {sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}
              {feed.truncated ? ' · latest 40' : ''}
            </span>
            <span>{counts.open} open, {counts.claimed} claimed</span>
          </p>
          <div className="cx-ticket-list">
            {sessions.map((session, index) => {
              const note = notes[session.sessionId.toLowerCase()];
              return (
                <SessionTicket
                  key={session.sessionId}
                  session={session}
                  title={note?.title}
                  description={note?.description}
                  chainId={chainId}
                  index={index}
                />
              );
            })}
          </div>
        </>
      ) : feed?.configured && !feed.error ? (
        <EmptyState
          icon={<Briefcase size={19} />}
          title={query || filter !== 'all' ? 'Nothing matches' : `No sessions on ${feed.chainName}`}
          description={
            query || filter !== 'all'
              ? 'Try another status, or clear the search.'
              : 'The escrow is configured but has no sessions yet. Open one and reserve the first budget.'
          }
          action={query || filter !== 'all'
            ? <button type="button" className="cx-btn cx-btn-ghost" onClick={() => { setQuery(''); setFilter('all'); }}>Clear filters</button>
            : <Link href="/app/new" className="cx-btn cx-btn-primary"><Plus size={16} /> New session</Link>}
        />
      ) : !feedLoading && !feed ? (
        <EmptyState
          title="Couldn’t read this network"
          description="The testnet RPC did not answer. Refresh once it responds, or switch to another supported testnet."
          action={<button type="button" className="cx-btn cx-btn-primary" onClick={() => window.location.reload()}>Reload</button>}
        />
      ) : null}
      </PaymentTools>
    </main>
  );
}
