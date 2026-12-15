import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, Download, Github } from 'lucide-react';
import { CalyxMark } from '@/components/CalyxBrand';
import { BrandSwatch, type BrandSwatchColor } from '@/components/BrandSwatch';
import { SiteFooter } from '@/components/SiteFooter';
import { ThemeToggle } from '@/components/ThemeToggle';
import './brand.css';

export const metadata: Metadata = {
  title: 'Brand guidelines',
  description:
    'The Calyx identity system: logo, color, typography, voice, interface principles, accessibility and downloadable assets.',
  alternates: { canonical: '/brand' },
  openGraph: {
    type: 'website',
    url: '/brand',
    siteName: 'Calyx',
    title: 'Calyx brand guidelines',
    description: 'Logo, color, typography, voice and interface principles for Calyx.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Calyx — escrow for agent work. Work that proves itself gets paid.',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Calyx brand guidelines',
    description: 'Logo, color, typography, voice and interface principles for Calyx.',
    images: ['/og-image.png'],
  },
};

const coreColors: BrandSwatchColor[] = [
  { name: 'Deep Green', hex: '#12352E', rgb: '18 · 53 · 46', role: 'Primary dark surface, rail, hero' },
  { name: 'Mint', hex: '#B7EFC8', rgb: '183 · 239 · 200', role: 'Primary accent on dark, active state' },
  { name: 'Paper', hex: '#F6F5EF', rgb: '246 · 245 · 239', role: 'App and editorial background' },
  { name: 'Card', hex: '#FFFEFA', rgb: '255 · 254 · 250', role: 'Surfaces, tickets and panels' },
  { name: 'Ink', hex: '#1B2430', rgb: '27 · 36 · 48', role: 'Body copy on light surfaces' },
];

const supportColors: BrandSwatchColor[] = [
  { name: 'Deep Hover', hex: '#1A4A40', rgb: '26 · 74 · 64', role: 'Hover and secondary dark' },
  { name: 'Sepal Green', hex: '#2A7D58', rgb: '42 · 125 · 88', role: 'Sepals on mint tile' },
  { name: 'Light Mint', hex: '#D9F8E2', rgb: '217 · 248 · 226', role: 'Bud highlight on dark' },
  { name: 'Action Green', hex: '#178352', rgb: '23 · 131 · 82', role: 'Links, eyebrows, amounts' },
  { name: 'Muted', hex: '#758078', rgb: '117 · 128 · 120', role: 'Secondary copy only' },
  { name: 'Line', hex: '#E4E3DA', rgb: '228 · 227 · 218', role: '1px borders and dividers' },
  { name: 'Soft Mint', hex: '#E3F6E9', rgb: '227 · 246 · 233', role: 'Info and success surfaces' },
  { name: 'Coral', hex: '#F7C6B7', rgb: '247 · 198 · 183', role: 'Warm accent and warning' },
  { name: 'Blue', hex: '#DDEAFE', rgb: '221 · 234 · 254', role: 'Open state surface' },
  { name: 'Amber', hex: '#F6E6B8', rgb: '246 · 230 · 184', role: 'Attention surface' },
  { name: 'Violet', hex: '#E8E1FB', rgb: '232 · 225 · 251', role: 'Settled state surface' },
  { name: 'Soft White', hex: '#F3FFF7', rgb: '243 · 255 · 247', role: 'Text on deep green' },
];

const statuses = [
  { label: 'Open', cls: 'br-pill-open', bg: '#DDEAFE', hex: 'Open · surface #DDEAFE / ink #315FA0' },
  { label: 'Claimed', cls: 'br-pill-claimed', bg: '#DEF4E5', hex: 'Claimed · surface #DEF4E5 / ink #247247' },
  { label: 'Expired', cls: 'br-pill-expired', bg: '#FBE9E2', hex: 'Expired · surface #FBE9E2 / ink #A45134' },
  { label: 'Settled', cls: 'br-pill-settled', bg: '#E8E1FB', hex: 'Settled · surface #E8E1FB / ink #6447A8' },
  { label: 'Refunded', cls: 'br-pill-refunded', bg: '#EFEEE6', hex: 'Refunded · surface #EFEEE6 / ink #6D7063' },
];

const heroChips = [
  { name: 'Deep', hex: '#12352E' },
  { name: 'Mint', hex: '#B7EFC8' },
  { name: 'Sepal', hex: '#2A7D58' },
  { name: 'Action', hex: '#178352' },
  { name: 'Light mint', hex: '#D9F8E2' },
];

const scaleRows = [
  ['Display', 'Playfair 600', '46–84px · 0.96 · −0.045em', 'Landing and hero statements'],
  ['Heading', 'Playfair 600', '32–46px · 1.02 · −0.04em', 'Section titles'],
  ['Subhead', 'Manrope 800', '17–22px · 1.15 · −0.035em', 'Panel and card titles'],
  ['Body', 'Manrope 400–600', '15–17px · 1.55 · −0.02em', 'Explanations and paragraphs'],
  ['Label', 'DM Mono 500', '10px · 1.2 · +0.14em', 'Eyebrows and metadata, uppercase'],
  ['Data', 'DM Mono 400–500', '12–32px · 1.0 · −0.05em', 'Amounts, addresses, hashes'],
  ['Action', 'Manrope 800', '12–14px · 1.0 · −0.01em', 'Buttons and links'],
];

