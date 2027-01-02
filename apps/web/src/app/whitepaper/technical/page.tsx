import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { CodeBlock } from '@/components/DocsCopy';
import './technical.css';

export const metadata: Metadata = {
  title: 'Whitepaper · Technical reference',
  description:
    'Calyx whitepaper: private work settlement, Calyx Passes, Work Proofs, Shield architecture, formal invariants, evidence, threat model and honest privacy limits.',
  alternates: { canonical: '/whitepaper/technical' },
  openGraph: {
    type: 'article',
    url: '/whitepaper/technical',
    siteName: 'Calyx',
    title: 'Calyx whitepaper — private work settlement',
    description: 'Escrow, privacy guarantees and testnet evidence for Calyx.',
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
    description: 'Escrow, privacy guarantees and testnet evidence for Calyx.',
    images: ['/og-image.png'],
  },
};

const THREAT_MODEL_URL = 'https://github.com/Mofifoluwa-ade/Calyx/blob/main/docs/privacy/THREAT_MODEL.md';
const WHITEPAPER_MD_URL = 'https://github.com/Mofifoluwa-ade/Calyx/blob/main/docs/privacy/WHITEPAPER.md';

const toc = [
  { id: 'why', num: '01', label: 'Why private work' },
  { id: 'surfaces', num: '02', label: 'Escrow & Passes' },
  { id: 'privacy', num: '03', label: 'Privacy model' },
  { id: 'built', num: '04', label: 'Deployment status' },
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
  ['Gift Pass', 'A gift with no work required', 'GIFT · no work required', 'Records kind only; no work link'],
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
  [
    'Settled Work',
    'A named session or work commitment settled for an amount within a range',
    'Worker, client or auditor',
  ],
  [
    'Verified Delivery',
    'A deliverable hash matches an accepted commitment and the release condition was met',
    'Client, platform or dispute resolver',
  ],
  [
    'Work Record / Reputation',
    'A key accumulated N settled sessions or a bounded earnings band over a period',
    'Prospective client, DAO, reputation consumer',
  ],
  [
    'Escrow Reserve',
    'A requester can cover a budget for a named token without revealing the whole balance',
    'Worker before accepting',
  ],
  [
    'Milestone / Settlement Receipt',
    'A specific milestone was paid, with memo hash and timestamp bound',
    'Counterparty or accountant',
  ],
  [
    'Batch Work Settlement',
    'Many sessions settled with per-session totals or only an aggregate',
    'Payroll operator or auditor',
  ],
];

const builtRows = [
  [
    'CalyxEscrow public sessions + vouchers',
    'Live on 5 testnets',
    'EIP-712 cumulative vouchers, expiry + 3-day grace refund, fee snapshot, pull-payment fallback, memo flag.',
  ],
  [
    'Shield escrow *BySig worker actions',
    'Live on 4 Shield testnets',
    'claimSessionBySig, settleSessionBySig, releaseClaimBySig, withdrawClaimableBySig; relayer pays gas.',
  ],
  [
    'Requester voucher URL-fragment handoff',
    'Built in /app',
    'Off-chain EIP-712 signature; not sent to Calyx servers; settlement still public on-chain.',
  ],
  [
    'OHTTP relay/gateway/relayer service',
    'Built, not hosted',
    'Code and Anvil E2E exist; no public endpoint or separate operators yet.',
  ],
  [
    'OHTTP reads and worker actions in /app',
    'Built, conditional',
    'Used only when relay + gateway env are configured; fail closed. Page loads, APIs, wallet submission and admin are outside OHTTP.',
  ],
  [
    'CalyxShieldedPool (v2)',
    'Deployed testnet slice',
    'Deposit/tree/root window/nullifier map/ragequit/envelope checks. No verifier, no ASP root, no Spend. Deposit-to-commitment binding missing.',
  ],
  [
    'CalyxPasses (v2)',
    'Deployed testnet slice',
    'Create/accept/ragequit. Pass kinds are metadata; acceptance disabled in /app; no redemption function exists (needs a new contract version + verifier).',
  ],
  [
    'CalyxShieldedPoolV3',
    'Deprecated chain-gated local prototype',
    '15 forge tests with MockContextVerifier only; constructor is deprecated and restricted to chain 31337. Outer-leaf amount binding, 12 inputs, locked deposits, delayed lock refunds, ASP root expiry, deposit-only pause, timelocked verifier/ASP-manager changes, proof-based mature exits. No real Spend verifier.',
  ],
  [
    'CalyxPassesV3',
    'Deprecated chain-gated local prototype',
    '8 forge tests with MockContextVerifier only; chain-31337-gated. Locked-deposit create/accept/redeem/reclaim; work kinds still metadata only; not linked to /app.',
  ],
  [
    'CalyxPrivateEscrow / private sessions',
    'Deprecated chain-gated local prototype',
    '12 forge tests with MockContextVerifier only; chain-31337-gated. Invite/Market session state over one locked v3 deposit, proof-bound settlement, delayed cancel/reclaim; session metadata/amounts still public on-chain; no UI or encrypted detail delivery.',
  ],
  [
    'CalyxShieldedPoolV4 / PassesV4',
    'Local Anvil only',
    'Chain-31337 Groth16 development custody: 2–10 reviewer threshold quorum over (aspRoot, poolRoot, approvedCount), one-day approvals with fresh-vote renewal, minimum deposit, verify-before-mutate, separate Gift and Work Payment registries, released-payout protection and sparse mature exits. Disposable setup; not deployable.',
  ],
  [
    'Encrypted note vault',
    'Wallet integration',
    'Migrated v2 Pass records are encrypted locally. Export and restore encrypted backups per wallet and network.',
  ],
  [
    'Versioned proof envelopes',
    'Implemented + tested',
    'Cross-language vectors; expiry is capped at one hour. Deployed v2 context hash is not bound inside the verified proof statement; local v3 passes contextHash via IShieldContextVerifier with a mock verifier, and local v4 binds the context-hash limbs inside the Groth16 circuit.',
  ],
  [
    'Transparent ZKBoo spike',
    'Demo spike only',
    'Tiny demo circuit, measured; not a Spend proof and not registered.',
  ],
  [
    'Dev Groth16 Spend(24) circuit',
    'Dev baseline only',
    'Testnet-only single-party setup; not registered on any pool.',
  ],
  ['Work Proofs / scoped disclosure', 'Partial, local only', 'Separate circuits cover a minimum for one settled payout or the sum of two under a common key. Signed receipts disclose a specific position.'],
  [
    'ASP tree, screening, timelock rollout',
    'Not implemented live',
    'Deployed v2 powers are immediate and append-only. Local v3 adds timelocks, root TTL and mature exits; local v4 adds a threshold reviewer quorum over a published root/count snapshot and mature exits, but both are undeployed and no production screening policy or membership service exists.',
  ],
  ['Mainnet', 'Disabled', 'Testnet-only; tokens have no value.'],
];

