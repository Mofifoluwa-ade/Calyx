'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Coins,
  EyeOff,
  ExternalLink,
  FileText,
  Github,
  Globe,
  Network,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import { getChain } from '@/lib/chains';
import { isVerifiedOwner } from '@/lib/deployments';
import { clearSessionNotes } from '@/lib/sessionNotes';
import {
  ANALYTICS_PREFERENCE_EVENT,
  analyticsOptedOut,
  browserSignalsOptOut,
  setAnalyticsOptOut,
} from '@/lib/activityClient';
import { ChainLogo } from '@/components/ChainLogo';
import { useCalyx } from './CalyxProvider';
import { NetworkSwitcher } from './NetworkSwitcher';
import { ShieldPanel } from './ShieldPanel';
import { faucetLabel, shortAddress, shortId } from './utils';

const TEST_TOKEN_LINKS: Array<{
  chainId: number;
  name: string;
  gas: string;
  token: string;
  note: string;
  links: Array<{ label: string; href: string }>;
}> = [
  {
    chainId: 42431,
    name: 'Tempo Moderato',
    gas: 'USD gas + OUSD',
    token: 'In-app faucet',
    note: 'The button calls tempo_fundAddress, funding OUSD and test gas together.',
    links: [{ label: 'Tempo faucet guide', href: 'https://tempo.com/developers/docs/quickstart/faucet' }],
  },
  {
    chainId: 46630,
    name: 'Robinhood Chain',
    gas: 'ETH',
    token: 'USDG',
    note: 'Claim USDG from Paxos and testnet ETH from the official Robinhood faucet.',
    links: [
      { label: 'Robinhood ETH faucet', href: 'https://faucet.testnet.chain.robinhood.com' },
      { label: 'Paxos USDG faucet', href: 'https://faucet.paxos.com/?network=robinhood' },
    ],
  },
  {
    chainId: 91342,
    name: 'Giwa Sepolia',
    gas: 'ETH',
    token: 'Mock tUSD',
    note: 'Mock tUSD is minted by the in-app faucet through the test-only MockTIP20 _mint function.',
    links: [
      { label: 'Official Giwa faucet', href: 'https://faucet.giwa.io/' },
      { label: 'Nodit faucet', href: 'https://faucet.lambda256.io/' },
    ],
  },
  {
    chainId: 99801,
    name: 'Elysium Testnet',
    gas: 'HYPE',
    token: 'Bridged USDC',
    note: 'Get test HYPE from Elysium, claim USDC on HyperEVM testnet from Circle, then bridge it.',
    links: [
      { label: 'Elysium HYPE faucet', href: 'https://testnet.elysium.kinetiq.xyz/faucet' },
      { label: 'HyperEVM → Elysium bridge', href: 'https://testnet.elysium.kinetiq.xyz/bridge' },
      { label: 'Circle USDC faucet', href: 'https://faucet.circle.com/' },
    ],
  },
  {
    chainId: 97,
    name: 'BNB Smart Chain Testnet',
    gas: 'tBNB',
    token: 'Tidepool test USDC',
    note: 'Tidepool drips 100 test USDC and 100 test USDT; the in-app faucet calls USDC faucet().',
    links: [
      { label: 'tBNB faucet', href: 'https://www.bnbchain.org/en/testnet-faucet' },
      { label: 'Tidepool faucet', href: 'https://app.usetidepool.tech/faucet' },
    ],
  },
];

