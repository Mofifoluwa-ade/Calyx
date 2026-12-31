# Calyx Shield plan

Calyx Shield is Calyx's in-house privacy layer for **Tempo Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia (91342) and Elysium Testnet (99801)**. BNB Smart Chain Testnet (97) keeps Nym Private Agent Mode. Shield does not use Nym. Testnet only; tokens have no value.

This file is the canonical implementation plan and target invariant list — a plan and design target, **not** a description of what is live today. For what is actually deployed and the open gaps (no Spend verifier, no deposit-to-commitment binding on deployed v2, no context binding inside the deployed verified statement, no ASP tree/timelock on deployed v2, immediate owner/ASP powers, Pass kinds not linked to escrow), read [WHITEPAPER.md](WHITEPAPER.md) and [THREAT_MODEL.md](THREAT_MODEL.md). Local-only v3 contracts are deprecated chain-31337-gated prototypes, not deployed, and tested only with `MockContextVerifier`; the local v4 Groth16 custody prototype is also chain-31337-only with a disposable setup. See [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md).

Detailed design lives in:

- [WHITEPAPER.md](WHITEPAPER.md) — product and privacy model, honest built-vs-planned status, formal model, Work Proofs, Calyx Passes.
- [THREAT_MODEL.md](THREAT_MODEL.md) — actors, trust/failure matrix, residual risks and blockers.
- [SHIELD_ROADMAP.md](SHIELD_ROADMAP.md) — phases, scope and migration plan.
- [SHIELD_POOL_DESIGN.md](SHIELD_POOL_DESIGN.md) — pool contracts, notes, proof envelopes, compliance and withdrawal privacy (with implementation-status notes).
- [SHIELD_PHASE_0_1.md](SHIELD_PHASE_0_1.md) — what is built, deployed, measured and tested now.
- [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md) — exact deployed vs local-only vs missing status, remaining gates and reproduction.

## 1. Targets

| Leak | Who sees it | Mitigation | Phase |
| --- | --- | --- | --- |
| Agent/browser IP tied to RPC or API calls | RPC provider, Calyx API, local network | OHTTP relay/gateway split; enforcing relay-only guard | 1 (built) |
| Worker wallet linked across sessions or to gas funding | Anyone reading the chain | Fresh per-session address, EIP-712 relayer actions, stealth addresses | 1 (built) |
| Withdrawal destination linked to a session address | Anyone | Fresh/stealth exit address, relayer, split/delay, in-pool settlement | 2–3 |
| Budget and payout amounts | Anyone | Shielded notes, private escrow, budget bands | 2–3 |
| Who did which work | Anyone | Work Proofs and scoped disclosure | 4 |

Out of scope: hiding that an open-market listing exists; hiding a public token transfer after value exits the pool; defeating a global timing observer or a compromised device.

## 2. Architecture

```text
Browser / agent worker
  keys: spending key + viewing key (one signature)
  local prover, scanner and scoped Work Proofs
        │
        ▼
OHTTP relay (operator A: sees IP, not content)
        ▼
OHTTP gateway (operator B: sees content, not IP)
  ├── allowlisted RPC proxy (all four testnets)
  ├── relayer: signed escrow actions + proof submission/fees
  └── Calyx feed API
        ▼
Onchain per chain
  CalyxEscrow          public sessions + *BySig actions (deployed)
  CalyxShieldedPool    DEPLOYED v2 slice: deposits, tree roots, nullifiers, ASP maps, ragequit; NO Spend verifier
  CalyxShieldedPoolV3  LOCAL ONLY (chain-31337-gated): 12-input, leaf binding, locks, timelocks, mature exit; mock verifier, undeployed
  CalyxPasses          DEPLOYED v2 wrapper: create/accept/ragequit; kinds are metadata; no redemption
  CalyxPassesV3        LOCAL ONLY (chain-31337-gated): locked deposits, redeem/reclaim; mock verifier, undeployed
  CalyxPrivateEscrow   LOCAL ONLY (chain-31337-gated): invite/market sessions over v3 locked deposits; mock verifier, undeployed
  Note vault           Wallet build: encrypted Pass backup and restore
  Versioned verifiers  LOCAL: v4 Groth16 development custody and WHIR research; no live Spend verifier
  ERC-5564 / ERC-6538  stealth announcements / meta-addresses
```

## 3. Keys, notes and identity

