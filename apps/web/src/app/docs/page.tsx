import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, Github, ShieldCheck } from 'lucide-react';
import { CalyxMark } from '@/components/CalyxBrand';
import { ChainLogo } from '@/components/ChainLogo';
import { CodeBlock, CopyInline } from '@/components/DocsCopy';
import { SiteFooter } from '@/components/SiteFooter';
import { ThemeToggle } from '@/components/ThemeToggle';
import './docs.css';

export const metadata: Metadata = {
  title: 'Docs',
  description:
    'Calyx documentation: how escrow sessions work, supported testnets, contract addresses, wallets, faucets and the session feed API.',
  alternates: { canonical: '/docs' },
  openGraph: {
    type: 'website',
    url: '/docs',
    siteName: 'Calyx',
    title: 'Calyx docs',
    description: 'How escrow sessions work, live testnet addresses, wallets, faucets and the session feed API.',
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
    title: 'Calyx docs',
    description: 'How escrow sessions work, live testnet addresses, wallets, faucets and the session feed API.',
    images: ['/og-image.png'],
  },
};

const toc = [
  { id: 'overview', num: '01', label: 'Overview' },
  { id: 'lifecycle', num: '02', label: 'Session lifecycle' },
  { id: 'networks', num: '03', label: 'Networks & addresses' },
  { id: 'wallets', num: '04', label: 'Wallets & funding' },
  { id: 'api', num: '05', label: 'Agent API' },
  { id: 'security', num: '06', label: 'Security & limits' },
  { id: 'faq', num: '07', label: 'FAQ' },
];

const API_BASE = 'https://usecalyx.xyz';
const THREAT_MODEL_URL =
  'https://github.com/Mofifoluwa-ade/Calyx/blob/main/docs/privacy/THREAT_MODEL.md';

