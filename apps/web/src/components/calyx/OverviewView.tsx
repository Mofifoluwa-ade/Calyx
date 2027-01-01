'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  Briefcase,
  CircleDollarSign,
  Coins,
  ExternalLink,
  Lock,
  Plus,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { formatToken } from '@/lib/session';
import { ChainLogo } from '@/components/ChainLogo';
import type { OnChainSession } from '@/lib/session';
import { getTokenMeta } from '@/lib/contracts';
import { useCalyx } from './CalyxProvider';
import { WorkerAccount } from './PaymentTools';
import { EmptyState, SessionTicket, StatCard } from './CalyxBits';
import {
  STATUS_LABEL,
  STATUS_TONE,
  expiryLabel,
  faucetLabel,
  shortAddress,
  shortId,
} from './utils';

function walletStatus(session: OnChainSession): { status: 'open' | 'settled' | 'refunded' | 'expired'; label: string } {
  if (session.state === 2) return { status: 'settled', label: STATUS_LABEL.settled };
  if (session.state === 3) return { status: 'refunded', label: STATUS_LABEL.refunded };
  if (session.state === 1 && session.expiryTimestamp * 1000n <= BigInt(Date.now())) {
    return { status: 'expired', label: STATUS_LABEL.expired };
  }
  return { status: 'open', label: STATUS_LABEL.open };
}

function WalletSessionRow({
  session,
  chainId,
  decimals,
  symbol,
}: {
  session: OnChainSession;
  chainId: number;
  decimals: number;
  symbol: string;
}) {
  const state = walletStatus(session);
  const meta = getTokenMeta(chainId, session.token);
  return (
    <Link href={`/app/work/${session.sessionId}?chain=${chainId}`} className="cx-activity-row">
      <span className="cx-activity-icon" aria-hidden="true">
        {session.shieldWorker ? <ShieldCheck size={15} /> : <Lock size={15} />}
      </span>
      <span className="cx-activity-main">
        <span className="cx-activity-label">{session.shieldWorker && 'Shield worker · '}{shortId(session.sessionId)}</span>
        <span className="cx-activity-sub">
          <span className={`cx-pill ${STATUS_TONE[state.status]}`}>{state.label}</span>
          <span>{expiryLabel({ expiry: '', expiryTimestamp: session.expiryTimestamp.toString() })}</span>
        </span>
      </span>
      <span className="cx-activity-amount">
        {formatToken(session.maxDeposit, meta?.decimals ?? decimals, meta?.symbol ?? symbol)}
      </span>
    </Link>
  );
}

