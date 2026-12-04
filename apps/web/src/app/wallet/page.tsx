'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, ExternalLink, RefreshCw, Wallet2, Clock3, CircleCheck, CircleDashed, AlertCircle, Copy, LogOut } from 'lucide-react';
import { useAccount, useDisconnect, useSwitchChain } from 'wagmi';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';
import { connectWallet, loadDashboardData, requestTestTokensOnChain, formatToken, sessionStateLabel, type DashboardData } from '@/lib/session';
import { reownProjectId } from '@/lib/walletkit';

function shortAddress(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

function WalletPageSkeleton() {
  return <div className="wallet-skeleton" aria-label="Loading wallet data"><span /><span /><span /></div>;
}

export default function WalletPage() {
  const { address, chainId: walletChainId, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending: switchingNetwork } = useSwitchChain();
  const [selectedChainId, setSelectedChainId] = useState<number>(DEFAULT_CHAIN.id);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activeChainId = walletChainId && getChain(walletChainId) ? walletChainId : selectedChainId;
  const chain = getChain(activeChainId);
  const activeData = data?.chainId === activeChainId ? data : null;

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await loadDashboardData({ chainId: activeChainId, address: address ?? null });
      setData(next);
      if (next.error && next.contractsReady) setError(next.error);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read wallet data from this network.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [activeChainId, address]);

  useEffect(() => { void refresh(); }, [refresh]);

  const sessions = activeData?.sessions ?? [];
  const openSessions = sessions.filter((session) => session.state === 1);
  const locked = openSessions.reduce((sum, session) => sum + (session.maxDeposit - session.claimedAmount), 0n);
  const released = sessions.reduce((sum, session) => sum + session.claimedAmount, 0n);
  const explorer = chain?.blockExplorers?.default.url;
  const hasDeployment = Boolean(activeData?.contractsReady);

  const handleConnect = async () => {
    setConnecting(true);
    setError(null);
    try { await connectWallet(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Wallet connection could not be opened.'); }
    finally { setConnecting(false); }
  };

  const handleSwitchNetwork = async (nextId: number) => {
    setError(null);
    setNotice(null);
    setSelectedChainId(nextId);
    if (!isConnected) return;
    try {
      await switchChainAsync({ chainId: nextId as (typeof SUPPORTED_CHAINS)[number]['id'] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not switch to that testnet.');
    }
  };

  const handleFaucet = async () => {
    setFaucetLoading(true);
    setError(null);
    setNotice(null);
    try {
      const hash = await requestTestTokensOnChain({ chainId: activeChainId });
      await refresh();
      setNotice(`Faucet request confirmed: ${hash.slice(0, 10)}…${hash.slice(-6)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The test-token faucet request failed.');
    } finally {
      setFaucetLoading(false);
    }
  };

  const copyAddress = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { setError('Clipboard access is unavailable in this browser.'); }
  };

  const tokenBalance = useMemo(() => activeData?.tokenBalance !== null && activeData?.tokenBalance !== undefined
    ? formatToken(activeData.tokenBalance, activeData.decimals, activeData.tokenSymbol)
    : '—', [activeData]);

  return (
    <main className="page wallet-page">
      <header className="page-header wallet-page-header">
        <div>
          <div className="eyebrow">Account · Testnet</div>
          <h1>Wallet</h1>
          <p className="page-sub">Your on-chain balances and escrow activity, read directly from the selected testnet.</p>
        </div>
        <div className="wallet-header-actions">
          <div className="wallet-environment-switch" role="group" aria-label="Network environment"><button type="button" className="active" aria-pressed="true">Testnet</button><button type="button" disabled aria-disabled="true" title="Mainnet is not enabled yet">Mainnet <span>Soon</span></button></div>
          <button type="button" className="btn-ghost wallet-refresh" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'wallet-spin' : ''} /> {loading ? 'Refreshing' : 'Refresh'}
          </button>
          {isConnected && <button type="button" className="btn-ghost wallet-disconnect" onClick={() => disconnect()}><LogOut size={15}/> Disconnect</button>}
        </div>
      </header>

      <section className="wallet-control-panel">
        <div className="wallet-control-copy">
          <span className="wallet-control-icon"><Wallet2 size={19}/></span>
          <div>
            <span className="wallet-overline">Connected account</span>
            {isConnected && address ? <div className="wallet-address-line"><strong>{shortAddress(address)}</strong><button type="button" onClick={() => void copyAddress()} aria-label="Copy wallet address" title={copied ? 'Copied' : 'Copy address'}><Copy size={14}/></button><span>{copied ? 'Copied' : 'EVM wallet'}</span></div> : <strong className="wallet-not-connected">No wallet connected</strong>}
          </div>
        </div>
        {!isConnected ? <button type="button" className="btn-primary" onClick={() => void handleConnect()} disabled={connecting}>{connecting ? 'Opening wallet selector…' : 'Connect wallet'}</button> : <span className="wallet-connected-status"><i/> Connected</span>}
        <label className="wallet-network-control">
          <span>Active testnet</span>
          <select value={activeChainId} disabled={switchingNetwork} onChange={(event) => void handleSwitchNetwork(Number(event.target.value))}>
            {SUPPORTED_CHAINS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
      </section>

      {!reownProjectId && <div className="wallet-inline-warning" role="status"><AlertCircle size={17}/><p>WalletConnect is not configured yet. Add <code>NEXT_PUBLIC_REOWN_PROJECT_ID</code> from <a href="https://cloud.reown.com" target="_blank" rel="noreferrer">Reown Cloud</a> to enable wallet connections.</p></div>}
      {error && <div className="settings-error wallet-message" role="alert"><AlertCircle size={16}/>{error}</div>}
      {notice && <div className="settings-note wallet-message" role="status"><CircleCheck size={16}/>{notice}</div>}
      {isConnected && walletChainId && !getChain(walletChainId) && <div className="wallet-inline-warning" role="alert"><AlertCircle size={17}/><p>Your wallet is connected to an unsupported network. Select one of the supported testnets above.</p></div>}

      <section className="wallet-balance-layout">
        <article className="wallet-primary-balance">
          <div className="wallet-balance-top"><span>Test token balance</span><span className="wallet-network-chip">{chain?.name ?? 'Unsupported network'}</span></div>
          <div className="wallet-main-amount">{loading ? 'Loading…' : isConnected && hasDeployment ? tokenBalance : '—'}</div>
          <p>{isConnected ? hasDeployment ? 'Available test-token balance' : 'No token contract configured on this network' : 'Connect your wallet to read your balance'}</p>
          {isConnected && hasDeployment && <button type="button" className="wallet-faucet-button" onClick={() => void handleFaucet()} disabled={faucetLoading}>{faucetLoading ? 'Requesting test tokens…' : `Request 1,000 ${activeData?.tokenSymbol}`}</button>}
          <div className="wallet-balance-foot"><span>Live on-chain data</span><span>·</span><span>No simulated funds</span></div>
        </article>
        <article className="wallet-gas-balance">
          <div className="wallet-mini-label">Network gas balance</div>
          <strong>{loading ? 'Loading…' : isConnected && activeData?.nativeBalance !== null && activeData?.nativeBalance !== undefined ? formatToken(activeData.nativeBalance, 18, activeData.nativeSymbol) : '—'}</strong>
          <p>Used to pay network transaction fees on {chain?.name ?? 'the selected network'}.</p>
          <div className="wallet-gas-foot"><span className="wallet-gas-dot"/>{chain?.nativeCurrency.symbol ?? 'Native token'}</div>
        </article>
      </section>

      <section className="wallet-stat-grid" aria-label="Escrow summary">
        <article className="wallet-stat-card"><span>Currently locked</span><strong>{loading ? '—' : isConnected && hasDeployment ? formatToken(locked, activeData!.decimals, activeData!.tokenSymbol) : '—'}</strong><small>Remaining budget in open sessions</small></article>
        <article className="wallet-stat-card"><span>Released to workers</span><strong>{loading ? '—' : isConnected && hasDeployment ? formatToken(released, activeData!.decimals, activeData!.tokenSymbol) : '—'}</strong><small>Cumulative voucher-authorized releases</small></article>
        <article className="wallet-stat-card"><span>Escrow sessions</span><strong>{loading ? '—' : isConnected && hasDeployment ? sessions.length.toLocaleString() : '—'}</strong><small>{openSessions.length} currently open</small></article>
      </section>

      <section className="wallet-activity-section">
        <div className="wallet-section-heading"><div><span className="eyebrow">On-chain history</span><h2>Escrow activity</h2><p>Sessions opened by you or assigned to your wallet.</p></div><Link href="/dashboard">View dashboard <ArrowUpRight size={14}/></Link></div>
        {!isConnected ? <div className="wallet-empty-state"><span><Wallet2 size={22}/></span><h3>Connect a wallet to get started</h3><p>Your balances and escrow history will appear here once you connect.</p><button className="btn-primary" type="button" onClick={() => void handleConnect()}>Connect wallet</button></div>
          : !hasDeployment ? <div className="wallet-empty-state"><span><CircleDashed size={22}/></span><h3>No Calyx deployment on this network</h3><p>{activeData?.error ?? 'The selected testnet does not have configured escrow and token addresses yet.'}</p></div>
          : loading && !activeData ? <WalletPageSkeleton/>
          : sessions.length === 0 ? <div className="wallet-empty-state"><span><Clock3 size={22}/></span><h3>No escrow activity yet</h3><p>When you open a session or receive an assignment, it will show up here.</p><Link href="/jobs/new" className="btn-primary">Open a testnet session</Link></div>
          : <div className="wallet-activity-list">{sessions.slice(0, 12).map((session) => {
            const requester = session.requester.toLowerCase() === address?.toLowerCase();
            const expired = session.state === 1 && session.expiryTimestamp * 1000n < BigInt(Date.now());
            const label = expired ? 'Expired' : sessionStateLabel(session.state);
            return <article className="wallet-activity-row" key={session.sessionId}>
              <span className={requester ? 'wallet-activity-icon outgoing' : 'wallet-activity-icon incoming'}>{requester ? <ArrowUpRight size={17}/> : <ArrowDownLeft size={17}/>}</span>
              <div className="wallet-activity-details"><div className="wallet-activity-title"><strong>{requester ? 'Session opened' : 'Worker assignment'}</strong><span className={`wallet-state state-${session.state}`}>{label}</span></div><p>{session.sessionId.slice(0, 10)}…{session.sessionId.slice(-6)} · {requester ? 'Requester' : 'Worker'}</p><small>Expires {new Date(Number(session.expiryTimestamp) * 1000).toLocaleDateString()}</small></div>
              <div className="wallet-activity-amount"><strong>{formatToken(session.maxDeposit, activeData!.decimals, activeData!.tokenSymbol)}</strong><span>Session budget</span>{session.claimedAmount > 0n && <small>{formatToken(session.claimedAmount, activeData!.decimals, activeData!.tokenSymbol)} released</small>}</div>
              {session.transactionHash && explorer && <a className="wallet-activity-explorer" href={`${explorer}/tx/${session.transactionHash}`} target="_blank" rel="noreferrer" aria-label="View transaction on block explorer"><ExternalLink size={15}/></a>}
            </article>;
          })}</div>}
      </section>
      <footer className="wallet-page-footer"><span>Calyx is currently testnet-only. Token values are test assets and have no monetary value.</span><Link href="/settings">Wallet settings <ArrowUpRight size={13}/></Link></footer>
    </main>
  );
}
