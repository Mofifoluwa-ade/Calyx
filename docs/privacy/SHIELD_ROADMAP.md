# Calyx Shield roadmap

Status: **Phases 0 and 1 are built and deployed on testnet.** Phase 2 has versioned proof envelopes, deployed testnet pool/Pass contracts and a transparent ZKBoo spike; the full transparent Spend verifier is still missing. Phases 2–5 are the active plan. See [WHITEPAPER.md](WHITEPAPER.md), [SHIELD_POOL_DESIGN.md](SHIELD_POOL_DESIGN.md), [SHIELD_PLAN.md](SHIELD_PLAN.md) and [SHIELD_PHASE_0_1.md](SHIELD_PHASE_0_1.md).

Scope: **Tempo Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia (91342) and Elysium Testnet (99801)**. BNB Smart Chain Testnet (97) keeps Nym Private Agent Mode. Shield does not use Nym. Testnet only; tokens have no value.

## Phase 0 — Foundations (done)

- Poseidon note commitments, nullifiers, sparse Merkle mirror and note encryption in the SDK.
- Signature-derived keys, per-session worker keys and stealth addresses.
- Development Spend circuit, dev Groth16 setup, Solidity verifier and chain smoke checks on Robinhood and Giwa; Tempo and Elysium contract stack verified.
- Security model and invariant list for the later audits.

## Phase 1 — Stealth payouts and network layer (done, deployed)

- ERC-5564 announcer and ERC-6538 registry on all four EVM testnets (canonical on Robinhood and Elysium; reference deployments on Giwa and Tempo).
- Shield-enabled `CalyxEscrow` with `claimSessionBySig`, `settleSessionBySig`, `releaseClaimBySig`, `withdrawClaimableBySig`; deployed on Tempo, Robinhood, Giwa and Elysium.
- OHTTP relay, gateway and relayer service; worker `shield-*` commands with enforcing relay-only guard.
- Relay/gateway operator split is documented and pending hosted deployment. `/app` routes chain reads and Shield worker actions through OHTTP when configured and fails closed on errors; requester settlement vouchers are handed off off-chain for worker settlement through the Shield relayer (see `SHIELD_DEPLOYMENT.md`).

**Still public in Phase 1:** requester address, budgets, payout amounts, timing, and the link from a session address to the withdrawal address. Public token transfers reveal the destination when value leaves the pool.

## Phase 2 — Proof spike and shielded pool core (in progress)

Goals:

1. **Versioned proof envelope and context binding.** A proof carries version, proof-system id/version, circuit id/version, chain id, pool, context hash (reader/expiry/chain/pool/purpose/circuit), public inputs and proof bytes. Notes carry a version/migration tag. Reject unknown or mismatched versions. (SDK groundwork started.)
2. **Transparent proof spike.** Prototype the hash-based, post-quantum verifier path: hash-based sumcheck commitments, Reed-Solomon style encoding, Keccak Merkle openings and transcript binding. Measure proof size, proving time and gas on the four testnets. Compare against the dev Groth16 verifier only as a baseline. **First slice done:** ZKBoo/MPC-in-the-head demo circuit with Keccak commitments and a `TransparentHashVerifier` implementing `IShieldVerifier` (137 reps, ~114 KB proof, ~3.2M Foundry gas); results and gaps are in `TRANSPARENT_PROOF_SPIKE.md`. **Blocker:** the full Spend relation for depth-24 Keccak-v2 notes is not implemented; naive ZKBoo circuit scaling is impractical and no viable Ligero/STARK/hash-sumcheck full-Spend construction has been measured. The pool stays unregistered until that relation and verifier exist.
3. **Pool core.** `CalyxShieldedPool` with deposit, commitment tree, root history, nullifier set, ASP root history with public events, deposit screening, ragequit, relayer fee handling and versioned verifier registration. No admin withdrawal. **Deployed on Tempo, Robinhood, Giwa and Elysium (2026-12-29)** with `CalyxPasses`; no Spend verifier is registered yet, so pool spends and accepted-Pass redemption are not live.
4. **Proof-system decision gate.** Choose the production proof system from the spike. If Groth16 remains an end state, run an own ceremony only after privacy end-to-end tests; the default is the transparent hash-based path with no trusted setup.

Deliverables: audited testnet pool contract, pool unit/fuzz tests, SDK proof-envelope and pool helpers, measured gas/size report.

## Phase 3 — Private escrow and Calyx Passes

- `CalyxPrivateEscrow` (separate from `CalyxEscrow`): open, settle and refund private sessions entirely from notes.
- Two discovery modes: invite (encrypted session details) and market (public budget band).
- **Calyx Passes** contract (`CalyxPasses.sol`, deployed with the pool on all four testnets) and `/app` UI with explicit labels: creation, acceptance and creator ragequit read/write on-chain; acceptance is disabled in `/app` until a Spend verifier is registered.
  - **Gift Pass** — `GIFT · no work required`; actions `Send Gift Pass` / `Redeem Gift Pass`.
  - **Work Payment Pass** — `WORK PAYMENT · escrow-backed`.
  - **Milestone Payout Pass** — `WORK PAYOUT · milestone`.
  - **Escrow Budget Pass** — `BUDGET · reserved in escrow`.
  - Handoff links are transport only; the UI always shows the Pass type and action.
- Browser `/app` integration: shielded wallet, private-session toggle, viewing-key export, anonymity-set display, explicit public/private per session.
- Relayed proof submission through OHTTP with random delay and batching; fee paid inside the proof as a shielded note.
- Note migration path exercised: version-1 dev notes can be migrated or spent out without changing user funds on testnet.

## Phase 4 — Calyx Work Proofs

Differentiated proof family beyond generic payment/payroll proofs:

- **Settled Work** — session/work commitment settled for an amount or range.
- **Verified Delivery** — deliverable hash matches an accepted commitment and release condition.
- **Work Record / Reputation** — bounded settled-session count or earnings band over a period.
- **Escrow Reserve** — requester can cover a named budget without revealing the balance.
- **Milestone / Settlement Receipt** — named milestone paid, with memo hash and timestamp.
- **Batch Work Settlement** — aggregate or per-session totals for payroll/audit.

Disclosure rules: scoped one-fact proofs are preferred over handing over a master viewing key. Proof context binds reader, expiry, chain, pool, purpose and circuit version. Forwarding is an explicit user choice; designated-verifier mode is planned for proofs that should not become public.

## Phase 5 — Hardening and transparent migration

- Contract and circuit/proof-system audits, fuzzing (double-spend, root expiry, fee/recipient binding, ragequit, ASP revocation, cross-chain replay) and reproducible builds.
- Timelocked owner guard for increasing powers and fee changes; keep no admin withdrawal. Testnet ASP auto-approves after a delay; ASP changes are public events.
- Two-operator OHTTP hosting and routing report v2 (flows, source-IP comparison, bypass check, latency).
- Transparent hash-based verifier rollout with versioned verifier registry and migration; retire dev Groth16 verifiers.
- Publish testnet verification reports, measurements, anonymity-set warnings and honest-edge documentation.

## Out of scope

- Hiding that an open-market session exists (workers need to find it).
- Making a public token transfer private once value exits the pool.
- Hiding the existence of Calyx usage or defeating a global timing observer.
- Mainnet support while Calyx is testnet-only.
- Any token sale or value-bearing asset.