export function OverviewView() {
  const {
    address,
    data,
    feed,
    feedLoading,
    loading,
    chain,
    chainId,
    contracts,
    notes,
    connecting,
    connect,
    needsNetworkSwitch,
    switchNetwork,
    switching,
    requestFaucet,
    faucetLoading,
    refresh,
  } = useCalyx();

  const sessions = data?.sessions ?? [];
  const openSessions = sessions.filter((session) => session.state === 1);
  const matchingToken = (session: OnChainSession) => session.token.toLowerCase() === contracts?.token?.toLowerCase();
  const locked = openSessions.filter(matchingToken).reduce(
    (total, session) => total + (session.maxDeposit - session.claimedAmount),
    0n,
  );
  const released = sessions.filter(matchingToken).reduce((total, session) => total + session.claimedAmount, 0n);
  const summaryReady = Boolean(address && data && !data.error && !loading);
  const decimals = data?.decimals ?? contracts?.decimals ?? 6;
  const symbol = data?.tokenSymbol ?? contracts?.tokenSymbol ?? 'tUSD';
  const balance = summaryReady && data?.tokenBalance != null
    ? formatToken(data.tokenBalance, decimals, '')
    : null;
  const balanceCaption = !address
    ? 'Connect a wallet to read your balance'
    : balance != null
      ? `Live on-chain balance · ≈ $${balance} USD`
      : loading
        ? 'Reading live balance from the chain…'
        : 'Balance unavailable';
  const contractsReady = data?.contractsReady ?? Boolean(contracts?.escrow && contracts?.token);
  const openWork = (feed?.sessions ?? []).filter((session) => session.state === 'open');
  const explorer = chain?.blockExplorers?.default.url;

  return (
    <main className="cx-page">
      <section className="cx-hero cx-accounts">
        {chainId !== 97 ? <WorkerAccount home /> : <div className="cx-hero-copy">
          <span className="cx-hero-kicker">
            <ShieldCheck size={12} />
            <span className="cx-chain-inline">BSC Testnet · Nym Private Agent Mode</span>
          </span>
          <h1 className="cx-hero-title">
            {address ? <>Your work, <em>accounted for.</em></> : <>Escrow for agent work, <em>without the guesswork.</em></>}
          </h1>
          <p className="cx-hero-lead">
            Nym protects agent traffic. Browser escrow, wallet addresses and payment amounts are public on BSC Testnet.
          </p>
          <div className="cx-hero-actions">
            <Link href="/app/new" className="cx-btn cx-btn-primary">
              <Plus size={15} /> New session
            </Link>
            <Link href="/app/work" className="cx-btn cx-btn-ghost">
              <Briefcase size={15} /> Browse open work
            </Link>
            {!address && (
              <button type="button" className="cx-btn cx-btn-ghost" onClick={() => void connect()} disabled={connecting}>
                <Wallet size={15} /> {connecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            )}
          </div>
        </div>}

        <div className="cx-balance-ticket">
          <div className="cx-balance-top">
            <span>Public wallet</span>
            <span>{symbol}</span>
          </div>
          <div className="cx-balance-amount">
            {balance ?? (address && loading ? '…' : '—')}
            <span className="cx-balance-symbol">{symbol}</span>
          </div>
          <span className="cx-balance-caption">{balanceCaption}</span>
          {chainId !== 97 && <div className="cx-hero-actions">
            {!address ? <button className="cx-btn cx-btn-primary" onClick={() => void connect()} disabled={connecting}>
              <Wallet size={15} /> {connecting ? 'Connecting…' : 'Connect wallet'}
            </button> : <Link className="cx-btn cx-btn-primary" href="/app/wallet">Manage funds</Link>}
            <Link className="cx-btn cx-btn-ghost" href="/app/new"><Plus size={14} /> New session</Link>
          </div>}
          <div className="cx-balance-meta">
            <span><Lock size={11} /> {summaryReady ? `${openSessions.length} open` : '— open'}</span>
            <span className="cx-chain-inline"><ChainLogo chainId={chainId} size={12} /> {chain?.name ?? 'Testnet'}</span>
          </div>
        </div>
      </section>

      {data?.error && contractsReady && (
        <div className="cx-alert" role="alert">
          <p>{data.error}</p>
          <button type="button" onClick={() => void refresh()}>Try again</button>
        </div>
      )}

      {needsNetworkSwitch && (
        <div className="cx-note" style={{ marginBottom: 16 }}>
          <span className="cx-note-mark">!</span>
          <span>
            <strong>Wallet and app are on different networks.</strong>{' '}
            Readings come from {chain?.name}.{' '}
            <button type="button" className="cx-btn cx-btn-quiet cx-btn-sm" onClick={() => void switchNetwork()} disabled={switching}>
              {switching ? 'Switching…' : `Add or switch to ${chain?.name ?? 'this testnet'}`}
            </button>
          </span>
        </div>
      )}

      <section className="cx-stats" aria-label="Account summary">
        <StatCard
          label="Sessions"
          value={summaryReady ? sessions.length : '—'}
          sub={address ? 'On this wallet' : 'Connect to read'}
          icon={<Briefcase size={13} />}
        />
        <StatCard
          label="Still locked"
          value={summaryReady ? formatToken(locked, decimals, '') : '—'}
          unit={summaryReady ? symbol : undefined}
          sub="Waiting on the result"
          icon={<Lock size={13} />}
        />
        <StatCard
          label="Released"
          value={summaryReady ? formatToken(released, decimals, '') : '—'}
          unit={summaryReady ? symbol : undefined}
          sub="Settled to workers"
          icon={<Coins size={13} />}
        />
        <StatCard
          label="Open work"
          value={feedLoading ? '…' : !feed || feed.error ? '—' : openWork.length}
          sub={feed?.truncated ? 'Latest 40 sessions' : `Claimable on ${chain?.name ?? 'this testnet'}`}
          icon={<CircleDollarSign size={13} />}
        />
      </section>

      <section className="cx-grid-2 cx-layout-main">
        <div className="cx-card cx-panel">
          <div className="cx-panel-head">
            <div>
              <p className="cx-eyebrow">Sessions</p>
              <h2>Public escrow activity</h2>
              <p>Budgets you opened, and work you claimed.</p>
            </div>
            <Link href="/app/wallet" className="cx-btn cx-btn-ghost cx-btn-sm">
              Wallet <ArrowUpRight size={12} />
            </Link>
          </div>

          {!address ? (
            <EmptyState
              icon={<Wallet size={19} />}
              title="Connect to see your sessions"
              description="Sessions you open, and sessions you work, appear here with the budget that is still held."
              action={<button type="button" className="cx-btn cx-btn-primary" onClick={() => void connect()} disabled={connecting}>{connecting ? 'Connecting…' : 'Connect wallet'}</button>}
            />
          ) : loading && sessions.length === 0 ? (
            <div className="cx-skeleton" aria-label="Loading sessions"><i /><i /><i /></div>
          ) : sessions.length === 0 ? (
            <EmptyState
              title="No sessions on this wallet"
              description={`Nothing has been opened or claimed by this wallet on ${chain?.name}. Start with a new escrow session.`}
              action={<Link href="/app/new" className="cx-btn cx-btn-primary"><Plus size={14} /> New session</Link>}
            />
          ) : (
            <div className="cx-activity">
              {sessions.slice(0, 6).map((session) => (
                <WalletSessionRow
                  key={session.sessionId}
                  session={session}
                  chainId={chainId}
                  decimals={decimals}
                  symbol={symbol}
                />
              ))}
            </div>
          )}
        </div>

        <div className="cx-stack-16">
          <div className="cx-card cx-panel">
            <p className="cx-eyebrow">Network</p>
            <h2 className="cx-chain-title"><ChainLogo chainId={chainId} size={20} /> {chain?.name ?? 'Unsupported'}</h2>
            <p style={{ margin: '0 0 14px', color: 'var(--cx-muted)', fontSize: 11 }}>
              Chain {chain?.id ?? '—'} · {contractsReady ? 'escrow configured' : 'no escrow address in this build'}
            </p>

            <div className="cx-stack">
              <div className="cx-kv">
                <span className="cx-kv-label">Escrow</span>
                <span className="cx-kv-value cx-mono">
                  {contracts?.escrow ? shortAddress(contracts.escrow) : 'Not configured'}
                </span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Test token</span>
                <span className="cx-kv-value cx-mono">
                  {contracts?.token ? `${shortAddress(contracts.token)} · ${symbol}` : 'Not configured'}
                </span>
              </div>
            </div>

            <div className="cx-divider" />

            <div className="cx-stack">
              {contractsReady && address && (
                <button type="button" className="cx-btn cx-btn-ghost cx-btn-block" onClick={() => void requestFaucet()} disabled={faucetLoading}>
                  <Coins size={14} /> {faucetLoading ? 'Requesting…' : faucetLabel(chainId, symbol)}
                </button>
              )}
              {explorer && (
                <a className="cx-btn cx-btn-ghost cx-btn-block" href={explorer} target="_blank" rel="noreferrer">
                  Open explorer <ExternalLink size={13} />
                </a>
              )}
              {!contractsReady && (
                <p className="cx-action-note" style={{ margin: 0 }}>
                  The wallet connection is real. Sessions appear once the escrow address is set for this testnet.
                </p>
              )}
            </div>
          </div>

          <div className="cx-note">
            <span className="cx-note-mark">i</span>
            <span>
              <strong>Briefs stay local.</strong> The escrow stores a task hash, not the written title or description. Calyx keeps your draft in this browser so you can recognise the session.
            </span>
          </div>
        </div>
      </section>

      <section className="cx-panel" style={{ padding: '24px 0 0', marginTop: 22 }}>
        <div className="cx-panel-head" style={{ padding: '0 24px' }}>
          <div>
            <p className="cx-eyebrow">Marketplace</p>
            <h2 className="cx-chain-title"><ChainLogo chainId={chainId} size={20} /> Open on {chain?.name ?? 'this testnet'}</h2>
            <p>Unassigned sessions with a budget already reserved.</p>
          </div>
          <Link href="/app/work" className="cx-btn cx-btn-ghost cx-btn-sm">
            View all <ArrowUpRight size={12} />
          </Link>
        </div>

        {feedLoading && openWork.length === 0 ? (
          <div className="cx-skeleton" style={{ padding: '0 24px 24px' }} aria-label="Loading open work"><i /><i /></div>
        ) : !feed || feed.error ? (
          <EmptyState title="Work board unavailable" description="Check your network and refresh to read open sessions." />
        ) : openWork.length === 0 ? (
          <div style={{ padding: '0 24px 24px' }}>
            <EmptyState
              title={`No open sessions on ${chain?.name ?? 'this testnet'}`}
              description={feed?.configured === false
                ? 'No escrow address is configured for this network yet.'
                : 'Nothing is waiting for a worker right now. Open a session and reserve the first budget.'}
              action={<Link href="/app/new" className="cx-btn cx-btn-primary"><Plus size={14} /> New session</Link>}
            />
          </div>
        ) : (
          <div className="cx-ticket-list" style={{ padding: '0 24px 8px' }}>
            {openWork.slice(0, 4).map((session, index) => {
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
        )}
      </section>
    </main>
  );
}
