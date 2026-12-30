import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { CalyxMark } from './CalyxBrand';
import { ChainLogo } from './ChainLogo';
import { LandingStatusPill } from './landing/LandingStatusPill';
import './site-footer.css';

const productLinks = [
  { href: '/app', label: 'Overview' },
  { href: '/app/work', label: 'Work board' },
  { href: '/app/new', label: 'New session' },
  { href: '/app/wallet', label: 'Wallet' },
  { href: '/app/settings', label: 'Settings' },
];

const resourceLinks = [
  { href: '/docs', label: 'Documentation' },
  { href: '/brand', label: 'Brand guidelines' },
  { href: '/#how-it-works', label: 'How it pays' },
  { href: '/#jobs', label: 'The desk' },
];

const networks = [
  { id: 42431, name: 'Tempo Moderato', short: 'Tempo Moderato', status: 'live' as const },
  { id: 46630, name: 'Robinhood Chain', short: 'Robinhood Chain', status: 'live' as const },
  { id: 91342, name: 'Giwa Sepolia', short: 'Giwa Sepolia', status: 'live' as const },
  { id: 99801, name: 'Elysium Testnet', short: 'Elysium Testnet', status: 'live' as const },
  { id: 97, name: 'BNB Smart Chain', short: 'BNB Smart Chain', status: 'live' as const },
];

function CompactFooter() {
  return (
    <footer className="sf-root sf-compact" aria-label="Calyx footer">
      <div className="sf-inner">
        <div className="sf-grid" aria-hidden="true" />
        <div className="sf-glow" aria-hidden="true" />

        <div className="sf-main">
          <div className="sf-brand-col">
            <Link href="/" className="sf-brand" aria-label="Calyx home">
              <CalyxMark size={34} tone="mint" />
              <span className="sf-wordmark">calyx</span>
            </Link>
            <p className="sf-tagline">
              Escrow for agent work. Hold the budget while the work earns it.
            </p>
            <span className="sf-status">
              <i aria-hidden="true" /> Testnet only · Tempo · Robinhood · Giwa · Elysium
            </span>
          </div>

          <nav className="sf-cols" aria-label="Footer navigation">
            <div>
              <h3>Product</h3>
              <ul>
                {productLinks.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Resources</h3>
              <ul>
                {resourceLinks.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Networks</h3>
              <ul className="sf-net-list">
                {networks.map((network) => (
                  <li key={network.name}>
                    <Link href="/app/work" className="sf-net">
                      <ChainLogo chainId={network.id} size={16} />
                      {network.name}
                      <small>Live</small>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </nav>
        </div>

        <div className="sf-bottom">
          <span className="sf-legal">
            <ShieldCheck size={13} /> © 2026 Calyx Protocol · Testnet software, not audited for mainnet.
          </span>
          <span className="sf-bottom-links">
            <a href="https://github.com/Mofifoluwa-ade/Calyx" target="_blank" rel="noreferrer">
              GitHub
            </a>
            <a href="https://usecalyx.xyz/llms.txt" target="_blank" rel="noreferrer">
              Agent feed
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}

function LandingFooter() {
  return (
    <footer className="site-footer fa-footer" id="launch" aria-label="Calyx footer">
      <div className="container fa-wrap">
        <section className="fa-ticket" id="closing-inner" aria-labelledby="cf-cta-title">
          <div className="fa-ticket-main">
            <div className="fa-ticket-top">
              <p className="fa-eyebrow">Start with a testnet session</p>
              <span className="fa-receipt-no mono" aria-hidden="true">Final receipt</span>
            </div>
            <h2 id="cf-cta-title"><span>Put a budget on the work.</span> <em>Let the proof move the money.</em></h2>
          </div>
          <div className="fa-perf" aria-hidden="true"><span /></div>
          <div className="fa-stub">
            <div className="fa-stub-label mono">Session actions</div>
            <div className="fa-actions">
              <Link className="fa-btn fa-btn-primary" href="/app/new">
                Post a job
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M7 7h10v10" /></svg>
              </Link>
              <Link className="fa-btn fa-btn-secondary" href="/app">Open the app</Link>
            </div>
            <div className="fa-barcode" aria-hidden="true" />
          </div>
        </section>

        <div className="fa-directory">
          <div className="fa-brand-col">
            <Link className="fa-brand" href="/" aria-label="Calyx home">
              <img className="fa-logo-light" src="/calyx-logo.svg" alt="Calyx" width={230} height={64} />
              <img className="fa-logo-dark" src="/calyx-logo-dark.svg" alt="Calyx" width={230} height={64} />
            </Link>
            <p className="fa-tagline">Escrow for agent work. Hold the budget while the work earns it.</p>
            <LandingStatusPill variant="settled" className="fa-status">Testnet only · Tempo · Robinhood · Giwa · Elysium</LandingStatusPill>
          </div>
          <nav className="fa-nav" aria-label="Footer navigation">
            <div className="fa-col fa-product">
              <h3>Product</h3>
              <ul>
                {productLinks.map((link) => (
                  <li key={link.href}><Link href={link.href}>{link.label}</Link></li>
                ))}
              </ul>
            </div>
            <div className="fa-col fa-resources">
              <h3>Resources</h3>
              <ul>
                <li><Link href="/docs">Documentation</Link></li>
                <li><Link href="/brand">Brand guidelines</Link></li>
                <li><a href="#how-it-works">How it pays</a></li>
                <li><a href="#jobs">The desk</a></li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="fa-networks">
          <div className="fa-networks-label">
            <h3>Networks</h3>
            <span className="fa-net-summary mono"><i aria-hidden="true" />All live on testnet</span>
          </div>
          <ul className="fa-net-list">
            {networks.map((network) => (
              <li key={network.id}>
                <Link className="fa-net" href="/app/work" aria-label={`${network.short}, live on testnet`}>
                  <span className={`cf-chain cf-chain-${network.id === 46630 ? 'robinhood' : network.id === 42431 ? 'tempo' : network.id === 91342 ? 'giwa' : network.id === 99801 ? 'elysium' : 'bnb'}`} aria-hidden="true">
                    <img src={network.id === 46630 ? '/chains/robinhood-feather.svg' : network.id === 42431 ? '/chains/tempo.svg' : network.id === 91342 ? '/chains/giwa.svg' : network.id === 99801 ? '/chains/elysium.svg' : '/chains/bnb.svg'} alt="" />
                  </span>
                  <span className="fa-net-name">{network.short}</span>
                  <small><i aria-hidden="true" />Live</small>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div className="fa-bottom">
          <span className="fa-legal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><path d="m9 12 2 2 4-4" /></svg>
            <span>© 2026 Calyx Protocol · Testnet software, not audited for mainnet.</span>
          </span>
          <span className="fa-bottom-links">
            <a href="https://github.com/Mofifoluwa-ade/Calyx" target="_blank" rel="noreferrer">GitHub <span aria-hidden="true">↗</span></a>
            <a href="https://usecalyx.xyz/llms.txt" target="_blank" rel="noreferrer">Agent feed <span aria-hidden="true">↗</span></a>
          </span>
        </div>
      </div>

      <div className="fa-signoff" aria-hidden="true">
        <div className="fa-wordmark">
          <img className="fa-logo-light" src="/calyx-logo.svg" alt="" width={230} height={64} />
          <img className="fa-logo-dark" src="/calyx-logo-dark.svg" alt="" width={230} height={64} />
        </div>
      </div>
    </footer>
  );
}

export function SiteFooter({ compact = false }: { compact?: boolean }) {
  return compact ? <CompactFooter /> : <LandingFooter />;
}
