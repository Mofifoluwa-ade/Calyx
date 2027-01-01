'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Github,
  LayoutDashboard,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { CalyxMark } from '@/components/CalyxBrand';
import { ChainLogo } from '@/components/ChainLogo';
import { isVerifiedOwner } from '@/lib/deployments';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useCalyx } from './CalyxProvider';
import { NetworkSwitcher } from './NetworkSwitcher';
import { shortAddress } from './utils';

const links = [
  { href: '/app', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/app/work', label: 'Work', icon: Briefcase, exact: false },
  { href: '/app/wallet', label: 'Wallet', icon: Wallet, exact: false },
  { href: '/app/wallet?view=payouts', label: 'Shield', icon: ShieldCheck, exact: true },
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

function WalletControl({ compact = false }: { compact?: boolean }) {
  const { address, connect, connecting, chain } = useCalyx();

  if (!address) {
    return (
      <button type="button" className="cx-wallet-btn" title="Connect wallet" onClick={() => void connect()} disabled={connecting}>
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
        {!compact && (
          <span className="cx-wallet-chain">
            <ChainLogo chainId={chain?.id ?? 0} size={11} /> {chain?.name ?? 'Testnet'}
          </span>
        )}
      </span>
    </Link>
  );
}

export function CalyxShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    chain,
    chainId,
    shieldKeys,
    lockShield,
    address,
    actionError,
    notice,
    setActionError,
    setNotice,
    refreshAll,
    loading,
    feedLoading,
  } = useCalyx();

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice, setNotice]);

  useEffect(() => {
    if (!actionError) return;
    const timer = window.setTimeout(() => setActionError(null), 8000);
    return () => window.clearTimeout(timer);
  }, [actionError, setActionError]);

  const navigation = links.filter(link => chainId !== 97 || link.label !== 'Shield');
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
            {navigation.map((link) => {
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
            {isVerifiedOwner(address) && (
              <Link href="/admin" className="cx-rail-link cx-rail-admin-link">
                <span className="cx-rail-icon"><ShieldCheck size={16} strokeWidth={1.8} /></span>
                Admin
                <span className="cx-rail-admin-tag">owner</span>
              </Link>
            )}
          </nav>
        </div>

        <div className="cx-rail-bottom">
          <div className="cx-network-card">
            <span><span className="cx-live-dot" /> Testnet only</span>
            <NetworkSwitcher placement="up" align="left" />
          </div>
          <div className="cx-rail-foot">
            <span>v0.1 · escrow</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <Link href="/docs">Docs</Link>
              <a href="https://github.com/Mofifoluwa-ade/Calyx" target="_blank" rel="noreferrer" aria-label="Calyx on GitHub">
                <Github size={13} />
              </a>
            </span>
          </div>
        </div>
      </aside>

      <div className="cx-main">
        <div className="cx-mobilebar">
          <Brand />
          <div className="cx-topbar-actions">
            <NetworkSwitcher compact align="right" placement="down" />
            <ThemeToggle />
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
                  <span className="cx-crumb-chain">
                    <ChainLogo chainId={chain.id} size={14} /> {chain.name}
                  </span>
                </>
              )}
            </div>
            <div className="cx-topbar-actions">
              {chainId !== 97 && (shieldKeys ?
                <button className="cx-btn cx-btn-ghost cx-btn-sm" onClick={lockShield}><ShieldCheck size={14} /> Lock worker keys</button> :
                <Link className="cx-btn cx-btn-ghost cx-btn-sm" href="/app/wallet?view=payouts"><ShieldCheck size={14} /> Worker keys locked</Link>)}
              <span className="cx-testnet-pill"><span className="cx-live-dot" /> Testnet</span>
              <ThemeToggle />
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

          {children}
        </div>
      </div>

      <nav className="cx-mobilenav" aria-label="App navigation" style={{ gridTemplateColumns: `repeat(${navigation.length},1fr)` }}>
        {navigation.map((link) => {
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

      {(actionError || notice) && (
        <div className="cx-toast-stack" aria-live="polite" aria-atomic="false">
          {actionError && (
            <div className="cx-toast cx-toast-error" role="alert">
              <AlertTriangle size={14} aria-hidden="true" />
              <p>{actionError}</p>
              <button type="button" onClick={() => setActionError(null)} aria-label="Dismiss error">
                <X size={13} />
              </button>
            </div>
          )}
          {notice && (
            <div className="cx-toast cx-toast-success" role="status">
              <CheckCircle2 size={14} aria-hidden="true" />
              <p>{notice}</p>
              <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notification">
                <X size={13} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
