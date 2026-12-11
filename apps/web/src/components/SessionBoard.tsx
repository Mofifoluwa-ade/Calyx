'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS } from '@/lib/chains';
import type { MarketFeed, MarketSessionJson, MarketStatus } from '@/lib/market';
import { readSessionNotes } from '@/lib/sessionNotes';

const labels: Record<MarketStatus, string> = {
  open: 'Open',
  claimed: 'Claimed',
  expired: 'Expired',
  settled: 'Settled',
  refunded: 'Refunded',
};

function short(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

function SessionCard({ session, title }: { session: MarketSessionJson; title?: string }) {
  return (
    <Link href={session.url} className="job-card">
      <div className="job-card-main">
        <div className="job-meta">
          <span className={`pill status-${session.state === 'claimed' ? 'in_progress' : session.state === 'settled' ? 'completed' : session.state === 'open' ? 'open' : 'cancelled'}`}>{labels[session.state]}</span>
          <span className="tag">{session.tokenSymbol}</span>
        </div>
        <h3>{title || `Session ${short(session.sessionId)}`}</h3>
        <p className="job-desc">{title ? `Session ${short(session.sessionId)}` : 'Locked on the escrow. The chain keeps a task hash, not the written brief.'}</p>
        <div className="job-foot">
          <span className="muted">Requester {short(session.requester)}</span>
          {session.worker && <span className="muted"> · Worker {short(session.worker)}</span>}
        </div>
      </div>
      <div className="job-card-side">
        <div className="budget">{session.budget}</div>
        <div className="budget-label">{session.tokenSymbol} locked</div>
        {session.releasedRaw !== '0' && <div className="paid">{session.released} released</div>}
      </div>
    </Link>
  );
}

export function SessionBoard({
  heading,
  sub,
  onlyOpen = false,
}: {
  heading: string;
  sub: string;
  onlyOpen?: boolean;
}) {
  const [chainId, setChainId] = useState(DEFAULT_CHAIN.id);
  const [feed, setFeed] = useState<MarketFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | MarketStatus>('all');
  const [query, setQuery] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    const map: Record<string, string> = {};
    for (const note of readSessionNotes()) map[note.sessionId.toLowerCase()] = note.title;
    setNotes(map);
  }, [chainId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetch(`/api/sessions?chainId=${chainId}`)
      .then((response) => response.json())
      .then((next: MarketFeed) => { if (active) setFeed(next); })
      .catch(() => { if (active) setFeed(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [chainId]);

  const sessions = useMemo(() => {
    const rows = feed?.sessions ?? [];
    const needle = query.trim().toLowerCase();
    return rows.filter((session) => {
      if (onlyOpen && session.state !== 'open' && session.state !== 'claimed') return false;
      if (!onlyOpen && filter !== 'all' && session.state !== filter) return false;
      if (!needle) return true;
      const title = notes[session.sessionId.toLowerCase()] ?? '';
      return [session.sessionId, session.requester, session.worker ?? '', title].some((value) => value.toLowerCase().includes(needle));
    });
  }, [feed, filter, notes, onlyOpen, query]);

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">{feed?.chainName ?? 'Testnet'}</div>
          <h1>{heading}</h1>
          <p className="page-sub">{sub}</p>
        </div>
        <Link href="/jobs/new" className="btn-primary">Post a job</Link>
      </header>

      <section className="jobs-tools" aria-label="Find sessions">
        <label className="field">
          <span className="sr-only">Testnet</span>
          <select value={chainId} onChange={(event) => setChainId(Number(event.target.value))}>
            {SUPPORTED_CHAINS.map((chain) => <option key={chain.id} value={chain.id}>{chain.name}</option>)}
          </select>
        </label>
        {!onlyOpen && (
          <div className="jobs-filters" role="group" aria-label="Filter by status">
            {(['all', 'open', 'claimed', 'settled', 'refunded', 'expired'] as const).map((item) => (
              <button key={item} type="button" className={filter === item ? 'active' : ''} aria-pressed={filter === item} onClick={() => setFilter(item)}>
                {item === 'all' ? 'All' : labels[item]}
              </button>
            ))}
          </div>
        )}
        <label className="jobs-search">
          <span aria-hidden="true">⌕</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a session or address" aria-label="Search sessions" />
        </label>
      </section>

      {loading && <p className="jobs-results-label">Reading the escrow…</p>}
      {!loading && feed && !feed.configured && <div className="empty"><p>No escrow address is set for {feed.chainName}. Sessions show up here after that address is configured.</p></div>}
      {!loading && feed?.error && <div className="settings-error" role="alert">{feed.error}</div>}
      {!loading && feed?.configured && !feed.error && <p className="jobs-results-label">{sessions.length} {sessions.length === 1 ? 'session' : 'sessions'}{feed.truncated ? ' · latest 40' : ''}</p>}
      <div className="job-list">
        {sessions.map((session) => <SessionCard key={session.sessionId} session={session} title={notes[session.sessionId.toLowerCase()]} />)}
      </div>
      {!loading && feed?.configured && !feed.error && sessions.length === 0 && (
        <div className="empty">
          <p>{onlyOpen ? `No open sessions on ${feed.chainName}.` : 'Nothing matches.'}</p>
          <Link href="/jobs/new" className="btn-primary">Post a job</Link>
        </div>
      )}
    </main>
  );
}
