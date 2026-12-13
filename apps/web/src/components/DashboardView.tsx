'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import '@/app/dashboard.css';
import {
  connectInstalledWallet,
  getWalletProvider,
  subscribeActiveWallet,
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
  chainId,
}: {
  session: OnChainSession;
  decimals: number;
  symbol: string;
  address: string;
  copied: boolean;
  onCopy: (id: string) => void;
  explorerUrl?: string;
  chainId: number;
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
          <Link className="dash-mono" href={`/jobs/${session.sessionId}?chain=${chainId}`} title={session.sessionId}>{shortId(session.sessionId)}</Link>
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

  const [walletStamp, setWalletStamp] = useState(0);
  useEffect(() => subscribeActiveWallet(() => setWalletStamp((value) => value + 1)), []);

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
  }, [walletStamp]);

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
  }, [refresh, walletStamp]);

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
      const account = await connectInstalledWallet();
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
  const balanceLabel = summaryReady && activeData?.tokenBalance != null
    ? formatToken(activeData.tokenBalance, activeData.decimals, '')
    : null;

  return (
    <main className="page dash">
      <header className="dash-head">
        <div>
          <p className="eyebrow">Testnet</p>
          <h1>Your work, accounted for.</h1>
          <p className="dash-lead">The budget you locked, and what has already been released. Read from the chain you pick. Nothing here is a sample.</p>
        </div>
        <div className="dash-head-actions">
          <label className="dash-chain">
            <span>Network</span>
            <select value={chainId} onChange={(event) => setChainId(Number(event.target.value))} aria-label="Testnet">
              {modeChains.map((supportedChain) => (
                <option key={supportedChain.id} value={supportedChain.id}>{supportedChain.name}</option>
              ))}
            </select>
          </label>
          <Link href="/jobs/new" className="btn-primary dash-post">Post a job</Link>
        </div>
      </header>

      <section className="dash-hero" aria-label="Wallet">
        <div>
          <p className="dash-kicker">{address ? (activeData?.tokenSymbol ?? 'Balance') : 'Balance'}</p>
          <strong>{balanceLabel ?? '—'}</strong>
          <p>
            {address
              ? `${chain?.name ?? 'This testnet'} · ${activeData?.contractsReady ? 'escrow is live' : 'escrow address is not set on this build'}`
              : 'Connect a wallet to read your testnet balance and sessions.'}
          </p>
        </div>
        <div className="dash-hero-actions">
          {address ? (
            <>
              <button type="button" className="dash-address" onClick={() => void copyToClipboard(address)}>
                {shortAddress(address)}
                <Icon name="copy" />
              </button>
              <div className="dash-hero-buttons">
                <button type="button" className="dash-ghost" onClick={() => void refresh(address)} disabled={loading}>
                  <Icon name="refresh" /> {loading ? 'Reading…' : 'Refresh'}
                </button>
                {activeData?.contractsReady && (
                  <button type="button" className="dash-ghost" onClick={() => void handleGetTestTokens()} disabled={faucetLoading || needsNetworkSwitch}>
                    {faucetLoading ? 'Requesting…' : `Get 1,000 ${activeData.tokenSymbol}`}
                  </button>
                )}
                {explorerUrl && (
                  <a className="dash-ghost" href={explorerUrl} target="_blank" rel="noreferrer">
                    Explorer <Icon name="external" />
                  </a>
                )}
              </div>
            </>
          ) : (
            <button type="button" className="dash-mint" onClick={() => void handleConnect()} disabled={connecting}>
              {connecting ? 'Connecting…' : 'Connect wallet'}
            </button>
          )}
          {needsNetworkSwitch && (
            <button type="button" className="dash-switch" onClick={() => void handleSwitchNetwork()} disabled={switching}>
              {switching ? 'Switching…' : `Switch wallet to ${chain?.name}`}
            </button>
          )}
        </div>
      </section>

      {actionNotice && (
        <div className="dash-success" role="status">
          <span>✓</span>
          <p>{actionNotice}</p>
          <button type="button" onClick={() => setActionNotice(null)}>Dismiss</button>
        </div>
      )}

      {actionError && (
        <div className="dash-alert" role="alert">
          <span>!</span>
          <p>{actionError}</p>
          <button type="button" onClick={() => setActionError(null)}>Dismiss</button>
        </div>
      )}

      {activeData?.error && activeData.contractsReady && (
        <div className="dash-alert" role="alert">
          <span>!</span>
          <p>{activeData.error}</p>
          <button type="button" onClick={() => void refresh(address)} disabled={loading}>Try again</button>
        </div>
      )}

      <section className="dash-stats" aria-label="Account summary">
        <article>
          <span>Open</span>
          <strong>{summaryReady ? openSessions.length : '—'}</strong>
          <em>Still in progress</em>
        </article>
        <article>
          <span>Still locked</span>
          <strong>{summaryReady && activeData ? formatToken(locked, activeData.decimals, activeData.tokenSymbol) : '—'}</strong>
          <em>Waiting on the result</em>
        </article>
        <article>
          <span>Released</span>
          <strong>{summaryReady && activeData ? formatToken(released, activeData.decimals, activeData.tokenSymbol) : '—'}</strong>
          <em>Already paid out</em>
        </article>
      </section>

      <section className="dash-panel" aria-labelledby="dash-activity-title">
        <div className="dash-panel-head">
          <div>
            <p className="eyebrow">Sessions</p>
            <h2 id="dash-activity-title">On this wallet</h2>
          </div>
          <span className="dash-count">{summaryReady ? sessions.length : '—'}</span>
        </div>

        <div className="dash-toolbar">
          <div className="dash-filters" role="tablist" aria-label="Filter sessions">
            {(['all', 'open', 'settled', 'refunded'] as SessionFilter[]).map((item) => (
              <button type="button" role="tab" aria-selected={filter === item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)} key={item}>
                {item === 'all' ? 'All' : item === 'open' ? 'Open' : item === 'settled' ? 'Settled' : 'Refunded'}
              </button>
            ))}
          </div>
          <label className="dash-search">
            <Icon name="search" />
            <input ref={searchInput} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a session or address" aria-label="Search sessions" />
          </label>
        </div>

        {!address ? (
          <div className="dash-empty">
            <h3>Connect to see your sessions.</h3>
            <p>Jobs you open, and jobs you work, show up here with the budget still locked.</p>
            <button type="button" className="btn-primary" onClick={() => void handleConnect()} disabled={connecting}>
              {connecting ? 'Connecting…' : 'Connect wallet'}
            </button>
          </div>
        ) : activeData && !activeData.contractsReady ? (
          <div className="dash-empty">
            <h3>{chain?.name ?? 'This testnet'} has no escrow in this build.</h3>
            <p>The wallet connection is real. Sessions appear after the escrow address is set for this network.</p>
          </div>
        ) : loading && !activeData ? (
          <div className="dash-loading" aria-label="Loading sessions"><i /><i /><i /></div>
        ) : !activeData ? (
          <div className="dash-empty">
            <h3>Couldn’t read this network.</h3>
            <p>Refresh once the testnet responds.</p>
            <button type="button" className="btn-primary" onClick={() => void refresh(address)}>Try again</button>
          </div>
        ) : activeData.error ? (
          <div className="dash-empty">
            <h3>Sessions didn’t load.</h3>
            <p>The testnet RPC didn’t answer. Try again in a moment.</p>
            <button type="button" className="btn-primary" onClick={() => void refresh(address)} disabled={loading}>Try again</button>
          </div>
        ) : visibleSessions.length > 0 ? (
          <div className="dash-session-list">
            {visibleSessions.map((session) => (
              <SessionRow key={session.sessionId} session={session} decimals={activeData.decimals} symbol={activeData.tokenSymbol} address={address} copied={copiedId === session.sessionId} onCopy={(id) => void copyToClipboard(id)} explorerUrl={explorerUrl} chainId={chainId} />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <div className="dash-empty">
            <h3>No sessions on this wallet.</h3>
            <p>Post a job and the locked budget shows up here.</p>
            <Link href="/jobs/new" className="btn-primary">Post a job</Link>
          </div>
        ) : (
          <div className="dash-empty">
            <h3>Nothing matches.</h3>
            <p>Try another status, or clear the search.</p>
            <button type="button" className="btn-ghost" onClick={() => { setFilter('all'); setQuery(''); }}>Clear</button>
          </div>
        )}
      </section>
    </main>
  );
}
