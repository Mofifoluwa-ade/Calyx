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
    'Calyx whitepaper: private work settlement, Calyx Passes, Work Proofs, Shield architecture, formal invariants, evidence, threat model and honest privacy limits.',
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

const THREAT_MODEL_URL =
  'https://github.com/Mofifoluwa-ade/Calyx/blob/main/docs/privacy/THREAT_MODEL.md';
const WHITEPAPER_MD_URL =
  'https://github.com/Mofifoluwa-ade/Calyx/blob/main/docs/privacy/WHITEPAPER.md';

const toc = [
  { id: 'why', num: '01', label: 'Why private work' },
  { id: 'surfaces', num: '02', label: 'Surfaces & status' },
  { id: 'privacy', num: '03', label: 'Privacy model' },
  { id: 'built', num: '04', label: 'Built vs not' },
  { id: 'formal', num: '05', label: 'Formal model' },
  { id: 'observer', num: '06', label: 'Observer limits' },
  { id: 'evidence', num: '07', label: 'Evidence' },
  { id: 'trust', num: '08', label: 'Trust & failure' },
  { id: 'example', num: '09', label: 'Worked example' },
  { id: 'architecture', num: '10', label: 'Architecture' },
  { id: 'roadmap', num: '11', label: 'Roadmap' },
  { id: 'limits', num: '12', label: 'Limits' },
];

const passes = [
  [
    'Gift Pass',
    'A gift with no work required',
    'GIFT · no work required',
    'Records kind only; no work link',
  ],
  [
    'Work Payment Pass',
    'A payment label for work',
    'WORK PAYMENT · escrow link pending',
    'Records kind only; not linked to CalyxEscrow',
  ],
  [
    'Milestone Payout Pass',
    'A payout label for a milestone',
    'WORK PAYOUT · escrow link pending',
    'Records kind only; no milestone or escrow link',
  ],
  [
    'Escrow Budget Pass',
    'A budget label offered to workers',
    'BUDGET · escrow link pending',
    'Records kind only; not reserved in CalyxEscrow',
  ],
];

const workProofs = [
  ['Settled Work', 'A named session or work commitment settled for an amount within a range', 'Worker, client or auditor'],
  ['Verified Delivery', 'A deliverable hash matches an accepted commitment and the release condition was met', 'Client, platform or dispute resolver'],
  ['Work Record / Reputation', 'A key accumulated N settled sessions or a bounded earnings band over a period', 'Prospective client, DAO, reputation consumer'],
  ['Escrow Reserve', 'A requester can cover a budget for a named token without revealing the whole balance', 'Worker before accepting'],
  ['Milestone / Settlement Receipt', 'A specific milestone was paid, with memo hash and timestamp bound', 'Counterparty or accountant'],
  ['Batch Work Settlement', 'Many sessions settled with per-session totals or only an aggregate', 'Payroll operator or auditor'],
];

const builtRows = [
  ['CalyxEscrow public sessions + vouchers', 'Live on 5 testnets', 'EIP-712 cumulative vouchers, expiry + 3-day grace refund, fee snapshot, pull-payment fallback, memo flag.'],
  ['Shield escrow *BySig worker actions', 'Live on 4 Shield testnets', 'claimSessionBySig, settleSessionBySig, releaseClaimBySig, withdrawClaimableBySig; relayer pays gas.'],
  ['Requester voucher URL-fragment handoff', 'Built in /app', 'Off-chain EIP-712 signature; not sent to Calyx servers; settlement still public on-chain.'],
  ['OHTTP relay/gateway/relayer service', 'Built, not hosted', 'Code and Anvil E2E exist; no public endpoint or separate operators yet.'],
  ['OHTTP reads and worker actions in /app', 'Built, conditional', 'Used only when relay + gateway env are configured; fail closed. Page loads, APIs, wallet submission and admin are outside OHTTP.'],
  ['CalyxShieldedPool (v2)', 'Deployed testnet slice', 'Deposit/tree/root window/nullifier map/ragequit/envelope checks. No verifier, no ASP root, no Spend. Deposit-to-commitment binding missing.'],
  ['CalyxPasses (v2)', 'Deployed testnet slice', 'Create/accept/ragequit. Pass kinds are metadata; acceptance disabled in /app; no redemption function exists (needs a new contract version + verifier).'],
  ['CalyxShieldedPoolV3', 'Built locally, undeployed', '15 forge tests with MockContextVerifier only. Outer-leaf amount binding, 12 inputs, locked deposits, delayed lock refunds, ASP root expiry, deposit-only pause, timelocked verifier/ASP-manager changes, proof-based mature exits. No real Spend verifier.'],
  ['CalyxPassesV3', 'Built locally, undeployed', '8 forge tests with MockContextVerifier only. Locked-deposit create/accept/redeem/reclaim; work kinds still metadata only; not linked to /app.'],
  ['CalyxPrivateEscrow / private sessions', 'Built locally, undeployed', '12 forge tests with MockContextVerifier only. Invite/Market session state over one locked v3 deposit, proof-bound settlement, delayed cancel/reclaim; session metadata/amounts still public on-chain; no UI or encrypted detail delivery.'],
  ['Encrypted note vault', 'SDK module only', 'Versioned passphrase-encrypted backup with SDK tests; not wired into /app; /app still stores Pass preimages unencrypted.'],
  ['Versioned proof envelopes', 'Implemented + tested', 'Cross-language vectors. Deployed v2 context hash is not bound inside the verified proof statement; local v3 passes contextHash via IShieldContextVerifier but has only a mock verifier.'],
  ['Transparent ZKBoo spike', 'Demo spike only', 'Tiny demo circuit, measured; not a Spend proof and not registered.'],
  ['Dev Groth16 Spend(24) circuit', 'Dev baseline only', 'Testnet-only single-party setup; not registered on any pool.'],
  ['Work Proofs / scoped disclosure', 'Not implemented', 'Snapshot-not-hold semantics documented.'],
  ['ASP tree, screening, timelock rollout', 'Not implemented live', 'Deployed v2 powers are immediate and append-only; local v3 adds timelocks, root TTL and mature exits but is undeployed and lacks a membership tree/screening policy.'],
  ['Mainnet', 'Disabled', 'Testnet-only; tokens have no value.'],
];

