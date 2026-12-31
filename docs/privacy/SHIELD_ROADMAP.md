# Calyx Shield roadmap

Status: **Phases 0 and 1 are built and deployed on testnet.** Phase 2 has versioned proof envelopes, deployed testnet pool/Pass contracts, a transparent ZKBoo demo spike and a local-only v4 Poseidon-tree Spend prototype. The practical v4 path is direct Groth16 over BN254 with a disposable development setup; its chain-31337 custody pool and Gift/Work Payment registries pass local Anvil flows and proof checks, but cannot spend v2/v3 notes, are unaudited and depend on an independent ceremony before any public use. A separate WHIR research profile verifies seven proofs on Anvil at about 17.25–17.40M gas each. No live Spend verifier exists. **The deployed pool slice is not end-to-end private funding:** it lacks deposit-to-commitment value binding, context binding inside the verified statement, an ASP membership tree/timelock, a registered Spend verifier and Pass-to-escrow linkage; owner/ASP powers are immediate. To avoid changing deployed semantics, new versioned contracts (`CalyxShieldedPoolV3`, `CalyxPassesV3`, `CalyxPrivateEscrow`) have been **built and tested locally only**, using `MockContextVerifier`; they are deprecated **chain-31337-gated, undeployed** prototypes with no real Spend verifier and are not wired into `/app`. Phases 2–5 are the active plan. See [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md), [SHIELD_V4_HANDOFF.md](SHIELD_V4_HANDOFF.md), [WHITEPAPER.md](WHITEPAPER.md), [THREAT_MODEL.md](THREAT_MODEL.md), [SHIELD_POOL_DESIGN.md](SHIELD_POOL_DESIGN.md), [SHIELD_PLAN.md](SHIELD_PLAN.md) and [SHIELD_PHASE_0_1.md](SHIELD_PHASE_0_1.md).

Scope: **Tempo Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia (91342) and Elysium Testnet (99801)**. BNB Smart Chain Testnet (97) keeps Nym Private Agent Mode. Shield does not use Nym. Testnet only; tokens have no value.

## Phase 0 — Foundations (done)

- Poseidon note commitments, nullifiers, sparse Merkle mirror and note encryption in the SDK.
- Signature-derived keys, per-session worker keys and stealth addresses.
- Development Spend circuit, dev Groth16 setup, Solidity verifier. All four chains (Tempo, Robinhood, Giwa and Elysium) run the deployed Shield contract stack; chain smoke checks are recorded for Robinhood and Giwa, while Tempo and Elysium were deployed and verified on-chain on 2026-12-29 (full live lifecycle smoke there still pending).
- Security model and invariant list for the later audits.

## Phase 1 — Stealth payouts and network layer (done, deployed)

- ERC-5564 announcer and ERC-6538 registry on all four EVM testnets (canonical on Robinhood and Elysium; reference deployments on Giwa and Tempo).
- Shield-enabled `CalyxEscrow` with `claimSessionBySig`, `settleSessionBySig`, `releaseClaimBySig`, `withdrawClaimableBySig`; deployed on Tempo, Robinhood, Giwa and Elysium.
- OHTTP relay, gateway and relayer service; worker `shield-*` commands with enforcing relay-only guard.
- Relay/gateway operator split is documented and pending hosted deployment. `/app` routes chain reads and Shield worker actions through OHTTP when configured and fails closed on errors; requester settlement vouchers are handed off off-chain for worker settlement through the Shield relayer (see `SHIELD_DEPLOYMENT.md`).

**Still public in Phase 1:** requester address, budgets, payout amounts, timing, and the link from a session address to the withdrawal address. Public token transfers reveal the destination when value leaves the pool.

## Phase 2 — Proof spike and shielded pool core (in progress)

Goals:

1. **Versioned proof envelope and context binding.** A proof carries version, proof-system id/version, circuit id/version, chain id, pool, context hash (reader/expiry/chain/pool/purpose/circuit), public inputs and proof bytes. Notes carry a version/migration tag. Reject unknown or mismatched versions. **Implemented:** envelope and fixed vectors. **Gap:** the deployed pool's verifier call receives only circuit id/version, proof and public inputs, so the context hash/reader/expiry/purpose are not yet bound inside the verified statement. Local v3 adds `IShieldContextVerifier` receiving `contextHash`, but only a mock verifier implements it and the real statement must bind the context hash.
2. **Transparent proof spike.** Prototype the hash-based, post-quantum verifier path: hash-based sumcheck commitments, Reed-Solomon style encoding, Keccak Merkle openings and transcript binding. Measure proof size, proving time and gas on the four testnets. Compare against the dev Groth16 verifier only as a baseline. **First slice done:** ZKBoo/MPC-in-the-head demo circuit with Keccak commitments and a `TransparentHashVerifier` implementing `IShieldVerifier` (137 reps, ~114 KB proof, ~3.2M Foundry gas); results and gaps are in `TRANSPARENT_PROOF_SPIKE.md`. **Blocker:** the full Spend relation for depth-24 Keccak-v2/v3 notes (12 inputs in local v3) is not implemented; naive ZKBoo circuit scaling is impractical and no viable Ligero/STARK/hash-sumcheck full-Spend construction has been measured. The pool stays unregistered until that relation and verifier exist.
3. **Pool core.** `CalyxShieldedPool` with deposit, commitment tree, root history, nullifier set, ASP root/label events, ragequit, relayer fee handling and versioned verifier registration. No admin withdrawal. **Deployed on Tempo, Robinhood, Giwa and Elysium (2026-12-29)** with `CalyxPasses`; no Spend verifier is registered yet, so pool spends and accepted-Pass redemption are not live. **Deployed-slice gaps:** arbitrary off-chain commitment is accepted without proving it opens to the deposited amount (backing not established); labels/ASP roots are immediate owner/ASP powers with no tree, expiry or timelock; approving a label disables ragequit. Fix these in a new pool version before registering any Spend verifier. **Local-only v3 readiness:** `CalyxShieldedPoolV3` (15 forge tests, `MockContextVerifier` only, deprecated chain-31337-gated prototype, undeployed) binds deposits via an outer leaf, uses 12 spend inputs, adds locked deposits/lock-only delayed refunds, proof-based mature exits bypassing label/ASP approval, ASP root TTL, deposit-only pause, timelocked verifier/ASP-manager changes and `IShieldContextVerifier(contextHash)`. It still needs a real verifier, audit and deployment. **V4 local prototype:** `CalyxShieldedPoolV4` (chain 31337 only) uses a circuit-specific Groth16 verifier with a disposable setup, threshold reviewer quorum over `(aspRoot, poolRoot, approvedCount)`, one-day approvals with fresh-vote renewal, minimum deposit, verify-before-mutate, separate Gift and Work Payment registries, released-payout protection and sparse mature exits. It cannot spend v2/v3 notes and is not deployable.
4. **Proof-system decision gate.** Selected practical path: direct Groth16 over BN254 for the v4 Spend relation, with a circuit-specific multi-party phase 2 ceremony, reviewed public profile and pins before deployment; no post-quantum guarantee. WHIR remains a separate research path and the ZKBoo spike is not a Spend proof.

Deliverables: audited testnet pool contract, pool unit/fuzz tests, SDK proof-envelope and pool helpers, measured gas/size report.

## Phase 3 — Private escrow and Calyx Passes

