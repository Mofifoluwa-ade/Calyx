'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Address } from 'viem';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  ExternalLink,
  Lock,
  LogOut,
  RefreshCw,
  Send,
  Wallet,
} from 'lucide-react';
import { formatToken, readClaimable, withdrawClaimableOnChain } from '@/lib/session';
import { ChainLogo } from '@/components/ChainLogo';
import type { OnChainSession } from '@/lib/session';
import { getTokenMeta } from '@/lib/contracts';
import { useCalyx } from './CalyxProvider';
import { EmptyState, StatCard } from './CalyxBits';
import { PaymentTools, WorkerAccount } from './PaymentTools';
import { STATUS_LABEL, STATUS_TONE, expiryLabel, faucetLabel, shortAddress, shortId } from './utils';

function stateFor(session: OnChainSession) {
  if (session.state === 2) return { status: 'settled' as const, label: STATUS_LABEL.settled };
  if (session.state === 3) return { status: 'refunded' as const, label: STATUS_LABEL.refunded };
  if (session.state === 1 && session.expiryTimestamp * 1000n <= BigInt(Date.now())) {
    return { status: 'expired' as const, label: STATUS_LABEL.expired };
  }
  return { status: 'open' as const, label: STATUS_LABEL.open };
}

export function WalletView() {
  const {
    address,
    data,
    loading,
    chain,
    chainId,
    contracts,
    connect,
    connecting,
    requestFaucet,
    faucetLoading,
    refresh,
    refreshAll,
    needsNetworkSwitch,
    switchNetwork,
    switching,
    disconnect,
    notes,
  } = useCalyx();

  const sessions = data?.sessions ?? [];
  const matching = sessions.filter(session => session.token.toLowerCase() === contracts?.token?.toLowerCase());
  const open = matching.filter((session) => session.state === 1);
  const locked = open.reduce((total, session) => total + (session.maxDeposit - session.claimedAmount), 0n);
  const released = matching.reduce((total, session) => total + session.claimedAmount, 0n);
  const decimals = data?.decimals ?? contracts?.decimals ?? 6;
  const symbol = data?.tokenSymbol ?? contracts?.tokenSymbol ?? 'tUSD';
  const balance = data?.tokenBalance != null ? formatToken(data.tokenBalance, decimals, '') : null;
  const explorer = chain?.blockExplorers?.default.url;
  const contractsReady = data?.contractsReady ?? Boolean(contracts?.escrow && contracts?.token);
  const ready = Boolean(address && data && !data.error && !loading);
  const [credit, setCredit] = useState<{ scope: string; amount: bigint }>();
  const scope = `${chainId}:${address}:${contracts?.token}`;
  const claimable = credit?.scope === scope ? credit.amount : null;
  const [withdrawing, setWithdrawing] = useState(false);
  const [claimableError, setClaimableError] = useState<string | null>(null);
  const [readFailed, setReadFailed] = useState(false);

  useEffect(() => {
    if (withdrawing) return;
    setCredit(undefined);
    setReadFailed(false);
    if (!address || !contracts?.escrow || !contracts?.token) return;
    let active = true;
    void readClaimable(contracts.token, address as Address, { chainId })
      .then(amount => { if (active) setCredit({ scope, amount }); })
      .catch(() => { if (active) setReadFailed(true); });
    return () => { active = false; };
  }, [address, chainId, contracts?.escrow, contracts?.token, data, scope, withdrawing]);

  const withdrawClaimable = async () => {
    if (!contracts?.token) return;
    setWithdrawing(true);
    setClaimableError(null);
    try {
      await withdrawClaimableOnChain(contracts.token, { chainId });
      await refreshAll();
    } catch {
      setClaimableError('The withdrawal did not complete. The balance stays claimable.');
    } finally {
      setWithdrawing(false);
    }
  };
  const usdBalance = balance != null ? `$${balance}` : null;

  return (
    <main className="cx-page">
      <header className="cx-page-head">
        <div className="cx-page-head-copy">
          <p className="cx-eyebrow">Wallet · <span className="cx-chain-inline"><ChainLogo chainId={chainId} size={13} /> {chain?.name ?? 'Testnet'}</span></p>
          <h1 className="cx-title">Wallet and <em>escrow.</em></h1>
          <p className="cx-lead">
            {chainId === 97 ? 'BSC Testnet uses Nym Private Agent Mode for agents.' : 'Your wallet balance and per-session earnings are separate. Both are visible on-chain.'}
          </p>
        </div>
        <div className="cx-head-actions">
          <button type="button" className="cx-btn cx-btn-ghost" onClick={() => void refreshAll()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'cx-spin' : ''} /> Refresh
          </button>
          <Link href="/app/new" className="cx-btn cx-btn-primary">
            <Coins size={14} /> New session
          </Link>
        </div>
      </header>

      <section className="cx-hero cx-accounts">
        <WorkerAccount />
        <div className="cx-balance-ticket">
          <div className="cx-balance-top"><span>Public wallet</span><ChainLogo chainId={chainId} size={16} /></div>
          <div className="cx-wallet-hero-amount">
            {balance ?? (address && loading ? '…' : '—')}
            <small>{symbol}</small>
          </div>
          {usdBalance && (
            <div className="cx-wallet-hero-usd">≈ {usdBalance} USD · live on-chain</div>
          )}
          <p className="cx-balance-caption">
            {address
              ? loading && !data
                ? `Reading live balance from ${chain?.name ?? 'the chain'}…`
                : `${chain?.name ?? 'Testnet'} · ${contractsReady ? 'escrow is live · balance read directly from the token contract' : 'escrow address is not set on this build'}`
              : 'Connect a wallet to read its testnet balance and sessions.'}
          </p>
        <div className="cx-hero-actions">
          {address ? (
            <>
              {claimable != null && claimable > 0n && (
                <button type="button" className="cx-btn cx-btn-mint" onClick={() => void withdrawClaimable()} disabled={withdrawing || needsNetworkSwitch}>
                  <ArrowDownLeft size={14} /> {withdrawing ? 'Withdrawing…' : `Withdraw publicly · ${formatToken(claimable, decimals, symbol)}`}
                </button>
              )}
              {contractsReady && (
                <button type="button" className="cx-btn cx-btn-mint" onClick={() => void requestFaucet()} disabled={faucetLoading || needsNetworkSwitch}>
                  <Coins size={14} /> {faucetLoading ? 'Requesting…' : faucetLabel(chainId, symbol)}
                </button>
              )}
              <button type="button" className="cx-btn cx-btn-ghost" onClick={() => void refresh()} disabled={loading}>
                <RefreshCw size={14} className={loading ? 'cx-spin' : ''} /> {loading ? 'Reading…' : 'Refresh'}
              </button>
              {explorer && (
                <a className="cx-btn cx-btn-ghost" href={explorer} target="_blank" rel="noreferrer">
                  Explorer <ExternalLink size={13} />
                </a>
              )}
            </>
          ) : (
            <button type="button" className="cx-btn cx-btn-mint" onClick={() => void connect()} disabled={connecting}>
              <Wallet size={14} /> {connecting ? 'Connecting…' : 'Connect wallet'}
            </button>
          )}
          {needsNetworkSwitch && (
            <button type="button" className="cx-btn cx-btn-ghost" onClick={() => void switchNetwork(chainId)} disabled={switching}>
              {switching ? 'Switching…' : `Add / switch to ${chain?.name}`}
            </button>
          )}
        </div></div>
      </section>

      {(claimableError || readFailed) && (
        <div className="cx-alert" role="alert">
          <p>{claimableError ?? 'Public wallet credit unavailable. Refresh to retry.'}</p>
        </div>
      )}

      {data?.error && data.contractsReady && (
        <div className="cx-alert" role="alert">
          <p>{data.error}</p>
          <button type="button" onClick={() => void refresh()}>Try again</button>
        </div>
      )}

      <PaymentTools label="Public activity" sections={['payouts', 'payments', 'recovery']}>
      <section className="cx-stats" aria-label="Wallet summary">
        <StatCard
          label="Still locked"
          value={ready ? formatToken(locked, decimals, '') : '—'}
          unit={ready ? symbol : undefined}
          sub="Open sessions on this wallet"
          icon={<Lock size={13} />}
        />
        <StatCard
          label="Released"
          value={ready ? formatToken(released, decimals, '') : '—'}
          unit={ready ? symbol : undefined}
          sub="Settled to workers"
          icon={<Send size={13} />}
        />
        <StatCard
          label="Sessions"
          value={ready ? sessions.length : '—'}
          sub={address ? 'Opened or claimed' : 'Connect to read'}
          icon={<Wallet size={13} />}
        />
        <StatCard
          label="Local briefs"
          value={Object.keys(notes).length}
          sub="Stored in this browser"
          icon={<ArrowDownLeft size={13} />}
        />
      </section>

      <div className="cx-grid-2 cx-layout-main">
        <section className="cx-card cx-panel">
          <div className="cx-panel-head">
            <div>
              <p className="cx-eyebrow">Activity</p>
              <h2>Escrow sessions</h2>
              <p>Every session this wallet opened or claimed.</p>
            </div>
            <Link href="/app/work" className="cx-btn cx-btn-ghost cx-btn-sm">
              Work board <ArrowUpRight size={12} />
            </Link>
          </div>

          {!address ? (
            <EmptyState
              icon={<Wallet size={19} />}
              title="Connect to load your wallet"
              description="Your test-token balance and escrow sessions are read from the selected testnet."
              action={<button type="button" className="cx-btn cx-btn-primary" onClick={() => void connect()} disabled={connecting}>{connecting ? 'Connecting…' : 'Connect wallet'}</button>}
            />
          ) : loading && sessions.length === 0 ? (
            <div className="cx-skeleton" aria-label="Loading wallet sessions"><i /><i /><i /></div>
          ) : sessions.length === 0 ? (
            <EmptyState
              title="No escrow sessions on this wallet"
              description={`Nothing has been opened or claimed by ${shortAddress(address)} on ${chain?.name}.`}
              action={<Link href="/app/new" className="cx-btn cx-btn-primary">Open a session</Link>}
            />
          ) : (
            <div className="cx-activity">
              {sessions.map((session) => {
                const state = stateFor(session);
                const meta = getTokenMeta(chainId, session.token);
                return (
                  <Link
                    key={session.sessionId}
                    href={`/app/work/${session.sessionId}?chain=${chainId}`}
                    className="cx-activity-row"
                  >
                    <span className="cx-activity-icon" aria-hidden="true">
                      {session.state === 2 ? <ArrowUpRight size={15} /> : session.state === 3 ? <ArrowDownLeft size={15} /> : <Lock size={15} />}
                    </span>
                    <span className="cx-activity-main">
                      <span className="cx-activity-label">
                        {session.shieldWorker && 'Shield worker · '}
                        {notes[session.sessionId.toLowerCase()]?.title || shortId(session.sessionId)}
                      </span>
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
              })}
            </div>
          )}
        </section>

        <div className="cx-stack-16">
          <section className="cx-card cx-panel">
            <p className="cx-eyebrow">Connection</p>
            <h2 style={{ margin: '0 0 6px', fontSize: 15, letterSpacing: '-0.03em' }}>
              {address ? shortAddress(address) : 'No wallet connected'}
            </h2>
            <p style={{ margin: '0 0 14px', color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.5 }}>
              {address
                ? `Reading ${chain?.name ?? 'this testnet'} with chain id ${chainId}.`
                : 'Connect an EVM wallet to open, claim, and settle sessions.'}
            </p>

            <div className="cx-stack">
              <div className="cx-kv">
                <span className="cx-kv-label">Network</span>
                <span className="cx-kv-value cx-chain-inline"><ChainLogo chainId={chainId} size={14} /> {chain?.name ?? '—'} · {chainId}</span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Escrow</span>
                <span className="cx-kv-value cx-mono">{contracts?.escrow ? shortAddress(contracts.escrow) : 'Not configured'}</span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Test token</span>
                <span className="cx-kv-value cx-mono">{contracts?.token ? shortAddress(contracts.token) : 'Not configured'}</span>
              </div>
            </div>

            <div className="cx-divider" />

            {address ? (
              <div className="cx-stack">
                {needsNetworkSwitch && (
                  <button type="button" className="cx-btn cx-btn-primary cx-btn-block" onClick={() => void switchNetwork(chainId)} disabled={switching}>
                    {switching ? 'Switching…' : `Add or switch to ${chain?.name}`}
                  </button>
                )}
                <button type="button" className="cx-btn cx-btn-ghost cx-btn-block" onClick={disconnect}>
                  <LogOut size={14} /> Forget this wallet
                </button>
              </div>
            ) : (
              <button type="button" className="cx-btn cx-btn-primary cx-btn-block" onClick={() => void connect()} disabled={connecting}>
                <Wallet size={14} /> {connecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            )}
          </section>

          <div className="cx-note">
            <span className="cx-note-mark">i</span>
            <span>
              <strong>Testnet only.</strong> Calyx supports Tempo Moderato, Robinhood Chain Testnet, Giwa Sepolia and Elysium Testnet. Mainnet transactions are not enabled.
            </span>
          </div>
        </div>
      </div>

      </PaymentTools>
    </main>
  );
}
