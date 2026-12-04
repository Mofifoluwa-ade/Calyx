'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Briefcase, LayoutDashboard, Settings, Wallet } from 'lucide-react';
import { usePathname } from 'next/navigation';
import '@/app/dashboard.css';
import {
  connectWallet,
  getWalletProvider,
  loadDashboardData,
  requestTestTokensOnChain,
  formatToken,
  sessionStateLabel,
  type DashboardData,
  type OnChainSession,
} from '@/lib/session';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';

type SessionFilter = 'all' | 'open' | 'settled' | 'refunded';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

function walletErrorMessage(error: unknown) {
  const walletError = error as { code?: number; message?: string };
  if (walletError.code === 4001) return 'The request was cancelled in your wallet. Try again when you are ready.';
  if (walletError.code === -32002) return 'A wallet request is already open. Check your wallet and finish that request.';
  return walletError.message ?? 'The wallet could not complete this request.';
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function shortId(id: string) {
  return `${id.slice(0, 10)}…${id.slice(-6)}`;
}

function Icon({ name }: { name: 'arrow' | 'copy' | 'external' | 'refresh' | 'search' | 'wallet' }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const paths = {
    arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
    copy: <><rect x="8" y="8" width="11" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
    external: <><path d="M14 4h6v6"/><path d="m20 4-9 9"/><path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5"/></>,
    refresh: <><path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.4-3"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4"/></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18"/><path d="M16 14h.01"/></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" {...common}>{paths[name]}</svg>;
}

function SessionRow({
  session,
  decimals,
  symbol,
  address,
  copied,
  onCopy,
  explorerUrl,
}: {
  session: OnChainSession;
  decimals: number;
  symbol: string;
  address: string;
  copied: boolean;
  onCopy: (id: string) => void;
  explorerUrl?: string;
}) {
  const requester = session.requester.toLowerCase() === address.toLowerCase();
  const workerAssigned = session.worker !== ZERO_ADDRESS;
  const expired = session.state === 1 && session.expiryTimestamp * 1000n < BigInt(Date.now());
  const role = requester ? 'You opened this' : 'You are the worker';
  const expiryLabel = new Date(Number(session.expiryTimestamp) * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <article className="dash-session-row">
      <div className="dash-session-mark" aria-hidden="true">{requester ? '↗' : '↙'}</div>
      <div className="dash-session-main">
        <div className="dash-session-titleline">
          <span className={`dash-pill state-${session.state}`}>{expired ? 'Expired' : sessionStateLabel(session.state)}</span>
          <span className="dash-session-role">{role}</span>
        </div>
        <div className="dash-session-idline">
          <span className="dash-mono" title={session.sessionId}>{shortId(session.sessionId)}</span>
          <button type="button" className="dash-icon-button" onClick={() => onCopy(session.sessionId)} aria-label={copied ? 'Session ID copied' : 'Copy session ID'} title={copied ? 'Copied' : 'Copy session ID'}>
            <Icon name="copy" />
          </button>
          {copied && <span className="dash-copy-note">Copied</span>}
        </div>
        <div className="dash-session-parties">
          <span><span className="dash-party-label">From</span> {shortAddress(session.requester)}</span>
          <span className="dash-party-separator" aria-hidden="true">·</span>
          <span><span className="dash-party-label">To</span> {workerAssigned ? shortAddress(session.worker) : 'Open to a worker'}</span>
        </div>
        <div className="dash-session-meta">
          <span>Protocol fee {(session.feeBps / 100).toFixed(2)}%</span>
          <span>{expired ? 'Expired' : 'Expires'} {expiryLabel}</span>
          {session.transactionHash && explorerUrl && <a href={`${explorerUrl}/tx/${session.transactionHash}`} target="_blank" rel="noreferrer">View transaction <Icon name="external" /></a>}
        </div>
      </div>
      <div className="dash-session-amount">
        <strong>{formatToken(session.maxDeposit, decimals, symbol)}</strong>
        <span>Budget · {symbol}</span>
        {session.claimedAmount > 0n && <em>{formatToken(session.claimedAmount, decimals, symbol)} released</em>}
      </div>
    </article>
  );
}

export function DashboardView() {
  const pathname = usePathname();
  const [chainId, setChainId] = useState(DEFAULT_CHAIN.id);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [filter, setFilter] = useState<SessionFilter>('all');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const requestId = useRef(0);
  const searchInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async (addr?: string | null) => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    try {
      const next = await loadDashboardData({ chainId, address: (addr as `0x${string}`) ?? undefined });
      if (currentRequest === requestId.current) setData(next);
    } catch (error) {
      if (currentRequest === requestId.current) {
        setData((previous) => previous ? { ...previous, error: error instanceof Error ? error.message : 'Unable to read this network.' } : null);
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [chainId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const injectedChainId = Number.parseInt(getWalletProvider()?.chainId ?? '0x0', 16);
    const injectedChain = getChain(injectedChainId);
    if (injectedChain) {
      setChainId(injectedChainId);
    }
  }, []);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (event.key === '/' && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        searchInput.current?.focus();
      }
      if (event.key === 'Escape') searchInput.current?.blur();
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  useEffect(() => {
    const ethereum = getWalletProvider();
    if (!ethereum?.on) return;

    const onAccountsChanged = (accounts: string[]) => { void refresh(accounts[0] ?? null); };
    const onChainChanged = (hexChainId: string) => {
      const nextChainId = Number.parseInt(hexChainId, 16);
      const nextChain = getChain(nextChainId);
      if (Number.isFinite(nextChainId) && nextChain) {
        setChainId(nextChainId);
      }
    };
    ethereum.on('accountsChanged', onAccountsChanged);
    ethereum.on('chainChanged', onChainChanged);
    return () => {
      ethereum.removeListener?.('accountsChanged', onAccountsChanged);
      ethereum.removeListener?.('chainChanged', onChainChanged);
    };
  }, [refresh]);

  const chain = getChain(chainId);
  const modeChains = SUPPORTED_CHAINS;
  const activeData = data?.chainId === chainId ? data : null;
  const address = activeData?.address ?? null;
  const walletChainId = typeof window !== 'undefined' ? Number.parseInt(getWalletProvider()?.chainId ?? '0x0', 16) : 0;
  const needsNetworkSwitch = Boolean(address && walletChainId && walletChainId !== chainId);
  const sessions = useMemo(() => {
    if (!activeData?.address) return [];
    const wallet = activeData.address.toLowerCase();
    return activeData.sessions.filter((session) => session.requester.toLowerCase() === wallet || session.worker.toLowerCase() === wallet);
  }, [activeData]);
  const openSessions = sessions.filter((session) => session.state === 1);
  const released = sessions.reduce((total, session) => total + session.claimedAmount, 0n);
  const locked = openSessions.reduce((total, session) => total + (session.maxDeposit - session.claimedAmount), 0n);
  const summaryReady = Boolean(activeData && activeData.address && !loading && !activeData.error);

  const visibleSessions = useMemo(() => {
      const normalizedQuery = query.trim().toLowerCase();
    return sessions.filter((session) => {
      if (filter !== 'all' && sessionStateLabel(session.state).toLowerCase() !== filter) return false;
      if (!normalizedQuery) return true;
      return [session.sessionId, session.requester, session.worker].some((value) => value.toLowerCase().includes(normalizedQuery));
    });
  }, [filter, query, sessions]);

  const handleConnect = async () => {
    setActionError(null);
    setConnecting(true);
    try {
      const account = await connectWallet();
      setActionError(null);
      await refresh(account);
    } catch (error) {
      setActionError(walletErrorMessage(error));
    } finally {
      setConnecting(false);
    }
  };

  const handleGetTestTokens = async () => {
    setActionError(null);
    setActionNotice(null);
    setFaucetLoading(true);
    try {
      await requestTestTokensOnChain({ chainId });
      await refresh(address);
      setActionNotice(`1,000 ${activeData?.tokenSymbol ?? 'test tokens'} added to your wallet.`);
    } catch (error) {
      setActionError(walletErrorMessage(error));
    } finally {
      setFaucetLoading(false);
    }
  };

  const handleSwitchNetwork = async () => {
    const ethereum = getWalletProvider();
    if (!ethereum || !chain) return;
    setActionError(null);
    setSwitching(true);
    try {
      await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${chainId.toString(16)}` }] });
    } catch (error) {
      if ((error as { code?: number })?.code !== 4902) {
        setActionError(walletErrorMessage(error));
        setSwitching(false);
        return;
      }
      try {
        await ethereum.request({ method: 'wallet_addEthereumChain', params: [{
          chainId: `0x${chainId.toString(16)}`,
          chainName: chain.name,
          nativeCurrency: chain.nativeCurrency,
          rpcUrls: chain.rpcUrls.default.http,
          blockExplorerUrls: chain.blockExplorers ? [chain.blockExplorers.default.url] : undefined,
        }] });
        await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${chainId.toString(16)}` }] });
      } catch (addError) {
        setActionError(walletErrorMessage(addError));
      }
    } finally {
      setSwitching(false);
    }
  };

  const copyToClipboard = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(value);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setActionError('Clipboard access is unavailable in this browser.');
    }
  };

  const explorerUrl = chain?.blockExplorers?.default.url;

  return (
    <main className="page dash">
      <div className="dash-layout">
      <aside className="dash-sidebar" aria-label="Workspace navigation and network settings">
        <div className="dash-sidebar-brand"><span className="dash-sidebar-mark" aria-hidden="true">⌁</span><div><strong>Calyx</strong><span>WORKSPACE</span></div></div>

        <section className="dash-sidebar-network" aria-label="Network selection">
          <div className="dash-sidebar-section-title"><span>Network</span><span className="dash-sidebar-chain-id">{chainId}</span></div>
          <div className="dash-environment-switch" role="group" aria-label="Network environment">
            <button type="button" aria-pressed="true" className="active">Testnet</button>
            <button type="button" disabled aria-disabled="true" title="Mainnet is not enabled yet">Mainnet <span className="dash-coming-soon">Soon</span></button>
          </div>
          <label className="dash-sidebar-select-label" htmlFor="dash-network-select">Select chain</label>
          <select id="dash-network-select" className="dash-sidebar-select" value={chainId} onChange={(event) => setChainId(Number(event.target.value))}>
            {modeChains.map((supportedChain) => <option key={supportedChain.id} value={supportedChain.id}>{supportedChain.name}</option>)}
          </select>
          <div className="dash-sidebar-network-state"><i className={activeData?.contractsReady ? 'is-ready' : ''} /><span>{activeData?.contractsReady ? 'Contract addresses set' : 'Deployment unavailable'}</span></div>
          {explorerUrl && <a className="dash-sidebar-explorer" href={explorerUrl} target="_blank" rel="noreferrer">Open explorer <Icon name="external" /></a>}
        </section>

        <nav className="dash-side-nav" aria-label="Main navigation">
          <Link href="/dashboard" aria-current={pathname === '/dashboard' ? 'page' : undefined} className={pathname === '/dashboard' ? 'active' : ''}><LayoutDashboard size={16} strokeWidth={1.8} aria-hidden="true" /> Dashboard</Link>
          <Link href="/jobs" aria-current={pathname.startsWith('/jobs') ? 'page' : undefined} className={pathname.startsWith('/jobs') ? 'active' : ''}><Briefcase size={16} strokeWidth={1.8} aria-hidden="true" /> Jobs</Link>
          <Link href="/wallet" aria-current={pathname.startsWith('/wallet') ? 'page' : undefined} className={pathname.startsWith('/wallet') ? 'active' : ''}><Wallet size={16} strokeWidth={1.8} aria-hidden="true" /> Wallet</Link>
          <Link href="/settings" aria-current={pathname.startsWith('/settings') ? 'page' : undefined} className={pathname.startsWith('/settings') ? 'active' : ''}><Settings size={16} strokeWidth={1.8} aria-hidden="true" /> Settings</Link>
        </nav>
        <a className="dash-sidebar-page-link" href="#dash-activity-title"><span aria-hidden="true">↗</span> Jump to sessions</a>
        <div className="dash-sidebar-footer"><span className="dash-sidebar-footer-mark">✳</span><span>Balances update from the selected network.</span></div>
      </aside>

      <div className="dash-content" id="dashboard-top">
      <header className="dash-heading">
        <div>
          <div className="eyebrow">Your workspace <span className="dash-eyebrow-dot">/</span> onchain</div>
          <h1>Your work,<br className="dash-mobile-break" /> accounted for.</h1>
          <p className="dash-intro">A clear view of the budgets you’ve locked and the work you’ve completed.</p>
        </div>
        <Link href="/jobs/new" className="btn-primary dash-post"><span aria-hidden="true">＋</span> Post a job <Icon name="arrow" /></Link>
      </header>

      <section className="dash-overview" aria-label="Wallet">
        <div className="dash-overview-main">
          <div className="dash-overview-topline">
            <span className="dash-live"><i className={address ? 'is-connected' : ''} /> {address ? 'Wallet connected' : 'Wallet not connected'}</span>
            <span className="dash-current-network">{chain?.name ?? 'Unsupported network'}</span>
          </div>
          <div className="dash-wallet-content">
            <div className="dash-wallet-icon"><Icon name="wallet" /></div>
            <div className="dash-wallet-copy">
              <span className="dash-wallet-label">{address ? 'Connected wallet' : 'Wallet not connected'}</span>
              {address ? <button className="dash-address" type="button" onClick={() => void copyToClipboard(address)} title="Copy wallet address">{shortAddress(address)} <Icon name="copy" /></button> : <strong>Connect to see your activity</strong>}
              <span className="dash-wallet-caption">{address ? `Reading ${activeData?.chainName ?? chain?.name ?? 'network'} activity` : 'Your onchain sessions are private to your wallet.'}</span>
            </div>
            <div className="dash-wallet-actions">
              {address ? <>
                <button type="button" className="dash-outline-button" onClick={() => void refresh(address)} disabled={loading}><Icon name="refresh" /> {loading ? 'Updating' : 'Refresh'}</button>
                {activeData?.contractsReady && <button type="button" className="dash-outline-button" onClick={() => void handleGetTestTokens()} disabled={faucetLoading || needsNetworkSwitch}>{faucetLoading ? 'Requesting…' : `Get 1,000 ${activeData.tokenSymbol}`}</button>}
              </> : <button type="button" className="dash-light-button" onClick={() => void handleConnect()} disabled={connecting}>{connecting ? 'Connecting…' : 'Connect wallet'} <Icon name="arrow" /></button>}
            </div>
          </div>
          {needsNetworkSwitch && <div className="dash-network-mismatch"><span>Your wallet is on another network.</span><button type="button" onClick={() => void handleSwitchNetwork()} disabled={switching}>{switching ? 'Switching…' : `Switch to ${chain?.name}`} <Icon name="arrow" /></button></div>}
        </div>
      </section>

      {actionNotice && <div className="dash-success" role="status"><span>✓</span><p>{actionNotice}</p><button type="button" onClick={() => setActionNotice(null)}>Dismiss</button></div>}

      {actionError && <div className="dash-alert" role="alert"><span className="dash-alert-icon">!</span><div><strong>Wallet action didn’t complete</strong><p>{actionError}</p></div><button type="button" onClick={() => setActionError(null)}>Dismiss</button></div>}

      {activeData?.error && <div className="dash-alert" role="alert"><span className="dash-alert-icon">!</span><div><strong>{activeData.contractsReady ? 'Couldn’t load account data' : 'Contracts are not configured on this testnet'}</strong><p>{activeData.error}</p></div><button type="button" onClick={() => void refresh(address)} disabled={loading || !activeData.contractsReady}>Try again</button></div>}

      <section className="dash-metrics" aria-label="Account summary">
        <article className="dash-metric dash-metric-balance">
          <div className="dash-metric-head"><span>Token balance</span><span className="dash-metric-icon">◈</span></div>
          <strong>{summaryReady && activeData?.tokenBalance != null ? formatToken(activeData.tokenBalance, activeData.decimals, activeData.tokenSymbol) : '—'}</strong>
          <span>{address ? activeData?.tokenSymbol ?? 'Network token' : 'Connect your wallet'}</span>
        </article>
        <article className="dash-metric">
          <div className="dash-metric-head"><span>Open sessions</span><span className="dash-metric-icon">↗</span></div>
          <strong>{summaryReady ? openSessions.length : '—'}</strong>
          <span>Work still in progress</span>
        </article>
        <article className="dash-metric">
          <div className="dash-metric-head"><span>Remaining escrow</span><span className="dash-metric-icon">⌑</span></div>
          <strong>{summaryReady && activeData ? formatToken(locked, activeData.decimals, activeData.tokenSymbol) : '—'}</strong>
          <span>{address ? `Locked in ${openSessions.length} open ${openSessions.length === 1 ? 'session' : 'sessions'}` : 'Funds secured onchain'}</span>
        </article>
        <article className="dash-metric">
          <div className="dash-metric-head"><span>Released</span><span className="dash-metric-icon">↙</span></div>
          <strong>{summaryReady && activeData ? formatToken(released, activeData.decimals, activeData.tokenSymbol) : '—'}</strong>
          <span>Verified work paid out</span>
        </article>
      </section>

      <section className="dash-activity" aria-labelledby="dash-activity-title">
        <div className="dash-activity-heading">
          <div><div className="eyebrow">Account activity</div><h2 id="dash-activity-title">Your sessions <span>{summaryReady ? sessions.length : '—'}</span></h2></div>
          <button type="button" className="dash-refresh-button" onClick={() => void refresh(address)} disabled={loading}><Icon name="refresh" />{loading ? 'Updating' : 'Refresh data'}</button>
        </div>
        <div className="dash-toolbar">
          <div className="dash-filters" role="tablist" aria-label="Filter sessions">
            {(['all', 'open', 'settled', 'refunded'] as SessionFilter[]).map((item) => <button type="button" role="tab" aria-selected={filter === item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)} key={item}>{item === 'all' ? 'All sessions' : item === 'open' ? 'Open' : item === 'settled' ? 'Settled' : 'Refunded'}{item === 'all' && address ? <span>{sessions.length}</span> : null}</button>)}
          </div>
          <label className="dash-search"><Icon name="search" /><input ref={searchInput} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search address or session ID" aria-label="Search sessions" /><kbd>/</kbd></label>
        </div>

        {!address ? (
          <div className="dash-empty-state"><div className="dash-empty-art"><Icon name="wallet" /></div><h3>Connect your wallet to get started</h3><p>Your dashboard will show sessions you opened or joined, plus your available token balance.</p><button type="button" className="btn-primary" onClick={() => void handleConnect()} disabled={connecting}>{connecting ? 'Connecting…' : 'Connect wallet'} <Icon name="arrow" /></button></div>
        ) : activeData && !activeData.contractsReady ? (
          <div className="dash-empty-state"><div className="dash-empty-art dash-empty-network">⌁</div><h3>{chain?.name ?? 'This network'} isn’t connected yet</h3><p>There’s no escrow contract configured for this network. Choose another chain from the network switcher in the sidebar, or check back after the contract is deployed.</p></div>
        ) : loading && !activeData ? (
          <div className="dash-loading" aria-label="Loading sessions"><i /><i /><i /></div>
        ) : !activeData ? (
          <div className="dash-empty-state"><h3>Network data is unavailable</h3><p>Reconnect to this network and refresh the dashboard.</p><button type="button" className="btn-primary" onClick={() => void refresh(address)}>Try again <Icon name="arrow" /></button></div>
        ) : activeData.error ? (
          <div className="dash-empty-state dash-empty-compact"><h3>Session activity couldn’t be loaded</h3><p>Try refreshing once the selected testnet RPC is available.</p><button type="button" className="btn-primary" onClick={() => void refresh(address)} disabled={loading}>Try again <Icon name="arrow" /></button></div>
        ) : visibleSessions.length > 0 ? (
          <div className="dash-session-list">{visibleSessions.map((session) => <SessionRow key={session.sessionId} session={session} decimals={activeData.decimals} symbol={activeData.tokenSymbol} address={address} copied={copiedId === session.sessionId} onCopy={(id) => void copyToClipboard(id)} explorerUrl={explorerUrl} />)}</div>
        ) : sessions.length === 0 ? (
          <div className="dash-empty-state dash-empty-compact"><div className="dash-empty-art">✳</div><h3>No sessions yet</h3><p>When you post work or join a session, its escrow activity will appear here.</p><Link href="/jobs/new" className="btn-primary">Post your first job <Icon name="arrow" /></Link></div>
        ) : (
          <div className="dash-no-results"><strong>No sessions match this view.</strong><span>Try another status or search term.</span><button type="button" onClick={() => { setFilter('all'); setQuery(''); }}>Clear filters</button></div>
        )}


      </section>

      <footer className="dash-footer"><span>Balances and sessions are read directly from {chain?.name ?? 'the selected network'}.</span><Link href="/jobs/new">Create a job <Icon name="arrow" /></Link></footer>
      </div>
      </div>
    </main>
  );
}