- `CalyxPrivateEscrow` (separate from `CalyxEscrow`): open, settle and refund private sessions entirely from notes. **Local-only contract built:** `CalyxPrivateEscrow.sol` (12 forge tests, `MockContextVerifier` only, deprecated chain-31337-gated prototype, undeployed) implements Invite/Market sessions over one v3 locked deposit per session, salted invite acceptance, Market claim, proof-bound `settleSession` with worker/amount/lock/leaf/purpose checks, and delayed cancel/expiry reclaim through `pool.refundLockedDeposit`. Session metadata/amounts remain public on-chain; there is no encrypted session-detail delivery or browser UI yet, and settlement is not live without a real Spend verifier.
- Two discovery modes: invite (intended encrypted session details; only `inviteHash` is on-chain in the local contract today) and market (public budget band).
- **Calyx Passes** contract (`CalyxPasses.sol`, deployed with the pool on all four testnets) and `/app` UI with explicit labels: creator ragequit is wired; creation and acceptance are disabled in `/app` (anyone can still call `acceptPass` directly on-chain, locking an accepted Pass permanently in the current contract because `CalyxPasses` has no redemption function and no Spend verifier is registered). Pass kind is on-chain metadata only — work kinds are **not** linked to `CalyxEscrow` yet.
  - **Gift Pass** — `GIFT · no work required`; planned actions `Send Gift Pass` / `Redeem Gift Pass` (redemption requires a new `CalyxPasses` version plus verifier; not live).
  - **Work Payment Pass** — `WORK PAYMENT · escrow link pending`.
  - **Milestone Payout Pass** — `WORK PAYOUT · escrow link pending`.
  - **Escrow Budget Pass** — `BUDGET · escrow link pending`.
  - Handoff links are transport only; the UI always shows the Pass type and action.
  - **Local-only v3 wrapper:** `CalyxPassesV3.sol` (8 forge tests, `MockContextVerifier` only, deprecated chain-31337-gated prototype, undeployed) wraps v3 locked deposits, adds `redeemPass` for accepted Passes (12-input lock/lockId/leaf binding) and `reclaimExpiredPass` after expiry, and makes ragequit/reclaim use `pool.refundLockedDeposit` so ASP label approval cannot block them. Work kinds remain metadata only.
- **SDK note vault built locally:** `packages/shield-sdk/src/vault.ts` provides a versioned passphrase-encrypted backup envelope (scrypt + ChaCha20-Poly1305, note version/lock metadata, tamper/wrong-passphrase rejection) with SDK tests. The wallet build uses it to export and restore v2 Pass records.
- Browser `/app` integration still to build: shielded wallet/pool spend flow, private-session toggle, viewing-key export, anonymity-set display, explicit public/private per session. (The current `/app` has Shield keys, per-session worker addresses, OHTTP transport when configured, and Pass history and eligible creator refunds; it has no private-session, viewing-key export or anonymity-set UI.)
- Relayed proof submission through OHTTP with random delay and batching; fee paid inside the proof as a shielded note.
- Note migration path exercised: version-1 dev notes can be migrated or spent out without changing user funds on testnet. **Not implemented.**

## Phase 4 — Calyx Work Proofs

Differentiated proof family beyond generic payment/payroll proofs:

- **Settled Work** — session/work commitment settled for an amount or range.
- **Verified Delivery** — deliverable hash matches an accepted commitment and release condition.
- **Work Record / Reputation** — bounded settled-session count or earnings band over a period.
- **Escrow Reserve** — requester can cover a named budget without revealing the balance.
- **Milestone / Settlement Receipt** — named milestone paid, with memo hash and timestamp.
- **Batch Work Settlement** — aggregate or per-session totals for payroll/audit.

Disclosure rules: scoped one-fact proofs are preferred over handing over a master viewing key. Proof context binds reader, expiry, chain, pool, purpose and circuit version. Forwarding is an explicit user choice; designated-verifier mode is planned for proofs that should not become public.

## Phase 5 — Hardening and migration

- Contract and circuit/proof-system audits, fuzzing (double-spend, root expiry, fee/recipient binding, ragequit, ASP revocation, cross-chain replay) and reproducible builds.
- Timelocked owner guard for verifier registration and fee/guard changes; keep no admin withdrawal. Redesign label approval/ASP membership so ragequit cannot be blocked. Local v3 adds a `configDelay` queue, owner-epoch cancellation, ASP root TTL, deposit-only pause and proof-based mature exits; local v4 adds threshold reviewer quorum approvals over a published root/count snapshot with one-day renewal and sparse mature exits. Both are chain-31337-gated, undeployed and unaudited; production reviewer operations, appeals policy, public events and full membership tree deployment remain to be implemented.
- Two-operator OHTTP hosting and routing report v2 (flows, source-IP comparison, bypass check, latency).
- Reviewed v4 Groth16 public-profile ceremony and rollout with versioned verifier registry and migration; never register a dev key. WHIR remains separate research.
- Publish testnet verification reports, measurements, anonymity-set warnings and honest-edge documentation.

## Out of scope

- Hiding that an open-market session exists (workers need to find it).
- Making a public token transfer private once value exits the pool.
- Hiding the existence of Calyx usage or defeating a global timing observer.
- Mainnet support while Calyx is testnet-only.
- Any token sale or value-bearing asset.