function AnalyticsSetting() {
  const [state, setState] = useState<{ browser: boolean; optedOut: boolean } | null>(null);

  useEffect(() => {
    const read = () => setState({ browser: browserSignalsOptOut(), optedOut: analyticsOptedOut() });
    read();
    window.addEventListener(ANALYTICS_PREFERENCE_EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(ANALYTICS_PREFERENCE_EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, []);

  let status = 'Checking this browser…';
  if (state?.browser) status = 'Off: your browser sends Global Privacy Control or Do Not Track, so nothing is collected.';
  else if (state?.optedOut) status = 'Off in this browser. Nothing is collected.';
  else if (state) status = 'On: page and action counts, no wallet address, with a visitor id that changes every day.';

  return (
    <section className="cx-card cx-setting" style={{ alignItems: 'flex-start' }}>
      <div className="cx-setting-copy">
        <span className="cx-setting-icon"><EyeOff size={17} /></span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2>Usage analytics</h2>
          <p>
            {status}{' '}
            <Link href="/docs#privacy">What is collected</Link>
          </p>
        </div>
      </div>
      <div className="cx-setting-action">
        <button
          type="button"
          className="cx-btn cx-btn-ghost cx-btn-sm"
          disabled={!state || state.browser}
          onClick={() => setAnalyticsOptOut(!state?.optedOut)}
        >
          {state?.optedOut ? 'Turn analytics on' : 'Turn analytics off'}
        </button>
      </div>
    </section>
  );
}

export function SettingsView() {
  const {
    address,
    chain,
    chainId,
    walletChainId,
    contracts,
    connect,
    connecting,
    disconnect,
    requestFaucet,
    faucetLoading,
    needsNetworkSwitch,
    switchNetwork,
    switching,
    notes,
    reloadNotes,
  } = useCalyx();

  const [confirmClear, setConfirmClear] = useState(false);
  const noteList = Object.values(notes);
  const walletNetwork = walletChainId ? getChain(walletChainId) : null;
  const symbol = contracts?.tokenSymbol ?? 'tUSD';
  const ownerWallet = isVerifiedOwner(address);

  const clearNotes = () => {
    clearSessionNotes();
    reloadNotes();
    setConfirmClear(false);
  };

  return (
    <main className="cx-page">
      <header className="cx-page-head">
        <div className="cx-page-head-copy">
          <p className="cx-eyebrow">Settings · Testnet</p>
          <h1 className="cx-title">How this app <em>connects.</em></h1>
          <p className="cx-lead">
            Wallet, network, local briefs and the boundaries of the current testnet build.
          </p>
        </div>
      </header>

      <div className="cx-settings">
        <section className="cx-card cx-setting">
          <div className="cx-setting-copy">
            <span className="cx-setting-icon"><Wallet size={17} /></span>
            <div>
              <h2>Wallet connection</h2>
              <p>
                {address
                  ? `Connected as ${shortAddress(address)}. Calyx reads balances and sessions from this wallet.`
                  : 'Connect an EVM wallet to open, claim, and settle testnet sessions.'}
              </p>
            </div>
          </div>
          <div className="cx-setting-action">
            {address ? (
              <>
                <span className="cx-tag cx-mono" style={{ padding: '8px 10px' }}>{shortAddress(address)}</span>
                <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={disconnect}>
                  Disconnect
                </button>
              </>
            ) : (
              <button type="button" className="cx-btn cx-btn-primary" onClick={() => void connect()} disabled={connecting}>
                {connecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            )}
          </div>
        </section>

        {ownerWallet && (
          <section className="cx-card cx-setting">
            <div className="cx-setting-copy">
              <span className="cx-setting-icon"><ShieldCheck size={17} /></span>
              <div>
                <h2>Owner console</h2>
                <p>
                  This wallet is the verified contract owner. Open the admin console to manage token
                  allowlists and memo flags, protocol fees, verifier status and live site activity.
                </p>
              </div>
            </div>
            <div className="cx-setting-action">
              <Link href="/admin" className="cx-btn cx-btn-primary">
                <ShieldCheck size={14} /> Open admin
              </Link>
            </div>
          </section>
        )}

        {chainId === 97 ? <div className="cx-note">BSC Testnet uses Nym Private Agent Mode for agents. Browser escrow is public.</div> : <ShieldPanel compact />}
        <section className="cx-card cx-setting">
          <div className="cx-setting-copy">
            <span className="cx-setting-icon"><Network size={17} /></span>
            <div>
              <h2>Testnet network</h2>
              <p>
                App reads from <strong className="cx-chain-inline"><ChainLogo chainId={chainId} size={14} /> {chain?.name ?? 'an unsupported network'}</strong>
                {walletNetwork ? <>; the wallet is on <span className="cx-chain-inline"><ChainLogo chainId={walletNetwork.id} size={13} /> {walletNetwork.name}</span>.</> : walletChainId ? '; the wallet is on an unsupported network.' : '; connect a wallet to see its network.'}
              </p>
            </div>
          </div>
          <div className="cx-setting-action">
            <NetworkSwitcher align="right" placement="down" className="cx-settings-net" />
            <button
              type="button"
              className="cx-btn cx-btn-primary"
              onClick={() => void switchNetwork(chainId)}
              disabled={!address || switching || !needsNetworkSwitch}
            >
              {switching ? 'Switching…' : needsNetworkSwitch ? 'Add / switch network' : 'Wallet matches'}
            </button>
          </div>
        </section>

        <section className="cx-card cx-setting">
          <div className="cx-setting-copy">
            <span className="cx-setting-icon"><Coins size={17} /></span>
            <div>
              <h2>Test faucet</h2>
              <p>
                {chainId === 42431
                  ? 'Request OUSD and gas tokens from the official Tempo Moderato faucet. Testnet funds stay on this testnet.'
                  : chainId === 46630
                    ? 'Open the Paxos USDG faucet in a new tab, claim testnet USDG to this wallet, then return and refresh. Use the official Robinhood faucet for testnet ETH.'
                    : chainId === 99801
                      ? 'Elysium uses bridged testnet USDC. Claim test USDC on HyperEVM testnet from Circle, bridge it to Elysium, then refresh. The button opens the faucet.'
                      : chainId === 97
                        ? 'Request 100 Tidepool testnet USDC (no value) from the test token faucet. Get tBNB for gas from the official BNB Chain faucet. The faucet is unavailable when no token contract is configured.'
                        : `Request 1,000 ${symbol} from the test-only mint on ${chain?.name ?? 'this network'}. The faucet is unavailable when no token contract is configured.`}
              </p>
            </div>
          </div>
          <div className="cx-setting-action">
            <button
              type="button"
              className="cx-btn cx-btn-ghost"
              onClick={() => void requestFaucet()}
              disabled={!address || !contracts?.token || faucetLoading || needsNetworkSwitch}
            >
              {faucetLoading ? 'Requesting…' : faucetLabel(chainId, symbol)}
            </button>
          </div>
        </section>

        <section className="cx-card cx-setting" style={{ alignItems: 'flex-start' }}>
          <div className="cx-setting-copy" style={{ minWidth: 0, flex: 1 }}>
            <span className="cx-setting-icon"><Globe size={17} /></span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2>Test token links by network</h2>
              <p style={{ marginBottom: 10 }}>
                External faucets and bridges for gas and session tokens on every supported testnet.
              </p>
              <div className="cx-faucet-list">
                {TEST_TOKEN_LINKS.map((item) => (
                  <div className="cx-faucet-row" key={item.chainId}>
                    <div className="cx-faucet-chain">
                      <ChainLogo chainId={item.chainId} size={18} />
                      <div>
                        <strong>{item.name}</strong>
                        <small>{item.gas} · {item.token}</small>
                      </div>
                    </div>
                    <div className="cx-faucet-row-body">
                      <p>{item.note}</p>
                      <div className="cx-faucet-links">
                        {item.links.map((link) => (
                          <a
                            key={link.href}
                            href={link.href}
                            target="_blank"
                            rel="noreferrer"
                            className="cx-faucet-link"
                          >
                            {link.label} <ExternalLink size={11} />
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="cx-card cx-setting" style={{ alignItems: 'flex-start' }}>
          <div className="cx-setting-copy">
            <span className="cx-setting-icon" style={{ background: 'var(--cx-violet)', color: 'var(--cx-violet-ink)' }}>
              <FileText size={17} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <h2>Local briefs</h2>
              <p style={{ marginBottom: 10 }}>
                {noteList.length === 0
                  ? 'No written briefs are stored in this browser. The chain only holds task hashes.'
                  : `${noteList.length} written ${noteList.length === 1 ? 'brief is' : 'briefs are'} stored in this browser only. Clearing them does not touch any escrow session.`}
              </p>
              {noteList.length > 0 && (
                <div style={{ marginTop: 6 }}>
                  {noteList.slice(0, 5).map((note) => (
                    <div className="cx-note-item" key={note.sessionId}>
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note.title}</strong>
                        <span>{shortId(note.sessionId)} · chain {note.chainId}</span>
                      </div>
                      <Link href={`/app/work/${note.sessionId}?chain=${note.chainId}`} className="cx-btn cx-btn-quiet cx-btn-sm">
                        Open <ArrowUpRight size={12} />
                      </Link>
                    </div>
                  ))}
                  {noteList.length > 5 && (
                    <p style={{ margin: '10px 0 0', color: 'var(--cx-faint)', fontSize: 10 }}>
                      Showing 5 of {noteList.length}. Newer briefs replace older ones after 80 sessions.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="cx-setting-action">
            {confirmClear ? (
              <>
                <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={() => setConfirmClear(false)}>
                  Keep them
                </button>
                <button type="button" className="cx-btn cx-danger-btn cx-btn-sm" onClick={clearNotes}>
                  <Trash2 size={13} /> Clear all
                </button>
              </>
            ) : (
              <button
                type="button"
                className="cx-btn cx-btn-ghost cx-btn-sm"
                onClick={() => setConfirmClear(true)}
                disabled={noteList.length === 0}
              >
                <Trash2 size={13} /> Clear local briefs
              </button>
            )}
          </div>
        </section>

        <AnalyticsSetting />

        <section className="cx-card cx-setting" style={{ alignItems: 'flex-start' }}>
          <div className="cx-setting-copy">
            <span className="cx-setting-icon"><ShieldCheck size={17} /></span>
            <div>
              <h2>Testnet boundaries</h2>
              <p>
                Calyx only supports configured testnets. The requester signs vouchers and only the worker
                can submit a partial voucher below the full budget; the escrow does not check a verifier
                attestation. Mainnet transactions are intentionally unavailable.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 10 }}>
                <Link href="/docs" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--cx-green)', fontSize: 10, fontWeight: 800 }}>
                  <BookOpen size={13} /> Documentation
                </Link>
                <a href="https://github.com/Mofifoluwa-ade/Calyx" target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--cx-green)', fontSize: 10, fontWeight: 800 }}>
                  <Github size={13} /> Repository
                </a>
                <a href="https://usecalyx.xyz/llms.txt" target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--cx-green)', fontSize: 10, fontWeight: 800 }}>
                  <Globe size={13} /> Agent feed docs
                </a>
                <a href="https://usecalyx.xyz/" target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--cx-green)', fontSize: 10, fontWeight: 800 }}>
                  <ExternalLink size={13} /> Public site
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="cx-note" style={{ marginTop: 2 }}>
          <span className="cx-note-mark">i</span>
          <span>
            <strong>What this app keeps.</strong> The selected network, connected wallet and written briefs live in this browser. Escrow state, balances and sessions come from the chain. Nothing here is a mock.
          </span>
        </section>
      </div>
    </main>
  );
}
