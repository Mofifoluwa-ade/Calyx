'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowUpRight,
  Briefcase,
  Github,
  LayoutDashboard,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  Wallet,
} from 'lucide-react';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';
import { CalyxMark } from '@/components/CalyxBrand';
import { useCalyx } from './CalyxProvider';
import { shortAddress } from './utils';

const links = [
  { href: '/app', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/app/work', label: 'Work', icon: Briefcase, exact: false },
  { href: '/app/wallet', label: 'Wallet', icon: Wallet, exact: false },
  { href: '/app/settings', label: 'Settings', icon: Settings, exact: false },
];

const pageNames: Record<string, string> = {
  '/app': 'Overview',
  '/app/work': 'Work board',
  '/app/new': 'New session',
  '/app/wallet': 'Wallet',
  '/app/settings': 'Settings',
};

function Brand() {
  return (
    <Link href="/app" className="cx-rail-brand" aria-label="Calyx app home">
      <CalyxMark size={38} tone="mint" />
      <span className="cx-brand-word">
        <strong>calyx</strong>
        <span>app</span>
      </span>
    </Link>
  );
}

function NetworkPicker({ compact = false }: { compact?: boolean }) {
  const { chainId, selectNetwork } = useCalyx();
  const chain = getChain(chainId) ?? DEFAULT_CHAIN;

  return (
    <select
      className={compact ? 'cx-select' : 'cx-network-select'}
      aria-label="Network the app reads"
      value={chainId}
      onChange={(event) => void selectNetwork(Number(event.target.value))}
    >
      {SUPPORTED_CHAINS.map((item) => (
        <option key={item.id} value={item.id}>{item.name}</option>
      ))}
      {!getChain(chainId) && <option value={chainId}>{chain.name}</option>}
    </select>
  );
}

function WalletControl({ compact = false }: { compact?: boolean }) {
  const { address, connect, connecting, chain } = useCalyx();

  if (!address) {
    return (
      <button type="button" className="cx-wallet-btn" onClick={() => void connect()} disabled={connecting}>
        <span className="cx-wallet-avatar" aria-hidden="true">
          {connecting ? <Loader2 size={13} className="cx-spin" /> : <Wallet size={14} />}
        </span>
        <span className="cx-wallet-meta">
          <strong>{connecting ? 'Connecting…' : 'Connect'}</strong>
          {!compact && <span>Wallet</span>}
        </span>
      </button>
    );
  }

  return (
    <Link href="/app/wallet" className="cx-wallet-btn" title="Open wallet">
      <span className="cx-wallet-avatar" aria-hidden="true">
        {address.slice(2, 4).toUpperCase()}
      </span>
      <span className="cx-wallet-meta">
        <strong>{shortAddress(address)}</strong>
        {!compact && <span>{chain?.name ?? 'Testnet'}</span>}
      </span>
    </Link>
  );
}

export function CalyxShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    chain,
    address,
    actionError,
    notice,
    setActionError,
    setNotice,
    refreshAll,
    loading,
    feedLoading,
  } = useCalyx();

  const isActive = (href: string, exact: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const pageName = pathname.startsWith('/app/work/')
    ? 'Session'
    : pageNames[pathname] ?? 'App';

  return (
    <div className="cx-root">
      <aside className="cx-rail">
        <Brand />

        <Link href="/app/new" className="cx-btn cx-btn-mint cx-btn-block">
          <Plus size={15} /> New session
        </Link>

        <div>
          <p className="cx-rail-label">Workspace</p>
          <nav className="cx-rail-nav" aria-label="App navigation">
            {links.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive(link.href, link.exact) ? 'page' : undefined}
                  className={isActive(link.href, link.exact) ? 'cx-rail-link active' : 'cx-rail-link'}
                >
                  <span className="cx-rail-icon"><Icon size={16} strokeWidth={1.8} /></span>
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="cx-rail-bottom">
          <div className="cx-network-card">
            <span><span className="cx-live-dot" /> Testnet only</span>
            <strong>{chain?.name ?? 'Unsupported network'}</strong>
            <small>Chain {chain?.id ?? '—'}</small>
            <NetworkPicker />
          </div>
          <div className="cx-rail-foot">
            <span>v0.1 · escrow</span>
            <a href="https://github.com/Mofifoluwa-ade/Calyx" target="_blank" rel="noreferrer" aria-label="Calyx on GitHub">
              <Github size={13} />
            </a>
          </div>
        </div>
      </aside>

      <div className="cx-main">
        <div className="cx-mobilebar">
          <Brand />
          <div className="cx-topbar-actions">
            <NetworkPicker compact />
            <button
              type="button"
              className="cx-icon-btn"
              onClick={() => void refreshAll()}
              disabled={loading || feedLoading}
              aria-label="Refresh chain data"
              title="Refresh chain data"
            >
              <RefreshCw size={15} className={loading || feedLoading ? 'cx-spin' : ''} />
            </button>
            <WalletControl compact />
          </div>
        </div>

        <div className="cx-main-inner">
          <header className="cx-topbar">
            <div className="cx-crumb">
              <span>App</span>
              <span className="cx-crumb-sep">/</span>
              <strong>{pageName}</strong>
              {address && chain && (
                <>
                  <span className="cx-crumb-sep">·</span>
                  <span>{chain.name}</span>
                </>
              )}
            </div>
            <div className="cx-topbar-actions">
              <span className="cx-testnet-pill"><span className="cx-live-dot" /> Testnet</span>
              <button
                type="button"
                className="cx-icon-btn"
                onClick={() => void refreshAll()}
                disabled={loading || feedLoading}
                aria-label="Refresh chain data"
                title="Refresh chain data"
              >
                <RefreshCw size={15} className={loading || feedLoading ? 'cx-spin' : ''} />
              </button>
              <WalletControl />
            </div>
          </header>

          {actionError && (
            <div className="cx-alert" role="alert" style={{ marginTop: 14 }}>
              <p>{actionError}</p>
              <button type="button" onClick={() => setActionError(null)}>Dismiss</button>
            </div>
          )}

          {notice && (
            <div className="cx-success" role="status" style={{ marginTop: 14 }}>
              <p>{notice}</p>
              <button type="button" onClick={() => setNotice(null)}>Dismiss</button>
            </div>
          )}

          {children}

          <footer className="cx-footer">
            <span>Calyx coordinates work budgets through testnet escrow sessions.</span>
            <span style={{ display: 'inline-flex', gap: 14 }}>
              <Link href="/brand">Brand</Link>
              <Link href="/app/settings">Settings</Link>
              <a href="https://calyx-inky.vercel.app/llms.txt" target="_blank" rel="noreferrer">
                Agent feed <ArrowUpRight size={11} style={{ verticalAlign: '-1px' }} />
              </a>
            </span>
          </footer>
        </div>
      </div>

      <nav className="cx-mobilenav" aria-label="App navigation">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive(link.href, link.exact) ? 'page' : undefined}
              className={isActive(link.href, link.exact) ? 'active' : ''}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{link.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
