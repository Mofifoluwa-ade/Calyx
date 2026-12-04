'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Network, Wallet, LogOut } from 'lucide-react';
import { useAccount, useDisconnect, useSwitchChain } from 'wagmi';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';
import { connectWallet } from '@/lib/session';
import { reownProjectId } from '@/lib/walletkit';

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function SettingsView() {
  const { address, chainId, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending } = useSwitchChain();
  const [targetChainId, setTargetChainId] = useState<number>(DEFAULT_CHAIN.id);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (chainId && getChain(chainId)) setTargetChainId(chainId);
  }, [chainId]);

  const handleConnect = async () => {
    setError(null);
    setConnecting(true);
    try { await connectWallet(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Wallet connection could not be opened.'); }
    finally { setConnecting(false); }
  };

  const handleSwitch = async () => {
    setError(null);
    try {
      await switchChainAsync({ chainId: targetChainId as (typeof SUPPORTED_CHAINS)[number]['id'] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not switch networks.');
    }
  };

  const activeNetwork = chainId ? getChain(chainId) : undefined;
  const targetNetwork = getChain(targetChainId);
  const explorerUrl = activeNetwork?.blockExplorers?.default.url;

  return (
    <main className="settings-view">
      <section className="settings-card settings-card-detail">
        <div className="settings-card-copy">
          <span className="settings-icon" aria-hidden="true"><Wallet size={19} /></span>
          <div>
            <h2>Wallet connection</h2>
            <p>{isConnected && address ? 'Your wallet is connected through Reown AppKit.' : 'Connect with WalletConnect or a supported browser wallet.'}</p>
          </div>
        </div>
        <div className="settings-card-action">
          {isConnected && address ? <><span className="settings-address" title={address}>{shortAddress(address)}</span><button type="button" className="btn-ghost" onClick={() => disconnect()}><LogOut size={14}/> Disconnect</button></> : <button type="button" className="btn-primary" onClick={() => void handleConnect()} disabled={connecting || !reownProjectId}>{connecting ? 'Opening wallet selector…' : 'Connect wallet'}</button>}
        </div>
      </section>

      <section className="settings-card settings-card-detail">
        <div className="settings-card-copy">
          <span className="settings-icon" aria-hidden="true"><Network size={19} /></span>
          <div>
            <h2>Testnet network</h2>
            <p>{activeNetwork ? `Wallet network: ${activeNetwork.name}` : chainId ? 'Wallet is on an unsupported network.' : 'Choose which supported testnet to use.'}</p>
          </div>
        </div>
        <div className="settings-card-action settings-network-action">
          <label className="sr-only" htmlFor="settings-network">Target testnet</label>
          <select id="settings-network" value={targetChainId} onChange={(event) => setTargetChainId(Number(event.target.value))}>
            {SUPPORTED_CHAINS.map((chain) => <option key={chain.id} value={chain.id}>{chain.name}</option>)}
          </select>
          <button type="button" className="btn-primary" onClick={() => void handleSwitch()} disabled={!isConnected || isPending}>{isPending ? 'Switching…' : `Switch to ${targetNetwork?.name ?? 'testnet'}`}</button>
        </div>
      </section>

      {!reownProjectId && <p className="settings-error" role="status">WalletConnect needs a Reown project ID. Configure NEXT_PUBLIC_REOWN_PROJECT_ID in the web app environment.</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}

      <section className="settings-note">
        <span className="settings-note-mark">i</span>
        <div>
          <h2>Testnet only</h2>
          <p>Calyx currently supports Robinhood Chain Testnet, Tempo Moderato, Giwa Sepolia and Elysium Testnet. Mainnets are intentionally unavailable. Wallet connection is powered by Reown AppKit and WalletConnect.</p>
          {explorerUrl && <a href={explorerUrl} target="_blank" rel="noreferrer">Open active explorer <ExternalLink size={13} /></a>}
        </div>
      </section>

      <div className="settings-footer"><span>Need your balances and escrow activity?</span><Link href="/wallet">Open wallet <ExternalLink size={13} /></Link></div>
    </main>
  );
}