const evidenceRows = [
  ['Escrow lifecycle, vouchers, Shield *BySig actions + deployed pool/Pass suites', 'forge test: 129 passed, 0 failed across 14 suites (CalyxEscrow 12, ShieldRelayedActions 18, regressions 26, ShieldedPool 15, CalyxPasses 8, ProofEnvelope 1, ZKBoo 6, etc.)', 'Tested locally'],
  ['Local-only CalyxShieldedPoolV3', 'forge test --match-contract ShieldedPoolV3Test: 15 passed', 'MockContextVerifier only; undeployed'],
  ['Local-only CalyxPassesV3', 'forge test --match-contract CalyxPassesV3Test: 8 passed', 'MockContextVerifier only; undeployed'],
  ['Local-only CalyxPrivateEscrow', 'forge test --match-contract CalyxPrivateEscrowTest: 12 passed', 'MockContextVerifier only; undeployed'],
  ['Transparent ZKBoo demo verifier', 'forge test --match-path test/TransparentHashVerifier.t.sol: 6 passed; SDK ZKBoo tests. 137 reps, 113,984 bytes, 3,198,866 logged verify gas (7,934,996 total test gas), ~449 ms JS prove', 'Demo circuit only'],
  ['Proof-envelope context vector', 'forge test --match-path test/ProofEnvelope.t.sol: 1 passed; same vector in SDK', 'Tested; deployed v2 binding gap; local v3 seam mock-only'],
  ['OHTTP relay/gateway/relayer end-to-end', 'Anvil E2E through OHTTP, including replay/foreign-escrow rejection; relay tests 8 passed', 'Tested locally'],
  ['SDK helpers, poolV3 vectors and encrypted note vault', 'npm test --workspace @calyx/shield-sdk: 35 passed (vault round-trip/randomisation/tamper/wrong-passphrase/validation; poolV3 vectors)', 'Tested locally; vault not wired into /app'],
  ['Browser /app build', 'tsc --noEmit and next build passed on 2026-12-29', 'No hosted browser E2E; vault not wired'],
  ['Live testnet pool/Pass deploy', 'Deployed v2 only: bytecode verified on 4 chains; Giwa smoke createPass Gift #0 tx 0x9b023f…60a02 in block 45202610; passCount/nextLeafIndex read 1', 'Live testnet smoke; v3/PassesV3/PrivateEscrow not deployed'],
  ['Hosted OHTTP E2E on testnet', 'No hosted relay/gateway endpoint', 'Not done'],
  ['Spend proof, Pass redemption, acceptance', 'No full Spend relation/verifier; no verifier registered on deployed pools', 'Not built / not live'],
  ['Private sessions, Work Proofs, ASP membership tree/screening, v3 deployment, migration', 'Local-only contracts/vault in mock-verifier tests; nothing deployed or live', 'Not deployed / not built'],
  ['External audit', 'None', 'Not done'],
];

const trustRows = [
  ['Owner registers a malicious verifier', 'Once a verifier is live, forged spends could drain the pool; backing/nullifier claims break', 'Open gap on deployed v2: setVerifier is immediate; no timelock or immutable verifier. Local v3 adds configDelay and owner-epoch invalidation but is undeployed and has no real verifier. Do not hold value.'],
  ['Owner/ASP approves a label or changes ASP root', 'Can exclude notes or let them spend; on deployed v2 approving a label removes that deposit ragequit option', 'Deployed v2: immediate powers, public events, append-only approvedAspRoots. Local v3 adds root TTL, deposit-only pause and proof-based mature exits but is undeployed.'],
  ['Relay and gateway same operator or collude', 'None directly', 'Can link client IP to request content; split trust is lost. Not hosted yet.'],
  ['Relay unavailable or refuses', 'No direct loss; configured app fails closed', 'IP/size/timing visible to relay; user can self-run or use direct path'],
  ['Gateway key not pinned', 'None directly', 'Relay could substitute its own gateway key; pin the key config'],
  ['Relayer key compromised', 'Can submit valid signed actions early or censor; cannot alter/replay', 'Keep key off Vercel; dedicated test-gas key'],
  ['RPC returns false reads or censors', 'Client can be shown wrong state; signed txs still execute', 'OHTTP hides IP but does not authenticate RPC answers'],
  ['Web host compromised / malicious bundle', 'Malicious JS can read in-memory keys and localStorage Pass notes', 'Open-source repo does not prevent a compromised deployment; vault SDK not wired into /app'],
  ['Device or browser compromised', 'Note secrets, wallet sessions, pending vouchers and an unlocked vault can be stolen', 'Pass preimages still unencrypted in localStorage; no passkey lock; SDK vault is backup-at-rest only and not wired'],
  ['User clears browser storage or loses device', 'Note preimages lost; accepted Passes in deployed v2 cannot be redeemed or cancelled', 'No recovery service; write down the note and vault passphrase. Local v3 Pass redemption/reclaim is undeployed and mock-tested only'],
  ['Maintainers disappear', 'Deployed testnet contracts keep running; hosted app/relay/gateway stop; owner actions may stop', 'Open-source code can be self-run; no company, entity or recovery guarantee'],
];