const sayPairs = [
  {
    say: 'Reserve a work budget and settle when the work lands.',
    avoid: 'Revolutionize agent payments with trustless AI.',
    note: 'Concrete verbs beat category language.',
  },
  {
    say: 'The written brief stays in this browser. The chain stores the task hash.',
    avoid: 'End-to-end encrypted private briefs.',
    note: 'Only claim what the code actually does.',
  },
  {
    say: 'Testnet only. Mainnet transactions are not enabled.',
    avoid: 'Bank-grade security for your funds.',
    note: 'Name the boundary instead of borrowing trust.',
  },
  {
    say: 'No sessions on this wallet yet.',
    avoid: 'Oops! Nothing here yet 😢',
    note: 'Empty states are calm and point to the next step.',
  },
  {
    say: 'Claiming only assigns a worker. The budget stays locked.',
    avoid: 'Instant payout on claim.',
    note: 'Explain the mechanism before the outcome.',
  },
];

const vocabulary = [
  ['Session', 'One escrow agreement between a requester and a worker.'],
  ['Requester', 'The wallet that opens the session, funds the budget and settles.'],
  ['Worker', 'The wallet that claims an open session and delivers the work.'],
  ['Budget', 'The amount reserved in escrow, shown in OUSD or tUSD.'],
  ['Claim', 'Assign a worker to an open session. No funds move.'],
  ['Settle', 'Requester-authorized release of the locked budget.'],
  ['Refund', 'Return the locked budget to the requester after expiry.'],
  ['Brief', 'Title and description kept locally in the browser, not on-chain.'],
  ['Task hash', 'On-chain keccak256 of the brief that identifies the work.'],
  ['Voucher', 'Requester-signed message that authorizes settlement.'],
];

