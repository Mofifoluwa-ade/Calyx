'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Network, Wallet } from 'lucide-react';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';
import { connectInstalledWallet, getConnectedAddress, getWalletProvider, subscribeActiveWallet } from '@/lib/session';
import type { Address } from 'viem';

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function SettingsView() {
  const [address, setAddress] = useState<Address | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [targetChainId, setTargetChainId] = useState(DEFAULT_CHAIN.id);
  const [connecting, setConnecting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [walletStamp, setWalletStamp] = useState(0);

  useEffect(() => subscribeActiveWallet(() => setWalletStamp((value) => value + 1)), []);

  useEffect(() => {
    const provider = getWalletProvider();
    if (!provider) return;

    let mounted = true;
    const syncAccount = (accounts: string[]) => {
      if (mounted) setAddress((accounts[0] as Address) ?? null);
    };
    const syncChain = (hexChainId: string) => {
      const nextId = Number.parseInt(hexChainId, 16);
      if (!mounted || !Number.isFinite(nextId)) return;
      setWalletChainId(nextId);
      if (getChain(nextId)?.testnet) setTargetChainId(nextId);
    };

    void getConnectedAddress(provider).then((account) => {
      if (mounted) setAddress(account);
    }).catch(() => undefined);
    void provider.request({ method: 'eth_chainId' }).then((chainId) => {
      if (mounted) syncChain(String(chainId));
    }).catch(() => undefined);

    provider.on?.('accountsChanged', syncAccount);
    provider.on?.('chainChanged', syncChain);
    return () => {
      mounted = false;
      provider.removeListener?.('accountsChanged', syncAccount);
      provider.removeListener?.('chainChanged', syncChain);
    };
  }, [walletStamp]);

  const handleConnect = async () => {
    setError(null);
    setConnecting(true);
    try {
      const account = await connectInstalledWallet();
      setAddress(account);
      const provider = getWalletProvider();
      const chainId = await provider?.request({ method: 'eth_chainId' });
      if (chainId) {
        const nextId = Number.parseInt(String(chainId), 16);
        setWalletChainId(nextId);
        if (getChain(nextId)?.testnet) setTargetChainId(nextId);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Wallet connection failed.');
    } finally {
      setConnecting(false);
    }
  };

  const handleSwitch = async () => {
    const provider = getWalletProvider();
    const target = getChain(targetChainId);
    if (!provider || !target?.testnet) {
      setError('Connect an EVM wallet and select a supported testnet.');
      return;
    }

    setError(null);
    setSwitching(true);
    const params = [{ chainId: `0x${target.id.toString(16)}` }];
    try {
      try {
        await provider.request({ method: 'wallet_switchEthereumChain', params });
      } catch (cause) {
        if ((cause as { code?: number })?.code !== 4902) throw cause;
        await provider.request({
          method: 'wallet_addEthereumChain',
          params: [{
            chainId: `0x${target.id.toString(16)}`,
            chainName: target.name,
            nativeCurrency: target.nativeCurrency,
            rpcUrls: target.rpcUrls.default.http,
            blockExplorerUrls: target.blockExplorers ? [target.blockExplorers.default.url] : undefined,
          }],
        });
        await provider.request({ method: 'wallet_switchEthereumChain', params });
      }
      const activeChain = await provider.request({ method: 'eth_chainId' });
      setWalletChainId(Number.parseInt(String(activeChain), 16));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not switch networks.');
    } finally {
      setSwitching(false);
    }
  };

  const activeNetwork = walletChainId ? getChain(walletChainId) : undefined;
  const targetNetwork = getChain(targetChainId);
  const explorerUrl = activeNetwork?.blockExplorers?.default.url;

  return (
    <main className="settings-view">
      <section className="settings-card settings-card-detail">
        <div className="settings-card-copy">
          <span className="settings-icon" aria-hidden="true"><Wallet size={19} /></span>
          <div>
            <h2>Wallet connection</h2>
            <p>{address ? 'This wallet is connected to Calyx.' : 'Connect an EVM wallet to view and create testnet sessions.'}</p>
          </div>
        </div>
        <div className="settings-card-action">
          {address ? <span className="settings-address" title={address}>{shortAddress(address)}</span> : <button type="button" className="btn-primary" onClick={() => void handleConnect()} disabled={connecting}>{connecting ? 'Connecting…' : 'Connect wallet'}</button>}
        </div>
      </section>

      <section className="settings-card settings-card-detail">
        <div className="settings-card-copy">
          <span className="settings-icon" aria-hidden="true"><Network size={19} /></span>
          <div>
            <h2>Testnet network</h2>
            <p>{activeNetwork ? `Wallet network: ${activeNetwork.name}` : walletChainId ? 'Wallet is on an unsupported network.' : 'Choose which supported testnet to use.'}</p>
          </div>
        </div>
        <div className="settings-card-action settings-network-action">
          <label className="sr-only" htmlFor="settings-network">Target testnet</label>
          <select id="settings-network" value={targetChainId} onChange={(event) => setTargetChainId(Number(event.target.value))}>
            {SUPPORTED_CHAINS.map((chain) => <option key={chain.id} value={chain.id}>{chain.name}</option>)}
          </select>
          <button type="button" className="btn-primary" onClick={() => void handleSwitch()} disabled={switching || !address}>{switching ? 'Switching…' : `Switch to ${targetNetwork?.name ?? 'testnet'}`}</button>
        </div>
      </section>

      {error && <p className="settings-error" role="alert">{error}</p>}

      <section className="settings-note">
        <span className="settings-note-mark">i</span>
        <div>
          <h2>Testnet only</h2>
          <p>Calyx currently supports Robinhood Chain Testnet, Tempo Moderato, Giwa Sepolia and Elysium Testnet. Mainnets are intentionally unavailable.</p>
          {explorerUrl && <a href={explorerUrl} target="_blank" rel="noreferrer">Open active explorer <ExternalLink size={13} /></a>}
        </div>
      </section>

      <div className="settings-footer"><span>Need your balances and escrow activity?</span><Link href="/dashboard">Open dashboard <ExternalLink size={13} /></Link></div>
    </main>
  );
}