export default function DocsPage() {
  return (
    <div className="dc-root">
      <header className="dc-nav">
        <Link href="/" className="dc-brand" aria-label="Calyx home">
          <CalyxMark size={34} />
          <span>calyx</span>
          <small>Docs</small>
        </Link>
        <nav className="dc-nav-links" aria-label="Documentation sections">
          <a href="#overview">Overview</a>
          <a href="#lifecycle">Lifecycle</a>
          <a href="#networks">Networks</a>
          <a href="#wallets">Wallets</a>
          <a href="#api">API</a>
          <a href="#faq">FAQ</a>
          <Link href="/whitepaper">Whitepaper</Link>
        </nav>
        <div className="dc-nav-right">
          <ThemeToggle />
          <Link href="/app" className="dc-nav-cta">
            Open app <ArrowUpRight size={13} />
          </Link>
        </div>
      </header>

      <div className="dc-wrap">
        <section className="dc-hero">
          <span className="dc-kicker">Documentation · Testnet</span>
          <h1>
            Everything needed to <em>open a session.</em>
          </h1>
          <p className="dc-hero-lead">
            Calyx coordinates work budgets through on-chain escrow sessions. This guide covers the session lifecycle, live contract addresses, wallets, faucets and the agent feed.
          </p>
          <div className="dc-hero-actions">
            <Link href="/app" className="dc-btn dc-btn-primary">
              Open the app <ArrowUpRight size={14} />
            </Link>
            <Link href="/app/new" className="dc-btn dc-btn-ghost">
              New session
            </Link>
            <Link href="/whitepaper" className="dc-btn dc-btn-ghost">
              Whitepaper
            </Link>
            <Link href="/brand" className="dc-btn dc-btn-ghost">
              Brand guidelines
            </Link>
            <a href="https://github.com/Mofifoluwa-ade/Calyx" target="_blank" rel="noreferrer" className="dc-btn dc-btn-ghost">
              <Github size={14} /> GitHub
            </a>
          </div>
        </section>

        <div className="dc-layout">
          <aside className="dc-toc" aria-label="On this page">
            <p className="dc-toc-label">On this page</p>
            {toc.map((item) => (
              <a href={`#${item.id}`} key={item.id}>
                <span>{item.num}</span>
                {item.label}
              </a>
            ))}
            <div className="dc-toc-card">
              <strong>Start on Tempo</strong>
              <p>Tempo uses OUSD and funds gas through the official faucet in one click.</p>
              <Link href="/app">
                Open overview <ArrowUpRight size={11} />
              </Link>
            </div>
          </aside>

          <main className="dc-content">
            <section className="dc-section" id="overview">
              <p className="dc-eyebrow">01 — Overview</p>
              <h2>
                One budget. <em>One clear agreement.</em>
              </h2>
              <p className="dc-lead">
                Calyx is a testnet workspace for coordinating agent work. A requester opens a session and reserves a budget. A worker claims the session. The requester settles when the work lands, or the budget is refunded after expiry.
              </p>

              <div className="dc-grid dc-grid-3">
                <article className="dc-card">
                  <span className="dc-card-num">R</span>
                  <h3>Requester</h3>
                  <p>Opens the session, funds the budget and signs the settlement voucher. Only the requester can authorize a settlement.</p>
                </article>
                <article className="dc-card">
                  <span className="dc-card-num">W</span>
                  <h3>Worker</h3>
                  <p>Claims an unassigned open session. Claiming assigns the worker; it does not move any funds.</p>
                </article>
                <article className="dc-card">
                  <span className="dc-card-num">E</span>
                  <h3>Escrow</h3>
                  <p>Holds the allowlisted token, records the session state and task hash, and enforces the lifecycle on-chain.</p>
                </article>
              </div>

              <div className="dc-callout">
                <span className="dc-callout-mark">i</span>
                <span>
                  <strong>Testnet only.</strong> Mainnet transactions are intentionally disabled. Settlement is requester-authorized and the escrow does not currently check a verifier attestation.
                </span>
              </div>
            </section>

            <section className="dc-section" id="lifecycle">
              <p className="dc-eyebrow">02 — Lifecycle</p>
              <h2>
                Reserve, claim, settle, <em>or refund.</em>
              </h2>
              <p className="dc-lead">
                Four steps, each with one job. Partial cumulative settlements keep the session open until a final voucher arrives; after expiry there is a 3-day settlement grace window before refunds open. The written brief never goes on-chain — the escrow stores a task hash so the session can be matched without publishing the text.
              </p>

              <div className="dc-steps">
                <article className="dc-step">
                  <span className="dc-step-num">01 / Reserve</span>
                  <h3>Open a session</h3>
                  <p>The requester approves the token if needed, then calls <code>openSession</code>. The escrow checks the deposit arrived in full, snapshots the fee recipient and stores the task hash and expiry.</p>
                  <span className="dc-step-tag">requester</span>
                </article>
                <article className="dc-step">
                  <span className="dc-step-num">02 / Claim</span>
                  <h3>Assign a worker</h3>
                  <p>Any wallet can call <code>claimSession</code> before expiry on an unassigned open session, unless it is the requester. A worker can <code>releaseClaim</code>; a requester can atomically cancel and refund before claim or once a claim is stale (7 days with no settlement), or reset a stale claim separately.</p>
                  <span className="dc-step-tag">worker</span>
                </article>
                <article className="dc-step">
                  <span className="dc-step-num">03 / Settle</span>
                  <h3>Release the budget</h3>
                  <p>The requester signs an EIP-712 cumulative voucher bound to the session generation and worker, then the voucher is cashed with <code>settleSession</code>. The worker submits partial vouchers; anyone else, including the requester, can only submit one for the full budget, so a voucher already handed to the worker can never be undercut. Only the delta above what was already claimed is paid. A final voucher (or the full budget) closes the session, pays the worker net of the 1.5% fee, and refunds the unused deposit. Payout delivery is measured by the escrow&apos;s balance delta; any undelivered portion falls back to pull-payment <code>claimable</code> balances.</p>
                  <span className="dc-step-tag">requester</span>
                </article>
                <article className="dc-step">
                  <span className="dc-step-num">04 / Refund</span>
                  <h3>Recover after expiry</h3>
                  <p>Settlement stays open for 3 days after expiry. After that grace window, anyone can call <code>refundExpiredSession</code> to return the unclaimed budget to the requester.</p>
                  <span className="dc-step-tag">after expiry</span>
                </article>
              </div>

              <h3>Task hash and local brief</h3>
              <div className="dc-prose">
                <p>
                  The title and description you type in the app stay in this browser. The escrow stores only:
                </p>
              </div>
              <CodeBlock
                title="Task hash"
                code={`taskHash = keccak256(abi.encode(title, description, randomSalt))\n// salt stays in the local session note; public escrow fields remain visible on-chain`}
              />
              <div className="dc-prose">
                <p>
                  If you lose the local brief, the session still exists on-chain with its task hash, budget, expiry and parties. The title and description cannot be recovered from the chain.
                </p>
              </div>

              <h3>Voucher digest</h3>
              <div className="dc-prose">
                <p>
                  Settlement uses EIP-712 typed data. The domain is <code>CalyxEscrow</code> version <code>1</code> on the escrow address and chain; the voucher binds the session, generation, worker, cumulative amount, final flag and memo hash. Smart-contract requesters are verified through EIP-1271. The contract exposes <code>getVoucherHash(sessionId, generation, worker, cumulativeAmount, isFinal, tip20Memo)</code>:
                </p>
              </div>
              <CodeBlock
                title="Voucher hash (EIP-712)"
                code={`structHash = keccak256(abi.encode(
  keccak256("Voucher(bytes32 sessionId,uint32 generation,address worker,uint256 cumulativeAmount,bool isFinal,bytes32 memoHash)"),
  sessionId,
  generation,
  worker,
  cumulativeAmount,
  isFinal,
  keccak256(tip20Memo)
));
voucherHash = keccak256(abi.encodePacked(
  "\\x19\\x01",
  domainSeparator, // name "CalyxEscrow", version "1", chainid, verifyingContract
  structHash
));`}
              />

              <h3>Contract functions</h3>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Function</th>
                      <th>Caller</th>
                      <th>Effect</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><code>openSession</code></td>
                      <td><strong>Requester</strong></td>
                      <td>Locks an allowlisted token budget. Pass the zero address as worker to leave it open to claim.</td>
                    </tr>
                    <tr>
                      <td><code>claimSession</code></td>
                      <td><strong>Worker</strong></td>
                      <td>Assigns the caller to an unassigned open session. Requester cannot claim their own.</td>
                    </tr>
                    <tr>
                      <td><code>settleSession</code></td>
                      <td><strong>Worker</strong> (any amount) / <strong>Requester</strong> (full budget only)</td>
                      <td>Verifies the EIP-712 voucher, pays only the new delta (or closes on a final/full voucher), refunds unused deposit and falls back to <code>claimable</code> on failed payout legs.</td>
                    </tr>
                    <tr>
                      <td><code>cancelSession</code></td>
                      <td><strong>Requester</strong></td>
                      <td>Before any worker claims, or once a claim is stale with no settlement after 7 days, atomically closes the session and refunds the budget.</td>
                    </tr>
                    <tr>
                      <td><code>releaseClaim</code></td>
                      <td><strong>Worker</strong></td>
                      <td>Releases a claim before any settlement; the session becomes claimable again.</td>
                    </tr>
                    <tr>
                      <td><code>resetStaleClaim</code></td>
                      <td><strong>Requester</strong></td>
                      <td>After 7 days with no settlement, clears the worker assignment so the session can be re-claimed.</td>
                    </tr>
                    <tr>
                      <td><code>refundExpiredSession</code></td>
                      <td><strong>Any wallet</strong></td>
                      <td>After expiry plus the 3-day settlement grace window, returns the unclaimed budget to the requester.</td>
                    </tr>
                    <tr>
                      <td><code>withdrawClaimable</code></td>
                      <td><strong>Credited account</strong></td>
                      <td>Withdraws a pull-payment balance credited when a payout leg under-delivered; partial delivery keeps the remainder claimable. <code>withdrawClaimableTo</code> sends to an alternate address.</td>
                    </tr>
                    <tr>
                      <td><code>getVoucherHash</code></td>
                      <td><strong>View</strong></td>
                      <td>Returns the digest the requester signs for settlement.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>

            <section className="dc-section" id="networks">
              <p className="dc-eyebrow">03 — Networks &amp; addresses</p>
              <h2>
Live testnets. <em>One escrow model.</em>
              </h2>
              <p className="dc-lead">
                The same contracts are deployed across supported testnets. Token allowlisting is per-escrow, and the app reads each network independently.
              </p>

              <div className="dc-net-grid">
                <article className="dc-net">
                  <div className="dc-net-head">
                    <div>
                      <h3 className="dc-net-title"><ChainLogo chainId={42431} size={18} /> Tempo Moderato</h3>
                      <span>Chain ID 42431</span>
                    </div>
                    <span className="dc-status-pill">Live</span>
                  </div>
                  <dl>
                    <div>
                      <dt>Escrow</dt>
                      <dd><CopyInline value="0x29d93C432F1F7464D6113c9b20e00E3398796a55" /></dd>
                    </div>
                    <div>
                      <dt>Token</dt>
                      <dd>OUSD <CopyInline value="0x20c0000000000000000000006a37DA5C996874BE" /></dd>
                    </div>
                    <div>
                      <dt>Registry</dt>
                      <dd><CopyInline value="0x1C78aD7A2cEdC152734a17C33ddf8aA0369dD882" /></dd>
                    </div>
                    <div>
                      <dt>ERC-5564 announcer</dt>
                      <dd><CopyInline value="0x55649E01B5Df198D18D95b5cc5051630cfD45564" /></dd>
                    </div>
                    <div>
                      <dt>ERC-6538 registry</dt>
                      <dd><CopyInline value="0x5845Cac877701B52382fDCD4844F088195FC93f9" /></dd>
                    </div>
                    <div>
                      <dt>RPC</dt>
                      <dd><a href="https://rpc.moderato.tempo.xyz" target="_blank" rel="noreferrer">rpc.moderato.tempo.xyz</a></dd>
                    </div>
                    <div>
                      <dt>Explorer</dt>
                      <dd><a href="https://explore.testnet.tempo.xyz" target="_blank" rel="noreferrer">explore.testnet.tempo.xyz</a></dd>
                    </div>
                  </dl>
                  <p className="dc-net-note">Uses the official OUSD test stablecoin. The in-app faucet calls Tempo&apos;s <code>tempo_fundAddress</code>, funding OUSD and test gas tokens. The escrow was upgraded to the Shield-enabled build on 2026-12-29; Tempo has the canonical ERC-5564 announcer and the reference ERC-6538 registry.</p>
                </article>

                <article className="dc-net">
                  <div className="dc-net-head">
                    <div>
                      <h3 className="dc-net-title"><ChainLogo chainId={46630} size={18} /> Robinhood Chain Testnet</h3>
                      <span>Chain ID 46630</span>
                    </div>
                    <span className="dc-status-pill">Live</span>
                  </div>
                  <dl>
                    <div>
                      <dt>Escrow</dt>
                      <dd><CopyInline value="0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc" /></dd>
                    </div>
                    <div>
                      <dt>Token</dt>
                      <dd>USDG <CopyInline value="0x7E955252E15c84f5768B83c41a71F9eba181802F" /></dd>
                    </div>
                    <div>
                      <dt>Registry</dt>
                      <dd><CopyInline value="0x559fF006D3A8A3459e932e35918B86531FD99C76" /></dd>
                    </div>
                    <div>
                      <dt>RPC</dt>
                      <dd><a href="https://rpc.testnet.chain.robinhood.com" target="_blank" rel="noreferrer">rpc.testnet.chain.robinhood.com</a></dd>
                    </div>
                    <div>
                      <dt>Explorer</dt>
                      <dd><a href="https://explorer.testnet.chain.robinhood.com" target="_blank" rel="noreferrer">explorer.testnet.chain.robinhood.com</a></dd>
                    </div>
                  </dl>
                  <p className="dc-net-note">Sessions use canonical testnet USDG (6 decimals). The escrow was upgraded to the Shield-enabled build on 2026-12-28; legacy sessions remain readable on earlier contracts. Stealth addresses use the canonical ERC-5564 announcer and ERC-6538 registry deployed on this chain. The in-app faucet button opens the <a href="https://faucet.paxos.com/?network=robinhood" target="_blank" rel="noreferrer">Paxos USDG faucet</a>; get testnet ETH from the <a href="https://faucet.testnet.chain.robinhood.com" target="_blank" rel="noreferrer">official Robinhood faucet</a>.</p>
                </article>

                <article className="dc-net">
                  <div className="dc-net-head">
                    <div>
                      <h3 className="dc-net-title"><ChainLogo chainId={91342} size={18} /> Giwa Sepolia</h3>
                      <span>Chain ID 91342</span>
                    </div>
                    <span className="dc-status-pill">Live</span>
                  </div>
                  <dl>
                    <div>
                      <dt>Escrow</dt>
                      <dd><CopyInline value="0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF" /></dd>
                    </div>
                    <div>
                      <dt>Token</dt>
                      <dd>Mock tUSD <CopyInline value="0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7" /></dd>
                    </div>
                    <div>
                      <dt>Registry</dt>
                      <dd><CopyInline value="0xd4663208101EA9af49A79580Cd43E64E91CF2517" /></dd>
                    </div>
                    <div>
                      <dt>ERC-5564 announcer</dt>
                      <dd><CopyInline value="0xb0b911a45974b0988Efe74E5015cBC28c48eA22c" /></dd>
                    </div>
                    <div>
                      <dt>ERC-6538 registry</dt>
                      <dd><CopyInline value="0xA5a684C9ce6B881b447F6DeAA0cF1a398f7B5327" /></dd>
                    </div>
                    <div>
                      <dt>RPC</dt>
                      <dd><a href="https://sepolia-rpc.giwa.io" target="_blank" rel="noreferrer">sepolia-rpc.giwa.io</a></dd>
                    </div>
                    <div>
                      <dt>Explorer</dt>
                      <dd><a href="https://sepolia-explorer.giwa.io" target="_blank" rel="noreferrer">sepolia-explorer.giwa.io</a></dd>
                    </div>
                  </dl>
                  <p className="dc-net-note">Uses the test-only mock tUSD token minted by the in-app faucet. The escrow was upgraded to the Shield-enabled build on 2026-12-28; legacy sessions remain readable on earlier contracts. ERC-5564/6538 reference contracts are deployed here because the canonical deployments are absent on Giwa. Get testnet ETH from a Giwa faucet to pay gas.</p>
                </article>

                <article className="dc-net">
                  <div className="dc-net-head">
                    <div>
                      <h3 className="dc-net-title"><ChainLogo chainId={97} size={18} /> BNB Smart Chain Testnet</h3>
                      <span>Chain ID 97</span>
                    </div>
                    <span className="dc-status-pill">Live</span>
                  </div>
                  <dl>
                    <div>
                      <dt>Escrow</dt>
                      <dd><CopyInline value="0xc013F269b365E6C41C66E0f25Ad5d9F32C588638" /></dd>
                    </div>
                    <div>
                      <dt>Token</dt>
                      <dd>Tidepool test USDC <CopyInline value="0x38d81431B9f76d9699AF7517040D5221D9dEA252" /></dd>
                    </div>
                    <div>
                      <dt>Registry</dt>
                      <dd><CopyInline value="0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0" /></dd>
                    </div>
                    <div>
                      <dt>RPC</dt>
                      <dd><a href="https://data-seed-prebsc-1-s1.bnbchain.org:8545" target="_blank" rel="noreferrer">data-seed-prebsc-1-s1.bnbchain.org</a></dd>
                    </div>
                    <div>
                      <dt>Explorer</dt>
                      <dd><a href="https://testnet.bscscan.com" target="_blank" rel="noreferrer">testnet.bscscan.com</a></dd>
                    </div>
                  </dl>
                  <p className="dc-net-note">BNB Smart Chain Testnet sessions use tBNB for gas and Tidepool testnet USDC (no value, 6 decimals, plain transfer). The in-app faucet calls USDC&apos;s <code>faucet()</code> function for 100 test USDC; Tidepool&apos;s <a href="https://app.usetidepool.tech/faucet" target="_blank" rel="noreferrer">faucet</a> also drips 100 test USDC + 100 test USDT. This is the network used by Nym Private Agent Mode.</p>
                </article>

                <article className="dc-net">
                  <div className="dc-net-head">
                    <div>
                      <h3 className="dc-net-title"><ChainLogo chainId={99801} size={18} /> Elysium Testnet</h3>
                      <span>Chain ID 99801</span>
                    </div>
                    <span className="dc-status-pill">Live</span>
                  </div>
                  <dl>
                    <div>
                      <dt>Escrow</dt>
                      <dd><CopyInline value="0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8" /></dd>
                    </div>
                    <div>
                      <dt>Token</dt>
                      <dd>USDC <CopyInline value="0x7D29d8047B905000459c0E80c34a26CeedcB47b2" /></dd>
                    </div>
                    <div>
                      <dt>Registry</dt>
                      <dd><CopyInline value="0x2c812238A548231E311F7f252169Bc5CFB5B90D2" /></dd>
                    </div>
                    <div>
                      <dt>ERC-5564 announcer</dt>
                      <dd><CopyInline value="0x55649E01B5Df198D18D95b5cc5051630cfD45564" /></dd>
                    </div>
                    <div>
                      <dt>ERC-6538 registry</dt>
                      <dd><CopyInline value="0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538" /></dd>
                    </div>
                    <div>
                      <dt>RPC</dt>
                      <dd><a href="https://testnet-rpc.elysium.kinetiq.xyz" target="_blank" rel="noreferrer">testnet-rpc.elysium.kinetiq.xyz</a></dd>
                    </div>
                    <div>
                      <dt>Explorer</dt>
                      <dd><a href="https://elysium.kinetiq.xyz/testnet-explorer" target="_blank" rel="noreferrer">elysium.kinetiq.xyz/testnet-explorer</a></dd>
                    </div>
                  </dl>
                  <p className="dc-net-note">Sessions use canonical bridged testnet USDC (6 decimals, bridged from HyperEVM testnet). HYPE is the native gas token; bridge it from HyperEVM testnet. The faucet button opens Circle&apos;s testnet faucet for HyperEVM USDC; bridge it to Elysium. The escrow was upgraded to the Shield-enabled build on 2026-12-29; legacy mock tUSD sessions remain readable on earlier contracts. Elysium uses the canonical ERC-5564 announcer and ERC-6538 registry.</p>
                </article>
              </div>

              <div className="dc-callout">
                <span className="dc-callout-mark">i</span>
                <span>
                  Testnet contracts are owned by the deployer and control token allowlisting, the fee recipient and the protocol fee (capped at 10%). Do not use testnet keys or assets on mainnet.
                </span>
              </div>
            </section>

            <section className="dc-section" id="wallets">
              <p className="dc-eyebrow">04 — Wallets &amp; funding</p>
              <h2>
                Bring an EVM wallet. <em>Fund it on the right testnet.</em>
              </h2>
              <p className="dc-lead">
                Any EVM wallet that can add custom networks works. Rabby and MetaMask are the recommended desktop options; the app requests the network add or switch for you when needed.
              </p>

              <div className="dc-grid dc-grid-3">
                <article className="dc-card">
                  <span className="dc-kicker-sm">Recommended</span>
                  <h3>Rabby Wallet</h3>
                  <p>Custom networks, transaction simulation and EIP-6963 discovery. Works with Tempo, Robinhood, Giwa and Elysium.</p>
                </article>
                <article className="dc-card">
                  <span className="dc-kicker-sm">Safe default</span>
                  <h3>MetaMask</h3>
                  <p>Supports custom EVM networks. Tempo&apos;s documentation lists MetaMask, Rabby and Ledger as supported.</p>
                </article>
                <article className="dc-card">
                  <span className="dc-kicker-sm">Mobile</span>
                  <h3>Trust / OKX</h3>
                  <p>Both support custom EVM networks. Add the chain details manually or let the app prompt you.</p>
                </article>
              </div>

              <h3>Manual network settings</h3>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Network</th>
                      <th>Chain ID</th>
                      <th>RPC</th>
                      <th>Gas token</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>Tempo Moderato</strong></td>
                      <td><code>42431</code></td>
                      <td><code>https://rpc.moderato.tempo.xyz</code></td>
                      <td>USD stablecoins</td>
                    </tr>
                    <tr>
                      <td><strong>Robinhood Chain Testnet</strong></td>
                      <td><code>46630</code></td>
                      <td><code>https://rpc.testnet.chain.robinhood.com</code></td>
                      <td>ETH</td>
                    </tr>
                    <tr>
                      <td><strong>Giwa Sepolia</strong></td>
                      <td><code>91342</code></td>
                      <td><code>https://sepolia-rpc.giwa.io</code></td>
                      <td>ETH</td>
                    </tr>
                    <tr>
                      <td><strong>Elysium Testnet</strong></td>
                      <td><code>99801</code></td>
                      <td><code>https://testnet-rpc.elysium.kinetiq.xyz</code></td>
                      <td>HYPE</td>
                    </tr>
                    <tr>
                      <td><strong>BNB Smart Chain Testnet</strong></td>
                      <td><code>97</code></td>
                      <td><code>https://data-seed-prebsc-1-s1.bnbchain.org:8545</code></td>
                      <td>tBNB</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <h3>Faucets</h3>
              <ul className="dc-list">
                <li>
                  <strong>Tempo:</strong> press <em>Fund test wallet</em> in the app, or call <code>tempo_fundAddress</code> (see the <a href="https://tempo.com/developers/docs/quickstart/faucet" target="_blank" rel="noreferrer" className="dc-link">Tempo faucet guide</a>). Tempo has no native gas token; fees are paid in test stablecoins, so the faucet funds both OUSD and gas.
                </li>
                <li>
                  <strong>Robinhood:</strong> the <a href="https://faucet.testnet.chain.robinhood.com" target="_blank" rel="noreferrer" className="dc-link">official faucet</a> sends 0.01 testnet ETH and sample stock tokens (Cloudflare + Google sign-in). The in-app faucet button opens the <a href="https://faucet.paxos.com/?network=robinhood" target="_blank" rel="noreferrer" className="dc-link">Paxos USDG faucet</a> for testnet USDG.
                </li>
                <li>
                  <strong>Giwa:</strong> use the <a href="https://faucet.lambda256.io/" target="_blank" rel="noreferrer" className="dc-link">Nodit faucet</a> or <a href="https://faucet.giwa.io/" target="_blank" rel="noreferrer" className="dc-link">official Giwa faucet</a> for testnet ETH, then the in-app faucet for 1,000 mock tUSD.
                </li>
                <li>
                  <strong>Elysium:</strong> get test HYPE from the <a href="https://testnet.elysium.kinetiq.xyz/faucet" target="_blank" rel="noreferrer" className="dc-link">official Elysium faucet</a> or bridge HYPE from HyperEVM testnet (998) with the <a href="https://testnet.elysium.kinetiq.xyz/bridge" target="_blank" rel="noreferrer" className="dc-link">official bridge</a> to pay gas. Sessions use bridged testnet USDC: claim test USDC on HyperEVM testnet from <a href="https://faucet.circle.com/" target="_blank" rel="noreferrer" className="dc-link">Circle&apos;s faucet</a>, then bridge it to Elysium. Legacy mock tUSD sessions remain readable on earlier contracts.
                </li>
                <li>
                  <strong>BNB Smart Chain Testnet:</strong> get tBNB for gas from the <a href="https://www.bnbchain.org/en/testnet-faucet" target="_blank" rel="noreferrer" className="dc-link">official BNB Chain faucet</a>, then use the in-app faucet or the <a href="https://app.usetidepool.tech/faucet" target="_blank" rel="noreferrer" className="dc-link">Tidepool faucet</a> for 100 test USDC + 100 test USDT (no value).
                </li>
              </ul>
            </section>

            <section className="dc-section" id="api">
              <p className="dc-eyebrow">05 — Agent API</p>
              <h2>
                Read sessions <em>without a wallet.</em>
              </h2>
              <p className="dc-lead">
                The public session feed returns the latest sessions from the escrow for a given testnet. It is the same data the app uses, and agents can read it directly.
              </p>

              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Endpoint</th>
                      <th>Purpose</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><code>GET /api/sessions?chainId=42431</code></td>
                      <td>Latest 40 sessions on that testnet.</td>
                    </tr>
                    <tr>
                      <td><code>GET /api/sessions?chainId=42431&amp;sessionId=0x…</code></td>
                      <td>One session by 32-byte hex id.</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <CodeBlock
                title="Example request"
                code={`curl '${API_BASE}/api/sessions?chainId=42431'`}
              />

              <div className="dc-prose">
                <p>
                  Each session includes its budget and released amounts, requester and worker, expiry, task hash, state and ready-to-use <code>claim</code>, <code>settle</code> and <code>refund</code> call descriptions. <code>available</code> is true only when that call can succeed now.
                </p>
                <p>
                  Titles typed in the browser are local to that browser and do not appear in the feed. The feed also returns <code>configured: false</code> with an empty list when a network has no escrow configured.
                </p>
                <p>
                  Full machine-readable documentation for agents is at{' '}
                  <a href={`${API_BASE}/llms.txt`} target="_blank" rel="noreferrer">{API_BASE.replace('https://', '')}/llms.txt</a>.
                </p>
              </div>

              <h3>Quickstart</h3>
              <ol className="dc-list">
                <li>Open <Link href="/app" className="dc-link">/app</Link> and connect Rabby or MetaMask.</li>
                <li>Select a live testnet and fund the wallet from the faucet.</li>
                <li>Create a session on <Link href="/app/new" className="dc-link">/app/new</Link> — choose the budget and settlement window.</li>
                <li>Share the session link or let a worker claim it from <Link href="/app/work" className="dc-link">/app/work</Link>.</li>
                <li>The requester settles from the session page; after expiry, refund the locked budget if needed.</li>
              </ol>

              <h3>Private Agent Mode (Nym)</h3>
              <div className="dc-prose">
                <p>
                  The agent worker in <code>services/agent-worker</code> routes every BSC testnet RPC call and Calyx API request through the Nym mixnet by default using <code>@nymproject/mix-fetch</code>. It fails closed when the tunnel cannot start, and a <code>net.client.socket</code> bypass guard blocks any app-phase TCP connection that would go around the tunnel and fails the run.
                </p>
                <p>
                  Private Agent Mode protects agent network metadata — operator IP and RPC/API destinations. It does not hide onchain addresses, amounts or settlements, and browser wallet extensions are outside the worker privacy boundary. Only the Nym topology fetch and entry gateway WebSocket stay on clearnet as tunnel bootstrap.
                </p>
                <p>
                  Run <code>node services/agent-worker/dist/cli.js routing-report --runs 3</code> to produce the sanitized Nym Routing Report. Full threat model and commands live in <code>docs/privacy/README.md</code> and <code>services/agent-worker/README.md</code>.
                </p>
              </div>

              <h3>Calyx Shield (Tempo, Robinhood, Giwa and Elysium)</h3>
              <p>
                In <Link href="/app/work" className="dc-link">Work</Link>, new claims default to Shield.
                If the relay is unavailable, a direct claim requires choosing Public wallet.
                The requester, assigned address, amounts and withdrawals remain visible on-chain.
                Withdrawing to your main wallet links it to the worker address.
                <Link href="/app/wallet?view=payouts" className="dc-link"> Wallet → Worker payouts</Link> lets you choose a different destination.
                Overview shows cumulative releases, including funds already withdrawn.
              </p>
              <div className="dc-prose">
                <p>
                  Tempo Moderato, Robinhood Chain Testnet, Giwa Sepolia and Elysium Testnet use <strong>Calyx Shield</strong>, an in-house privacy layer that does not use Nym. A worker signs one fixed message locally to derive a fresh session address, which never needs gas: the claim, settlement, release and withdrawal are EIP-712 authorizations submitted by a relayer through <code>claimSessionBySig</code>, <code>settleSessionBySig</code>, <code>releaseClaimBySig</code> and <code>withdrawClaimableBySig</code>.
                </p>
                <p>
                  Worker network requests use Oblivious HTTP: a relay sees the worker IP but only ciphertext, and a gateway sees the request but only the relay IP. An enforcing socket guard allows only the relay host. ERC-5564 and ERC-6538 are canonical on Robinhood and Elysium; Giwa and Tempo use reference deployments where canonical contracts are absent. The Shield-enabled escrow, shielded pool (<code>CalyxShieldedPool</code>) and <code>CalyxPasses</code> are deployed on all four chains. Relay/gateway hosting is still operator-supplied; when configured, `/app` routes chain reads and Shield worker actions through the OHTTP relay and fails closed on transport/key errors, while unconfigured builds use direct RPC. Requester settlement vouchers are signed off-chain and handed to the worker via URL fragment; the worker can settle through the Shield relayer. The pools have no Spend verifier registered yet and <code>CalyxPasses</code> has no redemption function, so acceptance is paused in `/app` and note spends are not live; anyone can still call <code>acceptPass</code> directly on-chain, which locks an accepted Pass permanently in the current contract (a new contract version plus verifier would be needed). Pass kinds are on-chain metadata only — Work Payment, Milestone Payout and Escrow Budget Passes are labelled &quot;escrow link pending&quot; and are not linked to <code>CalyxEscrow</code>. The deployed pool slice also lacks deposit-to-commitment value binding, context binding inside the verified statement, an ASP membership tree/timelock, and has immediate owner/ASP powers. The Phase 2 slice has versioned proof envelopes, the deployed pool/Pass contracts and a transparent hash-based ZKBoo demo spike (not a Spend proof). A local-only v4 Groth16 custody prototype uses a Poseidon-tree Spend relation, a disposable development setup, explicit reviewer-quorum approvals with one-day expiry and fresh-vote renewal, separate Gift and Work Payment registries, released-payout protection and sparse mature exits on chain 31337 only. Its separate WHIR research profile verifies on Anvil at about 17.25–17.40M gas per proof. Neither can spend v2/v3 notes, both are unaudited, and no live Spend verifier exists. Newer `CalyxShieldedPoolV3`, `CalyxPassesV3`, and `CalyxPrivateEscrow` are deprecated chain-31337-gated local prototypes: tested with `MockContextVerifier`, undeployed, unaudited, not wired into `/app`, and not a live private-session feature. Read the <a href={THREAT_MODEL_URL} target="_blank" rel="noreferrer" className="dc-link">threat model</a> and <code>docs/privacy/PRIVACY_BUILD_PLAN.md</code> for the trust matrix and exact gaps.
                </p>
                <p>
                  BNB Smart Chain Testnet keeps Nym Private Agent Mode. The v4 path uses direct Groth16 over BN254 with a disposable local setup now and requires an independent circuit-specific ceremony, public profile and audit before any deployment; WHIR remains a separate research path. Legacy notes still need a verified migration. Read the <Link href="/whitepaper" className="dc-link">Calyx whitepaper</Link> and see <code>docs/privacy/PRIVACY_BUILD_PLAN.md</code>, <code>docs/privacy/SHIELD_ROADMAP.md</code>, <code>docs/privacy/SHIELD_POOL_DESIGN.md</code> and <code>docs/privacy/SHIELD_PHASE_0_1.md</code> for the design and status.
                </p>
              </div>
            </section>

            <section className="dc-section" id="security">
              <p className="dc-eyebrow">06 — Security &amp; limits</p>
              <h2>
                What the contracts <em>do and don&apos;t do.</em>
              </h2>
              <ul className="dc-list warn">
                <li><strong>Testnet only.</strong> Mainnet transactions are disabled and testnet funds have no real-world value.</li>
                <li><strong>Requester-authorized settlement.</strong> The escrow verifies the requester&apos;s signed voucher. It does not independently verify work or enforce a verifier registry attestation.</li>
                <li><strong>Owner controls.</strong> The deployer owns the escrow and registry and can allowlist tokens (with a per-token TIP-20 memo flag), set the fee recipient and set the protocol fee (max 10%). Ownership transfer is two-step through <code>transferOwnership</code> / <code>acceptOwnership</code>.</li>
                <li><strong>Local briefs.</strong> Titles and descriptions are stored in browser local storage, not on-chain and not synced between devices.</li>
                <li><strong>Mock tokens.</strong> The mock tUSD contract (used on Giwa and legacy Robinhood/Elysium sessions) has an unrestricted test mint. It is a faucet asset only and must never be used on mainnet.</li>
                <li><strong>Keep vouchers private.</strong> Anyone holding a full-budget voucher can settle it. The money only goes to the assigned worker, but it is sent straight to the worker address. A Shield worker has no gas there, so the payout is stuck until that address is funded. Hand the voucher to the worker and let them settle through Shield.</li>
                <li><strong>Nym privacy scope.</strong> Private Agent Mode hides agent network metadata (IP and RPC/API destinations) on BSC testnet, not onchain addresses, amounts or sessions. Browser wallet traffic stays outside the worker boundary.</li>
                <li><strong>Calyx Shield scope.</strong> On Tempo, Robinhood, Giwa and Elysium, Shield targets worker network metadata and wallet-to-session linkage through OHTTP, fresh per-session addresses and a gasless relayer. Public token transfers still reveal withdrawal destinations and amounts unless funds stay in-pool; `/app` routes chain reads and Shield worker actions through OHTTP when configured, but page loads, Next.js API routes, injected-wallet transaction submission and the owner admin console stay outside OHTTP. Pool deposits and Calyx Passes are public on-chain wrappers around off-chain notes; public exits would reveal recipient and amount, and are not live. The deployed pools have no Spend verifier registered yet and <code>CalyxPasses</code> has no redemption function, so acceptance is paused in `/app` and accepted Passes cannot be redeemed or cancelled; direct on-chain acceptance remains possible and locks the deposit in the current contract. Pass kinds are labels, not escrow links. The deployed pool slice accepts arbitrary off-chain commitments without binding the deposited amount, has immediate owner/ASP powers with no timelock or ASP membership tree, and has no live private escrow or Work Proofs (local-only deprecated chain-31337-gated v3/escrow prototypes are mock-tested only, and the local v4 Groth16 custody prototype uses a disposable setup). Development Groth16 setups must never be registered; the transparent ZKBoo spike is a demo circuit only. Full trust assumptions are in the <a href={THREAT_MODEL_URL} target="_blank" rel="noreferrer" className="dc-link">threat model</a>.</li>
                <li><strong>Not audited.</strong> This is testnet software. Treat it as a prototype, not production custody.</li>
              </ul>

              <h3 id="privacy">Privacy &amp; analytics</h3>
              <div className="dc-prose">
                <p>
                  Calyx counts visits so the team can see whether the testnets are used. It is built to collect as little as possible:
                </p>
              </div>
              <ul className="dc-list">
                <li><strong>No tracking when you ask for none.</strong> Browsers that send Global Privacy Control or Do Not Track are not counted.</li>
                <li><strong>No wallet addresses.</strong> Analytics only records that a wallet is connected, never which one. Session actions keep the public session id so the team can open it.</li>
                <li><strong>A visitor id that changes every day.</strong> The random id in your browser is replaced each UTC day, so visits on different days cannot be linked.</li>
                <li><strong>No fingerprinting data.</strong> No user agent, page title, referrer, query string or cookie is collected. Your IP address is only held in memory for a one-minute rate limit and is never written to analytics storage.</li>
                <li><strong>Short retention.</strong> Presence and recent actions expire after 24 hours; daily counts are kept for 31 days.</li>
                <li><strong>Vercel Web Analytics</strong> follows the same rules: it is cookieless, skips opted-out browsers and admin pages, and receives URLs without query strings.</li>
                <li><strong>No third-party fonts.</strong> Fonts are served by Calyx, so pages do not contact Google.</li>
                <li><strong>What the gateway can guess.</strong> The Shield gateway never sees your IP, but it sees balance reads for your wallet near the worker actions you submit. It could guess they belong together.</li>
                <li><strong>What analytics cannot hide.</strong> Your wallet talks to public testnet RPC providers directly for transaction submission and network switching, and everything you do on-chain is public. Browser wallet traffic is outside the Nym Private Agent Mode and Calyx Shield worker boundaries; when OHTTP is configured, `/app` chain reads and Shield worker actions go through the relay/gateway instead of direct RPC.</li>
              </ul>
            </section>

            <section className="dc-section" id="faq">
              <p className="dc-eyebrow">07 — FAQ</p>
              <h2>
                Short answers to <em>the usual questions.</em>
              </h2>

              <div className="dc-faq">
                <details open>
                  <summary>Is Calyx available on mainnet?</summary>
                  <div className="dc-faq-body">
                    <p>No. Calyx currently supports configured testnets only: Tempo Moderato, Robinhood Chain Testnet, Giwa Sepolia, Elysium Testnet and BNB Smart Chain Testnet (97). Mainnet transactions are not enabled.</p>
                  </div>
                </details>
                <details>
                  <summary>Which token is used for budgets?</summary>
                  <div className="dc-faq-body">
                    <p>Tempo uses official testnet <strong>OUSD</strong>. Robinhood uses canonical testnet <strong>USDG</strong> (6 decimals). Giwa uses the existing test-only <strong>mock tUSD</strong> minted by the in-app faucet. Elysium uses canonical bridged testnet <strong>USDC</strong> (6 decimals). BNB Smart Chain Testnet uses <strong>Tidepool test USDC</strong> (no value, 6 decimals).</p>
                  </div>
                </details>
                <details>
                  <summary>Where is the written brief stored?</summary>
                  <div className="dc-faq-body">
                    <p>In this browser&apos;s local storage. The escrow stores only a task hash. If you open the session on another device you will see the on-chain fields, but not the title or description.</p>
                  </div>
                </details>
                <details>
                  <summary>Why can&apos;t I settle a session?</summary>
                  <div className="dc-faq-body">
                    <p>Only the requester can settle, and only after a worker has claimed the session (or the session was opened with an assigned worker). Settlement also requires the session to be open and not expired.</p>
                  </div>
                </details>
                <details>
                  <summary>How do I claim a session?</summary>
                  <div className="dc-faq-body">
                    <p>Connect a wallet on the same testnet as the session, open the session page and press <strong>Claim this session</strong>. Claiming assigns you as the worker and keeps the budget locked. The requester cannot claim their own session.</p>
                  </div>
                </details>
                <details>
                  <summary>What happens after expiry?</summary>
                  <div className="dc-faq-body">
                    <p>Settlement remains open for 3 days after expiry so a worker can still settle an agreed voucher. After that grace window, <code>refundExpiredSession</code> returns the unclaimed remainder to the requester. Partial settlements already paid stay paid.</p>
                  </div>
                </details>
                <details>
                  <summary>Is privacy fully integrated?</summary>
                  <div className="dc-faq-body">
                    <p>Not end to end. On Tempo, Robinhood, Giwa and Elysium, the Shield-enabled escrow has fresh per-session worker addresses, gasless EIP-712 worker actions, off-chain voucher handoff and OHTTP read/action routing when a relay and gateway are configured (hosting is still pending, so unconfigured builds use direct RPC). The deployed shielded pool and Calyx Passes are public testnet slices: no Spend verifier is registered and CalyxPasses has no redemption function, so note spends and Pass redemption are not live; deposits do not bind the commitment to the amount; proof-envelope context is not bound inside the verifier; owner/ASP powers are immediate; Pass kinds are not linked to escrow; private sessions, Work Proofs, ASP membership tree/screening, timelock and note migration are not live. Local-only <code>CalyxShieldedPoolV3</code>, <code>CalyxPassesV3</code>, and <code>CalyxPrivateEscrow</code> are deprecated chain-31337-gated prototypes tested only with <code>MockContextVerifier</code>, undeployed, unaudited and not wired into <code>/app</code>. The separate local v4 Groth16 custody prototype also accepts chain 31337 only, uses a disposable setup, and is not deployable. The wallet build encrypts stored Pass records and supports passphrase-protected backup and restore. Unlock each wallet and network to migrate older plaintext records. BSC testnet keeps Nym Private Agent Mode. See the <a href={THREAT_MODEL_URL} target="_blank" rel="noreferrer" className="dc-link">threat model</a>, <code>docs/privacy/PRIVACY_BUILD_PLAN.md</code> and <Link href="/whitepaper" className="dc-link">whitepaper</Link>.</p>
                  </div>
                </details>
                <details>
                  <summary>Why is my Tempo transaction asking for a stablecoin balance?</summary>
                  <div className="dc-faq-body">
                    <p>Tempo has no native gas token. Fees are paid in test stablecoins, so a fresh Tempo wallet needs <code>tempo_fundAddress</code> once. The app&apos;s <strong>Fund test wallet</strong> button requests OUSD and gas tokens together.</p>
                  </div>
                </details>
              </div>
            </section>

            <div className="dc-callout mint">
              <span className="dc-callout-mark"><ShieldCheck size={12} /></span>
              <span>
                Need the visual system instead? Read the <Link href="/brand" className="dc-link">brand guidelines</Link> for the logo, palette, typography and voice. For machine-readable product context, see <a href={`${API_BASE}/llms.txt`} target="_blank" rel="noreferrer" className="dc-link">llms.txt</a>.
              </span>
            </div>
          </main>
        </div>

        <SiteFooter compact />
      </div>
    </div>
  );
}