export default function BrandPage() {
  return (
    <div className="br-root">
      <header className="br-nav">
        <Link href="/" className="br-brand" aria-label="Calyx home">
          <CalyxMark size={34} />
          <span>calyx</span>
          <small>Brand guidelines</small>
        </Link>
        <nav className="br-nav-links" aria-label="Brand guidelines sections">
          <a href="#essence">Essence</a>
          <a href="#logo">Logo</a>
          <a href="#color">Color</a>
          <a href="#type">Type</a>
          <a href="#voice">Voice</a>
          <a href="#interface">Interface</a>
          <a href="#assets">Assets</a>
        </nav>
        <div className="br-nav-right">
          <ThemeToggle />
          <Link href="/app" className="br-nav-cta">
            Open app <ArrowUpRight size={13} />
          </Link>
        </div>
      </header>

      <div className="br-wrap">
        <section className="br-hero" aria-labelledby="brand-title">
          <div>
            <span className="br-kicker">Brand guidelines · v1.0</span>
            <h1 id="brand-title">
              A calyx holds the bud. <em>Calyx holds the budget.</em>
            </h1>
            <p className="br-hero-lead">
              Everything needed to use the Calyx name, mark, colors, type and voice consistently — in product, docs, proposals and partner material.
            </p>
            <div className="br-hero-actions">
              <a href="#assets" className="br-btn br-btn-primary">
                <Download size={15} /> Download assets
              </a>
              <a href="#essence" className="br-btn br-btn-ghost">
                Explore the system
              </a>
            </div>
            <p className="br-hero-note">Public page · v1.0 · December 2026</p>
          </div>

          <aside className="br-hero-card" aria-label="Calyx brand card">
            <div className="br-hero-card-top">
              <span>Brand system · v1.0</span>
              <span>Calyx</span>
            </div>
            <div className="br-hero-lockup">
              <CalyxMark size={62} tone="mint" />
              <span className="br-wordmark">calyx</span>
            </div>
            <p>
              Paper, deep green and mint. A ticket for every session. Numbers in mono, statements in Playfair, everything else in Manrope.
            </p>
            <div className="br-hero-chips">
              {heroChips.map((chip) => (
                <span className="br-hero-chip" key={chip.name}>
                  <i style={{ background: chip.hex }} />
                  {chip.name}
                </span>
              ))}
            </div>
            <div className="br-hero-meta">
              <span>Escrow for agent work</span>
              <span>Testnet only</span>
            </div>
          </aside>
        </section>

        <section className="br-section" id="essence">
          <div className="br-section-head">
            <div>
              <p className="br-section-num">01 — Essence</p>
              <h2>
                Protective by design. <em>Plain by choice.</em>
              </h2>
            </div>
            <p className="br-section-lead">
              Calyx is the outer whorl that encloses a flower bud. The brand should feel like that: quiet protection around a clear agreement.
            </p>
          </div>

          <div className="br-grid br-grid-3">
            <article className="br-card">
              <span className="br-card-kicker">The name</span>
              <h3>An enclosure, not a decoration</h3>
              <p>
                A calyx wraps the bud while it grows. Calyx wraps a work budget while the work is in progress — then releases it when the agreement is met.
              </p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">The product</span>
              <h3>Escrow for agent work</h3>
              <p>
                A requester opens a session and reserves a budget. A worker claims it. The requester settles when the work lands; after expiry, the budget can be refunded. Testnets only.
              </p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">The feeling</span>
              <h3>Warm, exact, unhurried</h3>
              <p>
                Editorial serif for statements, humanist sans for the interface, monospaced numbers for money. Paper and deep green first; mint as the signal.
              </p>
            </article>
          </div>

          <div className="br-grid br-grid-2" style={{ marginTop: 14 }}>
            <article className="br-card br-card-dark">
              <span className="br-card-kicker">Brand promise</span>
              <h3
                style={{
                  margin: '0 0 10px',
                  fontFamily: "'Playfair Display', serif",
                  fontSize: 34,
                  fontWeight: 600,
                  lineHeight: 1.04,
                  letterSpacing: '-0.04em',
                  color: '#f4fbf6',
                }}
              >
                Hold the budget. <em style={{ color: 'var(--br-mint)', fontStyle: 'italic' }}>Keep the terms clear.</em>
              </h3>
              <p>
                Every surface should make the next action obvious and the state of the money legible. If a sentence or a chart cannot be traced to the chain or the brief, it does not belong.
              </p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">Brand attributes</span>
              <h3>How we should read in four words</h3>
              <p style={{ marginBottom: 16 }}>
                Use these as a check when writing copy or designing a screen. If it pulls against two or more, rework it.
              </p>
              <ul className="br-principle-list">
                <li>Grounded</li>
                <li>Clear</li>
                <li>Protective</li>
                <li>Quietly confident</li>
                <li>Exact with numbers</li>
                <li>Honest about limits</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="br-section" id="logo">
          <div className="br-section-head">
            <div>
              <p className="br-section-num">02 — Logo</p>
              <h2>
                Three sepals. One seed. <em>A whole enclosure.</em>
              </h2>
            </div>
            <p className="br-section-lead">
              The mark is a geometric calyx: two side sepals and a central bud, with a diamond seed held inside. Use the locked SVG files for production.
            </p>
          </div>

          <div className="br-logo-showcase">
            <div className="br-stage">
              <span className="br-stage-label">Primary lockup · light</span>
              <span className="br-lockup dark-text">
                <CalyxMark size={56} />
                <span className="br-wordmark">calyx</span>
              </span>
              <span className="br-specimen-label">calyx-logo.svg</span>
            </div>
            <div className="br-stage br-stage-dark">
              <span className="br-stage-label">Reverse lockup · dark</span>
              <span className="br-lockup light-text">
                <CalyxMark size={56} tone="mint" />
                <span className="br-wordmark">calyx</span>
              </span>
              <span className="br-specimen-label" style={{ color: '#8fb3a4' }}>calyx-logo-dark.svg</span>
            </div>
            <div className="br-stage">
              <span className="br-stage-label">Mark size ladder · light</span>
              <div className="br-mark-sizes">
                {[64, 40, 24, 16].map((size) => (
                  <span className="br-mark-size" key={size}>
                    <CalyxMark size={size} />
                    {size}px
                  </span>
                ))}
              </div>
            </div>
            <div className="br-stage br-stage-dark">
              <span className="br-stage-label">Mark size ladder · dark</span>
              <div className="br-mark-sizes">
                {[64, 40, 24, 16].map((size) => (
                  <span className="br-mark-size" key={size} style={{ color: '#8fb3a4' }}>
                    <CalyxMark size={size} tone="mint" />
                    {size}px
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="br-logo-specs">
            <div className="br-construction" aria-label="Logo construction and clear space">
              <span className="br-construction-tag a">Clear space · 0.25×</span>
              <span className="br-construction-tag b">ViewBox 64 × 64</span>
              <div className="br-construction-mark">
                <CalyxMark size={124} />
              </div>
            </div>
            <div className="br-card">
              <span className="br-card-kicker">Construction</span>
              <ul className="br-spec-list">
                <li>
                  <strong>Anatomy</strong>
                  <span>Two side sepals rise from a common base and cradle a central bud. A diamond seed sits inside the bud.</span>
                </li>
                <li>
                  <strong>Tile</strong>
                  <span>Rounded square with a 18/64 radius (28%) in a 64 × 64 viewBox.</span>
                </li>
                <li>
                  <strong>Clear space</strong>
                  <span>Keep 25% of the mark height free on all sides — 16px at a 64px mark. Never crowd it with text or borders.</span>
                </li>
                <li>
                  <strong>Minimum size</strong>
                  <span>Mark: 16px. Horizontal lockup: 96px wide (24px mark + wordmark). Favicon: 16px.</span>
                </li>
                <li>
                  <strong>Wordmark</strong>
                  <span>Lowercase <strong>calyx</strong> in Manrope ExtraBold, tracking −0.055em. Set it in the lockup only; never in Playfair or DM Mono.</span>
                </li>
                <li>
                  <strong>Colorways</strong>
                  <span>Deep tile on light surfaces; mint tile on dark surfaces. No black, white, outline or gradient variants.</span>
                </li>
              </ul>
            </div>
          </div>

          <h3 className="br-subhead">Misuse</h3>
          <div className="br-misuse-grid">
            <div className="br-misuse">
              <div className="br-misuse-stage">
                <span className="br-lockup small dark-text" style={{ gap: 8 }}>
                  <CalyxMark size={42} className="br-distort" />
                  <span className="br-wordmark">calyx</span>
                </span>
              </div>
              <div className="br-misuse-caption">
                <strong>Don&apos;t stretch</strong>
                Keep the mark square and the lockup proportional.
              </div>
            </div>
            <div className="br-misuse">
              <div className="br-misuse-stage">
                <CalyxMark size={54} className="br-rotate" />
              </div>
              <div className="br-misuse-caption">
                <strong>Don&apos;t rotate</strong>
                The bud always points straight up.
              </div>
            </div>
            <div className="br-misuse">
              <div className="br-misuse-stage">
                <CalyxMark size={54} className="br-recolor" />
              </div>
              <div className="br-misuse-caption">
                <strong>Don&apos;t recolor</strong>
                Only the two approved colorways.
              </div>
            </div>
            <div className="br-misuse">
              <div className="br-misuse-stage">
                <CalyxMark size={54} className="br-effects" />
              </div>
              <div className="br-misuse-caption">
                <strong>Don&apos;t add effects</strong>
                No shadows, glows, outlines or gradients.
              </div>
            </div>
            <div className="br-misuse">
              <div className="br-misuse-stage">
                <div style={{ width: 74, height: 78, overflow: 'hidden', borderRadius: 18 }}>
                  <CalyxMark size={112} style={{ marginLeft: -18, marginTop: -8 }} />
                </div>
              </div>
              <div className="br-misuse-caption">
                <strong>Don&apos;t crop</strong>
                Always show the full tile with its corner radius.
              </div>
            </div>
            <div className="br-misuse">
              <div className="br-misuse-stage br-busy">
                <CalyxMark size={54} />
              </div>
              <div className="br-misuse-caption">
                <strong>Don&apos;t place on noise</strong>
                Use paper, card or deep green behind the mark.
              </div>
            </div>
          </div>
        </section>

        <section className="br-section" id="color">
          <div className="br-section-head">
            <div>
              <p className="br-section-num">03 — Color</p>
              <h2>
                Paper, deep green, <em>and a mint signal.</em>
              </h2>
            </div>
            <p className="br-section-lead">
              The product sits on warm paper with deep-green anchors. Mint is the action and light. Click any swatch to copy its hex value.
            </p>
          </div>

          <h3 className="br-subhead">Core palette</h3>
          <div className="br-color-grid">
            {coreColors.map((color) => (
              <BrandSwatch key={color.name} color={color} />
            ))}
          </div>

          <h3 className="br-subhead">Supporting palette</h3>
          <div className="br-color-grid br-color-grid-support">
            {supportColors.map((color) => (
              <BrandSwatch key={color.name} color={color} />
            ))}
          </div>

          <h3 className="br-subhead">Status colors</h3>
          <div className="br-status-grid">
            {statuses.map((status) => (
              <div className="br-status" key={status.label}>
                <span className={`br-pill ${status.cls}`}>{status.label}</span>
                <span>{status.hex}</span>
              </div>
            ))}
          </div>

          <h3 className="br-subhead">Contrast &amp; pairings</h3>
          <div className="br-contrast-grid">
            <div className="br-contrast">
              <div className="br-contrast-sample" style={{ background: '#F6F5EF', color: '#1B2430' }}>
                <span>Ink on Paper</span>
                <small>14.33 : 1</small>
              </div>
              <div className="br-contrast-meta">
                <strong>AAA · body &amp; UI</strong>
                Default text pairing for every light surface.
              </div>
            </div>
            <div className="br-contrast">
              <div className="br-contrast-sample" style={{ background: '#12352E', color: '#F3FFF7' }}>
                <span>White on Deep</span>
                <small>12.99 : 1</small>
              </div>
              <div className="br-contrast-meta">
                <strong>AAA · body &amp; UI</strong>
                Primary text on the rail, hero and dark cards.
              </div>
            </div>
            <div className="br-contrast">
              <div className="br-contrast-sample" style={{ background: '#12352E', color: '#B7EFC8' }}>
                <span>Mint on Deep</span>
                <small>10.29 : 1</small>
              </div>
              <div className="br-contrast-meta">
                <strong>AAA · accent</strong>
                Active nav, highlights, key figures on dark.
              </div>
            </div>
            <div className="br-contrast">
              <div className="br-contrast-sample" style={{ background: '#B7EFC8', color: '#12352E' }}>
                <span>Deep on Mint</span>
                <small>10.29 : 1</small>
              </div>
              <div className="br-contrast-meta">
                <strong>AAA · buttons &amp; badges</strong>
                Mint buttons and active pills always use deep green ink.
              </div>
            </div>
          </div>

          <ul className="br-guidance-list">
            <li>
              Status pairs pass AA: Open 5.27:1, Claimed 5.09:1, Expired 4.69:1, Settled 5.52:1, Amber 4.96:1.
            </li>
            <li>
              Action Green on Paper is 4.36:1 — use it for large labels, icons and accents, not small body copy. Muted on Paper is 3.76:1 — secondary copy only.
            </li>
            <li>
              Never rely on color alone: status pills always include their label and dot. Deep green and mint carry the brand; blue, coral, amber and violet only carry state.
            </li>
            <li>
              Avoid pure black and pure white. Use Ink and Card on light surfaces, and Soft White on deep green.
            </li>
          </ul>
        </section>

        <section className="br-section" id="type">
          <div className="br-section-head">
            <div>
              <p className="br-section-num">04 — Typography</p>
              <h2>
                A serif with a point of view. <em>A sans that gets out of the way.</em>
              </h2>
            </div>
            <p className="br-section-lead">
              Three families, three jobs: Playfair Display for statements, Manrope for the interface, DM Mono for anything that behaves like data.
            </p>
          </div>

          <div className="br-type-grid">
            <article className="br-type-card">
              <div className="br-type-aa playfair">
                Aa
                <small>Headlines with a point of view</small>
              </div>
              <h3>Playfair Display</h3>
              <span>Display · 600</span>
              <p>
                Editorial display only. Use for hero statements and section titles. Italic should accent one phrase, never a whole heading.
              </p>
              <code>font-family: &apos;Playfair Display&apos;, serif;&#10;weight 600 · tracking −0.04em</code>
            </article>
            <article className="br-type-card">
              <div className="br-type-aa manrope">
                Aa
                <small>Interface, body and actions</small>
              </div>
              <h3>Manrope</h3>
              <span>UI &amp; body · 400–800</span>
              <p>
                The workhorse. Use for paragraphs, navigation, forms, labels and buttons. Headings sit at 800, body at 400–600.
              </p>
              <code>font-family: Manrope, system-ui, sans-serif;&#10;weight 400–800 · tracking −0.02em</code>
            </article>
            <article className="br-type-card">
              <div className="br-type-aa dm">
                25.00
                <small>Amounts, addresses and micro-labels</small>
              </div>
              <h3>DM Mono</h3>
              <span>Data &amp; labels · 400–500</span>
              <p>
                Use for budgets, balances, session ids, task hashes, expiry dates and uppercase eyebrows. Never for paragraphs or headings.
              </p>
              <code>font-family: &apos;DM Mono&apos;, monospace;&#10;labels uppercase · tracking +0.14em</code>
            </article>
          </div>

          <div className="br-specimen">
            <div className="br-specimen-row">
              <span className="br-specimen-label">Display · Playfair 600</span>
              <p className="br-specimen-display">
                Your work, <em>accounted for.</em>
              </p>
            </div>
            <div className="br-specimen-row">
              <span className="br-specimen-label">Body · Manrope 400</span>
              <p className="br-specimen-body">
                Reserve a work budget, let an agent claim the session, and settle when the work lands. The budget stays locked until the requester signs the voucher.
              </p>
            </div>
            <div className="br-specimen-row">
              <span className="br-specimen-label">Data · DM Mono 500</span>
              <p className="br-specimen-mono">25.00 OUSD · 0x4753…8561 · settles 14 Dec 10:35</p>
            </div>
            <div className="br-specimen-row">
              <span className="br-specimen-label">Label · DM Mono 500</span>
              <p className="br-specimen-label-sample">Marketplace · Tempo Moderato</p>
            </div>
          </div>

          <div className="br-scale">
            {scaleRows.map(([name, font, metrics, use]) => (
              <div className="br-scale-row" key={name}>
                <strong>{name}</strong>
                <span>{font}</span>
                <span>{metrics}</span>
                <span>{use}</span>
              </div>
            ))}
          </div>

          <ul className="br-rules">
            <li>Serif for statements, Manrope for UI, DM Mono for data and micro-labels.</li>
            <li>Italic accent on one phrase per heading at most.</li>
            <li>Never set paragraphs in Playfair or DM Mono.</li>
            <li>Uppercase mono labels stay short — one to three words.</li>
            <li>Keep numbers and addresses in mono so they scan cleanly.</li>
            <li>Large type gets tighter tracking; body stays neutral.</li>
          </ul>
        </section>

        <section className="br-section" id="voice">
          <div className="br-section-head">
            <div>
              <p className="br-section-num">05 — Voice</p>
              <h2>
                Say what is true. <em>Then stop.</em>
              </h2>
            </div>
            <p className="br-section-lead">
              Calyx speaks like a careful operator: concrete, calm and precise about what the chain and the brief actually hold.
            </p>
          </div>

          <div className="br-voice-principles">
            <article className="br-voice-principle">
              <span>01</span>
              <h3>True over impressive</h3>
              <p>Read live from the escrow. Never invent data, totals or sample sessions on production surfaces.</p>
            </article>
            <article className="br-voice-principle">
              <span>02</span>
              <h3>Plain verbs</h3>
              <p>Reserve, claim, settle, refund. Say what the user does and what moves when they do it.</p>
            </article>
            <article className="br-voice-principle">
              <span>03</span>
              <h3>Calm confidence</h3>
              <p>Short sentences. No exclamation marks, no hype, no anthropomorphised guarantees.</p>
            </article>
            <article className="br-voice-principle">
              <span>04</span>
              <h3>Protect attention</h3>
              <p>Lead with the number or the next action. Put caveats next to the claim they qualify.</p>
            </article>
          </div>

          <div className="br-say-grid">
            <div className="br-say-col">
              <h3><span>✓</span> Say this</h3>
              {sayPairs.map((pair) => (
                <div className="br-say-item" key={pair.say}>
                  <p>{pair.say}</p>
                  <small>{pair.note}</small>
                </div>
              ))}
            </div>
            <div className="br-say-col avoid">
              <h3><span>✕</span> Not this</h3>
              {sayPairs.map((pair) => (
                <div className="br-say-item" key={pair.avoid}>
                  <p>{pair.avoid}</p>
                  <small>Why: it overclaims, borrows trust or talks around the mechanism.</small>
                </div>
              ))}
            </div>
          </div>

          <h3 className="br-subhead">Vocabulary</h3>
          <div className="br-vocab">
            {vocabulary.map(([term, definition]) => (
              <div className="br-vocab-row" key={term}>
                <strong>{term}</strong>
                <span>{definition}</span>
              </div>
            ))}
          </div>

          <div className="br-usage-notes">
            <article className="br-card">
              <span className="br-card-kicker">Capitalization &amp; symbols</span>
              <p>
                <strong>Calyx</strong> with a capital C in prose; lowercase <strong>calyx</strong> only in the wordmark. Write <strong>testnet</strong> lowercase.
              </p>
              <p>
                Keep token symbols exact: <strong>OUSD</strong> on Tempo, <strong>tUSD</strong> on the mock test token. Write <strong>session id</strong> and <strong>task hash</strong> lowercase.
              </p>
              <p>
                Button labels are sentence case: &ldquo;New session&rdquo;, &ldquo;Fund test wallet&rdquo;, &ldquo;Settle and release&rdquo;.
              </p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">Claims we never make</span>
              <p>
                No mainnet availability, no audited-security claims, no guaranteed payouts, no &ldquo;trustless&rdquo; when settlement is requester-authorized, and no claim that briefs are private when they are simply local.
              </p>
              <p>
                When something is testnet-only or unimplemented, say so in the same sentence as the feature.
              </p>
            </article>
          </div>
        </section>

        <section className="br-section" id="interface">
          <div className="br-section-head">
            <div>
              <p className="br-section-num">06 — Interface</p>
              <h2>
                A ticket, not a dashboard. <em>A rail, not a navbar.</em>
              </h2>
            </div>
            <p className="br-section-lead">
              The product borrows the language of a desk and a receipt: paper surfaces, a deep-green rail, and ticket rows for sessions.
            </p>
          </div>

          <div className="br-ui-principles">
            <article className="br-card">
              <span className="br-card-kicker">01 · Structure</span>
              <h3>Sidebar first</h3>
              <p>Desktop navigation lives in the deep-green rail. The top bar keeps only page context, network, refresh and wallet.</p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">02 · Surface</span>
              <h3>One deep surface</h3>
              <p>The hero, balance or action surface is deep green with mint accents. A faint grid (30px, 2.8% white) sits behind it. Everything else is paper, card and thin lines.</p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">03 · Rows</span>
              <h3>Ticket, not table</h3>
              <p>Sessions read as tickets: status stub, brief, budget on the right, a dashed perforation between them.</p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">04 · States</span>
              <h3>Honest empty states</h3>
              <p>Say what happened, why, and the single next step. Never fill empty screens with fake rows.</p>
            </article>
          </div>

          <div className="br-ui-grid">
            <article className="br-demo">
              <p className="br-demo-label">Actions</p>
              <div className="br-demo-row">
                <span className="br-demo-btn primary">New session</span>
                <span className="br-demo-btn mint">Create escrow</span>
                <span className="br-demo-btn ghost">Cancel</span>
                <span className="br-demo-btn quiet">Learn more →</span>
              </div>
              <p className="br-card" style={{ marginTop: 14, padding: 14, color: 'var(--br-muted)', fontSize: 10, boxShadow: 'none' }}>
                One primary action per view. Deep green on paper, mint on deep green or as the positive secondary.
              </p>
            </article>

            <article className="br-demo">
              <p className="br-demo-label">Status &amp; metadata</p>
              <div className="br-status-grid">
                {statuses.map((status) => (
                  <span className={`br-pill ${status.cls}`} key={status.label}>{status.label}</span>
                ))}
              </div>
              <p className="br-card" style={{ marginTop: 14, padding: 14, color: 'var(--br-muted)', fontSize: 10, boxShadow: 'none' }}>
                Pills always pair color with a label and a 5px dot. Metadata uses DM Mono at 9–11px.
              </p>
            </article>

            <article className="br-demo">
              <p className="br-demo-label">Session ticket</p>
              <div className="br-demo-ticket">
                <div className="br-ticket-stub">
                  <CalyxMark size={18} />
                  01
                </div>
                <div className="br-ticket-body">
                  <span className="br-pill br-pill-open">Open</span>
                  <strong>Review a contract change</strong>
                  <span>Requester 0x0ECD…ce4e · 7 days</span>
                </div>
                <div className="br-ticket-side">
                  <strong>25.00</strong>
                  <span>OUSD budget</span>
                </div>
              </div>
              <p className="br-card" style={{ marginTop: 14, padding: 14, color: 'var(--br-muted)', fontSize: 10, boxShadow: 'none' }}>
                Stub: 48–62px wide, dashed divider. Side: amount in Action Green DM Mono, label in uppercase micro-type.
              </p>
            </article>

            <article className="br-demo">
              <p className="br-demo-label">Form &amp; notices</p>
              <div className="br-demo-field" style={{ marginBottom: 10 }}>
                <label htmlFor="br-demo-title">Session title</label>
                <input id="br-demo-title" defaultValue="Review a contract change" readOnly />
              </div>
              <div className="br-demo-row" style={{ alignItems: 'stretch' }}>
                <div className="br-demo-alert" style={{ flex: 1 }}>
                  The request was cancelled in your wallet. Try again when you are ready.
                </div>
                <div className="br-demo-note" style={{ flex: 1 }}>
                  <i>i</i>
                  The written brief stays in this browser. The chain stores the task hash.
                </div>
              </div>
            </article>
          </div>

          <div className="br-token-grid">
            <article className="br-token-card">
              <h3>Corner radius</h3>
              <div className="br-token-row">
                {[
                  [10, 'Control'],
                  [12, 'Button'],
                  [18, 'Ticket'],
                  [22, 'Panel'],
                  [28, 'Hero'],
                ].map(([radius, name]) => (
                  <span
                    className="br-radius"
                    key={radius}
                    style={{ borderRadius: radius }}
                    title={`${name} · ${radius}px`}
                  >
                    {radius}
                  </span>
                ))}
              </div>
              <ul className="br-motion-line" style={{ marginTop: 12 }}>
                <li>10px controls · 12px buttons · 18px tickets · 22px panels · 28px hero.</li>
              </ul>
            </article>

            <article className="br-token-card">
              <h3>Elevation &amp; line</h3>
              <div className="br-token-row">
                <span className="br-shadow" style={{ boxShadow: 'var(--br-shadow-sm)' }} />
                <span className="br-shadow" style={{ boxShadow: 'var(--br-shadow)' }} />
                <span className="br-shadow" style={{ boxShadow: '0 26px 60px rgba(18, 53, 46, 0.22)' }} />
              </div>
              <ul className="br-motion-line" style={{ marginTop: 12 }}>
                <li>Soft: 0 6px 20px rgba(24,48,40,.06)</li>
                <li>Card: 0 18px 50px rgba(24,48,40,.08)</li>
                <li>Borders: 1px solid #E4E3DA</li>
              </ul>
            </article>

            <article className="br-token-card">
              <h3>Spacing &amp; motion</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {[4, 8, 12, 16, 24, 32].map((space) => (
                  <span className="br-space" key={space}>
                    <i style={{ width: space * 4 }} />
                    <span>{space}px</span>
                  </span>
                ))}
              </div>
              <ul className="br-motion-line" style={{ marginTop: 12 }}>
                <li>4px base grid · 160ms ease for color and hover · 240ms for rails and dialogs.</li>
              </ul>
            </article>
          </div>

          <div className="br-grid br-grid-2" style={{ marginTop: 14 }}>
            <article className="br-card">
              <span className="br-card-kicker">Icons</span>
              <h3>Line icons at 1.8 stroke</h3>
              <p>
                Use Lucide icons in the interface at 13–19px with 1.8 stroke weight, paired with sentence-case labels where space allows. No emoji in product surfaces; decorative marks stay aria-hidden.
              </p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">Texture</span>
              <h3>Grids are a hint, not a frame</h3>
              <p>
                The landing backdrop uses a 56px grid at 4.5% deep green, masked radially behind the hero. Dark surfaces use a 30px grid at 2.8% white. Never place grid textures on cards, tickets or text blocks.
              </p>
            </article>
          </div>

          <h3 className="br-subhead">Accessibility</h3>
          <div className="br-a11y-grid">
            <article className="br-a11y-card">
              <h3>Focus &amp; targets</h3>
              <p>
                Every interactive element gets a 3px focus ring in #246C4A with a 2px offset. Minimum target height is 44px for primary controls.
              </p>
              <span className="br-focus-demo">New session</span>
            </article>
            <article className="br-a11y-card">
              <h3>Never color alone</h3>
              <p>
                Status pills pair a label, a dot and a tinted surface. Charts and state changes include text values, and links are underlined or placed in clear action rows.
              </p>
            </article>
            <article className="br-a11y-card">
              <h3>Motion</h3>
              <p>
                Animations are short and functional: opacity and a 6–8px rise on entry, a shimmer on loading tickets. Always respect prefers-reduced-motion.
              </p>
            </article>
            <article className="br-a11y-card">
              <h3>Semantics</h3>
              <p>
                Use real buttons and links, label every field, mark headings in order, and keep error text next to the action that failed. Decorative marks are hidden from screen readers.
              </p>
            </article>
          </div>
        </section>

        <section className="br-section" id="assets">
          <div className="br-section-head">
            <div>
              <p className="br-section-num">07 — Assets</p>
              <h2>
                Take the files. <em>Keep the rules.</em>
              </h2>
            </div>
            <p className="br-section-lead">
              Use SVG in product and web. Choose the light lockup on paper and card, and the dark lockup on deep green. Do not trace or recolor the mark.
            </p>
          </div>

          <div className="br-asset-grid">
            <article className="br-asset">
              <div className="br-asset-preview">
                <span className="br-lockup small dark-text">
                  <CalyxMark size={30} />
                  <span className="br-wordmark">calyx</span>
                </span>
              </div>
              <div>
                <h3>Primary logo</h3>
                <p>calyx-logo.svg · light surfaces</p>
              </div>
              <a href="/calyx-logo.svg" download className="br-btn br-btn-ghost br-btn-sm">
                <Download size={13} /> Download SVG
              </a>
            </article>
            <article className="br-asset">
              <div className="br-asset-preview dark">
                <span className="br-lockup small light-text">
                  <CalyxMark size={30} tone="mint" />
                  <span className="br-wordmark">calyx</span>
                </span>
              </div>
              <div>
                <h3>Reverse logo</h3>
                <p>calyx-logo-dark.svg · dark surfaces</p>
              </div>
              <a href="/calyx-logo-dark.svg" download className="br-btn br-btn-ghost br-btn-sm">
                <Download size={13} /> Download SVG
              </a>
            </article>
            <article className="br-asset">
              <div className="br-asset-preview">
                <CalyxMark size={44} />
              </div>
              <div>
                <h3>Calyx mark</h3>
                <p>calyx-mark.svg · icons &amp; tickets</p>
              </div>
              <a href="/calyx-mark.svg" download className="br-btn br-btn-ghost br-btn-sm">
                <Download size={13} /> Download SVG
              </a>
            </article>
            <article className="br-asset">
              <div className="br-asset-preview">
                <img src="/icon.svg" width={44} height={44} alt="Calyx favicon" />
              </div>
              <div>
                <h3>Favicon</h3>
                <p>icon.svg · 16px and up</p>
              </div>
              <a href="/icon.svg" download className="br-btn br-btn-ghost br-btn-sm">
                <Download size={13} /> Download SVG
              </a>
            </article>
          </div>

          <div className="br-usage-notes" style={{ marginTop: 14 }}>
            <article className="br-card">
              <span className="br-card-kicker">Asset rules</span>
              <p>
                The mark is always a rounded square with the mint or deep tile. Ship SVG, not PNG, for all interface use. When placing the lockup on photography, use only the dark-stage variant over a deep-green scrim.
              </p>
              <p>
                App icon and avatar: use the mark alone, at 38px or larger. Never insert the wordmark inside the tile.
              </p>
            </article>
            <article className="br-card">
              <span className="br-card-kicker">Need something else?</span>
              <p>
                For a new lockup, presentation template or co-branded lockup, start from the supplied SVG files and keep the mark, clear space and palette intact.
              </p>
              <p style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 12 }}>
                <a href="https://github.com/Mofifoluwa-ade/Calyx" target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--br-green)', fontSize: 11, fontWeight: 800 }}>
                  <Github size={14} /> Source repository
                </a>
                <Link href="/app" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--br-green)', fontSize: 11, fontWeight: 800 }}>
                  Open the app <ArrowUpRight size={13} />
                </Link>
              </p>
            </article>
          </div>
        </section>

        <SiteFooter compact />
      </div>
    </div>
  );
}
