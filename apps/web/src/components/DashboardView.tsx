'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  connectWallet,
  loadDashboardData,
  formatToken,
  sessionStateLabel,
  type DashboardData,
  type OnChainSession,
} from '@/lib/session';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';

function shortAddr(a: string) {
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

function shortId(id: string) {
  return `${id.slice(0, 10)}…${id.slice(-6)}`;
}

function SessionRow({ s, decimals, symbol }: { s: OnChainSession; decimals: number; symbol: string }) {
  const open = s.state === 1;
  const settled = s.state === 2;
  return (
    <article className={`dash-session ${open ? 'is-open' : ''} ${settled ? 'is-settled' : ''}`}>
      <div className="dash-session-main">
        <div className="dash-session-meta">
          <span className={`dash-pill state-${s.state}`}>{sessionStateLabel(s.state)}</span>
          <span className="dash-mono">{shortId(s.sessionId)}</span>
        </div>
        <div className="dash-session-parties">
          <span>Requester {shortAddr(s.requester)}</span>
          {s.worker !== '0x0000000000000000000000000000000000000000' && (
            <span>· Worker {shortAddr(s.worker)}</span>
          )}
        </div>
      </div>
      <div className="dash-session-side">
        <strong>{formatToken(s.maxDeposit, decimals)}</strong>
        <span>Budget · {symbol}</span>
        {s.claimedAmount > 0n && (
          <em>{formatToken(s.claimedAmount, decimals)} claimed</em>
        )}
      </div>
    </article>
  );
}

export function DashboardView() {
  const [chainId, setChainId] = useState(DEFAULT_CHAIN.id);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);

  const refresh = useCallback(async (addr?: string | null) => {
    setLoading(true);
    try {
      const next = await loadDashboardData({
        chainId,
        address: (addr as `0x${string}`) ?? undefined,
      });
      setData(next);
    } finally {
      setLoading(false);
    }
  }, [chainId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onConnect = async () => {
    setConnecting(true);
    try {
      const a = await connectWallet();
      await refresh(a);
    } catch (e: any) {
      setData((prev) =>
        prev
          ? { ...prev, error: e?.message ?? 'Connect failed' }
          : null
      );
    } finally {
      setConnecting(false);
    }
  };

  const chain = getChain(chainId);
  const openSessions = data?.sessions.filter((s) => s.state === 1) ?? [];
  const settledSessions = data?.sessions.filter((s) => s.state === 2) ?? [];
  const locked = openSessions.reduce((acc, s) => acc + s.maxDeposit, 0n);
  const claimed = data?.sessions.reduce((acc, s) => acc + s.claimedAmount, 0n) ?? 0n;

  return (
    <main className="dash">
      <header className="dash-head">
        <div>
          <div className="eyebrow">Dashboard</div>
          <h1>Overview</h1>
          <p className="dash-sub">
            Live from {chain?.name ?? 'testnet'}. No sample jobs — only sessions on this network.
          </p>
        </div>
        <div className="dash-head-actions">
          <select
            className="dash-chain"
            value={chainId}
            onChange={(e) => setChainId(Number(e.target.value))}
          >
            {SUPPORTED_CHAINS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <Link href="/jobs/new" className="btn-primary">
            Post a job
          </Link>
        </div>
      </header>

      {/* Wallet strip */}
      <section className="dash-wallet">
        <div className="dash-wallet-left">
          {data?.address ? (
            <>
              <span className="dash-dot" />
              <span className="dash-mono">{shortAddr(data.address)}</span>
              <span className="dash-muted">on {data.chainName}</span>
            </>
          ) : (
            <>
              <span className="dash-muted">Wallet disconnected</span>
              <button type="button" className="btn-ghost" onClick={onConnect} disabled={connecting}>
                {connecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            </>
          )}
        </div>
        <button type="button" className="dash-refresh" onClick={() => refresh(data?.address)} disabled={loading}>
          {loading ? 'Reading…' : 'Refresh'}
        </button>
      </section>

      {data?.error && (
        <div className="dash-banner warn">
          {data.error}
        </div>
      )}

      {/* Stats — real numbers only */}
      <div className="dash-stats">
        <article className="dash-stat">
          <span className="dash-stat-label">Token balance</span>
          <strong className="dash-stat-value">
            {data?.tokenBalance != null
              ? formatToken(data.tokenBalance, data.decimals, data.tokenSymbol)
              : '—'}
          </strong>
          <span className="dash-stat-sub">
            {data?.contractsReady ? 'Wallet balance' : 'Contracts not set'}
          </span>
        </article>
        <article className="dash-stat">
          <span className="dash-stat-label">Open sessions</span>
          <strong className="dash-stat-value">{openSessions.length}</strong>
          <span className="dash-stat-sub">Budget still locked</span>
        </article>
        <article className="dash-stat">
          <span className="dash-stat-label">Locked</span>
          <strong className="dash-stat-value">
            {data ? formatToken(locked, data.decimals, data.tokenSymbol) : '—'}
          </strong>
          <span className="dash-stat-sub">Across open sessions</span>
        </article>
        <article className="dash-stat">
          <span className="dash-stat-label">Claimed</span>
          <strong className="dash-stat-value">
            {data ? formatToken(claimed, data.decimals, data.tokenSymbol) : '—'}
          </strong>
          <span className="dash-stat-sub">Released to workers</span>
        </article>
      </div>

      {/* Active */}
      <section className="dash-section">
        <div className="dash-section-head">
          <h2>Active sessions</h2>
          <Link href="/jobs" className="small-link">
            All jobs →
          </Link>
        </div>

        {!data?.address && (
          <div className="dash-empty">
            <p>Connect a wallet to see sessions you opened or claimed on this testnet.</p>
            <button type="button" className="btn-primary" onClick={onConnect}>
              Connect wallet
            </button>
          </div>
        )}

        {data?.address && !data.contractsReady && (
          <div className="dash-empty">
            <p>
              CalyxEscrow is not deployed on {data.chainName} yet. Deploy, set addresses in{' '}
              <code>lib/contracts.ts</code>, then refresh.
            </p>
          </div>
        )}

        {data?.address && data.contractsReady && openSessions.length === 0 && (
          <div className="dash-empty">
            <p>No open sessions for this address on {data.chainName}.</p>
            <Link href="/jobs/new" className="btn-primary">
              Post a job & lock budget
            </Link>
          </div>
        )}

        {openSessions.length > 0 && (
          <div className="dash-session-list">
            {openSessions.map((s) => (
              <SessionRow
                key={s.sessionId}
                s={s}
                decimals={data!.decimals}
                symbol={data!.tokenSymbol}
              />
            ))}
          </div>
        )}
      </section>

      {/* Settled */}
      <section className="dash-section">
        <div className="dash-section-head">
          <h2>Settled</h2>
        </div>
        {settledSessions.length === 0 ? (
          <div className="dash-empty quiet">
            <p>Settled sessions will show here after verify & release.</p>
          </div>
        ) : (
          <div className="dash-session-list">
            {settledSessions.map((s) => (
              <SessionRow
                key={s.sessionId}
                s={s}
                decimals={data!.decimals}
                symbol={data!.tokenSymbol}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
