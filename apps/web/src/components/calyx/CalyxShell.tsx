'use client';

import { Suspense, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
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
import { isVerifiedOwner } from '@/lib/deployments';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useCalyx } from './CalyxProvider';
import { NetworkSwitcher } from './NetworkSwitcher';
import { shortAddress } from './utils';

const SHIELD_HREF = '/app/wallet?view=payouts';

const links = [
  { href: '/app', label: 'Overview', icon: LayoutDashboard },
  { href: '/app/work', label: 'Work', icon: Briefcase },
  { href: '/app/wallet', label: 'Wallet', icon: Wallet },
  { href: SHIELD_HREF, label: 'Shield', icon: ShieldCheck },
  { href: '/app/settings', label: 'Settings', icon: Settings },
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
      <CalyxMark size={36} className="cx-mark-day" />
      <CalyxMark size={36} tone="mint" className="cx-mark-night" aria-hidden="true" />
      <span className="cx-brand-word">
        <strong>calyx</strong>
      </span>
    </Link>
  );
}

/** Shield is a view of the wallet page, so the query decides which of the two is current. */
function isCurrent(href: string, pathname: string, view: string | null) {
  const shield = pathname === '/app/wallet' && view === 'payouts';
  if (href === SHIELD_HREF) return shield;
  if (href === '/app') return pathname === href;
  if (href === '/app/wallet' && shield) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinks({ variant, view }: { variant: 'rail' | 'tabs'; view: string | null }) {
  const pathname = usePathname();
  const { chainId } = useCalyx();
  const base = variant === 'rail' ? 'cx-rail-link' : '';
  return (
    <>
      {links.filter((link) => chainId !== 97 || link.href !== SHIELD_HREF).map((link) => {
        const Icon = link.icon;
        const active = isCurrent(link.href, pathname, view);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={`${base} ${active ? 'active' : ''}`.trim()}
          >
            <Icon size={variant === 'rail' ? 18 : 21} strokeWidth={1.8} />
            <span>{link.label}</span>
          </Link>
        );
      })}
    </>
  );
}

function CurrentNavLinks({ variant }: { variant: 'rail' | 'tabs' }) {
  return <NavLinks variant={variant} view={useSearchParams().get('view')} />;
}

function Navigation({ variant }: { variant: 'rail' | 'tabs' }) {
  return (
    <Suspense fallback={<NavLinks variant={variant} view={null} />}>
      <CurrentNavLinks variant={variant} />
    </Suspense>
  );
}

/** App / Work board / Session: every step but the last is a link back. */
function Crumb({ view }: { view: string | null }) {
  const pathname = usePathname();
  const inSession = pathname.startsWith('/app/work/');
  const current = inSession ? 'Session'
    : isCurrent(SHIELD_HREF, pathname, view) ? 'Shield'
    : pageNames[pathname];
  return (
    <nav className="cx-crumb" aria-label="Breadcrumb">
      <ol>
        <li><Link href="/app">App</Link></li>
        {inSession && <li><Link href="/app/work">Work board</Link></li>}
        {current && <li aria-current="page">{current}</li>}
      </ol>
    </nav>
  );
}

function CurrentCrumb() {
  return <Crumb view={useSearchParams().get('view')} />;
}

function WalletControl() {
  const { address, connect, connecting } = useCalyx();

  if (!address) {
    return (
      <button type="button" className="cx-wallet-btn" onClick={() => void connect()} disabled={connecting} aria-label="Connect wallet">
        {connecting && <Loader2 size={16} className="cx-spin" />}
        {connecting ? 'Connecting…' : 'Connect'}
      </button>
    );
  }

  return (
    <Link href="/app/wallet" className="cx-wallet-btn is-connected" title="Open wallet">
      <span className="cx-live-dot" /> {shortAddress(address)}
    </Link>
  );
}

function RefreshButton() {
  const { refreshAll, loading, feedLoading } = useCalyx();
  const busy = loading || feedLoading;
  return (
    <button
      type="button"
      className="cx-icon-btn"
      onClick={() => void refreshAll()}
      disabled={busy}
      aria-label="Refresh chain data"
      title="Refresh chain data"
    >
      <RefreshCw size={17} className={busy ? 'cx-spin' : ''} />
    </button>
  );
}

export function CalyxShell({ children }: { children: React.ReactNode }) {
  const {
    chainId,
    shieldKeys,
    lockShield,
    address,
    actionError,
    notice,
    setActionError,
    setNotice,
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

  return (
    <div className="cx-root">
      <aside className="cx-rail">
        <div>
          <Brand />
          <Link href="/app/new" className="cx-btn cx-btn-primary cx-btn-block">
            <Plus size={17} /> New session
          </Link>
        </div>

        <nav className="cx-rail-nav" aria-label="App navigation">
          <Navigation variant="rail" />
          {isVerifiedOwner(address) && (
            <Link href="/admin" className="cx-rail-link">
              <ShieldCheck size={18} strokeWidth={1.8} />
              Admin
              <span className="cx-rail-admin-tag">owner</span>
            </Link>
          )}
        </nav>

        <div className="cx-rail-bottom">
          <div className="cx-slip is-deep cx-net-slip">
            <div className="cx-part cx-part-top">
              <p title="Tokens here have no value."><span className="cx-live-dot" /> Testnet only</p>
              <NetworkSwitcher placement="up" align="left" />
            </div>
            <div className="cx-part cx-part-foot cx-rail-foot">
              <Link href="/docs">Docs</Link>
              <Link href="/whitepaper">Whitepaper</Link>
              <a href="https://github.com/Mofifoluwa-ade/Calyx" target="_blank" rel="noreferrer" aria-label="Calyx on GitHub">
                <Github size={17} />
              </a>
            </div>
          </div>
        </div>
      </aside>

      <div className="cx-main">
        <div className="cx-mobilebar">
          <Brand />
          <div className="cx-topbar-actions">
            <NetworkSwitcher compact align="right" placement="down" />
            <ThemeToggle />
            <RefreshButton />
            <WalletControl />
          </div>
        </div>

        <header className="cx-topbar">
          <Suspense fallback={<Crumb view={null} />}>
            <CurrentCrumb />
          </Suspense>
          <div className="cx-topbar-actions">
            {shieldKeys && (
              <button type="button" className="cx-btn cx-btn-quiet cx-btn-sm" onClick={lockShield}>
                <ShieldCheck size={16} /> Lock worker keys
              </button>
            )}
            <ThemeToggle />
            <RefreshButton />
            <WalletControl />
          </div>
        </header>

        <div className="cx-main-inner">{children}</div>
      </div>

      <nav className="cx-mobilenav" aria-label="App navigation" style={{ gridTemplateColumns: `repeat(${chainId === 97 ? 4 : 5},1fr)` }}>
        <Navigation variant="tabs" />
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