const evidenceRows = [
  [
    'Escrow lifecycle, vouchers, Shield *BySig actions, pool and Pass suites',
    'forge test: 146 passed, 0 failed, 1 opt-in native proof test skipped by default',
    'Tested locally',
  ],
  [
    'Local-only CalyxShieldedPoolV3',
    'forge test --match-contract ShieldedPoolV3Test: 15 passed',
    'MockContextVerifier only; undeployed',
  ],
  [
    'Local-only CalyxPassesV3',
    'forge test --match-contract CalyxPassesV3Test: 8 passed',
    'MockContextVerifier only; undeployed',
  ],
  [
    'Local-only CalyxPrivateEscrow',
    'forge test --match-contract CalyxPrivateEscrowTest: 12 passed',
    'MockContextVerifier only; undeployed',
  ],
  [
    'Transparent ZKBoo demo verifier',
    'forge test --match-path test/TransparentHashVerifier.t.sol: 6 passed; SDK ZKBoo tests. 137 reps, 113,984 bytes, 3,198,866 logged verify gas (7,934,996 total test gas), ~449 ms JS prove',
    'Demo circuit only',
  ],
  [
    'Proof-envelope context vector',
    'forge test --match-path test/ProofEnvelope.t.sol: 1 passed; same vector in SDK',
    'Tested; deployed v2 binding gap; local v3 seam mock-only',
  ],
  [
    'OHTTP relay/gateway/relayer end-to-end',
    'Anvil E2E through OHTTP, including replay/foreign-escrow rejection; relay tests 12 passed (key rotation, log-filter validation, response caps)',
    'Tested locally',
  ],
  [
    'Shield SDK and wallet storage',
    '63 SDK tests, 17 web library/storage/config tests and 14 relay tests passed',
    'Tested locally; bounds, padding, finality/floor wallet checks, v2 Pass records and relay quotas/caps',
  ],
  [
    'Local v4 Groth16 custody',
    'Anvil custody scenario with real proofs after audit fixes, fresh Chrome worker rerun, reviewer quorum/expiry-renewal checks and wallet approved-count floor; disposable development setup',
    'Local prototype only; no public profile or deployment',
  ],
  [
    'Audit follow-up (31 Dec source review)',
    'Local reviewer quorum and vote expiry, verification before state changes, legacy vault recovery, worker key digests, OHTTP limits and relay quotas',
    'Open: arbitrary ciphertext correctness, legacy key isolation, ceremony independence, hosted OHTTP and external audit',
  ],
  ['Browser /app build', 'tsc --noEmit and next build passed locally', 'No hosted browser E2E'],
  [
    'Live testnet pool/Pass deploy',
    'Deployed v2 only: bytecode verified on 4 chains; Giwa smoke createPass Gift #0 tx 0x9b023f…60a02 in block 45202610; passCount/nextLeafIndex read 1',
    'Live testnet smoke; chain-gated v3/PassesV3/PrivateEscrow and v4 prototypes not deployed',
  ],
  ['Hosted OHTTP E2E on testnet', 'No hosted relay/gateway endpoint', 'Not done'],
  [
    'WHIR v4 research',
    'Profile 4 sparse R1CS layout, dense descriptors and merged template tags reduced Solidity verification to about 17.25–17.40M gas over 3 transactions. Solidity verified seven WHIR proofs on Anvil for payment, withdrawal, Gift and Work Payment flows; optimized Poseidon and paired output insertion brought payment settlement to 3.27M gas, for about 20.6M total.',
    'Research only; still too expensive for public use, incompatible with v2/v3, and WHIR soundness regime/aggregation remain open. Local Groth16 custody is the selected practical path. No public verifier registration. Funding and acceptance paused.',
  ],
  [
    'Private sessions, Work Proofs, ASP membership tree/screening, v3 deployment, migration',
    'Local v4 milestone escrow, threshold Work Proof and eligible v2 refund followed by redeposit. Legacy v3 tests use mocks.',
    'Local only',
  ],
  ['External audit', 'None', 'Not done'],
];

const trustRows = [
  [
    'Owner registers a malicious verifier',
    'Once a verifier is live, forged spends could drain the pool; backing/nullifier claims break',
    'Open gap on deployed v2: setVerifier is immediate; no timelock or immutable verifier. Local v3 adds configDelay and owner-epoch invalidation but is undeployed and has no real verifier. Do not hold value.',
  ],
  [
    'Owner/ASP approves a label or changes ASP root',
    'Can exclude notes or let them spend; on deployed v2 approving a label removes that deposit ragequit option',
    'Deployed v2: immediate powers, public events, append-only approvedAspRoots. Local v3 adds root TTL, deposit-only pause and proof-based mature exits but is undeployed.',
  ],
  [
    'Relay and gateway same operator or collude',
    'None directly',
    'Can link client IP to request content; split trust is lost. Not hosted yet.',
  ],
  [
    'Relay unavailable or refuses',
    'No direct loss; configured app fails closed',
    'IP/size/timing visible to relay; user can self-run or use direct path',
  ],
  [
    'Gateway key not pinned',
    'None directly',
    'The app refuses a remote relay without a pinned key, because the relay could substitute its own',
  ],
  [
    'Relayer key compromised',
    'Can submit valid signed actions early or censor; cannot alter/replay',
    'Keep key off Vercel; dedicated test-gas key',
  ],
  [
    'RPC returns false reads or censors',
    'Client can be shown wrong state; signed txs still execute',
    'OHTTP hides IP but does not authenticate RPC answers',
  ],
  [
    'Web host compromised / malicious bundle',
    'Malicious JS can read in-memory keys and unlocked Pass notes',
    'Open-source repo does not prevent a compromised deployment; encryption protects records at rest',
  ],
  [
    'Device or browser compromised',
    'Note secrets, wallet sessions, pending vouchers and an unlocked vault can be stolen',
    'Older records stay in plaintext until migration; no passkey lock',
  ],
  [
    'User clears browser storage or loses device',
    'Note preimages lost; accepted Passes in deployed v2 cannot be redeemed or cancelled',
    'No recovery service; store an encrypted backup separately from its passphrase. Local chain-31337-gated v3 Pass redemption/reclaim is undeployed and mock-tested only',
  ],
  [
    'Maintainers disappear',
    'Deployed testnet contracts keep running; hosted app/relay/gateway stop; owner actions may stop',
    'Open-source code can be self-run; no company, entity or recovery guarantee',
  ],
];

