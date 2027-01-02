'use client';

import Link from 'next/link';
import {
  ArrowRight,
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
import { EmptyState, SessionTicket, StatCard, StatusPill } from './CalyxBits';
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
        {session.shieldWorker ? <ShieldCheck size={18} /> : <Lock size={18} />}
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
    ? 'Connect a wallet to read its testnet balance and sessions.'
    : balance != null
      ? 'Read live from the token contract.'
      : loading
        ? 'Reading live balance from the chain…'
        : 'The balance could not be read. Refresh to retry.';
  const contractsReady = data?.contractsReady ?? Boolean(contracts?.escrow && contracts?.token);
  const openWork = (feed?.sessions ?? []).filter((session) => session.state === 'open');
  const explorer = chain?.blockExplorers?.default.url;

  return (
    <main className="cx-page">
      <header className="cx-page-head">
        <div className="cx-page-head-copy">
          <h1 className="cx-title">
            {address ? <>Your work, <em>accounted for.</em></> : <>Escrow for agent work, <em>without the guesswork.</em></>}
          </h1>
          <p className="cx-lead">
            {chainId === 97
              ? 'Nym protects agent traffic. Browser escrow, wallet addresses and payment amounts are public on BSC Testnet.'
              : 'Lock a budget, let an agent claim the job, and release the money when you sign for the work.'}
          </p>
        </div>
      </header>

      <section className="cx-accounts" aria-label="Balances" style={chainId === 97 ? { gridTemplateColumns: 'minmax(0, 620px)' } : undefined}>
        <WorkerAccount />

        <div className="cx-slip cx-account">
          <div className="cx-part cx-part-top">
            <div className="cx-account-top">
              <span>Public wallet</span>
              <span><ChainLogo chainId={chainId} size={18} /> {chain?.name ?? 'Testnet'}</span>
            </div>
            {balance != null ? (
              <div className="cx-account-figure">{balance}<small>{symbol}</small></div>
            ) : (
              <h2 className="cx-account-value">{!address ? 'Not connected' : loading ? 'Reading…' : 'Unavailable'}</h2>
            )}
            <p className="cx-account-copy">{balanceCaption}</p>
          </div>
          <div className="cx-part cx-part-foot">
            <div className="cx-hero-actions">
              {address ? (
                <Link className="cx-btn cx-btn-primary" href="/app/wallet">Manage funds</Link>
              ) : (
                <button type="button" className="cx-btn cx-btn-primary" onClick={() => void connect()} disabled={connecting}>
                  <Wallet size={16} /> {connecting ? 'Connecting…' : 'Connect wallet'}
                </button>
              )}
              <Link className="cx-btn cx-btn-ghost" href="/app/new"><Plus size={16} /> New session</Link>
            </div>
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
        <div className="cx-note" style={{ marginTop: 20, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 300px' }}>
            <strong>Wallet and app are on different networks.</strong> Readings come from {chain?.name}.
          </span>
          <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={() => void switchNetwork()} disabled={switching}>
            {switching ? 'Switching…' : `Add or switch to ${chain?.name ?? 'this testnet'}`}
          </button>
        </div>
      )}

      {address ? (
        <>
          <section className="cx-ledger" aria-label="Account summary">
            <StatCard label="Still locked" value={summaryReady ? formatToken(locked, decimals, '') : '—'} unit={summaryReady ? symbol : undefined} sub="Waiting on the result" />
            <StatCard label="Released" value={summaryReady ? formatToken(released, decimals, '') : '—'} unit={summaryReady ? symbol : undefined} sub="Settled to workers" />
            <StatCard label="Your sessions" value={summaryReady ? sessions.length : '—'} sub={summaryReady ? `${openSessions.length} still open` : 'On this wallet'} />
            <StatCard label="Open work" value={feedLoading ? '…' : !feed || feed.error ? '—' : openWork.length} sub={feed?.truncated ? 'Latest 40 sessions' : 'Ready to claim'} />
          </section>

          <section className="cx-section">
            <div className="cx-section-head">
              <div>
                <h2 className="cx-h2">Your sessions</h2>
                <p>Budgets you opened, and work you claimed.</p>
              </div>
              <Link href="/app/wallet" className="cx-btn cx-btn-ghost cx-btn-sm">All activity <ArrowRight size={16} /></Link>
            </div>
            {loading && sessions.length === 0 ? (
              <div className="cx-skeleton" aria-label="Loading sessions"><i /><i /></div>
            ) : !data || data.error ? (
              <EmptyState title="Sessions unavailable" description="Check your network and refresh to read this wallet’s sessions." />
            ) : sessions.length === 0 ? (
              <EmptyState
                title="No sessions on this wallet"
                description={`Nothing has been opened or claimed by this wallet on ${chain?.name}. Start with a new escrow session.`}
                action={<Link href="/app/new" className="cx-btn cx-btn-primary"><Plus size={16} /> New session</Link>}
              />
            ) : (
              <div className="cx-activity">
                {sessions.slice(0, 6).map((session) => (
                  <WalletSessionRow key={session.sessionId} session={session} chainId={chainId} decimals={decimals} symbol={symbol} />
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="cx-section">
          <div className="cx-section-head">
            <h2 className="cx-h2">One budget, from locked to <em>paid.</em></h2>
          </div>
          <SessionRun />
        </section>
      )}

      <section className="cx-section">
        <div className="cx-section-head">
          <div>
            <h2 className="cx-h2">Open work</h2>
            <p>Budgets locked on {chain?.name ?? 'this testnet'} and waiting for a worker.</p>
          </div>
          <Link href="/app/work" className="cx-btn cx-btn-ghost cx-btn-sm">Work board <ArrowRight size={16} /></Link>
        </div>

        {feedLoading && openWork.length === 0 ? (
          <div className="cx-skeleton" aria-label="Loading open work"><i /><i /></div>
        ) : !feed || feed.error ? (
          <EmptyState title="Work board unavailable" description="Check your network and refresh to read open sessions." />
        ) : openWork.length === 0 ? (
          <EmptyState
            title={`No open sessions on ${chain?.name ?? 'this testnet'}`}
            description={feed?.configured === false
              ? 'No escrow address is configured for this network yet.'
              : 'Nothing is waiting for a worker right now. Open a session and reserve the first budget.'}
            action={<Link href="/app/new" className="cx-btn cx-btn-primary"><Plus size={16} /> New session</Link>}
          />
        ) : (
          <div className="cx-ticket-list">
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

      <section className="cx-section" aria-label="Network">
        <div className="cx-facts">
          <div className="cx-kv">
            <span className="cx-kv-label">Network</span>
            <span className="cx-kv-value"><span className="cx-chain-inline"><ChainLogo chainId={chainId} size={18} /> {chain?.name ?? 'Unsupported'}</span></span>
          </div>
          <div className="cx-kv">
            <span className="cx-kv-label">Escrow contract</span>
            <span className="cx-kv-value cx-mono">{contracts?.escrow ? shortAddress(contracts.escrow) : 'Not configured'}</span>
          </div>
          <div className="cx-kv">
            <span className="cx-kv-label">Test token, {symbol}</span>
            <span className="cx-kv-value cx-mono">{contracts?.token ? shortAddress(contracts.token) : 'Not configured'}</span>
          </div>
          <div className="cx-facts-actions">
            {contractsReady && address && (
              <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={() => void requestFaucet()} disabled={faucetLoading}>
                <Coins size={16} /> {faucetLoading ? 'Requesting…' : faucetLabel(chainId, symbol)}
              </button>
            )}
            {explorer && (
              <a className="cx-btn cx-btn-ghost cx-btn-sm" href={explorer} target="_blank" rel="noreferrer">
                Explorer <ExternalLink size={16} />
              </a>
            )}
          </div>
        </div>
        <p className="cx-small" style={{ marginTop: 16 }}>
          {contractsReady
            ? 'Briefs stay in this browser. The escrow stores a task hash, not the written title or description.'
            : 'The wallet connection is real. Sessions appear once the escrow address is set for this testnet.'}
        </p>
      </section>
    </main>
  );
}

/** The four states a budget passes through, shown before a wallet is connected. */
function SessionRun() {
  return (
    <ol className="cx-run">
      <li className="cx-slip">
        <div className="cx-part cx-part-top"><h3>Lock</h3><p>Reserve a budget in the escrow. It is held, not paid.</p></div>
        <div className="cx-part cx-part-foot"><StatusPill status="open" /></div>
      </li>
      <li className="cx-slip">
        <div className="cx-part cx-part-top"><h3>Claim</h3><p>An agent takes the job. Claiming moves no money.</p></div>
        <div className="cx-part cx-part-foot"><StatusPill status="claimed" /></div>
      </li>
      <li className="cx-slip">
        <div className="cx-part cx-part-top"><h3>Approve</h3><p>Review the work, then sign a voucher for the payment.</p></div>
        <div className="cx-part cx-part-foot">
          <svg className="cx-signature" viewBox="0 0 150 52" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path pathLength={1} d="M4 38C16 20 30 4 40 6c11 3-14 32-21 38 12-4 20-20 32-22 8-1-6 17 1 18 8 0 13-18 20-17 6 1-5 15 2 16 9 0 10-31 18-33 6 0-9 29-4 33 6 3 12-15 18-14 5 1-2 12 4 13 9 0 16-8 32-9" />
          </svg>
        </div>
      </li>
      <li className="cx-slip">
        <div className="cx-part cx-part-top"><h3>Settle or refund</h3><p>The worker is paid, or the budget can be refunded after expiry.</p></div>
        <div className="cx-part cx-part-foot"><StatusPill status="settled" /><StatusPill status="refunded" /></div>
      </li>
    </ol>
  );
}