const roadmap = [
  ['Phase 0/1', 'Foundations and Shield transport', 'built, deployed', 'Notes, keys, stealth addresses, dev Spend circuit, OHTTP relay/gateway/relayer code, Shield escrow on Tempo, Robinhood, Giwa and Elysium. Hosted relay/gateway operators pending.'],
  ['Phase 2', 'Proof spike and pool core', 'in progress', 'Deployed v2 pool/Pass contracts, versioned proof envelopes, ZKBoo demo spike. Local-only undeployed v3 pool adds contract-level deposit binding, 12 inputs, locks, timelocks, ASP root expiry and mature exits, tested with a mock verifier only. Full transparent Spend relation/verifier missing. Gate: define and measure transparent proof + contextHash binding, ASP membership tree/policy, audit and deploy v3, fix remaining owner/verifier trust assumptions.'],
  ['Phase 3', 'Private escrow and full Passes', 'partly started locally', 'Deployed Pass v2 contract/UI, voucher handoff and Shield worker settlement exist. Local-only CalyxPassesV3, CalyxPrivateEscrow and encrypted vault SDK are built and mock-verified only (undeployed, not wired into /app). Full Pass redemption live, real-verifier escrow settlement, escrow/session linkage, browser private sessions and vault integration, viewing-key export, relayed proof submission and note migration remain.'],
  ['Phase 4', 'Calyx Work Proofs', 'planned', 'Settled Work, Verified Delivery, Work Record, Escrow Reserve, Milestone Receipt and Batch Settlement proofs with snapshot semantics and scoped disclosure.'],
  ['Phase 5', 'Hardening and transparent migration', 'planned', 'External audits and fuzzing, two-operator OHTTP hosting, timelocked/immutable verifier controls, transparent verifier rollout, note migration and public reports.'],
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
          <a href="#built">Built</a>
          <a href="#evidence">Evidence</a>
          <a href="#trust">Trust</a>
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
          <span className="dc-kicker">Calyx Whitepaper · Version 0.10 · Testnet · 30 December 2026</span>
          <h1>
            Private work <em>settlement.</em>
          </h1>
          <p className="dc-hero-lead">
            Work that proves itself gets paid — without broadcasting who did it. Calyx is a testnet escrow and private settlement protocol for coordinating work with autonomous agents and the people who commission them. This version separates what is live from what is designed, and records the gaps.
          </p>
          <div className="dc-hero-actions">
            <Link href="/app" className="dc-btn dc-btn-primary">
              Open the app <ArrowUpRight size={14} />
            </Link>
            <Link href="/docs" className="dc-btn dc-btn-ghost">
              <BookOpen size={14} /> Documentation
            </Link>
            <a href={WHITEPAPER_MD_URL} target="_blank" rel="noreferrer" className="dc-btn dc-btn-ghost">
              <Github size={14} /> Source markdown
            </a>
            <a href={THREAT_MODEL_URL} target="_blank" rel="noreferrer" className="dc-btn dc-btn-ghost">
              <ShieldCheck size={14} /> Threat model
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
              <strong>Read the threat model</strong>
              <p>Actors, trust boundaries, failure matrix and the gaps that block privacy end-to-end.</p>
              <a href={THREAT_MODEL_URL} target="_blank" rel="noreferrer">
                Open THREAT_MODEL.md <ArrowUpRight size={11} />
              </a>
            </div>
          </aside>

          <main className="dc-content">
            <div className="dc-callout mint">
              <span className="dc-callout-mark">
                <ShieldCheck size={12} />
              </span>
              <span>
                <strong>Testnet only.</strong> Tokens on Calyx testnets have no value. Mainnet transactions are intentionally disabled. No external audit has been completed.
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
                  Calyx treats privacy as a set of <strong>independent surfaces</strong>: network metadata, wallet linkage, note ownership, settlement amounts, work records and disclosure. This paper states which surfaces are live today and which are design targets.
                </p>
              </div>
            </section>

            <section className="dc-section" id="surfaces">
              <p className="dc-eyebrow">02 — Product surfaces</p>
              <h2>
                Escrow, Passes and <em>designed Work Proofs.</em>
              </h2>

              <h3>Escrow sessions — live, public</h3>
              <div className="dc-prose">
                <p>
                  A session reserves a maximum budget in an allowlisted testnet stablecoin. Progress is authorised off-chain with cumulative EIP-712 vouchers; settlement on-chain pays only the earned delta (net of the protocol fee) and returns any unused budget. The session, parties, amounts, task hash and settlements are public on-chain.
                </p>
                <p>
                  On the Shield-enabled escrow, four worker actions have signature-authorised forms: <code>claimSessionBySig</code>, <code>settleSessionBySig</code>, <code>releaseClaimBySig</code> and <code>withdrawClaimableBySig</code>. A relayer can submit them and pay gas; relayed settlements credit the worker&apos;s pull-payment balance. A relayer cannot change the action, recipient, amount, nonce or deadline. The requester signs settlement vouchers off-chain; browser handoff puts the voucher in a URL fragment, never sent to Calyx servers. Settlement is still public on-chain.
                </p>
              </div>

              <h3>Calyx Passes — deployed testnet wrapper, not full product</h3>
              <div className="dc-prose">
                <p>
                  <strong>Calyx Passes</strong> is the umbrella for transferable value instruments inside Calyx. A Pass is a value-backed pool deposit plus a public metadata wrapper. The note preimage and recipient salt stay off-chain; the salt is carried in a URL fragment. Pass kinds currently record metadata only — they are not linked to a session, budget or milestone.
                </p>
              </div>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Pass</th>
                      <th>Meaning</th>
                      <th>Visible label</th>
                      <th>Contract enforcement today</th>
                    </tr>
                  </thead>
                  <tbody>
                    {passes.map(([name, meaning, label, enforcement]) => (
                      <tr key={name}>
                        <td><strong>{name}</strong></td>
                        <td>{meaning}</td>
                        <td><code>{label}</code></td>
                        <td>{enforcement}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="dc-prose">
                <p>
                  Planned action names are <strong>Send Pass</strong>, <strong>Open Pass</strong>, <strong>Accept Pass</strong> and <strong>Redeem Gift Pass</strong>. The current testnet UI has Create Pass, Copy recipient-bound handoff, Accept Pass (disabled while no verifier exists) and Ragequit Pass. A handoff link is transport only. <code>createPass</code> pulls the token and calls <code>pool.deposit</code>; <code>acceptPass</code> verifies the recipient salt when bound; <code>ragequitPass</code> is creator-only while the Pass is Open, after the pool ragequit delay and while the label is unapproved, and forwards the exact amount returned by the pool. There is no admin withdrawal.
                </p>
                <p>
                  <strong>Acceptance is paused in /app</strong> because no Spend verifier is registered and <code>CalyxPasses</code> has no redemption function at all: an accepted Pass cannot be redeemed by the current contract and the creator loses ragequit. Unlocking an accepted Pass would need both a Spend verifier and a new <code>CalyxPasses</code> version/redemption flow. Anyone can still call <code>acceptPass</code> directly on-chain; do not accept a Pass. Expiry only blocks acceptance after the timestamp; it does not refund an Open Pass.
                </p>
                <p>
                  A local-only successor, <code>CalyxPassesV3</code> (8 forge tests), wraps v3 locked deposits and adds <code>redeemPass</code> for Accepted Passes plus <code>reclaimExpiredPass</code> after expiry, using delayed lock-only refunds so v3 ASP approval cannot block refunds. It is <strong>not deployed</strong>, tested only with <code>MockContextVerifier</code>, has no real Spend verifier, and still treats work kinds as metadata not linked to <code>CalyxEscrow</code>. /app targets deployed v2 and keeps acceptance paused.
                </p>
              </div>

              <h3>Private sessions — local contracts built, not deployed or live</h3>
              <div className="dc-prose">
                <p>
                  The target is a session funded from shielded notes and paid out as shielded notes: invite sessions would encrypt details to the worker; market sessions show only a budget band and task hash. In-pool settlement would keep value note-to-note with no public transfer.
                </p>
                <p>
                  A local-only contract, <code>CalyxPrivateEscrow</code> (12 forge tests), implements session lifecycle over <code>CalyxShieldedPoolV3</code> locked deposits: one locked deposit per session, Invite (salted invite hash) and Market (public budget band) modes, salted invite acceptance, worker claim, proof-bound <code>settleSession</code> checking purpose/lock/lockId/leaf/worker/budget/output rules, and delayed cancel/expiry reclaim through the pool. It is <strong>not deployed</strong>, tested only with <code>MockContextVerifier</code>, has no real Spend verifier, has no encrypted session-detail delivery or browser UI, and its on-chain session participants, metadata hash, budget/amounts and timing remain public. None of this runs today on any testnet.
                </p>
              </div>

              <h3>Calyx Work Proofs — designed, not built</h3>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Proof</th>
                      <th>What it would prove</th>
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
                  <strong>Work Proofs are snapshots, not holds.</strong> A proof can show that a settlement happened or a note existed at the time of proof; it does not lock funds, stop a later spend, or prove funds are still unspent unless it checks the live nullifier set. A settlement receipt proves settlement happened, not that the worker still holds the money. None of these proofs is implemented yet.
                </p>
              </div>
            </section>

            <section className="dc-section" id="privacy">
              <p className="dc-eyebrow">03 — Privacy model</p>
              <h2>
                What Shield hides — <em>and what it does not.</em>
              </h2>

              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Surface</th>
                      <th>Public session</th>
                      <th>Shielded worker escrow (live)</th>
                      <th>Pool / planned private session</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td><strong>Requester address</strong></td>
                      <td>Public</td>
                      <td>Public unless using a fresh address</td>
                      <td>Target: hidden behind notes; not live</td>
                    </tr>
                    <tr>
                      <td><strong>Worker wallet linkage</strong></td>
                      <td>Public</td>
                      <td>Per-session fresh address; wallet signs one local message; relayer pays gas</td>
                      <td>Target: hidden behind notes; not live</td>
                    </tr>
                    <tr>
                      <td><strong>Budget / payout amounts</strong></td>
                      <td>Public</td>
                      <td>Public on the escrow; public token transfer on withdrawal</td>
                      <td>Deposits public on-chain. In-pool settlement is target; public exits reveal recipient and amount</td>
                    </tr>
                    <tr>
                      <td><strong>Network metadata</strong></td>
                      <td>RPC sees IP</td>
                      <td>OHTTP relay/gateway split when configured; hosting pending</td>
                      <td>Same transport target; not yet hosted</td>
                    </tr>
                    <tr>
                      <td><strong>Withdrawal destination</strong></td>
                      <td>Public</td>
                      <td>Chosen by worker; fresh or stealth address; public token transfer</td>
                      <td>Public at exit; privacy ends at the pool boundary</td>
                    </tr>
                    <tr>
                      <td><strong>Work details</strong></td>
                      <td>Title/description local; task hash public</td>
                      <td>Same</td>
                      <td>Invite/session encryption designed, not built</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="dc-callout">
                <span className="dc-callout-mark">!</span>
                <span>
                  <strong>Honest edges.</strong> On a transparent chain, value that leaves a pool becomes a public token transfer. Shield hides recipient identity through fresh or stealth addresses, relayers, splitting and delaying exits where those controls exist, and by keeping work flows in-pool when that path is built. The browser does not show an anonymity set or automate exit splitting/delaying today. OHTTP protects only when relay and gateway are separate operators, and hosting is pending. When OHTTP is configured, chain reads and Shield worker actions go through it and fail closed; page loads, Next.js APIs, injected-wallet submission, wallet RPC and the admin console stay outside OHTTP. Unconfigured builds use direct RPC.
                </span>
              </div>

              <h3>Keys and notes</h3>
              <div className="dc-prose">
                <p>
                  Keys derive from one fixed wallet signature in the browser and stay in memory for that tab. Spending keys authorise notes and private vouchers. A separate owner-held note-viewing key is intended to decrypt incoming notes and be shareable for audit without spend authority; /app does not yet provide a viewing-key export flow.
                </p>
                <p>
                  The deployed pool uses Keccak-256 note commitments (<code>noteVersion</code> 2): <code>commitment = keccak256(abi.encode(&quot;CalyxNote@2&quot;, token, amount, ownerKey, blinding, kind, 2))</code>. The Phase 0 development circuit uses Poseidon-BN254 (<code>noteVersion</code> 1) with a testnet-only Groth16 setup; it is a baseline and is not registered on the pool, which accepts only version 2. Local-only undeployed <code>CalyxShieldedPoolV3</code> uses <code>noteVersion</code> 3 with lock/lockId in the note and an outer leaf <code>keccak256(abi.encode(&quot;CalyxLeaf@3&quot;, token, amount, innerCommitment))</code> binding the deposit amount; outputs are full outer leaves and spend inputs are 12. The tree is depth 24 with a 64-root history window; a spend is designed to reveal a nullifier. Version and migration tags exist, but a migration operation is not implemented. Pass note preimages in /app are still stored unencrypted in browser <code>localStorage</code>; a local SDK module implements a versioned passphrase-encrypted vault backup (scrypt + ChaCha20-Poly1305, noteVersion/lock metadata, tamper and wrong-passphrase rejection) with tests, but it is not wired into /app and has no recovery service for a lost passphrase.
                </p>
              </div>

              <h3>Network layer</h3>
              <div className="dc-prose">
                <p>Tempo, Robinhood, Giwa and Elysium use Calyx Shield&apos;s own network layer, not Nym:</p>
              </div>
              <ul className="dc-list">
                <li>Oblivious HTTP (RFC 9458) relay and gateway intended for separate operators. Relay sees IP and ciphertext; gateway sees content and relay IP.</li>
                <li>Allowlisted JSON-RPC reads (<code>/rpc/&lt;chainId&gt;</code>), worker action submission and the relayer live behind the gateway.</li>
                <li>The agent worker guard allows only the relay host and fails closed. /app reads fail closed when OHTTP is configured and key loading/transport fails.</li>
                <li>The gateway key config must be pinned out of band; if omitted, the browser fetches it through the relay and trusts the relay not to substitute a key.</li>
                <li>No padding or batching: relay sees ciphertext size and timing. Hosted relay/gateway deployment is pending; without it /app uses direct RPC.</li>
              </ul>
              <div className="dc-prose">
                <p>BNB Smart Chain Testnet keeps Nym Private Agent Mode for agent network metadata. Nym hides IP/RPC destinations, not on-chain addresses, amounts or settlements. Shield never requires Nym.</p>
              </div>

              <h3>Proofs and migration: what exists and what does not</h3>
              <ul className="dc-list">
                <li><strong>Exists:</strong> versioned proof envelopes with fixed cross-language vectors, and a transparent ZKBoo demo spike (137 reps, 113,984-byte proof, ~449 ms JS prove, 3,198,866 logged verify gas / 7,934,996 total test gas) implementing the verifier seam for a tiny demo circuit. The ZKBoo verifier is not registered and is not a Spend proof.</li>
                <li><strong>Exists only as a dev baseline:</strong> testnet-only Groth16 Spend(24) circuit with a single-party setup, not registered on the pool.</li>
                <li><strong>Missing:</strong> the full transparent Spend relation/verifier (depth-24 Keccak-v2 membership, nullifiers, value conservation, range, token/chain binding, ASP membership, fee/recipient binding). A naive ZKBoo circuit is impractical and the alternative is not measured; the 512 KB OHTTP body cap is a constraint.</li>
                <li><strong>Missing on deployed v2:</strong> context binding inside the verified statement. <code>validateEnvelope</code> checks a self-consistent context hash, but <code>verifyProof</code> receives only circuit id/version, proof and public inputs — not context hash, reader, expiry or purpose. A valid proof can be re-wrapped with a new reader/expiry/purpose. Local v3 adds <code>IShieldContextVerifier</code> receiving <code>contextHash</code>, but only a mock verifier exists and the real statement must bind it.</li>
                <li><strong>Missing on deployed v2:</strong> deposit-to-commitment binding. <code>deposit(amount, commitment, label)</code> checks tokens arrived, not that the commitment opens to <code>amount</code>. A sound Spend proof would still allow a small deposit with an inflated note commitment. Backing is not established by the deployed pool. Local v3 binds the amount into an outer leaf but is undeployed, unaudited and still needs a real verifier.</li>
                <li><strong>Missing live:</strong> any registered verifier or approved ASP root on the four deployed pools, or any deployment of the local v3 pool/Passes/private escrow. Spend, Pass redemption and private escrow settlement are not live.</li>
              </ul>
              <div className="dc-prose">
                <p>
                  The default end state is transparent, hash-based proving with no trusted setup, using hash commitments, Fiat-Shamir over Keccak, note versions and proof envelopes for migration. Groth16 is testnet-only; a trusted-setup ceremony would be considered only if Groth16 remained an end state after privacy end-to-end testing, and none has run.
                </p>
              </div>

              <h3>Disclosure</h3>
              <div className="dc-prose">
                <p>
                  Viewing keys are for the owner. For third parties, Calyx prefers scoped proofs over a master viewing key: prove one fact, bind reader/expiry/chain/pool/purpose into the context, forward only by explicit choice, and plan a designated-verifier mode. Context binding is not enforced inside the verified statement yet, and scoped/Work Proofs are not implemented. A proof is a snapshot, not a hold.
                </p>
              </div>

              <h3>Compliance</h3>
              <div className="dc-prose">
                <p>
                  Calyx respects token-level issuer controls: an issuer&apos;s freeze, pause or blocklist remains effective on the underlying token. The deployed pool has no admin withdrawal function. What is <strong>not</strong> live despite earlier design notes: no automated sanctions or deposit screening exists in /app, the relay or the pool; no OFAC/Chainalysis integration exists; deposits carry a caller-supplied label; the contract does not check an ASP membership set on deposit; the owner/ASP can approve labels and set arbitrary append-only <code>approvedAspRoots</code>; there is no ASP membership tree; ragequit works only for an unapproved label after 3600 seconds, and approving a label removes ragequit; there is no timelock or pause function, so owner/ASP powers are immediate; the contract is permissionless, so callers can bypass the app. This is not a compliance system.
                </p>
              </div>
            </section>

            <section className="dc-section" id="built">
              <p className="dc-eyebrow">04 — Built vs not</p>
              <h2>
                The ledger of <em>what exists.</em>
              </h2>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Piece</th>
                      <th>Status</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {builtRows.map(([piece, status, notes]) => (
                      <tr key={piece}>
                        <td><strong>{piece}</strong></td>
                        <td>{status}</td>
                        <td>{notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="dc-section" id="formal">
              <p className="dc-eyebrow">05 — Formal model (deployed pool slice)</p>
              <h2>
                What the contract <em>enforces.</em>
              </h2>
              <div className="dc-prose">
                <p>
                  <strong>Definitions.</strong> A note has token, amount, owner key, blinding and kind; its commitment is <code>keccak256(abi.encode(&quot;CalyxNote@2&quot;, ...))</code>. The pool stores leaves, a depth-24 tree, a 64-root rolling window, deposit records, approved label/ASP-root maps, a verifier map and a nullifier map. A Pass is a value-backed deposit plus a public metadata record; <code>CalyxPasses</code> is the pool depositor for Passes.
                </p>
              </div>
              <ul className="dc-list">
                <li><strong>P1 — Nullifier single-use (contract-enforced).</strong> <code>spend</code> checks <code>!nullifierSpent[n]</code>, then sets it true before outputs/transfers, under <code>nonReentrant</code>. A second spend of the same <code>n</code> reverts. Caveat: a sound verifier is still required to bind <code>n</code> to a real note; it does not exist yet.</li>
                <li><strong>P2 — Ragequit exact return.</strong> Direct <code>ragequit</code> returns exactly the recorded deposit to the recorded depositor, once, after delay, only while the label is unapproved; <code>ragequitPass</code> is creator-only while Open and forwards the exact amount received. Approving the label disables ragequit; fee-on-transfer outbound tokens can deliver less.</li>
                <li><strong>P3 — Accepted Pass cannot be cancelled or redeemed.</strong> <code>acceptPass</code> requires Open and sets Accepted; only <code>ragequitPass</code> calls pool ragequit and requires Open. <code>CalyxPasses</code> has no redemption function, so acceptance permanently locks the deposit in the current contract. /app disables acceptance, but direct calls remain possible.</li>
                <li><strong>P4 — Root window.</strong> <code>isKnownRoot</code> is true while a root is among the last 64 recorded roots (with duplicate counts); <code>spend</code> requires a known root. An old root stays valid for the window.</li>
                <li><strong>P5 — Backing is NOT established.</strong> The target invariant is <code>token.balanceOf(pool) ≥ Σ unspent note values</code>. <code>deposit(amount, commitment, label)</code> never checks that the caller-supplied commitment opens to <code>amount</code>. A small deposit can insert an inflated commitment; a perfect Spend verifier would then allow withdrawing more than was deposited. A new pool version must bind deposit amount to commitment before registering a verifier.</li>
                <li><strong>P6 — Envelope validation is metadata consistency.</strong> <code>validateEnvelope</code> checks version, chain, pool, required fields, expiry and recomputes the context hash. The deployed v2 verifier does not see the context hash or reader/expiry/purpose, so the proof is not bound to them; re-wrapping with a different context is possible. Local v3's <code>IShieldContextVerifier</code> passes <code>contextHash</code>, but only a mock verifier exists and the real statement must bind it.</li>
                <li><strong>P7 — Local v3 changes (not deployed).</strong> <code>CalyxShieldedPoolV3</code> binds deposit amount into an outer leaf, uses 12 public inputs, adds lock-bound deposits with lock-only delayed refunds, a separate mature tree for proof-based exits bypassing label/ASP approval, ASP root expiry, deposit-only pause and timelocked verifier/ASP-manager changes. It is undeployed, unaudited and tested only with <code>MockContextVerifier</code>; the full Spend relation/verifier does not exist, and local <code>CalyxPassesV3</code>/<code>CalyxPrivateEscrow</code> settlement/session metadata remain public.</li>
                <li><strong>Escrow settlement.</strong> EIP-712 vouchers bind session, generation, worker, cumulative amount, final flag and memo; the escrow pays only the delta, applies the snapshotted fee, closes on final/full, refunds remainder, and only the assigned worker may submit a partial voucher. It does not verify work or read <code>VerifierRegistry</code>.</li>
              </ul>
            </section>

            <section className="dc-section" id="observer">
              <p className="dc-eyebrow">06 — Observer limits and guidance</p>
              <h2>
                You hide in <em>a crowd.</em>
              </h2>
              <div className="dc-prose">
                <p>
                  For a future public exit of <code>x</code> in asset <code>a</code> at root <code>r</code>, its candidate set is every public entry in <code>a</code> that was in the tree at <code>r</code> and was worth at least <code>x</code>. If in-pool payments split notes without increasing value, the origin of a cash-out must be one of those candidates. Without a private payment in between, a unique amount can point straight back to the deposit. Calyx has not built a history simulator, has not measured its own pools, and has no live Spend path.
                </p>
              </div>
              <ul className="dc-list">
                <li>Public escrow sessions show requester, worker, token, budget, claimed/settled amounts, task hash, timing and memos.</li>
                <li>Pool deposits and Pass records show depositor/creator, amount, kind, commitment, leaf, label, recipient hash, accepter, expiry and ragequit.</li>
                <li>Timing, repeated amounts, reused addresses and off-chain context can link entries even when cryptography does not.</li>
                <li>Outside OHTTP: page loads, Next.js APIs, wallet RPC and Vercel logs see IP/URLs. Inside OHTTP: relay sees size/timing/IP; gateway sees content; upstream RPC sees gateway IP.</li>
              </ul>
              <div className="dc-prose">
                <p>
                  <strong>Guidance:</strong> treat public sessions as public; use fresh addresses if linkage matters; do not exit the exact deposited amount soon after or to a reused address; prefer fresh withdrawal addresses; enable OHTTP only with a pinned key config and separate operators; do not share voucher/Pass URL fragments widely; write down Pass note preimages (the SDK vault exists locally but is not wired into /app, and there is no recovery service); treat any proof as a snapshot, not a hold. In-app recent-deposit warnings, split/delay exits, fresh-address prompts, an anonymity-set display and a privacy simulator are not built yet.
                </p>
              </div>
            </section>

            <section className="dc-section" id="evidence">
              <p className="dc-eyebrow">07 — Evidence</p>
              <h2>
                What has been <em>checked.</em>
              </h2>
              <p className="dc-lead">Status as of 30 December 2026. Local tests only; none of this is an external audit.</p>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>Claim</th>
                      <th>Evidence</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evidenceRows.map(([claim, evidence, status]) => (
                      <tr key={claim}>
                        <td><strong>{claim}</strong></td>
                        <td>{evidence}</td>
                        <td>{status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="dc-prose">
                <p>
                  Reproduce contracts from <code>contracts/</code> with <code>forge test</code>. Tests needing Anvil or a local solc skip without them. Test counts are not security guarantees.
                </p>
              </div>
            </section>

            <section className="dc-section" id="trust">
              <p className="dc-eyebrow">08 — Trust and failure</p>
              <h2>
                Who can do what — <em>and what breaks.</em>
              </h2>
              <div className="dc-table-wrap">
                <table className="dc-table">
                  <thead>
                    <tr>
                      <th>If this fails or acts maliciously</th>
                      <th>Effect on funds / state</th>
                      <th>Control or residual risk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trustRows.map(([actor, effect, control]) => (
                      <tr key={actor}>
                        <td><strong>{actor}</strong></td>
                        <td>{effect}</td>
                        <td>{control}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="dc-prose">
                <p>
                  The chain observer sees all public fields and can correlate amounts and timing but cannot read off-chain note preimages. The relay can delay/refuse and see IP/size/timing but cannot read ciphertext with a pinned gateway key. The gateway can censor and see content but not the client IP when reached only by the relay. The relayer can submit valid signed actions but cannot alter or replay them. The token issuer can freeze or block tokens. Calyx has no company, entity or foundation; if the maintainers disappear, contracts remain on-chain and the code can be self-run, but hosted services and owner actions may stop.
                </p>
                <p>
                  Full actor matrix, public/private boundary and gap analysis are in{' '}
                  <a href={THREAT_MODEL_URL} target="_blank" rel="noreferrer" className="dc-link">
                    THREAT_MODEL.md <ArrowUpRight size={11} />
                  </a>
                  .
                </p>
              </div>
            </section>

            <section className="dc-section" id="example">
              <p className="dc-eyebrow">09 — Worked example</p>
              <h2>
                One budget, <em>three views.</em>
              </h2>
              <div className="dc-prose">
                <p>
                  <strong>Public escrow (live).</strong> Alice opens a 500 tUSD session for a 7-day task hash. Bob claims it and submits Alice&apos;s final cumulative voucher for 300 tUSD. The escrow pays Bob 295.50 after the 1.5% fee, returns 200 to Alice, and records the task hash and memo on-chain. Anyone can read Alice&apos;s address, Bob&apos;s worker address, the 500 budget, the 300 settlement, the fee, the refund and the timing. Alice&apos;s written brief stays in her browser.
                </p>
                <p>
                  <strong>Shield worker session (live, hosted transport pending).</strong> Bob uses a fresh session address derived from one local signature. He signs <code>claimSessionBySig</code>; the relayer pays gas. Alice signs the same voucher and hands it to Bob in a URL fragment, so Calyx servers never see it. Settlement is still public on-chain: the session shows the budget, worker session address and settled amount. Bob withdraws by signature to an address he chooses. With hosted two-operator OHTTP, reads and relayer requests hide IP from the gateway/RPC and content from the relay; page loads, wallet submission and API calls still go to the usual places.
                </p>
                <p>
                  <strong>Calyx Pass (deployed wrapper, acceptance paused).</strong> Alice creates a 25 tUSD Gift Pass. The chain shows the kind, amount, creator, salted recipient hash, commitment, leaf 0 and expiry. Alice&apos;s browser keeps the note preimage in <code>localStorage</code>; the recipient handoff puts the salt in a URL fragment. Accepting a bound Pass reveals the recipient. Acceptance is disabled in /app because no verifier exists; creation and creator ragequit (after 1 hour, while unapproved) work on testnet. No in-pool spend occurs.
                </p>
                <p>
                  <strong>Intended private path (not live).</strong> A private session would open from a shielded note, settle inside the pool into worker, fee and change notes, and let the worker exit later to a fresh address. Local-only contracts for this flow (<code>CalyxShieldedPoolV3</code> with outer-leaf deposit binding, <code>CalyxPassesV3</code>, <code>CalyxPrivateEscrow</code>) and the SDK vault now exist locally and pass tests with <code>MockContextVerifier</code>, but they are undeployed, there is no real Spend relation/verifier, no browser UI/vault integration and no live settlement.
                </p>
              </div>
            </section>

            <section className="dc-section" id="architecture">
              <p className="dc-eyebrow">10 — Architecture</p>
              <h2>
                One private path, <em>two views.</em>
              </h2>
              <CodeBlock
                title="Calyx architecture"
                code={`Browser app / agent worker
  keys: spending key + viewing key (one signature, in memory)
  local scanner; scoped Work Proofs (target)
        │
        ▼
OHTTP relay (sees IP, not content)          [code built, not hosted]
        │
        ▼
OHTTP gateway (sees content, not IP)        [code built, not hosted]
  ├── allowlisted RPC proxy /rpc/<chainId>
  ├── relayer for the four *BySig escrow actions
  └── Calyx feed API (target; current /api stays direct)
        │
        ▼
Per-chain contracts (testnets)
  CalyxEscrow            LIVE: public sessions + *BySig actions
  VerifierRegistry       LIVE: self-reported verifier records
  CalyxShieldedPool      LIVE v2 slice: deposits, roots, nullifiers, ASP map, ragequit; NO verifier
  CalyxShieldedPoolV3    LOCAL ONLY (mock verifier, undeployed): leaf binding, 12 inputs, locks, timelocks, mature exits
  CalyxPasses            LIVE v2 slice: wrapper create/accept/ragequit; kinds are metadata; no redemption
  CalyxPassesV3          LOCAL ONLY (mock verifier, undeployed): locked deposits, redeem/reclaim
  CalyxPrivateEscrow     LOCAL ONLY (mock verifier, undeployed): invite/market sessions over locked v3 deposits
  Note vault SDK         LOCAL ONLY: versioned encrypted backup; not wired into /app
  Versioned verifiers    PARTIAL: ZKBoo demo verifier exists, Spend verifier missing
  ERC-5564 / ERC-6538    LIVE: stealth announcements and meta-addresses`}
              />
            </section>

            <section className="dc-section" id="roadmap">
              <p className="dc-eyebrow">11 — Roadmap and gates</p>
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
              <div className="dc-prose" style={{ marginTop: 16 }}>
                <p>No dates are promised. A step opens only after the previous gate holds and, before any value-bearing use, an external review.</p>
              </div>
            </section>

            <section className="dc-section" id="limits">
              <p className="dc-eyebrow">12 — Limits, prior work and commitments</p>
              <h2>
                What Calyx will <em>not promise.</em>
              </h2>
              <ul className="dc-list warn">
                <li>Testnet only; tokens have no value; mainnet transactions are disabled.</li>
                <li>No external audit; pool/Pass contracts have internal tests only. No admin withdrawal exists, but the owner can set any verifier immediately today — not trustless custody.</li>
                <li>The development Groth16 setup is testnet-only and not registered.</li>
                <li>No full Spend verifier; no live Pass redemption or private sessions; no deployed v3 pool/Pass/escrow; no Work Proofs; no live ASP membership tree/screening; deployed v2 has immediate owner/ASP powers and no timelock; no note migration.</li>
                <li>Local-only v3/PassesV3/PrivateEscrow contracts are tested only with <code>MockContextVerifier</code>, are undeployed and unaudited; session metadata/amounts in the local escrow contract remain public.</li>
                <li>Privacy is stated per surface; public exits and public escrow sessions are public. OHTTP does not cover page loads, API routes, wallet submission or admin.</li>
                <li>Issuer-level token freezes and pauses are respected and disclosed.</li>
                <li>/app browser note storage is unencrypted with no backup/recovery; the SDK encrypted vault module exists locally but is not wired into /app. Losing browser storage or a vault passphrase loses note access.</li>
                <li>No company, legal entity, foundation, token sale, audit, bounty or compliance programme exists yet. &quot;Calyx&quot; is the open-source repo, testnet contracts and whoever runs hosted pieces.</li>
              </ul>
              <div className="dc-prose">
                <p>
                  <strong>Prior work / not new:</strong> notes, nullifiers and Merkle trees follow Zerocash and the Zcash line; Tornado, Railgun and Cloak use similar shielded-pool patterns; Oblivious HTTP is RFC 9458; Nym is a separate mixnet; stealth addresses use ERC-5564/ERC-6538; vouchers use EIP-712; the ZKBoo demo uses MPC-in-the-head and Fiat-Shamir. Calyx&apos;s intended addition is the work-settlement surface (sessions, vouchers, typed Passes, Work Proofs, scoped disclosure) and the combination with OHTTP transport, not the underlying primitives.
                </p>
                <p>
                  <strong>Not decided:</strong> mainnet timing/chain, proof-system end state if transparent proving cannot fit the gas/size budget, future governance/ownership/multisig, whether Groth16 is ever acceptable as a fallback, and what compliance or screening (if any) belongs at the application edge.
                </p>
              </div>
              <div className="dc-callout mint">
                <span className="dc-callout-mark">
                  <ShieldCheck size={12} />
                </span>
                <span>
                  For live addresses, session lifecycle and deployment status, read the <Link href="/docs" className="dc-link">documentation</Link>. For machine-readable context, see <a href="https://usecalyx.xyz/llms.txt" target="_blank" rel="noreferrer" className="dc-link">llms.txt</a>. Source markdown is in <a href={WHITEPAPER_MD_URL} target="_blank" rel="noreferrer" className="dc-link">docs/privacy/WHITEPAPER.md</a>.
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
