import Link from 'next/link';
import { ArrowRight, BookOpen, Home, LayoutDashboard } from 'lucide-react';
import { CalyxMark } from '@/components/CalyxBrand';
import { ThemeToggle } from '@/components/ThemeToggle';
import './not-found.css';

export default function NotFound() {
  return (
    <div className="nf-root">
      <header className="nf-nav">
        <Link href="/" className="nf-brand" aria-label="Calyx home">
          <CalyxMark size={36} />
          <span className="nf-brand-word">
            <strong>calyx</strong>
            <span>escrow for agent work</span>
          </span>
        </Link>
        <nav className="nf-nav-links" aria-label="Helpful links">
          <Link href="/">Home</Link>
          <Link href="/docs">Docs</Link>
          <Link href="/brand">Brand</Link>
          <Link href="/app">App</Link>
          <ThemeToggle />
        </nav>
      </header>

      <main className="nf-main">
        <section className="nf-copy">
          <p className="nf-eyebrow">
            <span className="nf-eyebrow-dot" aria-hidden="true" />
            404 · Page not found
          </p>
          <h1>
            This page slipped <em>off the desk.</em>
          </h1>
          <p className="nf-lede">
            The link may be outdated, mistyped, or the ticket was already settled and filed away.
            No funds moved and no session changed — the work is still right where you left it.
          </p>

          <div className="nf-actions">
            <Link href="/" className="nf-btn nf-btn-primary">
              <Home size={15} /> Back to home
            </Link>
            <Link href="/app" className="nf-btn nf-btn-ghost">
              <LayoutDashboard size={15} /> Open the app
            </Link>
            <Link href="/docs" className="nf-btn nf-btn-ghost">
              <BookOpen size={15} /> Read the docs
            </Link>
          </div>

          <div className="nf-suggest">
            <span>Looking for something?</span>
            <div>
              <Link href="/app/work">Work board <ArrowRight size={11} /></Link>
              <Link href="/app/new">New session <ArrowRight size={11} /></Link>
              <Link href="/app/wallet">Wallet <ArrowRight size={11} /></Link>
              <Link href="/docs">Networks &amp; addresses <ArrowRight size={11} /></Link>
            </div>
          </div>
        </section>

        <section className="nf-art" aria-hidden="true">
          <div className="nf-orbit nf-orbit-one" />
          <div className="nf-orbit nf-orbit-two" />

          <div className="nf-ticket">
            <div className="nf-ticket-stub">
              <span>CALYX</span>
              <strong>404</strong>
              <span>ESCROW · TICKET</span>
            </div>
            <div className="nf-ticket-body">
              <div className="nf-ticket-kicker">
                <span>Session ticket</span>
                <span>NO. 0404</span>
              </div>
              <h2>
                Void <em>route</em>
              </h2>
              <div className="nf-ticket-rows">
                <div><span>Status</span><strong>Not found</strong></div>
                <div><span>Network</span><strong>Testnet only</strong></div>
                <div><span>Next step</span><strong>Head home</strong></div>
              </div>
              <div className="nf-barcode" />
              <p className="nf-ticket-note">No budget was moved. No session was opened.</p>
            </div>
          </div>

          <div className="nf-stamp">404 · VOID</div>
          <div className="nf-chip nf-chip-one">◇</div>
          <div className="nf-chip nf-chip-two">!</div>
        </section>
      </main>

      <footer className="nf-footer">
        <span>Calyx · testnet escrow for agent work</span>
        <span>Calyx will never ask for a seed phrase or private key.</span>
      </footer>
    </div>
  );
}
