'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';
import { connectInstalledWallet, getConnectedAddress, getWalletProvider, loadDashboardData, requestTestTokensOnChain, formatToken, subscribeActiveWallet, type DashboardData } from '@/lib/session';

function shortAddress(value: string) {
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
}

export default function WalletPage() {
  const [chainId, setChainId] = useState(DEFAULT_CHAIN.id);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [walletStamp, setWalletStamp] = useState(0);

  const refresh = useCallback(async (account?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const next = await loadDashboardData({ chainId, address: account as `0x${string}` | null | undefined });
      setData(next);
      if (next.error) setError(next.error);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read wallet data from this network.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [chainId]);

  useEffect(() => subscribeActiveWallet(() => setWalletStamp((value) => value + 1)), []);

  useEffect(() => {
    let active = true;
    void getConnectedAddress().then((account) => {
      if (active) void refresh(account);
    });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    const provider = getWalletProvider();
    if (!provider?.on) return;
    const onAccounts = (accounts: string[]) => { void refresh(accounts[0] ?? null); };
    const onChain = (hex: string) => {
      const nextId = Number.parseInt(hex, 16);
      if (getChain(nextId)) setChainId(nextId);
    };
    provider.on('accountsChanged', onAccounts);
    provider.on('chainChanged', onChain);
    return () => {
      provider.removeListener?.('accountsChanged', onAccounts);
      provider.removeListener?.('chainChanged', onChain);
    };
  }, [refresh, walletStamp]);

  const address = data?.address ?? null;
  const chain = getChain(chainId);
  const sessions = data?.sessions ?? [];
  const open = sessions.filter((session) => session.state === 1);
  const locked = open.reduce((sum, session) => sum + (session.maxDeposit - session.claimedAmount), 0n);
  const released = sessions.reduce((sum, session) => sum + session.claimedAmount, 0n);

  const handleConnect = async () => {
    setConnecting(true);
    setError(null);
    try {
      const account = await connectInstalledWallet();
      await refresh(account);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Wallet connection failed.');
    } finally {
      setConnecting(false);
    }
  };

  const handleFaucet = async () => {
    setFaucetLoading(true);
    setError(null);
    setNotice(null);
    try {
      await requestTestTokensOnChain({ chainId });
      await refresh(address);
      setNotice('Test tokens requested. Your balance will update when the network confirms the transaction.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The test-token faucet request failed.');
    } finally {
      setFaucetLoading(false);
    }
  };

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">Wallet · Testnet</div>
          <h1>Wallet activity</h1>
          <p className="page-sub">Balances and escrow activity are read from the selected testnet. No simulated funds are shown here.</p>
        </div>
        <button className="btn-primary" type="button" onClick={() => void refresh(address)} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      <section className="form-card" aria-label="Wallet and network">
        <div className="field-row">
          <label className="field">
            <span>Network</span>
            <select value={chainId} onChange={(event) => setChainId(Number(event.target.value))}>
              {SUPPORTED_CHAINS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <div className="field">
            <span>Connected wallet</span>
            {address ? <strong className="mono">{shortAddress(address)}</strong> : <button type="button" className="btn-ghost" onClick={() => void handleConnect()} disabled={connecting}>{connecting ? 'Connecting…' : 'Connect wallet'}</button>}
          </div>
        </div>
        {chain && <p className="form-note">Network: {chain.name} · Chain ID {chain.id}. Mainnet transactions are not enabled.</p>}
      </section>

      {error && <div className="settings-error" role="alert">{error}</div>}
      {notice && <div className="settings-note" role="status">{notice}</div>}

      <section className="wallet-hero" aria-live="polite">
        <div className="eyebrow">Token balance</div>
        <div className="wallet-amount">{loading ? 'Loading…' : data?.tokenBalance !== null && data?.tokenBalance !== undefined ? formatToken(data.tokenBalance, data.decimals, data.tokenSymbol) : '—'}</div>
        <div className="wallet-sub">{address ? 'On-chain test-token balance' : 'Connect a wallet to view your balance'}</div>
        <div className="wallet-meta">
          <span>{open.length} open sessions</span><span>·</span>
          <span>{chain?.name ?? 'Unsupported network'}</span>
        </div>
        {data?.contractsReady && address && <button type="button" className="btn-primary" onClick={() => void handleFaucet()} disabled={faucetLoading}>{faucetLoading ? 'Requesting…' : `Get 1,000 ${data.tokenSymbol}`}</button>}
        {!data?.contractsReady && <p className="form-note">The test-token faucet is unavailable until a token contract is deployed and configured on this network.</p>}
      </section>

      <section className="section">
        <div className="section-head"><h2>Escrow overview</h2></div>
        <div className="wallet-summary-grid">
          <article className="card"><span className="muted">Currently locked</span><strong>{loading ? '—' : data?.contractsReady && address ? formatToken(locked, data.decimals, data.tokenSymbol) : '—'}</strong></article>
          <article className="card"><span className="muted">Released to workers</span><strong>{loading ? '—' : data?.contractsReady && address ? formatToken(released, data.decimals, data.tokenSymbol) : '—'}</strong></article>
          <article className="card"><span className="muted">Sessions found</span><strong>{loading ? '—' : address && data?.contractsReady ? sessions.length : '—'}</strong></article>
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Recent escrow sessions</h2><Link href="/dashboard" className="small-link">Open dashboard →</Link></div>
        {!address ? <div className="empty"><p>Connect your wallet to load its escrow sessions.</p><button type="button" className="btn-primary" onClick={() => void handleConnect()} disabled={connecting}>Connect wallet</button></div>
          : !data?.contractsReady ? <div className="empty"><p>No session data is available because this network has no configured Calyx deployment.</p></div>
          : sessions.length === 0 && !loading ? <div className="empty"><p>No escrow sessions were found for this wallet on {chain?.name}.</p><Link href="/jobs/new" className="btn-primary">Open a testnet session</Link></div>
          : <div className="activity-list">{sessions.slice(0, 10).map((session) => <div className="activity-row" key={session.sessionId}><div className="activity-body"><div className="activity-label">{session.sessionId.slice(0, 10)}…{session.sessionId.slice(-6)}</div><div className="activity-time">{session.state === 1 ? 'Open' : session.state === 2 ? 'Settled' : session.state === 3 ? 'Refunded' : 'Unknown'} · {new Date(Number(session.expiryTimestamp) * 1000).toLocaleDateString()}</div></div><strong>{formatToken(session.maxDeposit, data!.decimals, data!.tokenSymbol)}</strong></div>)}</div>}
      </section>
    </main>
  );
}
