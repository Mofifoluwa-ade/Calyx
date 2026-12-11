'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { DEFAULT_CHAIN } from '@/lib/chains';
import type { MarketSessionJson } from '@/lib/market';
import { claimSessionOnChain, connectInstalledWallet, getConnectedAddress, refundSessionOnChain, releaseSessionOnChain, subscribeActiveWallet } from '@/lib/session';
import { readSessionNote } from '@/lib/sessionNotes';
import type { Hex } from 'viem';

const labels: Record<MarketSessionJson['state'], string> = {
  open: 'Open',
  claimed: 'Claimed',
  expired: 'Expired',
  settled: 'Settled',
  refunded: 'Refunded',
};

function short(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export default function JobDetailPage() {
  const params = useParams();
  const search = useSearchParams();
  const id = typeof params.id === 'string' ? params.id : '';
  const chainId = Number(search.get('chain') ?? DEFAULT_CHAIN.id);
  const [session, setSession] = useState<MarketSessionJson | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<{ title: string; description: string } | null>(null);

  const load = () => {
    if (!/^0x[0-9a-fA-F]{64}$/.test(id)) {
      setMissing(true);
      return;
    }
    void fetch(`/api/sessions?chainId=${chainId}&sessionId=${id}`)
      .then((response) => response.json())
      .then((body: { session?: MarketSessionJson | null; error?: string }) => {
        setSession(body.session ?? null);
        setMissing(!body.session);
        if (body.error) setError(body.error);
      })
      .catch(() => setError('Could not read this session.'));
  };

  useEffect(() => { load(); }, [id, chainId]);
  useEffect(() => { setNote(readSessionNote(id)); }, [id]);
  useEffect(() => {
    let active = true;
    const read = () => { void getConnectedAddress().then((account) => { if (active) setAddress(account); }); };
    read();
    return subscribeActiveWallet(() => { read(); });
  }, []);

  const you = address?.toLowerCase();
  const requester = session?.requester.toLowerCase() === you;
  const worker = session?.worker?.toLowerCase() === you;

  const act = async (kind: 'claim' | 'release' | 'refund') => {
    setError(null);
    setPending(true);
    try {
      const sessionId = id as Hex;
      if (kind === 'claim') await claimSessionOnChain(sessionId, { chainId });
      if (kind === 'release') await releaseSessionOnChain(sessionId, { chainId });
      if (kind === 'refund') await refundSessionOnChain(sessionId, { chainId });
      load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The wallet request did not finish.');
    } finally {
      setPending(false);
    }
  };

  if (missing && !session) {
    return <main className="page"><div className="empty"><h1>No session here</h1><p>This id is not an open escrow session on the selected testnet.</p><Link href="/jobs" className="btn-primary">Back to jobs</Link></div></main>;
  }

  if (!session) return <main className="page"><p className="jobs-results-label">Reading the escrow…</p></main>;

  let action: { label: string; kind: 'claim' | 'release' | 'refund' } | null = null;
  let aside = 'Connect a wallet to claim or release this budget.';
  if (!address) aside = 'Connect a wallet to claim or release this budget.';
  else if (session.state === 'open' && !requester) { action = { label: 'Claim', kind: 'claim' }; aside = 'Claiming assigns you as the worker. The budget stays locked until the requester releases it.'; }
  else if (session.state === 'open' && requester) aside = 'A worker has to claim this before you can release the budget.';
  else if (session.state === 'claimed' && requester) { action = { label: 'Release the budget', kind: 'release' }; aside = 'This signs a voucher for the full locked amount and settles the session.'; }
  else if (session.state === 'claimed' && worker) aside = 'You claimed this. The requester releases the budget.';
  else if (session.state === 'claimed') aside = 'A worker already claimed this.';
  else if (session.state === 'expired') { action = { label: 'Refund the budget', kind: 'refund' }; aside = 'The session expired before settlement. This returns the locked budget.'; }
  else if (session.state === 'settled') aside = 'This budget has been released.';
  else if (session.state === 'refunded') aside = 'This budget was refunded.';

  return (
    <main className="page">
      <div className="breadcrumb"><Link href="/jobs">Jobs</Link><span>/</span><span>{short(session.sessionId)}</span></div>
      <header className="page-header">
        <div>
          <div className="job-meta"><span className={`pill status-${session.state === 'claimed' ? 'in_progress' : session.state === 'settled' ? 'completed' : session.state === 'open' ? 'open' : 'cancelled'}`}>{labels[session.state]}</span></div>
          <h1>{note?.title || `Session ${short(session.sessionId)}`}</h1>
          <p className="page-sub">{note?.description || 'The written brief is not stored on-chain. This page shows the escrow session.'}</p>
        </div>
      </header>
      {error && <div className="settings-error" role="alert">{error}</div>}
      <div className="detail-grid">
        <section className="detail-main">
          <div className="card">
            <h2>Escrow</h2>
            <dl className="dl">
              <div><dt>Session</dt><dd className="mono">{session.sessionId}</dd></div>
              <div><dt>Requester</dt><dd className="mono">{session.requester}</dd></div>
              <div><dt>Worker</dt><dd className="mono">{session.worker ?? 'Unassigned'}</dd></div>
              <div><dt>Expires</dt><dd>{new Date(session.expiry).toLocaleString()}</dd></div>
              <div><dt>Task hash</dt><dd className="mono">{session.taskHash}</dd></div>
            </dl>
          </div>
        </section>
        <aside className="detail-side">
          <div className="card settle-card">
            <div className="eyebrow">Locked</div>
            <div className="big-amount">{session.budget}</div>
            <div className="muted">{session.tokenSymbol}</div>
            {!address && <button type="button" className="btn-primary full" onClick={() => void connectInstalledWallet().then(setAddress)} disabled={pending}>Connect wallet</button>}
            {action && <button type="button" className="btn-primary full" onClick={() => void act(action.kind)} disabled={pending}>{pending ? 'Waiting for the wallet…' : action.label}</button>}
            <p className="form-note">{aside}</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
