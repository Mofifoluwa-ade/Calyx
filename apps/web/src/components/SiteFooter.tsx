import Link from 'next/link';
import { Fragment } from 'react';
import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { CalyxMark } from './CalyxBrand';
import { ChainLogo } from './ChainLogo';
import { FooterArt } from './FooterArt';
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
  { href: '/whitepaper', label: 'Whitepaper' },
  { href: '/brand', label: 'Brand guidelines' },
  { href: '/#proof', label: 'How it pays' },
  { href: '/#desk', label: 'The desk' },
];

const networks = [
  { id: 42431, name: 'Tempo Moderato', status: 'live' as const },
  { id: 46630, name: 'Robinhood Chain', status: 'live' as const },
  { id: 91342, name: 'Giwa Sepolia', status: 'live' as const },
  { id: 99801, name: 'Elysium Testnet', status: 'live' as const },
  { id: 97, name: 'BNB Smart Chain', status: 'live' as const },
];

const flow = [
  { step: '01', label: 'Reserve' },
  { step: '02', label: 'Claim' },
  { step: '03', label: 'Settle' },
  { step: '04', label: 'Refund' },
];

export function SiteFooter({ compact = false }: { compact?: boolean }) {
  return (
    <footer className={`sf-root${compact ? ' sf-compact' : ''}`} aria-label="Calyx footer">
      <div className="sf-inner">
        <div className="sf-grid" aria-hidden="true" />
        <div className="sf-glow" aria-hidden="true" />

        {!compact && (
          <section className="sf-cta" aria-labelledby="sf-cta-title">
            <div className="sf-cta-copy">
              <p className="sf-eyebrow">Start with a testnet session</p>
              <h2 id="sf-cta-title">
                Put a budget on the work.
                <br />
                <em>Let the proof move the money.</em>
              </h2>
              <div className="sf-cta-actions">
                <Link href="/app/new" className="sf-btn sf-btn-mint">
                  Post a job <ArrowUpRight size={14} />
                </Link>
                <Link href="/app" className="sf-btn sf-btn-ghost">
                  Open the app
                </Link>
              </div>
            </div>
            <div className="sf-cta-art">
              <FooterArt />
            </div>
          </section>
        )}

        <div className="sf-main">
          <div className="sf-brand-col">
            <Link href="/" className="sf-brand" aria-label="Calyx home">
              <CalyxMark size={compact ? 34 : 44} tone="mint" />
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
                {networks.map((network) =>
                  network.status === 'live' ? (
                    <li key={network.name}>
                      <Link href="/app/work" className="sf-net">
                        <ChainLogo chainId={network.id} size={16} />
                        {network.name}
                        <small>Live</small>
                      </Link>
                    </li>
                  ) : (
                    <li key={network.name}>
                      <span className="sf-net">
                        <ChainLogo chainId={network.id} size={16} />
                        {network.name}
                        <small>Soon</small>
                      </span>
                    </li>
                  ),
                )}
              </ul>
            </div>
          </nav>
        </div>

        {!compact && (
          <div className="sf-flow" aria-hidden="true">
            {flow.map((item, index) => (
              <Fragment key={item.step}>
                <span className="sf-flow-step">
                  <b>{item.step}</b> {item.label}
                </span>
                {index < flow.length - 1 && <span className="sf-flow-line" />}
              </Fragment>
            ))}
          </div>
        )}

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
