'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Briefcase, Plus, Search, SlidersHorizontal } from 'lucide-react';
import type { MarketStatus } from '@/lib/market';
import { SUPPORTED_CHAINS } from '@/lib/chains';
import { useCalyx } from './CalyxProvider';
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
  const { feed, feedLoading, chain, chainId, selectNetwork, notes } = useCalyx();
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
      all: rows.length,
      open: rows.filter((session) => session.state === 'open').length,
      claimed: rows.filter((session) => session.state === 'claimed').length,
    };
  }, [feed]);

  return (
    <main className="cx-page">
      <header className="cx-page-head">
        <div className="cx-page-head-copy">
          <p className="cx-eyebrow">Marketplace · {chain?.name ?? 'Testnet'}</p>
          <h1 className="cx-title">Open work, <em>ready to claim.</em></h1>
          <p className="cx-lead">
            Every session below is read live from the escrow. Claiming is one transaction; the budget stays locked until the requester settles it.
          </p>
        </div>
        <div className="cx-head-actions">
          <Link href="/app/new" className="cx-btn cx-btn-primary">
            <Plus size={15} /> New session
          </Link>
        </div>
      </header>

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

        <div className="cx-toolbar-tools">
          {feed && (
            <span className="cx-muted cx-nowrap" style={{ fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <SlidersHorizontal size={12} /> {counts.open} open · {counts.claimed} claimed
            </span>
          )}
          <label className="cx-search">
            <Search size={13} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search a session, address, or brief"
              aria-label="Search sessions"
            />
          </label>
          <select
            className="cx-select"
            aria-label="Testnet network"
            value={chainId}
            onChange={(event) => void selectNetwork(Number(event.target.value))}
          >
            {SUPPORTED_CHAINS.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        </div>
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
            <span>Read live · no sample rows</span>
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
            : <Link href="/app/new" className="cx-btn cx-btn-primary"><Plus size={14} /> New session</Link>}
        />
      ) : !feedLoading && !feed ? (
        <EmptyState
          title="Couldn’t read this network"
          description="The testnet RPC did not answer. Refresh once it responds, or switch to another supported testnet."
          action={<button type="button" className="cx-btn cx-btn-primary" onClick={() => window.location.reload()}>Reload</button>}
        />
      ) : null}
    </main>
  );
}