const roadmap = [
  [
    'Phase 0/1',
    'Foundations and Shield transport',
    'built, deployed',
    'Notes, keys, stealth addresses, dev Spend circuit, OHTTP relay/gateway/relayer code, Shield escrow on Tempo, Robinhood, Giwa and Elysium. Hosted relay/gateway operators pending.',
  ],
  [
    'Phase 2',
    'Proof and pool core',
    'in progress',
    'V2 is deployed without a Spend verifier. Local v3 tests use a mock verifier. The v4 Groth16 integration requires independent setup, review, screening operations, recovery testing and separate deployments on all four Shield networks.',
  ],
  [
    'Phase 3',
    'Private escrow and full Passes',
    'partly started locally',
    'Local v4 links acknowledged work notes to signed milestone schedules. Agreements and deliverables can be encrypted; budgets, schedule links and deadlines are public. Both parties can appoint a trusted arbitrator before submission. Eligible v2 refunds can be redeposited locally. Accepted v2 Passes cannot migrate. Public redemption and sponsored spending remain disabled.',
  ],
  [
    'Phase 4',
    'Calyx Work Proofs',
    'planned',
    'Settled Work, Verified Delivery, Work Record, Escrow Reserve, Milestone Receipt and Batch Settlement proofs with snapshot semantics and scoped disclosure.',
  ],
  [
    'Phase 5',
    'Hardening and migration',
    'planned',
    'External audits and fuzzing, two-operator OHTTP hosting, timelocked/immutable verifier controls, reviewed v4 Groth16 public-profile ceremony/rollout (WHIR remains research), note migration and public reports.',
  ],
];

function Ledger({ rows, labels }: { rows: string[][]; labels: string[] }) {
  return (
    <div className="wp-ledger">
      {rows.map(([name, ...values]) => (
        <details key={name}>
          <summary>{name}</summary>
          {values.map((value, i) => (
            <p key={labels[i]}>
              <small>{labels[i]}</small>
              {value}
            </p>
          ))}
        </details>
      ))}
    </div>
  );
}

function Diagram({ network = false }: { network?: boolean }) {
  return (
    <figure className={`wp-plate ${network ? '' : 'wp-shield'}`}>
      <div>
        <small>{network ? 'Oblivious HTTP · Design' : 'Pool structure · Depth 24'}</small>
        <h3>
          {network ? (
            <>
              Two operators.
              <br />
              <em>Two views.</em>
            </>
          ) : (
            <>
              Many notes.
              <br />
              <em>One root.</em>
            </>
          )}
        </h3>
      </div>
      <svg viewBox="0 0 300 230" aria-hidden="true">
        {network ? (
          <g stroke="#b7efc8" fill="none">
            {Array.from({ length: 14 }, (_, i) => (
              <g key={i}>
                <circle cx="105" cy="115" r={20 + i * 5} />
                <circle cx="195" cy="115" r={20 + i * 5} stroke="#f9dda1" />
              </g>
            ))}
          </g>
        ) : (
          <g stroke="#14543d" strokeWidth="2" fill="#fff9e6">
            {[1, 2, 4, 8].map((count) => (
              <g key={count} transform={`translate(0 ${36 + Math.log2(count) * 53})`}>
                {Array.from({ length: count }, (_, i) => (
                  <g key={i} transform={`translate(${14 + ((i + 0.5) * 272) / count} 0)`}>
                    {count < 8 && <path fill="none" d={`M0 0V26 M${-68 / count} 53V26H${68 / count}V53`} />}
                    <circle r={count === 1 ? 16 : 10} fill={i === 0 ? '#14543d' : '#fff9e6'} />
                  </g>
                ))}
              </g>
            ))}
          </g>
        )}
      </svg>
    </figure>
  );
}