- Keys derive from one fixed EIP-712 signature; wallet signatures must be deterministic.
- Spending key and note-viewing key are separate. The viewing key decrypts notes, never spends, and is shareable for audit/disclosure. Prefer scoped one-fact proofs over handing out the master viewing key.
- Note = `(token, amount, ownerKey, blinding, kind, version)` with a versioned commitment and nullifier. Dev Groth16 notes use Poseidon-BN254 (`noteVersion` 1); the deployed pool uses Keccak-256 (`noteVersion` 2); local-only v3 adds `lock`/`lockId` and `noteVersion` 3 with an outer leaf `H("CalyxLeaf@3", token, amount, innerCommitment)` binding deposit amount.
- Tree depth 24 with zero leaf 0; root history window of 64 roots; nullifiers permanently spent. Local v3 adds a separate mature tree for delayed proof-based exits.
- Notes carry a version/migration tag from day one; migration (v1→v2 or into v3) is not implemented.
- Encrypted note vault SDK module (`packages/shield-sdk/src/vault.ts`) exists locally with a versioned passphrase-encrypted envelope (scrypt + ChaCha20-Poly1305) and noteVersion/lock metadata; the wallet build integrates Pass backup and restore.

## 4. Proof system and envelopes

- The legacy dev Groth16 `Spend(24)` baseline is single-party and must never hold value. The selected practical path is direct Groth16 over BN254 for the v4 Spend relation (`spend@4-groth16-dev-1` locally only; roughly 100-bit classical security target, no post-quantum guarantee).
- Public Groth16 use requires an independent circuit-specific phase 2 ceremony on top of the verified public Powers of Tau phase 1, published transcript/receipts, a new reviewed profile and new pins. Local disposable keys are never registerable.
- WHIR remains a separate research path with open soundness-regime and cost questions; the ZKBoo demo spike is not a Spend proof. A future quantum-resistant pool is deferred.
- Every proof is a versioned `ProofEnvelope`: envelope version, proof-system id/version, circuit id/version, chain id, pool, context hash, public inputs, proof bytes, note version.
- Context hash is computed from reader, expiry, chain, pool, purpose, circuit id/version and statement fields, and checked by `validateEnvelope`. **Gap on deployed v2:** `verifyProof` does not receive the context hash/reader/expiry/purpose, so the proof is not bound to them yet; fix before relying on proof forwarding or expiry. Local v3 adds `IShieldContextVerifier` passing `contextHash`, but only a mock verifier exists and the real statement must bind it. Designated-verifier mode is planned.
- OHTTP body defaults are sized for large transparent proofs (`CALYX_MAX_BODY_BYTES`, default 512 KB).

## 5. Compliance and controls

- Respect token-level issuer freeze/blocklist; the pool cannot override it.
**Design targets (not all implemented — deployed slice in parentheses):**

- ASP screens deposits via labels, publishes approval/removal as events, maintains an on-chain approved root with history. (Deployed: immediate `setLabelApproved`/append-only `setAspRoot`; no membership tree, root expiry, auto-approval or deposit-time screening.)
- Unapproved deposits can **ragequit** to the original depositor after a delay; no ASP or owner signature required. (Deployed with caveat: approving the label disables ragequit, so the ASP/owner can block it; this must be redesigned.)
- On testnet the ASP auto-approves after a delay so both paths are exercised. (Not implemented.)
- **No admin withdrawal.** Owner powers: two-step ownership, verifier allowlist, fee/fee-recipient updates, pause deposits only. Increasing fee powers are timelocked; lowering is immediate. (Deployed: no admin withdrawal and two-step ownership exist; owner can register any verifier immediately; no timelock, pause or fee parameters exist in the pool.)

## 6. Calyx Passes

Umbrella name **Calyx Passes** with obvious labels in UI, API and proof context:

- **Gift Pass** — `GIFT · no work required`; actions `Send Gift Pass` / `Redeem Gift Pass`.
- **Work Payment Pass** — `WORK PAYMENT · escrow link pending` (kind is metadata only; not linked to `CalyxEscrow` yet).
- **Milestone Payout Pass** — `WORK PAYOUT · escrow link pending` (kind is metadata only; no milestone/escrow link yet).
- **Escrow Budget Pass** — `BUDGET · escrow link pending` (kind is metadata only; not reserved in `CalyxEscrow` yet).

A handoff link is only transport; a Gift Pass must not look like a work payment or payout obligation. Acceptance is paused in `/app` and accepted Passes cannot be redeemed: the deployed `CalyxPasses` has no redemption function and no Spend verifier is registered, so acceptance permanently locks the deposit in the current contract. `/app` disables acceptance for that reason, though direct on-chain `acceptPass` remains possible.

## 7. Calyx Work Proofs

Differentiated proof family: Settled Work, Verified Delivery, Work Record/Reputation, Escrow Reserve, Milestone/Settlement Receipt and Batch Work Settlement. Each proof discloses one scoped fact to one reader and binds reader/expiry/chain/pool/purpose/circuit version.

