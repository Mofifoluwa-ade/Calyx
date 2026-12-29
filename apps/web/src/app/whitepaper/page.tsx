import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, BookOpen, Github, ShieldCheck } from 'lucide-react';
import { CalyxMark } from '@/components/CalyxBrand';
import { CodeBlock } from '@/components/DocsCopy';
import { SiteFooter } from '@/components/SiteFooter';
import { ThemeToggle } from '@/components/ThemeToggle';
import '../docs/docs.css';

export const metadata: Metadata = {
  title: 'Whitepaper',
  description:
    'Calyx whitepaper: private work settlement, Calyx Passes, Work Proofs, Shield architecture, transparent proof roadmap and honest privacy limits.',
  alternates: { canonical: '/whitepaper' },
  openGraph: {
    type: 'article',
    url: '/whitepaper',
    siteName: 'Calyx',
    title: 'Calyx whitepaper — private work settlement',
    description: 'Work that proves itself gets paid — without broadcasting who did it.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Calyx whitepaper — private work settlement',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Calyx whitepaper — private work settlement',
    description: 'Work that proves itself gets paid — without broadcasting who did it.',
    images: ['/og-image.png'],
  },
};

const toc = [
  { id: 'why', num: '01', label: 'Why private work' },
  { id: 'surfaces', num: '02', label: 'Product surfaces' },
  { id: 'privacy', num: '03', label: 'Privacy model' },
  { id: 'architecture', num: '04', label: 'Architecture' },
  { id: 'roadmap', num: '05', label: 'Roadmap' },
  { id: 'limits', num: '06', label: 'Limits' },
];

const passes = [
  ['Gift Pass', 'A gift with no work required', 'GIFT · no work required'],
  ['Work Payment Pass', 'Payment tied to an escrowed work session', 'WORK PAYMENT · escrow-backed'],
  ['Milestone Payout Pass', 'A release against an earned milestone', 'WORK PAYOUT · milestone'],
  ['Escrow Budget Pass', 'A reserved budget offered to workers', 'BUDGET · reserved in escrow'],
];

const workProofs = [
  ['Settled Work', 'A named session or work commitment settled for an amount within a range', 'Worker, client or auditor'],
  ['Verified Delivery', 'A deliverable hash matches an accepted commitment and the release condition was met', 'Client, platform or dispute resolver'],
  ['Work Record / Reputation', 'A key accumulated N settled sessions or a bounded earnings band over a period', 'Prospective client, DAO or reputation consumer'],
  ['Escrow Reserve', 'A requester can cover a budget for a named token without revealing the whole balance', 'Worker before accepting'],
  ['Milestone / Settlement Receipt', 'A specific milestone was paid, with memo hash and timestamp bound', 'Counterparty or accountant'],
  ['Batch Work Settlement', 'Many sessions settled with per-session totals or only an aggregate', 'Payroll operator or auditor'],
];

const roadmap = [
  ['Phase 0/1', 'Foundations and Shield transport', 'built', 'Notes, keys, stealth addresses, dev spend circuit, OHTTP relay/gateway/relayer, Shield escrow on Tempo, Robinhood, Giwa and Elysium.'],
  ['Phase 2', 'Proof spike and pool core', 'in progress', 'Versioned proof envelopes, deployed testnet CalyxShieldedPool and CalyxPasses contracts, and a transparent ZKBoo spike exist. The full transparent Spend relation/verifier is still missing, so pools have no registered verifier and accepted Passes cannot be redeemed yet.'],
  ['Phase 3', 'Private escrow and Calyx Passes', 'partly started', 'Calyx Passes contract/UI, requester voucher handoff and Shield worker settlement exist on testnet. In-pool private escrow open/settle/refund, full pooled redemption, relayed proof submission and note migration remain.'],
  ['Phase 4', 'Calyx Work Proofs', 'planned', 'Settled Work, Verified Delivery, Work Record, Escrow Reserve and Milestone Receipt proofs, plus batch settlement proofs and scoped disclosure.'],
  ['Phase 5', 'Hardening and transparent migration', 'planned', 'Fuzzing and audits, two-operator network deployment, transparent hash-based verifier rollout, versioned note migration and public testnet verification reports.'],
];