export default function WhitepaperPage() {
  return (
    <main className="wp-tech">
      <div className="wp-intro" id="top">
        <small>
          <Link href="/whitepaper">← Whitepaper</Link> &nbsp; / &nbsp; v0.11 &nbsp; / &nbsp; 31 Dec 2026
        </small>
        <h1>
          Technical <em>reference.</em>
        </h1>
        <p>
          What does a signature authorize? What can a stranger learn from a withdrawal? Follow a payment
          through the contracts, the wallet and the network.
        </p>
      </div>
      <div className="wp-cover wp-bridge" aria-hidden="true" />
      <div className="wp-index" id="contents">
        <small>Contents &nbsp; / &nbsp; Testnet only · Unaudited</small>
        <nav aria-label="Technical chapters">
          {toc.map(({ id, num, label }) => (
            <a href={`#${id}`} key={id}>
              <small>{num}</small>
              {label}
            </a>
          ))}
        </nav>
      </div>
      <article>
        <section className="dc-section" id="why">
          <p className="dc-eyebrow">01 / Why private work</p>
          <h2>
            A job leaves <em>a trail.</em>
          </h2>
          <p className="dc-lead">
            A worker can reveal a client long before getting paid. A budget check, a task description or even
            a request for the next job can connect them. Each step needs its own privacy check.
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
              <h3>Between payments</h3>
              <p>
                The work itself is open, claimed, in progress, settled, refunded or disputed — and an
                agent&apos;s network traffic can reveal its operator even when the chain does not.
              </p>
            </article>
          </div>
          <div className="dc-prose" style={{ marginTop: 18 }}>
            <p>
              Public escrow works today. Keeping the payment, the work record and the operator’s identity
              private at the same time is still a research goal.
            </p>
          </div>
        </section>

        <section className="dc-section" id="surfaces">
          <p className="dc-eyebrow">02 / Escrow and Passes</p>
          <h2>
            What a signature <em>allows.</em>
          </h2>

          <h3>Public escrow</h3>
          <div className="dc-prose">
            <p>
              A session reserves a maximum budget in an allowlisted testnet stablecoin. Progress is authorised
              off-chain with cumulative EIP-712 vouchers; settlement on-chain pays only the earned delta (net
              of the protocol fee) and returns any unused budget. The session, parties, amounts, task hash and
              settlements are public on-chain.
            </p>
            <details>
              <summary>Which actions can a relayer submit?</summary>
              <p>
                A worker can sign <code>claimSessionBySig</code>, <code>settleSessionBySig</code>,{' '}
                <code>releaseClaimBySig</code> or <code>withdrawClaimableBySig</code>. The relayer pays gas
                and cannot change the action, recipient, amount, nonce or deadline.
              </p>
              <p>
                Relayed settlements credit the worker’s withdrawal balance. The browser passes the requester’s
                signed voucher in a URL fragment that stays off the server. Settlement remains public.
              </p>
            </details>
          </div>

          <h3>Calyx Passes on testnet</h3>
          <div className="dc-prose">
            <p>
              A Pass pairs a pool deposit with a public label. The label describes the intent. On v2 the
              contract cannot enforce a link to a specific job or milestone.
            </p>
          </div>
          <p>
            <strong>Do not accept a v2 Pass.</strong> Acceptance removes the creator’s refund option and the
            contract has no redemption function. The app blocks funding and acceptance. Direct contract calls
            are still possible.
          </p>
          <details>
            <summary>Compare the four Pass labels</summary>
            <Ledger rows={passes} labels={['Meaning', 'Visible label', 'Contract enforcement']} />
          </details>
          <details>
            <summary>Refunds, expiry and the v3 prototype</summary>
            <p>
              Planned action names are <strong>Send Pass</strong>, <strong>Open Pass</strong>,{' '}
              <strong>Accept Pass</strong> and <strong>Redeem Gift Pass</strong>. The wallet shows Pass
              history and eligible creator refunds. New funding and acceptance are disabled. A handoff link is
              transport only. <code>createPass</code> pulls the token and calls <code>pool.deposit</code>;{' '}
              <code>acceptPass</code> verifies the recipient salt when bound; <code>ragequitPass</code> is
              creator-only while the Pass is Open, after the pool ragequit delay and while the label is
              unapproved, and forwards the exact amount returned by the pool. There is no admin withdrawal.
            </p>
            <p>
              <strong>Acceptance is paused in /app</strong> because no Spend verifier is registered and{' '}
              <code>CalyxPasses</code> has no redemption function at all: an accepted Pass cannot be redeemed
              by the current contract and the creator loses ragequit. Unlocking an accepted Pass would need
              both a Spend verifier and a new <code>CalyxPasses</code> version/redemption flow. Anyone can
              still call <code>acceptPass</code> directly on-chain; do not accept a Pass. Expiry only blocks
              acceptance after the timestamp; it does not refund an Open Pass.
            </p>
            <p>
              A deprecated chain-31337-prototype successor, <code>CalyxPassesV3</code> (8 forge tests), wraps v3 locked deposits and
              adds <code>redeemPass</code> for Accepted Passes plus <code>reclaimExpiredPass</code> after
              expiry, using delayed lock-only refunds so v3 ASP approval cannot block refunds. It is{' '}
              <strong>not deployed</strong>, tested only with <code>MockContextVerifier</code>, has no real
              Spend verifier, and still treats work kinds as metadata not linked to <code>CalyxEscrow</code>.
              /app targets deployed v2 and keeps acceptance paused.
            </p>
          </details>

          <h3>Private sessions · Local prototype</h3>
          <div className="dc-prose">
            <p>
              The target is a session funded from shielded notes and paid out as shielded notes: invite
              sessions would encrypt details to the worker; market sessions show only a budget band and task
              hash. In-pool settlement would keep value note-to-note with no public transfer.
            </p>
            <details>
              <summary>What the escrow prototype tests</summary>
              <p>
                The 12 local <code>CalyxPrivateEscrow</code> tests use <code>MockContextVerifier</code>. Each
                session locks one v3 deposit. Workers can claim an invitation using a salted hash or find a
                public budget band on the market.
              </p>
              <p>
                Settlement checks the purpose, lock, identifier, leaf, worker, budget and outputs.
                Cancellation and expiry allow delayed recovery. Participants, amounts, timing and the metadata
                hash remain public. There is no browser interface or encrypted delivery yet.
              </p>
            </details>
          </div>

          <h3>Work Proofs</h3>
          <details>
            <summary>Six facts a worker or client could prove</summary>
            <Ledger rows={workProofs} labels={['Claim', 'Audience']} />
          </details>
          <div className="dc-prose">
            <p>
              <strong>Work Proofs are snapshots, not holds.</strong> A proof can show that a settlement
              happened or a note existed at the time of proof; it does not lock funds, stop a later spend, or
              prove funds are still unspent unless it checks the live nullifier set. A settlement receipt
              records a past payout. A worker can choose a minimum for one settlement or for two
              distinct settlements under the same spending key. Neither statement reveals the selected
              indices directly. Qualifying pairs can overlap. Small sets and repeated questions can
              identify payments, and a reader can forward the proof.
            </p>
          </div>
        </section>

        <section className="dc-section" id="privacy">
          <p className="dc-eyebrow">03 / Privacy model</p>
          <h2>
            Who can see <em>what?</em>
          </h2>

          <p>
            On Tempo, Robinhood, Giwa and Elysium, a worker can use a fresh address and let a relayer pay for
            gas. The budget and settlement still appear on-chain. Anyone watching a withdrawal can see the
            token, amount and destination.
          </p>
          <details>
            <summary>Compare public escrow, Shield and the proposed pool</summary>
            <Ledger
              labels={['Public escrow', 'Shield worker today', 'Proposed private session']}
              rows={[
                [
                  'Requester address',
                  'Public.',
                  'The address remains visible even if the requester chooses a fresh one.',
                  'Fund the session from a private note.',
                ],
                [
                  'Worker wallet',
                  'Public.',
                  'A fresh address per session. A relayer can pay gas.',
                  'Pay the worker in private notes.',
                ],
                [
                  'Budget and payout',
                  'Public.',
                  'Both the settlement and token transfer remain visible.',
                  'Settle inside the pool. Deposits and withdrawals remain public.',
                ],
                [
                  'Network metadata',
                  'A direct RPC provider sees the client IP.',
                  'Oblivious HTTP when configured. Independent hosting is pending.',
                  'Use the same relay and gateway separation.',
                ],
                [
                  'Withdrawal destination',
                  'Public.',
                  'The worker can choose a fresh or stealth address. The transfer is public.',
                  'The public exit reveals the recipient and amount.',
                ],
                [
                  'Work details',
                  'The brief stays local. The task hash is public.',
                  'The same public task hash.',
                  'Encrypt invitations and session details.',
                ],
              ]}
            />
          </details>

          <h3>Keys and notes</h3>
          <div className="dc-prose">
            <p>
              The browser asks the wallet to sign the same message twice and checks that both signatures
              derive the same spending key. Keys stay in memory for that tab. The note-viewing key can decrypt
              incoming notes without granting spend authority. The app does not yet offer viewing-key export.
            </p>
            <details>
              <summary>Note formats and wallet recovery</summary>
              <p>
                The original development circuit used Poseidon on BN254. The deployed v2 pool accepts only
                version 2, with commitments of the form{' '}
                <code>
                  keccak256(abi.encode(&quot;CalyxNote@2&quot;, token, amount, ownerKey, blinding, kind, 2))
                </code>
                .
              </p>
              <p>
                Local v3 adds a lock and lock ID. Its 12 spend inputs refer to outer leaves that bind the
                amount:{' '}
                <code>keccak256(abi.encode(&quot;CalyxLeaf@3&quot;, token, amount, innerCommitment))</code>.
                V4 uses a separate Poseidon tree. Cross-version spending is unavailable.
              </p>
              <p>
                Unlock each network with the original wallet to encrypt old Pass records with AES-GCM.
                Portable backups use scrypt and ChaCha20-Poly1305. Restore requires your Shield keys and
                backup passphrase.
              </p>
            </details>
          </div>

          <details>
            <summary>How Shield and Nym route requests</summary>
            <ul className="dc-list">
              <li>
                Oblivious HTTP (RFC 9458) relay and gateway intended for separate operators. Relay sees IP and
                ciphertext; gateway sees content and relay IP.
              </li>
              <li>
                Allowlisted JSON-RPC reads (<code>/rpc/&lt;chainId&gt;</code>), worker action submission and
                the relayer live behind the gateway.
              </li>
              <li>
                The agent worker guard allows only the relay host and fails closed. /app reads fail closed
                when OHTTP is configured and key loading/transport fails.
              </li>
              <li>
                Remote relays require a pinned gateway key configuration. Only loopback development allows
                unpinned discovery.
              </li>
              <li>
                Requests and responses use power-of-two size-bucket padding, but there is no batching:
                relay still sees timing and bucket sizes. Response and key-config bodies are capped, fetched
                key configs expire and gateway rotation accepts multiple key ids. Hosted relay/gateway
                deployment is pending; without it /app uses direct RPC.
              </li>
            </ul>
            <div className="dc-prose">
              <p>
                BNB Smart Chain Testnet keeps Nym Private Agent Mode for agent network metadata. Nym hides
                IP/RPC destinations, not on-chain addresses, amounts or settlements. Shield never requires
                Nym.
              </p>
            </div>
          </details>
          <details>
            <summary>Proof systems and migration blockers</summary>
            <ul className="dc-list">
              <li>
                <strong>Exists:</strong> versioned proof envelopes with fixed cross-language vectors, and a
                transparent ZKBoo demo spike (137 reps, 113,984-byte proof, ~449 ms JS prove, 3,198,866 logged
                verify gas / 7,934,996 total test gas) implementing the verifier seam for a tiny demo circuit.
                The ZKBoo verifier is not registered and is not a Spend proof.
              </li>
              <li>
                <strong>Exists only as a dev baseline:</strong> testnet-only Groth16 Spend(24) circuit with a
                single-party setup, not registered on the pool.
              </li>
              <li>
                <strong>Missing live:</strong> a registered Spend verifier for the v2/v3 relation (depth-24
                Keccak-v2 membership, nullifiers, value conservation, range, token/chain binding, ASP
                membership, fee/recipient binding). The local v4 Groth16 custody prototype uses a
                Poseidon-tree relation and a disposable development setup on chain 31337 (about 320k
                verification gas); its separate WHIR research profile verified seven proofs on Anvil at
                about 17.25–17.40M gas per proof (~20.6M complete payment). Neither can spend v2/v3 notes,
                both are unaudited, and no live verifier exists. A naive ZKBoo circuit is impractical; the
                512 KB OHTTP body cap is also a constraint.
              </li>
              <li>
                <strong>Missing on deployed v2:</strong> context binding inside the verified statement.{' '}
                <code>validateEnvelope</code> checks a self-consistent context hash, but{' '}
                <code>verifyProof</code> receives only circuit id/version, proof and public inputs — not
                context hash, reader, expiry or purpose. A valid proof can be re-wrapped with a new
                reader/expiry/purpose. Local v3 adds <code>IShieldContextVerifier</code> receiving{' '}
                <code>contextHash</code>, but only a mock verifier exists and the real statement must bind it.
              </li>
              <li>
                <strong>Missing on deployed v2:</strong> deposit-to-commitment binding.{' '}
                <code>deposit(amount, commitment, label)</code> checks tokens arrived, not that the commitment
                opens to <code>amount</code>. A sound Spend proof would still allow a small deposit with an
                inflated note commitment. Backing is not established by the deployed pool. Local v3 binds the
                amount into an outer leaf but is undeployed, unaudited and still needs a real verifier.
              </li>
              <li>
                <strong>Missing live:</strong> any registered verifier or approved ASP root on the four
                deployed pools, or any deployment of the chain-gated local v3 or v4 prototypes. Spend, Pass
                redemption and private escrow settlement are not live.
              </li>
            </ul>
            <div className="dc-prose">
              <p>
                Calyx selected direct Groth16 over BN254 for v4. A local test ledger measured about 320,000 gas
                for verification and 3.60–3.72M for a complete payment using disposable keys. The target is roughly
                100 bits of classical security, with no quantum-resistance claim. Public use requires an
                independently verified, circuit-specific multi-party setup. No independent phase 2
                contributions have been made. WHIR remains a separate research path.
              </p>
              <p>
                Local v4 custody requires explicit reviewer approval for ordinary spends: a fixed set of
                2–10 reviewers with a threshold quorum over (aspRoot, approvedPoolRoot, approvedCount).
                Approvals expire after one day and can be renewed with fresh votes. The pool verifies the
                proof before mutating wrapper, nullifier, delivery or payout state, enforces a minimum deposit
                and canonical public inputs. The wallet checks the screening bitmap and requires at least
                two approved leaves. They may belong to one person. Local v4 uses a separate recovery secret
                for each deployment. Before release, the worker signs a receipt and proves control of the
                locked note. This exposes its nullifier and links the receipt to settlement.
                Released Work Payments stay reserved for the worker
                after expiry. Unredeemed Gifts and unreleased work can refund at expiry. A delayed public
                exit for unlocked notes and released payouts can reveal the leaf index. V4 cannot redeem
                legacy notes.
              </p>
            </div>
          </details>
          <details>
            <summary>Sharing a proof with a third party</summary>
            <div className="dc-prose">
              <p>
                Viewing keys are for the owner. For third parties, Calyx prefers scoped proofs over a master
                viewing key: prove one fact, bind reader/expiry/chain/pool/purpose into the context, forward
                only by explicit choice, and plan a designated-verifier mode. Context binding is not
                enforced inside the deployed v2 statement yet; the local v4 Groth16 circuit binds the two
                context-hash limbs, but no reviewed public profile exists. The local Work Proof
                binds a reader challenge and expiry. It can still be forwarded.
              </p>
            </div>
          </details>
          <details>
            <summary>Issuer controls and screening</summary>
            <div className="dc-prose">
              <p>
                Token issuers can freeze, pause or blocklist tokens. The app, relay and pool have no automated
                sanctions screening. A caller supplies the deposit label, and v2 does not verify membership in
                a screening tree.
              </p>
              <p>
                On deployed v2 the owner or Association Set Provider (ASP) can approve labels and append
                roots immediately. There is no timelock, pause or admin withdrawal. Label approval removes
                the depositor’s delayed refund option. Anyone can bypass the app and call the contract.
                Local v4 replaces the single approver with a fixed reviewer set and threshold quorum over a
                published snapshot, but it is undeployed and has no production screening policy.
              </p>
            </div>
          </details>
        </section>

        <section className="dc-section" id="built">
          <p className="dc-eyebrow">04 / Deployment status</p>
          <h2>
            What runs <em>today?</em>
          </h2>
          <p>
            Public escrow runs on five testnets. Four support signed Shield worker actions. BNB Smart Chain
            Testnet uses Nym for worker traffic. None of the deployed pools can verify a private spend.
          </p>
          <details>
            <summary>Check deployment status by component</summary>
            <Ledger rows={builtRows} labels={['Status', 'Implementation']} />
          </details>
        </section>

        <section className="dc-section" id="formal">
          <p className="dc-eyebrow">05 / Formal model · Deployed v2</p>
          <h2>
            What the contract <em>enforces.</em>
          </h2>
          <p>
            The pool combines note commitments into a tree. The root summarizes all its leaves. Each new
            deposit changes that root, so the contract remembers the last 64 roots to give a proof time to
            arrive.
          </p>
          <Diagram />
          <p>
            <strong>Backing remains unresolved in v2.</strong> The pool checks how many tokens arrived, but
            cannot check that the hidden note represents the same amount. Registering a verifier alone would
            leave this gap open.
          </p>
          <details>
            <summary>Read the seven properties and settlement rules</summary>
            <p>
              Each note commits to the token, amount, owner key, blinding and kind. The pool tracks deposits,
              approvals, verifiers and spent nullifiers. For a Pass, the depositor is the{' '}
              <code>CalyxPasses</code> contract.
            </p>
            <ul className="dc-list">
              <li>
                <strong>P1 — Nullifier single-use (contract-enforced).</strong> <code>spend</code> checks{' '}
                <code>!nullifierSpent[n]</code>, then sets it true before outputs/transfers, under{' '}
                <code>nonReentrant</code>. A second spend of the same <code>n</code> reverts. Caveat: a sound
                verifier is still required to bind <code>n</code> to a real note; it does not exist yet.
              </li>
              <li>
                <strong>P2 — Ragequit exact return.</strong> Direct <code>ragequit</code> returns exactly the
                recorded deposit to the recorded depositor, once, after delay, only while the label is
                unapproved; <code>ragequitPass</code> is creator-only while Open and forwards the exact amount
                received. Approving the label disables ragequit; fee-on-transfer outbound tokens can deliver
                less.
              </li>
              <li>
                <strong>P3 — Accepted Pass cannot be cancelled or redeemed.</strong> <code>acceptPass</code>{' '}
                requires Open and sets Accepted; only <code>ragequitPass</code> calls pool ragequit and
                requires Open. <code>CalyxPasses</code> has no redemption function, so acceptance permanently
                locks the deposit in the current contract. /app disables acceptance, but direct calls remain
                possible.
              </li>
              <li>
                <strong>P4 — Root window.</strong> <code>isKnownRoot</code> is true while a root is among the
                last 64 recorded roots (with duplicate counts); <code>spend</code> requires a known root. An
                old root stays valid for the window.
              </li>
              <li>
                <strong>P5 — Backing is NOT established.</strong> The target invariant is{' '}
                <code>token.balanceOf(pool) ≥ Σ unspent note values</code>.{' '}
                <code>deposit(amount, commitment, label)</code> never checks that the caller-supplied
                commitment opens to <code>amount</code>. A small deposit can insert an inflated commitment; a
                perfect Spend verifier would then allow withdrawing more than was deposited. A new pool
                version must bind deposit amount to commitment before registering a verifier.
              </li>
              <li>
                <strong>P6 — Envelope validation is metadata consistency.</strong>{' '}
                <code>validateEnvelope</code> checks version, chain, pool, required fields, expiry and
                recomputes the context hash. The deployed v2 verifier does not see the context hash or
                reader/expiry/purpose, so the proof is not bound to them; re-wrapping with a different context
                is possible. Local v3's <code>IShieldContextVerifier</code> passes <code>contextHash</code>,
                but only a mock verifier exists and the real statement must bind it.
              </li>
              <li>
                <strong>P7 — Local v3 changes (not deployed).</strong> <code>CalyxShieldedPoolV3</code> binds
                deposit amount into an outer leaf, uses 12 public inputs, adds lock-bound deposits with
                lock-only delayed refunds, a separate mature tree for proof-based exits bypassing label/ASP
                approval, ASP root expiry, deposit-only pause and timelocked verifier/ASP-manager changes. It
                is a deprecated chain-31337-gated prototype, undeployed, unaudited and tested only
                with <code>MockContextVerifier</code>; the full Spend relation/verifier does not exist,
                and local <code>CalyxPassesV3</code>/<code>CalyxPrivateEscrow</code> settlement/session
                metadata remain public.
              </li>
              <li>
                <strong>Escrow settlement.</strong> EIP-712 vouchers bind session, generation, worker,
                cumulative amount, final flag and memo; the escrow pays only the delta, applies the
                snapshotted fee, closes on final/full, refunds remainder, and only the assigned worker may
                submit a partial voucher. It does not verify work or read <code>VerifierRegistry</code>.
              </li>
            </ul>
          </details>
        </section>

        <section className="dc-section" id="observer">
          <p className="dc-eyebrow">06 / Observer limits</p>
          <h2>
            A distinctive <em>amount.</em>
          </h2>
          <p>
            Imagine a pool with deposits of 10, 20 and 80 units. If a withdrawal of 75 can draw from only one
            original deposit, just one deposit is large enough. The proof could be perfectly valid and still
            leave an observer with a clear answer.
          </p>
          <details>
            <summary>How observers narrow the possibilities</summary>
            <p>
              For a withdrawal of <code>x</code>, consider entries of the same asset present at the proof’s
              root with value at least <code>x</code>. This assumes notes can split but cannot merge or gain
              value. Calyx has no live Spend path or measured anonymity set.
            </p>
            <ul className="dc-list">
              <li>
                Public escrow sessions show requester, worker, token, budget, claimed/settled amounts, task
                hash, timing and memos.
              </li>
              <li>
                Pool deposits and Pass records show depositor/creator, amount, kind, commitment, leaf, label,
                recipient hash, accepter, expiry and ragequit.
              </li>
              <li>
                Timing, repeated amounts, reused addresses and off-chain context can link entries even when
                cryptography does not.
              </li>
              <li>
                Outside OHTTP: page loads, Next.js APIs, wallet RPC and Vercel logs see IP/URLs. Inside OHTTP:
                relay sees size/timing/IP; gateway sees content; upstream RPC sees gateway IP.
              </li>
            </ul>
            <div className="dc-prose">
              <p>
                <strong>Guidance:</strong> treat public sessions as public; use fresh addresses if linkage
                matters; do not exit the exact deposited amount soon after or to a reused address; prefer
                fresh withdrawal addresses; enable OHTTP only with a pinned key config and separate operators;
                do not share voucher/Pass URL fragments widely; export an encrypted Pass backup and keep its
                passphrase separately; treat any proof as a snapshot, not a hold. In-app recent-deposit
                warnings, split/delay exits, fresh-address prompts, an anonymity-set display and a privacy
                simulator are not built yet.
              </p>
            </div>
          </details>
        </section>

        <section className="dc-section" id="evidence">
          <p className="dc-eyebrow">07 / Evidence</p>
          <h2>
            What has been <em>checked.</em>
          </h2>
          <p>
            On Giwa, creating Gift Pass #0 confirmed that a deposit reached the deployed pool. Redemption is a
            separate question. So far, only local tests have exercised that step with a real proof.
          </p>
          <details>
            <summary>Test results and deployment evidence · 30 Dec 2026</summary>
            <Ledger rows={evidenceRows} labels={['Evidence', 'Status']} />
            <div className="dc-prose">
              <p>
                Reproduce contracts from <code>contracts/</code> with <code>forge test</code>. Tests needing
                Anvil or a local solc skip without them. Test counts are not security guarantees.
              </p>
            </div>
          </details>
        </section>

        <section className="dc-section" id="trust">
          <p className="dc-eyebrow">08 / Trust and failure</p>
          <h2>
            Who holds <em>the keys?</em>
          </h2>
          <p>
            The v2 owner can change the verifier immediately. A malicious verifier could approve an invalid
            spend. This is one reason funding stays closed.
          </p>
          <details>
            <summary>Review failure scenarios and safeguards</summary>
            <Ledger rows={trustRows} labels={['Effect on funds or state', 'Safeguard or remaining risk']} />
          </details>
          <div className="dc-prose">
            <p>
              If the Calyx team disappears, deployed contracts remain on-chain. Anyone can run the open-source
              code. Hosted services and actions that require the owner’s key could stop.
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
          <p className="dc-eyebrow">09 / Worked example</p>
          <h2>
            Where did the <em>500 go?</em>
          </h2>
          <p>
            Alice reserves 500 tUSD for a week of work. Bob submits her final voucher for 300. At a 1.5% fee,
            the public contract divides the budget like this:
          </p>
          <figure className="wp-receipt">
            <figcaption>
              <small>Illustrative settlement</small>
              <small>tUSD</small>
            </figcaption>
            <div aria-hidden="true" />
            <dl>
              <dt>Bob receives</dt>
              <dd>295.50</dd>
              <dt>Protocol fee</dt>
              <dd>4.50</dd>
              <dt>Alice gets back</dt>
              <dd>200.00</dd>
              <dt>Left in escrow</dt>
              <dd>0.00</dd>
            </dl>
          </figure>
          <p>
            Alice’s written brief stays in her browser. The task hash, memo, addresses, amounts and timestamps
            are public.
          </p>
          <details>
            <summary>Compare Shield, a Gift Pass and the private design</summary>
            <p>
              <strong>Shield worker session (live, hosted transport pending).</strong> Bob unlocks Shield by
              signing the same message twice, then uses a fresh session address. He signs{' '}
              <code>claimSessionBySig</code>; the relayer pays gas. Alice hands Bob a signed voucher in a URL
              fragment. Settlement is public on-chain: the session shows the budget, worker session address
              and settled amount. Bob withdraws by signature to an address he chooses. Without hosted
              two-operator OHTTP, direct RPC requests can reveal his IP address.
            </p>
            <p>
              <strong>Calyx Pass (deployed wrapper, funding and acceptance paused).</strong> Alice has a 25
              tUSD Gift Pass. The chain shows the kind, amount, creator, salted recipient hash, commitment,
              leaf index and expiry. Unlocking Shield migrates the old local note to encrypted storage. The
              wallet permits a creator refund after the one-hour delay while the Pass is open and the label is
              unapproved. No in-pool spend occurs.
            </p>
            <p>
              <strong>Intended private path (not live).</strong> A private session would open from a shielded
              note, settle inside the pool into worker, fee and change notes, and let the worker exit later to
              a fresh address. The local v3 contracts are deprecated chain-31337 prototypes using{' '}
              <code>MockContextVerifier</code> in tests. The separate local v4 prototype cannot spend v2 or
              v3 notes and uses a disposable Groth16 setup. Browser private sessions and live shielded
              settlement remain unavailable.
            </p>
          </details>
        </section>

        <section className="dc-section" id="architecture">
          <p className="dc-eyebrow">10 / Architecture</p>
          <h2>
            How a request <em>travels.</em>
          </h2>
          <p>
            Shield can encrypt a request for a gateway and send it through a relay. The relay sees the
            client’s IP address. The gateway reads the request and sees the relay’s address. If the operators
            share logs, they may be able to connect those two views.
          </p>
          <Diagram network />
          <p>
            Independent hosting is pending. Without configuration, the app connects directly. Page loads,
            browser wallet submissions, admin traffic and the app’s own API routes stay outside this tunnel.
          </p>
          <details>
            <summary>Inspect the request path and contract versions</summary>
            <CodeBlock
              title="Calyx architecture"
              code={`Browser app / agent worker
  keys: spending key + viewing key (repeatability check, in memory)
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
  CalyxShieldedPoolV3    LOCAL ONLY (chain-31337-gated, mock verifier, undeployed): leaf binding, 12 inputs, locks, timelocks, mature exits
  CalyxPasses            LIVE v2 slice: wrapper create/accept/ragequit; kinds are metadata; no redemption
  CalyxPassesV3          LOCAL ONLY (chain-31337-gated, mock verifier, undeployed): locked deposits, redeem/reclaim
  CalyxPrivateEscrow     LOCAL ONLY (chain-31337-gated, mock verifier, undeployed): invite/market sessions over locked v3 deposits
  Note vault SDK         Wallet build: encrypted Pass backup and restore
  Versioned verifiers    LOCAL: v4 Groth16 development setup and WHIR research; no live Spend verifier
  ERC-5564 / ERC-6538    LIVE: stealth announcements and meta-addresses`}
            />
          </details>
        </section>

        <section className="dc-section" id="roadmap">
          <p className="dc-eyebrow">11 / Roadmap</p>
          <h2>
            Before the next <em>release.</em>
          </h2>
          <p>
            V4 needs independent contributors to the proof setup, a reviewed screening policy and a recovery
            path for older notes. The four Shield networks each need a separate deployment.
          </p>
          <Ledger
            rows={roadmap.map(([phase, title, status, detail]) => [`${phase} · ${title}`, status, detail])}
            labels={['Status', 'Scope']}
          />
          <div className="dc-prose" style={{ marginTop: 16 }}>
            <p>
              No dates are promised. A step opens only after the previous gate holds and, before any
              value-bearing use, an external review.
            </p>
          </div>
        </section>

        <section className="dc-section" id="limits">
          <p className="dc-eyebrow">12 / Limits and prior work</p>
          <h2>
            What Calyx will <em>not promise.</em>
          </h2>
          <p>
            Calyx runs on testnets only. Tokens have no value. Mainnet is disabled and no external audit has
            been completed. A transaction can still reveal who worked together.
          </p>
          <details>
            <summary>Security limits, recovery and prior work</summary>
            <ul className="dc-list warn">
              <li>Testnet only; tokens have no value; mainnet transactions are disabled.</li>
              <li>
                No external audit; pool/Pass contracts have internal tests only. No admin withdrawal exists,
                but the owner can set any verifier immediately today — not trustless custody.
              </li>
              <li>Development Groth16 setups are testnet/local-only, use disposable keys and are not registered; local v4 accepts chain 31337 only.</li>
              <li>
                No live Spend verifier, Pass redemption, private sessions, Work Proofs, ASP screening or
                cross-version note migration. The deployed v2 contracts have immediate owner/ASP powers and no
                timelock. V4 has only been tested locally and cannot spend v2/v3 notes.
              </li>
              <li>
                Local-only chain-31337-gated v3/PassesV3/PrivateEscrow contracts are tested only with{' '}
                <code>MockContextVerifier</code>, are undeployed and unaudited; session metadata/amounts in
                the local escrow contract remain public.
              </li>
              <li>
                Privacy is stated per surface; public exits and public escrow sessions are public. OHTTP does
                not cover page loads, API routes, wallet submission or admin.
              </li>
              <li>Issuer-level token freezes and pauses are respected and disclosed.</li>
              <li>
                Older Pass records stay in plaintext until the original wallet unlocks Shield on each network.
                Losing both local storage and a usable backup loses the note.
              </li>
              <li>
                Calyx is an open-source project with testnet contracts. There is no token sale, bounty or
                compliance programme.
              </li>
            </ul>
            <div className="dc-prose">
              <p>
                <strong>Prior work:</strong> Calyx combines established shielded-pool techniques with
                Oblivious HTTP (RFC 9458), stealth addresses (ERC-5564/ERC-6538) and EIP-712 vouchers. Its
                focus is work settlement, typed Passes and scoped disclosure.
              </p>
              <p>
                <strong>Not decided:</strong> mainnet timing or chain, future proof upgrades, governance,
                reviewer identities, screening criteria and appeals.
              </p>
            </div>
          </details>
        </section>
        <footer>
          <h2>Read further.</h2>
          <Link href="/whitepaper">
            Illustrated overview <ArrowUpRight />
          </Link>
          <a href={WHITEPAPER_MD_URL}>
            Full paper in Markdown <ArrowUpRight />
          </a>
          <a href={THREAT_MODEL_URL}>
            Threat model <ArrowUpRight />
          </a>
          <a href="#contents">Back to contents ↑</a>
        </footer>
      </article>
    </main>
  );
}