## 8. Phases

- **Phase 0/1 (built):** notes/keys/stealth/dev circuit/first verifier, Shield escrow on all four EVM testnets, OHTTP relay/gateway/relayer (hosted deployment pending), worker `shield-*` CLI.
- **Phase 2 (in progress):** versioned proof envelopes + transparent ZKBoo demo spike + deployed testnet pool/Pass slice with roots/nullifiers/ASP maps/ragequit/versioned verifiers. Deprecated chain-31337-gated local v3 prototypes add leaf binding, 12 inputs, locks, timelocks, ASP root TTL, deposit-only pause and mature exits, tested with a mock verifier only. The local chain-31337-only v4 Groth16 custody prototype binds context, amount, lock and fee/recipient inside its circuit using a disposable setup, with reviewer-quorum screening and separate Gift/Work Payment registries. Missing: independent ceremony/public profile, external audit, deployable verifier, real deployment, ASP membership tree/testnet policy and migration.
- **Phase 3 (partly started locally):** local `CalyxPrivateEscrow` and `CalyxPassesV3` are deprecated chain-31337-gated prototypes built and tested with a mock verifier only (undeployed, not wired into `/app`). Local v4 has separate Gift and Work Payment/Payout registries with released-payout protection, but work kinds still do not link to escrow sessions. Still missing: full public Pass redemption live, escrow/session linkage for work Pass kinds, real-verifier settlement, browser private-session integration, viewing-key export, anonymity-set UI, relayed proof submission, note migration.
- **Phase 4:** Work Proofs and scoped disclosure.
- **Phase 5:** audits/fuzzing, two-operator hosting, reviewed v4 Groth16 public profile ceremony/rollout (WHIR remains research) and migration.

## 9. Invariants

Target invariants (with current deployed status where it differs):

1. Shield never uses Nym; BSC Nym mode is untouched. (Holds.)
2. Testnet only; mainnet chain ids rejected by deploy scripts. (Holds.)
3. No admin withdrawal of pool notes. (Holds; but the owner can register any verifier immediately once spends exist — trust assumption.)
4. Token issuer freeze remains effective. (Holds; respected at token level.)
5. Nullifiers are single-use; roots must be in the active window. (Mapping/root-window checks hold; a sound verifier to bind nullifiers is not built.)
6. Proofs bind chain id, pool, context hash and circuit version. (Chain id/pool/circuit/version/envelope checks hold on deployed v2; context hash/reader/expiry/purpose are not passed into `verifyProof`, so binding is incomplete. Local v3 passes `contextHash` via `IShieldContextVerifier` but has only a mock verifier; the real statement must bind it.)
7. Ragequit cannot be blocked by ASP or owner. (**Does not hold on deployed v2:** approving the label disables ragequit, and owner/ASP powers are immediate. Local v3 and v4 add delayed proof-based mature exits and lock-only refunds independent of label/ASP state, but both are chain-31337-only undeployed prototypes and unaudited.)
8. Migration conserves value (old notes spent = new notes + fees). (Not implemented.)
9. Dev Groth16 setup is never used for value. (Holds: not registered; testnet-only.)
10. Calyx Passes always display Gift vs Work Payment/Payout type. (Holds; work kinds now say "escrow link pending" because kinds are metadata only.)
11. Deposit amount is bound to the inserted commitment (backing invariant). (**Does not hold on deployed v2:** `deposit` accepts an arbitrary commitment; fix before any Spend verifier. Local v3 binds amount via an outer leaf but is undeployed, unaudited and still needs a real verifier.)

## 10. Repository map

| Path | Role |
| --- | --- |
| `packages/shield-circuits/` | circom circuits, dev Groth16 setup, tree mirror, chain smoke |
| `packages/shield-sdk/` | keys, stealth, session keys, notes, relay authorizations, proof envelopes, poolV3 helpers, encrypted Pass backups, OHTTP/BHTTP |
| `contracts/src/privacy/` | ERC-5564/6538, ZKBoo demo verifier, deployed v2 pool/Pass testnet slice, deprecated chain-31337-gated v3 pool/Passes/PrivateEscrow prototypes (mock verifier only), and chain-31337-only v4 Groth16 custody pool/Pass registries (disposable setup) |
| `services/shield-relay/` | OHTTP relay, allowlisted gateway, relayer |
| `services/agent-worker/` | Nym mode on BSC; Shield mode on Tempo/Robinhood/Giwa/Elysium |
| `apps/web/` | public escrow flow; Shield keys/worker actions, OHTTP reads when configured and Pass history and eligible creator refunds UI; private sessions, viewing-key export and anonymity-set UI are not built |