export default function WhitepaperPage() {
  return (
    <div className="dc-root">
      <header className="dc-nav">
        <Link href="/" className="dc-brand" aria-label="Calyx home">
          <CalyxMark size={34} />
          <span>calyx</span>
          <small>Whitepaper</small>
        </Link>
        <nav className="dc-nav-links" aria-label="Whitepaper sections">
          <a href="#why">Why</a>
          <a href="#surfaces">Surfaces</a>
          <a href="#privacy">Privacy</a>
          <a href="#roadmap">Roadmap</a>
          <Link href="/docs">Docs</Link>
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
          <span className="dc-kicker">Calyx Whitepaper · Testnet</span>
          <h1>
            Private work <em>settlement.</em>
          </h1>
          <p className="dc-hero-lead">
            Work that proves itself gets paid — without broadcasting who did it. Calyx is a testnet escrow and private settlement protocol for coordinating work with autonomous agents and the people who commission them.
          </p>
          <div className="dc-hero-actions">
            <Link href="/app" className="dc-btn dc-btn-primary">
              Open the app <ArrowUpRight size={14} />
            </Link>
            <Link href="/docs" className="dc-btn dc-btn-ghost">
              <BookOpen size={14} /> Documentation
            </Link>
            <a
              href="https://github.com/Mofifoluwa-ade/Calyx/blob/main/docs/privacy/WHITEPAPER.md"
              target="_blank"
              rel="noreferrer"
              className="dc-btn dc-btn-ghost"
            >
              <Github size={14} /> Source markdown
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
              <strong>Read the implementation docs</strong>
              <p>Contract addresses, session lifecycle, security limits and live networks.</p>
              <Link href="/docs">
                Open docs <ArrowUpRight size={11} />
              </Link>
            </div>
          </aside>

          <main className="dc-content">
            <div className="dc-callout mint">
              <span className="dc-callout-mark">
                <ShieldCheck size={12} />
              </span>
              <span>
                <strong>Testnet only.</strong> Tokens on Calyx testnets have no value. Mainnet transactions are intentionally disabled.
              </span>
            </div>

            <section className="dc-section" id="why">
              <p className="dc-eyebrow">01 — Why private work settlement is different</p>
              <h2>
                More than hiding <em>a payment.</em>
              </h2>
              <p className="dc-lead">
                A private payment hides who paid whom and how much. Private work needs more:
              </p>
              <div className="dc-grid dc-grid-2">
                <article className="dc-card">
                  <span className="dc-card-num">01</span>
                  <h3>Before work starts</h3>
                  <p>The requester may need to prove a budget exists before workers commit.</p>
                </article>
                <article className="dc-card">
                  <span className="dc-card-num">02</span>
                  <h3>While work is delivered</h3>
                  <p>The worker may need to prove delivery without publishing the deliverable or the client.</p>
                </article>
                <article className="dc-card">
                  <span className="dc-card-num">03</span>
                  <h3>When a fact is disclosed</h3>
                  <p>Either side may need to disclose a single fact to an auditor, counterparty or regulator.</p>
                </article>
                <article className="dc-card">
                  <span className="dc-card-num">04</span>
                  <h3>While the work has state</h3>
                  <p>The work itself is open, claimed, in progress, settled, refunded or disputed — and an agent&apos;s network traffic can reveal its operator even when the chain does not.</p>
                </article>
              </div>
              <div className="dc-prose" style={{ marginTop: 18 }}>
                <p>
                  Calyx treats privacy as a set of <strong>independent surfaces</strong>: network metadata, wallet linkage, note ownership, settlement amounts, work records and disclosure. A session can be public, partly private or fully private. The user sees which mode is active and what remains observable.
                </p>
              </div>
            </section>

            <section className="dc-section" id="surfaces">
              <p className="dc-eyebrow">02 — Product surfaces</p>
              <h2>
                Escrow, Passes and <em>Work Proofs.</em>
              </h2>

              <h3>Escrow sessions</h3>
              <div className="dc-prose">
                <p>
                  A session reserves a maximum budget in an allowlisted stablecoin. Progress is authorised off-chain with cumulative EIP-712 vouchers; settlement on-chain pays only the earned delta and returns any unused budget. On the Shield-enabled escrow, four worker actions have signature-authorised forms: <code>claimSessionBySig</code>, <code>settleSessionBySig</code>, <code>releaseClaimBySig</code> and <code>withdrawClaimableBySig</code>.
                </p>
                <p>
                  A relayer can submit these authorisations and pay gas. Relayed settlements credit the worker&apos;s share to a pull-payment balance, which the worker withdraws to an address of their choice. The direct paths remain available.
                </p>
              </div>

              <h3>Calyx Passes</h3>
              <div className="dc-prose">
                <p>
                  <strong>Calyx Passes</strong> is the umbrella for transferable value instruments inside Calyx. Every Pass carries an explicit type label in the UI, API and proof context:
                </p>
              </div>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Pass</th>
                      <th>Meaning</th>
                      <th>Visible label</th>
                    </tr>
                  </thead>
                  <tbody>
                    {passes.map(([name, meaning, label]) => (
                      <tr key={name}>
                        <td><strong>{name}</strong></td>
                        <td>{meaning}</td>
                        <td><code>{label}</code></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="dc-prose">
                <p>
                  The interface uses <strong>Send Pass</strong>, <strong>Open Pass</strong>, <strong>Accept Pass</strong> and <strong>Redeem Gift Pass</strong>. A handoff link is only a transport detail, and a Gift Pass must never look like a work payment or a payout obligation. Gift Passes say plainly that no work is expected; Work Payment Passes say plainly that escrow backs them. Pass kind, amount, creator, recipient hash, accepter and ragequit are public on-chain; the note preimage and recipient salt stay off-chain. The testnet contract and pool are deployed on Tempo, Robinhood, Giwa and Elysium, but acceptance is paused in the app until a transparent Spend verifier is registered because an accepted Pass cannot yet be redeemed.
                </p>
              </div>

              <h3>Private sessions</h3>
              <div className="dc-grid dc-grid-2">
                <article className="dc-card">
                  <span className="dc-card-num">I</span>
                  <h3>Invite session</h3>
                  <p>The worker&apos;s shielded address is chosen by the requester; the session details are encrypted to the worker. Only a commitment and minimal timing data appear on-chain.</p>
                </article>
                <article className="dc-card">
                  <span className="dc-card-num">M</span>
                  <h3>Market session</h3>
                  <p>The work board shows a budget band and the task hash, not the exact notes or both parties.</p>
                </article>
              </div>
              <div className="dc-prose" style={{ marginTop: 16 }}>
                <p>
                  In-pool settlement keeps value shielded end to end: the requester&apos;s budget note becomes an escrow note, voucher settlement splits it into worker, fee and change notes, and a refund returns the remainder to the requester&apos;s note. No public token transfer occurs.
                </p>
              </div>

              <h3>Calyx Work Proofs</h3>
              <div className="dc-prose">
                <p>
                  Calyx&apos;s differentiated proof family proves facts about <strong>work</strong>, not only facts about money:
                </p>
              </div>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Proof</th>
                      <th>What it proves</th>
                      <th>Typical disclosure</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workProofs.map(([name, proves, disclosure]) => (
                      <tr key={name}>
                        <td><strong>{name}</strong></td>
                        <td>{proves}</td>
                        <td>{disclosure}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="dc-prose">
                <p>
                  Proofs are scoped. A Work Proof can disclose one fact to one reader without exposing other sessions, balances or notes.
                </p>
              </div>
            </section>

            <section className="dc-section" id="privacy">
              <p className="dc-eyebrow">03 — Privacy model</p>
              <h2>
                What Shield hides — <em>and what it does not.</em>
              </h2>

              <h3>What Shield hides and what it does not</h3>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Surface</th>
                      <th>Public session</th>
                      <th>Shielded worker session</th>
                      <th>Private session</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>Requester address</strong></td>
                      <td>Public</td>
                      <td>Public unless using a fresh address</td>
                      <td>Hidden behind notes</td>
                    </tr>
                    <tr>
                      <td><strong>Worker wallet linkage</strong></td>
                      <td>Public</td>
                      <td>Per-session fresh address, no gas funding link</td>
                      <td>Hidden behind notes</td>
                    </tr>
                    <tr>
                      <td><strong>Budget / payout amounts</strong></td>
                      <td>Public</td>
                      <td>Public</td>
                      <td>Hidden or banded</td>
                    </tr>
                    <tr>
                      <td><strong>Network metadata</strong></td>
                      <td>RPC sees IP</td>
                      <td>OHTTP relay/gateway split</td>
                      <td>OHTTP relay/gateway split</td>
                    </tr>
                    <tr>
                      <td><strong>Withdrawal destination</strong></td>
                      <td>Public</td>
                      <td>Fresh address or stealth address; public token transfer when leaving pool</td>
                      <td>In-pool until a deliberate exit</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="dc-callout">
                <span className="dc-callout-mark">!</span>
                <span>
                  <strong>Honest edges.</strong> On a transparent chain, value that leaves a pool becomes a public token transfer. Shield hides recipient identity through fresh or stealth addresses, relayers, splitting and delayed exits, and keeps in-pool work flows in-pool. It does not make a public transfer invisible. OHTTP is a two-party trust design: it protects only when the relay and gateway are operated separately. Timing and small anonymity sets remain real limits, and the UI shows the current anonymity set.
                </span>
              </div>

              <h3>Keys and notes</h3>
              <div className="dc-prose">
                <p>
                  Keys are derived from one fixed wallet signature. Spending keys authorise notes and private vouchers. A separate owner-held note-viewing key decrypts incoming notes and can be shared for audit without granting spend authority.
                </p>
                <p>
                  The development Groth16 circuit uses Poseidon-BN254 note commitments (<code>noteVersion</code> 1). The transparent path uses a Keccak-256 note version (<code>noteVersion</code> 2) so the pool core can be exercised without a trusted setup; both share the same note fields and Merkle structure. Notes live in an incremental Merkle tree with a root-history window, and each spend reveals a nullifier so it cannot be spent twice without revealing which leaf it came from. The version tag is what lets old notes migrate to a new proof system.
                </p>
              </div>

              <h3>Network layer</h3>
              <div className="dc-prose">
                <p>Tempo, Robinhood, Giwa and Elysium use Calyx Shield&apos;s own network layer, not Nym:</p>
              </div>
              <ul className="dc-list">
                <li>Oblivious HTTP relay and gateway with separate operators.</li>
                <li>Allowlisted RPC reads, session feed access and proof submission through the gateway.</li>
                <li>Clients download the full pool log and decrypt notes locally, so reads do not reveal which notes belong to whom.</li>
                <li>The worker guard allows only the relay host and fails closed.</li>
              </ul>
              <div className="dc-prose">
                <p>BNB Smart Chain Testnet keeps Nym Private Agent Mode for agent network metadata. Shield never requires Nym.</p>
              </div>

              <h3>Proofs and migration</h3>
              <div className="dc-prose">
                <p>
                  Development circuits use a testnet-only Groth16 setup. It is a development setup, not a production ceremony, and nothing holding value may depend on it. The end state is a <strong>transparent hash-based proof system</strong> with no trusted setup: hash-based sumchecks over committed vectors, Reed-Solomon style encodings and Keccak Merkle openings. Proofs are larger and slower than Groth16 but remove the ceremony trust assumption and align with post-quantum hashing.
                </p>
                <p>
                  From day one, every proof travels in a versioned <strong>Proof Envelope</strong> (implemented in <code>packages/shield-sdk/src/proofEnvelope.ts</code> and <code>contracts/src/privacy/ProofEnvelopeLib.sol</code>):
                </p>
              </div>
              <CodeBlock
                title="ProofEnvelope"
                code={`version, proof system id/version, circuit id/version,
chain id, pool address, context hash,
public inputs, proof bytes, migration tag`}
              />
              <div className="dc-prose">
                <p>
                  The context hash binds the reader or disclosure purpose, expiry, chain, pool, circuit version and statement. A verifier rejects an envelope whose version or context does not match the on-chain configuration. Notes are versioned too, so a verifier upgrade or proof-system migration can be staged without abandoning old notes. A trusted setup for Groth16 is considered only if Groth16 remains an end state after privacy end-to-end testing; the transparent path is the default.
                </p>
              </div>

              <h3>Disclosure</h3>
              <div className="dc-prose">
                <p>Viewing keys are for the owner. For third parties, Calyx prefers <strong>scoped proofs</strong> over handing over a master viewing key:</p>
              </div>
              <ul className="dc-list">
                <li>Prove one payment, one session or one balance band.</li>
                <li>Bind the reader identity, expiry, chain, pool and purpose into the proof context.</li>
                <li>Forward a proof only as an explicit user disclosure choice.</li>
                <li>Support a designated-verifier mode later for proofs that should not be public at all.</li>
              </ul>

              <h3>Compliance</h3>
              <div className="dc-prose">
                <p>Calyx respects token-level issuer controls: an issuer&apos;s freeze or blocklist remains effective on the underlying token contract. At the pool level:</p>
              </div>
              <ul className="dc-list">
                <li>Deposits are screened through an Association Set Provider (ASP) process.</li>
                <li>ASP additions and removals are public events, not silent edits.</li>
                <li>Spends prove membership in the approved set.</li>
                <li>An unapproved deposit can always <strong>ragequit</strong> back to its original depositor.</li>
                <li>There is no admin withdrawal function.</li>
                <li>Owner powers are guarded and timelocked for increasing powers.</li>
                <li>On testnet the ASP auto-approves after a delay so the real paths are exercised.</li>
              </ul>
            </section>

            <section className="dc-section" id="architecture">
              <p className="dc-eyebrow">04 — Architecture</p>
              <h2>
                One private path, <em>two views.</em>
              </h2>
              <CodeBlock
                title="Calyx architecture"
                code={`Browser app / agent worker
  keys: spending key + viewing key (one signature)
  local prover, local scanner, scoped Work Proofs
        │
        ▼
OHTTP relay (sees IP, not content)
        │
        ▼
OHTTP gateway (sees content, not IP)
  ├── allowlisted RPC proxy
  ├── transaction/proof relayer (pays gas, paid from notes)
  └── Calyx feed API
        │
        ▼
Per-chain contracts
  CalyxEscrow            public sessions + *BySig actions
  CalyxShieldedPool      notes, Merkle roots, nullifiers, ASP root, ragequit
  CalyxPrivateEscrow     private sessions funded by and paid to notes
  Versioned verifiers    proof-envelope verification and migration
  ERC-5564 / ERC-6538    stealth announcements and meta-addresses`}
              />
            </section>

            <section className="dc-section" id="roadmap">
              <p className="dc-eyebrow">05 — Roadmap</p>
              <h2>
                From deployed escrow to <em>transparent privacy.</em>
              </h2>
              <div className="dc-grid dc-grid-2">
                {roadmap.map(([phase, title, status, detail], index) => (
                  <article className="dc-card" key={phase}>
                    <span className="dc-card-num">{index + 1}</span>
                    <span className="dc-kicker-sm">{phase} · {status}</span>
                    <h3>{title}</h3>
                    <p>{detail}</p>
                  </article>
                ))}
              </div>
            </section>

            <section className="dc-section" id="limits">
              <p className="dc-eyebrow">06 — Limits and commitments</p>
              <h2>
                What Calyx will <em>not promise.</em>
              </h2>
              <ul className="dc-list warn">
                <li>Testnet only; tokens have no value.</li>
                <li>No admin withdrawal from the pool.</li>
                <li>The development Groth16 setup is testnet-only; no value-bearing use before the proof-system decision and review.</li>
                <li>Privacy is stated per surface in the UI; the protocol does not promise secrecy it cannot provide.</li>
                <li>Issuer-level token freezes are respected and disclosed.</li>
                <li>Public work-board sessions intentionally reveal a listing; private sessions do not.</li>
                <li>Calyx does not use Nym for Shield and does not require a token sale.</li>
                <li>The testnet pools have no Spend verifier registered yet; spends and accepted-Pass redemption are not live.</li>
              </ul>
              <div className="dc-callout mint">
                <span className="dc-callout-mark">
                  <ShieldCheck size={12} />
                </span>
                <span>
                  For live addresses, the session lifecycle and current deployment status, read the <Link href="/docs" className="dc-link">documentation</Link>. For machine-readable context, see <a href="https://usecalyx.xyz/llms.txt" target="_blank" rel="noreferrer" className="dc-link">llms.txt</a>.
                </span>
              </div>
            </section>
          </main>
        </div>

        <SiteFooter compact />
      </div>
    </div>
  );
}
