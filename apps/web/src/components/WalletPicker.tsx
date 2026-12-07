'use client';

import { useEffect, useState } from 'react';
import {
  discoverWallets,
  registerWalletPicker,
  type DiscoveredWallet,
} from '@/lib/wallets';
import '@/app/wallet-picker.css';

type Request = {
  wallets: DiscoveredWallet[];
  resolve: (wallet: DiscoveredWallet | null) => void;
};

export function WalletPickerHost() {
  const [request, setRequest] = useState<Request | null>(null);

  useEffect(() => registerWalletPicker((wallets) => new Promise((resolve) => {
    setRequest({ wallets, resolve });
  })), []);

  useEffect(() => {
    void discoverWallets();
  }, []);

  useEffect(() => {
    if (!request) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        request.resolve(null);
        setRequest(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request]);

  if (!request) return null;

  const close = (wallet: DiscoveredWallet | null) => {
    request.resolve(wallet);
    setRequest(null);
  };

  return (
    <div className="wallet-modal" role="dialog" aria-modal="true" aria-labelledby="wallet-picker-title">
      <button type="button" className="wallet-modal-backdrop" aria-label="Close" onClick={() => close(null)} />
      <div className="wallet-sheet">
        <p className="eyebrow">Installed</p>
        <h2 id="wallet-picker-title">Choose a wallet</h2>
        <p>These are the wallets this browser already has.</p>
        {request.wallets.length === 0 ? (
          <p className="wallet-empty">No wallet found in this browser. Install one, then try again.</p>
        ) : (
          <ul className="wallet-list">
            {request.wallets.map((wallet) => (
              <li key={wallet.id}>
                <button type="button" onClick={() => close(wallet)}>
                  {wallet.icon ? <img src={wallet.icon} alt="" /> : <span className="wallet-mark" aria-hidden="true">{wallet.name.slice(0, 1)}</span>}
                  <span>{wallet.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="wallet-cancel" onClick={() => close(null)}>Cancel</button>
      </div>
    </div>
  );
}
