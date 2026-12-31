# Calyx Shield pool design

This document specifies the Phase 2+ shielded pool, proofs, disclosure and migration. It is a design plus testnet implementation target, not a claim that the pool is production-ready. `CalyxShieldedPool` and `CalyxPasses` are deployed on all four Shield testnets with no Spend verifier registered yet; addresses and operator configuration are in [SHIELD_DEPLOYMENT.md](SHIELD_DEPLOYMENT.md). See [SHIELD_ROADMAP.md](SHIELD_ROADMAP.md), [WHITEPAPER.md](WHITEPAPER.md) and the full [THREAT_MODEL.md](THREAT_MODEL.md).

**Implementation status (30 December 2026).** The deployed testnet slice (v2) implements deposits with a balance-delta check, the depth-24 tree and 64-root window, the nullifier mapping, variable verifier registration, envelope validation, `spend` with in-pool outputs/public exits (tested only against a mock verifier), ragequit for unapproved labels, and the `CalyxPasses` create/accept/ragequit wrapper. It does **not** implement: deposit-to-commitment value binding, an ASP membership tree or deposit screening, timelocks, deposit pause, a Spend verifier, Pass-to-escrow linkage, note migration, or scoped/Work Proofs. Owner/ASP powers are immediate; approving a deposit label disables that deposit's ragequit.

**Local-only successors (not deployed).** To avoid changing deployed v2 semantics, `CalyxShieldedPoolV3`, `CalyxPassesV3` and `CalyxPrivateEscrow` have been built and unit-tested locally with `MockContextVerifier` only; their constructors now restrict deployment to chain 31337 and mark them deprecated prototypes. They bind deposit amounts into outer leaves, use 12 public Spend inputs, add locked deposits with delayed lock-only refunds, proof-based mature exits bypassing label/ASP approval, ASP root expiry, deposit-only pause, timelocked verifier/ASP-manager changes and a `contextHash` verifier interface. Work kinds remain metadata labels and are not linked to `CalyxEscrow` in local v3 either. None of this is deployed, has a real Spend verifier, is wired into `/app`, or is audited. A separate wallet integration backs up v2 Pass notes. See [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md) for the build sequence and [THREAT_MODEL.md](THREAT_MODEL.md) for limits. Everything marked "target", "design" or "local-only" is not live.

Testnet only. Tokens have no value. Scope: Tempo Moderato (42431), Robinhood (46630), Giwa (91342), Elysium (99801). BSC (97) stays on Nym.

## 1. Contracts

### 1.1 `CalyxShieldedPool`

One pool per chain and token (or one pool with token-tagged notes; per-token trees keep anonymity sets and asset risks separate). Responsibilities:

- **Deposit (deployed slice).** Pull the token with a balance-delta check and insert a note commitment into an incremental Merkle tree (versioned hash scheme). The commitment is computed off-chain so its preimage never enters calldata. Emit the commitment and the caller-supplied label; there is no encrypted note delivery or deposit screening on-chain yet. **Gap:** `deposit(amount, commitment, label)` does not check that `commitment` opens to `amount`. A deposit can therefore insert an inflated commitment; a new pool version must bind deposit amount to commitment before any Spend verifier is registered.
- **Commitment tree (deployed).** Depth 24, zero leaf = 0, root history ring buffer of the last 64 roots. A proof may use any root in the window so concurrent transactions do not invalidate each other. The dev Groth16 notes use Poseidon-BN254 (`noteVersion` 1); the Phase 2 transparent-path pool core uses Keccak-256 (`noteVersion` 2) so it needs no trusted setup. Both are versioned. **Target, not implemented:** a v1→v2 migration operation that spends old notes into new ones.
- **Nullifiers (mapping deployed).** `mapping(bytes32 => bool) nullifierSpent` rejects a repeated nullifier, and `spend` marks it before outputs/transfers under `nonReentrant`. This is only a single-use guard on the supplied nullifier: no verifier is registered, so binding a nullifier to a real note commitment is not live. The dev hash scheme uses `Poseidon(commitment, spendingKey, leafIndex)`; the transparent hash scheme uses the version-2 Keccak equivalent, bound in the proof envelope.
- **ASP registry (partial, immediate powers).** The deployed slice lets the ASP manager or owner call `setLabelApproved(label, bool)` (events emitted) and `setAspRoot(newRoot)` (event emitted; `approvedAspRoots[newRoot] = true` is append-only and never cleared, and there is no root expiry). `spend` checks `approvedAspRoots[aspRootUsed]`, but no approved root exists at deployment and there is no ASP membership tree. **Target:** a real membership tree/root history with bounded expiry, bound into the full Spend relation.
- **Ragequit (deployed with caveat).** A deposit whose label is not approved can be withdrawn by the original depositor to the original depositor address after `ragequitDelay` (3600 seconds on the deployed testnets), emitting a public event and requiring no ASP signature. **Caveat:** approving the label disables ragequit, so the owner/ASP can block this path immediately. The design goal that ragequit cannot be blocked is not met yet.
- **Fees (in `spend`, not live).** The `spend` path accepts a public `fee` and `relayer` and transfers the fee with the exit when a verifier is registered. Relayer-fee soundness (fee value bound inside the proof and not exceeding the input note) depends on the unbuilt Spend relation; change is an output commitment.
- **Versioned verifiers (deployed, immediate owner control).** `verifyProof(bytes32 circuitId, bytes32 circuitVersion, bytes calldata proof, bytes32[] calldata publicInputs)`; the pool stores the allowed verifier per `(circuitId, circuitVersion)`. Unknown versions revert. The owner can call `setVerifier` immediately with no timelock and no immutable path. Once a verifier is registered, a malicious owner could register one that approves forged spends, so this is a material trust assumption before value-bearing use.
- **No admin withdrawal (deployed).** No owner/ASP function calls `token.transfer`; value leaves only through `ragequit` or `spend`. **Design target, not implemented:** timelocked fee/guard parameters and pausing deposits only. The deployed pool has no pause, no fee parameters and no timelock.

#### 1.1.1 `CalyxShieldedPoolV3` (local only, chain-31337-gated, undeployed, mock verifier only)

Implemented in `contracts/src/privacy/CalyxShieldedPoolV3.sol`, with
`IShieldContextVerifier.sol` and 15 passing forge tests. Not deployed and tested
only with `MockContextVerifier`; the real Spend relation/verifier and audit are
still required.

- **Deposit-to-leaf binding:** inserts
  `leaf = keccak256(abi.encode("CalyxLeaf@3", token, amount, innerCommitment))`
  into the depth-24 tree. The inner note commitment is
  `keccak256(abi.encode("CalyxNote@3", token, amount, ownerKey, blinding, kind, lock, lockId, 3))`.
  The public deposit amount is therefore bound to the leaf; a verifier proves
  the leaf opens to the note fields. Still requires a real verifier to enforce
  the opening and value conservation.
- **12 public inputs:**
  `[root, nullifier, aspRoot, outputLeaf0, outputLeaf1, withdrawAmount, recipient, fee, relayer, lock, lockId, depositLeafIndex]`.
  Outputs are full outer leaves.
- **Locked deposits:** `depositLocked(amount, commitment, label, lockId)` creates
  a lock-bound deposit with a non-zero per-lock unique `lockId`. A non-zero
  `lock` in a spend requires `msg.sender == lock`, the referenced deposit record
  must match `depositor == lock`, `lock`, `lockId` and be unconsumed, and it is
  marked `consumed` once. `refundLockedDeposit(depositLeafIndex)` is lock-only,
  delayed by `ragequitDelay`, one-time and shares `consumed` with locked spends.
- **Proof-based mature ragequit:** `matureLeaf(depositLeafIndex)` is
  permissionless and copies a deposit leaf into a separate mature tree after
  `ragequitDelay` (not for consumed/already-matured deposits).
  `ragequitWithProof` proves membership in the mature tree, requires a positive
  `withdrawAmount`, `aspRoot == 0`, uses the shared nullifier set and does not
  require ASP/label approval or an ASP root. Direct label-gated ragequit is
  removed in v3.
- **Timelocked configuration:** verifier changes and ASP-manager changes are
  queued and wait `configDelay`; accepting ownership bumps `ownerEpoch` and
  invalidates stale queued actions. `setDepositsPaused` affects deposits only,
  never spends/exits or refunds. ASP roots are recorded with `aspRootTtl`
  expiry; historical `approvedAspRoots` stays append-only but expired roots
  fail.
- **Context interface:** `IShieldContextVerifier.verifyProof(circuitId,
  circuitVersion, contextHash, proof, publicInputs)` passes the validated
  envelope `contextHash` to the verifier. Only `MockContextVerifier` implements
  it today; a real verifier must include `contextHash` in the verified
  statement/Fiat-Shamir transcript.

### 1.2 `CalyxPrivateEscrow`

Separate from the public `CalyxEscrow` so the public escrow's approvals remain auditable and its state machine does not acquire private-circuit coupling.

**Local-only contract implemented, chain-31337-gated, undeployed, mock verifier only.** Built in
`contracts/src/privacy/CalyxPrivateEscrow.sol` with 12 passing forge tests over
`CalyxShieldedPoolV3`. It is not live and has no real Spend verifier, browser
UI or encrypted session-detail delivery.

- **Open private session (local contract):** `createSession` pulls `budget`
  tokens and calls `pool.depositLocked` with `lockId = sessionLockId(sessionId)`
  (`bytes32(sessionId + 1)`). Modes are `Invite` (requires non-zero
  `inviteHash = keccak256(abi.encode(worker, salt))`; salt/details off-chain)
  and `Market` (zero invite hash, `minBudget > 0`, `maxBudget >= minBudget`,
  budget within band, public metadata hash). Session participants, budget/band,
  commitment, leaf, metadata hash and timing remain public on-chain. The
  intended encrypted session-detail delivery is not built.
- **Join:** `acceptInvite` checks the salted worker hash; `claimSession` is
  Market-only and disallows the requester as worker.
- **Settle:** `settleSession` requires `Active`, unexpired, envelope purpose
  `"escrow:settle"`, 12 inputs, lock/lockId/leaf binding, `withdrawAmount + fee
  <= budget`; a public payout must pay the assigned worker; in-pool settlement
  (`withdrawAmount == 0`) requires zero fee/recipient and at least one output
  leaf; no-output settlement must spend the full budget. It records the
  nullifier and calls `pool.spend`.
- **Refund:** `cancelOpenSession` (requester, Open) and
  `reclaimExpiredSession` (anyone, Open/Active after expiry, refund always
  requester) call `pool.refundLockedDeposit` and still obey the pool's
  `ragequitDelay`.
- **Target, not implemented:** requester voucher semantics inside escrow,
  encrypted session-detail delivery to the invited worker, viewing-key note
  encryption flow, browser private-session UI, relayed proof submission and the
  full Spend relation that opens the commitment and enforces value
  conservation/limits. Until then session metadata/amounts are public and no
  settlement can run against a real verifier.

### 1.3 `CalyxPasses` (product layer)

Implemented in `contracts/src/privacy/CalyxPasses.sol` and deployed with the pool on Tempo, Robinhood, Giwa and Elysium. A Pass is a value-backed pool deposit with an explicit kind, creator, optional salted recipient hash, expiry and metadata hash. `createPass` pulls the pool token and calls `pool.deposit`; `acceptPass` requires the recipient salt when the Pass is bound; `ragequitPass` forwards the pool's delayed unapproved-deposit ragequit to the creator and requires the exact amount returned. No admin withdrawal exists. Pass kind, amount, creator, recipient hash, accepter and ragequit are public on-chain; the note preimage and salt stay off-chain. The salt is a testnet convenience (a public handoff URL fragment), not a production identity scheme. The contract is tested by `contracts/test/CalyxPasses.t.sol`.

Because the pool has no registered Spend verifier and `CalyxPasses` has no redemption function, an accepted Pass cannot be redeemed or cancelled in the current contract; `/app` therefore disables acceptance and keeps creator ragequit available for unaccepted Passes after the pool ragequit delay while their label is unapproved. Unlocking an accepted Pass would need a new `CalyxPasses` version/redemption flow plus a verifier. Anyone calling `acceptPass` directly on-chain can still lock it permanently in the current contract. Pass kinds are labels on a pool deposit and are **not** linked to a `CalyxEscrow` session, budget or milestone today.

**Local-only `CalyxPassesV3` (chain-31337-gated, undeployed, mock verifier only).** Implemented in `contracts/src/privacy/CalyxPassesV3.sol` with 8 passing forge tests. It calls `pool.depositLocked` with `lock = passes` and `lockId = passLockId(passId)` (`bytes32(passId + 1)`); creates/accepts Passes with optional salted recipient binding; `redeemPass` requires `Accepted`, a 12-input envelope locked to the contract, exact lock id and leaf index, then calls `pool.spend` and marks `Redeemed`; `ragequitPass` (Open, creator-only) and `reclaimExpiredPass` (Open/Accepted after non-zero expiry, anyone triggers, refund always creator) use `pool.refundLockedDeposit`, so v3 ASP approval cannot block refunds. Work kinds remain metadata only and are still not linked to `CalyxEscrow`. No v3 contract is deployed; `/app` still targets deployed v2 and keeps acceptance paused.

The Pass kinds and their current enforcement:

| Pass kind | Visible label | Work required by label | Contract enforcement today |
| --- | --- | --- | --- |
| Gift Pass | `GIFT · no work required` | no | records kind only; no work link |
| Work Payment Pass | `WORK PAYMENT · escrow link pending` | yes | records kind only; not linked to `CalyxEscrow` |
| Milestone Payout Pass | `WORK PAYOUT · escrow link pending` | yes (milestone) | records kind only; not linked to a milestone or escrow |
| Escrow Budget Pass | `BUDGET · escrow link pending` | open-market listing | records kind only; not reserved in `CalyxEscrow` |

Product copy uses the Pass type and action (`Send Pass`, `Open Pass`, `Accept Pass`, `Redeem Gift Pass`) rather than an ambiguous link label; a handoff link is only transport and the UI shows the Pass type and action. Escrow/session linkage for work Pass kinds is planned, not implemented.

## 2. Notes and keys

```text
noteVersion 1 (dev Groth16, testnet-only): Poseidon-BN254 hashes
noteVersion 2 (deployed pool slice):       Keccak-256 hashes; leaf = commitment
noteVersion 3 (local v3, undeployed):      Keccak-256 hashes; leaf = H("CalyxLeaf@3", token, amount, innerCommitment)

ownerKey   = H(spendingKey)
commitment = H(domain, token, amount, ownerKey, blinding, kind, noteVersion)
v3 inner   = H("CalyxNote@3", token, amount, ownerKey, blinding, kind, lock, lockId, 3)
nullifier  = H(commitment, spendingKey, leafIndex)
ciphertext = ECDH(viewing key) + AEAD(note fields)
```

- Keys derive from one fixed wallet signature; signing is deterministic and checked.
- Spending key and note-viewing key are separate. A viewing key decrypts notes but cannot spend or forge nullifiers.
- The viewing key is shareable for audit/disclosure in the SDK design; `/app` does not yet provide a viewing-key export flow. For most disclosures, issue a scoped proof instead of sharing the master viewing key.
- Notes carry `version` and `migrationTag`. **Target, not implemented:** a migration operation spends old-version notes and creates new-version notes so a verifier upgrade does not strand balances. No migration function or flow exists yet.
- **Encrypted note vault (local SDK module):** `packages/shield-sdk/src/vault.ts` encrypts a versioned JSON backup with scrypt (default `N=65536, r=8, p=1`) + ChaCha20-Poly1305, header as AAD, and validates each note's `noteVersion`, token/amount, owner/blinding/kind and optional lock/lockId. The wallet integrates Pass backup and restore and encrypts new local records with a Shield-derived key. The vault is backup-at-rest protection only, with no passkey lock or recovery service.

## 3. Proof envelope and context

Every proof is wrapped in a versioned envelope (implemented in `packages/shield-sdk/src/proofEnvelope.ts` and `contracts/src/privacy/ProofEnvelopeLib.sol`):

```ts
interface ProofEnvelope {
  envelopeVersion: 1;
  proofSystem: { id: string; version: string };   // e.g. dev-groth16@1, transparent-hash@1
  circuit: { id: string; version: string };        // e.g. spend@1, transfer@1
  chainId: number;
  pool: Hex;
  contextHash: Hex;                                // binds reader/expiry/purpose/circuit/etc.
  publicInputs: Hex[];
  proof: Hex;
  noteVersion: number;
}
```

`contextHash = keccak256(abi.encode(domain, reader, expiry, chainId, pool, purpose, circuitId, circuitVersion, statementFields))`.

Rules as intended, with the current gap stated:

- The on-chain pool's `validateEnvelope` checks envelope version, chain id, pool address, required fields, expiry and that the envelope's `contextHash` equals the hash recomputed from its own fields; mismatches reject. Cross-chain/cross-pool replay of the envelope metadata fails because chain id and pool address are checked.
- **Gap (deployed v2):** `IShieldVerifier.verifyProof` receives only `(circuitId, circuitVersion, proof, publicInputs)`. It is not passed `contextHash`, `reader`, `expiry` or `purpose`, so the proof is not cryptographically bound to those fields. A valid proof can be re-wrapped with a different reader, expiry or purpose and a self-consistent context hash unless the circuit/verifier statement includes the context hash. This must be fixed before relying on proof forwarding, reader binding or expiry. **Local v3 seam:** `IShieldContextVerifier` adds `contextHash` as an argument (old `IShieldVerifier` unchanged for deployed ABI); only `MockContextVerifier` exists and the real verifier statement must actually bind it.
- Designated-verifier mode (later): the proof is encrypted or bound to a verifier key so it is verified without becoming a public disclosure. Not implemented.
- Version bumps are explicit: old verifier versions stay accepted only while a `(circuitId, circuitVersion)` mapping is active; the owner controls that mapping immediately, and migration events are planned rather than implemented.

## 4. Proof-system paths (Groth16 selected for v4; WHIR research)

The practical v4 path is direct Groth16 over BN254 with a circuit-specific trusted setup and a roughly 100-bit classical security target (no post-quantum guarantee). Local `CalyxShieldedPoolV4` custody uses a disposable development setup only. Public use requires an independently verified phase 2 ceremony, a reviewed new profile and new pins. WHIR remains a separate transparent research path, not the selected v4 end state:

- no trusted setup and no ceremony keys;
- hash-based sumcheck/commitment scheme over a committed witness vector;
- Reed-Solomon style encoding for proximity/opening checks;
- Keccak Merkle commitments and Fiat-Shamir transcript over domain-separated statements;
- post-quantum orientation: security relies on hash collision/preimage resistance and standard coding assumptions rather than pairing-friendly curves;
- proofs are expected to be large (hundreds of KB), so the OHTTP gateway body cap is raised (`CALYX_MAX_BODY_BYTES`, default 512 KB) and clients would need to batch/split.

**What exists:** a ZKBoo/MPC-in-the-head demo spike (`TransparentHashVerifier`) for a fixed tiny arithmetic circuit, measured in [TRANSPARENT_PROOF_SPIKE.md](TRANSPARENT_PROOF_SPIKE.md). It is not a Spend proof, proves no note relation, and is not registered. A separate local-only v4 prototype in `packages/shield-circuits/v4` implements the Poseidon-tree Spend relation. Its Groth16 custody path uses a disposable setup (about 320k verification gas) and is chain-31337-only; its WHIR research profile verifies seven proofs on Anvil at about 17.25–17.40M gas per proof (~20.6M complete payment). Neither can spend v2/v3 notes, both are unaudited, and WHIR remains far above the gas target. The full transparent Spend relation for the v2/v3 Keccak relation and a viable public deployment remain **not implemented or measured**.

The legacy dev Groth16 `Spend(24)` circuit stays in the repo only as a single-party baseline; it must not hold value and is not registered on any pool. The v4 Groth16 path likewise uses a disposable development key locally. No public registration before an independent multi-party phase 2 ceremony, published transcript/receipts, review and a new immutable verifier/profile.

## 5. ASP, compliance and ragequit

**Deployed today:**

- Token-level issuer freeze/blocklist is respected; the pool cannot override the underlying token.
- Deposits carry a caller-supplied label. The ASP manager/owner can approve or unapprove any label (`setLabelApproved`) and set an append-only `aspRoot` (`setAspRoot`). There is no membership tree, no root expiry, no automated screening and no label enforcement at deposit.
- `spend` checks `approvedAspRoots[aspRootUsed]`, but no approved root or verifier exists at deployment, so no spend is live.
- An unapproved deposit can **ragequit** to the original depositor after `ragequitDelay` with a public event and no ASP signature. **Caveat:** approving the label disables ragequit, so the ASP/owner can block this exit path.
- No admin withdrawal exists. The pool has no pause function and no timelock; owner and ASP powers are immediate. Ownership transfer is two-step, but there is no fee/guard parameter system in the deployed pool.

**Local-only v3 changes (chain-31337-gated, undeployed, mock verifier only):**

- ASP roots carry `aspRootTtl` expiry; `approvedAspRoots` history stays append-only but expired roots fail in `spend`.
- `matureLeaf` + `ragequitWithProof` provide a delayed proof-based exit against a separate mature tree, requiring positive withdrawal and `aspRoot == 0`, sharing the nullifier set and bypassing ASP/label approval. Direct label-gated ragequit is removed. This still needs the real Spend verifier and deployment.
- Verifier/ASP-manager changes are queued behind `configDelay`; ownership acceptance bumps `ownerEpoch` and cancels stale queued actions. Pausing affects deposits only, never spends/exits/refunds. These controls are local and unaudited.

**Design targets, not implemented:**

- An ASP membership tree with bounded root history and events per change; spends prove membership in an approved set.
- On testnet, an ASP policy (e.g. auto-approval after a delay) so both approved and ragequit paths are exercised.
- A timelocked owner guard for fee/fee-recipient/guard increases (deployed v2 has no fee parameters/timelock); the local v3 timelock covers verifier and ASP-manager changes only and is not deployed. The deployed v2 code cannot satisfy "ragequit cannot be blocked" until label approval and immediate powers are redesigned; local v3's proof-based mature exit is intended to satisfy it but is undeployed and lacks a real verifier.

## 6. Withdrawal privacy on transparent chains

A token transfer that leaves the pool is public. The design intends to limit the leak by:

- allowing in-pool work flows to settle note-to-note with no public transfer;
- using fresh session addresses and ERC-5564 stealth addresses for exits;
- relaying exits so the exit address is not funded from a linked wallet;
- splitting and delaying exits where the user chooses;
- showing the anonymity set and the public-transfer warning in the UI.

**Only the fresh per-session worker address, stealth meta-address derivation and relayer for escrow actions are live; pool exits, in-pool work flows, exit splitting/delaying and the anonymity-set UI are not built.** Local-only v3/PassesV3/PrivateEscrow contracts contain the settlement/lock plumbing, but without a real Spend verifier and deployment no in-pool work flow runs; session records and amounts in the local escrow contract are still public. This is stated plainly: privacy ends at the pool boundary when value exits publicly, and a public exit reveals recipient and amount.

## 7. Invariants and current status

Target invariants and what the deployed slice (v2) actually satisfies, with local-only v3 differences called out:

1. **Matching token transfer on deposit:** deployed v2 partially holds — `deposit` measures the token balance delta for `amount`, but does **not** bind `amount` to the inserted `commitment`. **Broken for backing on v2:** a small deposit can insert a commitment opening to a larger value. Local v3 fixes the contract-level leaf binding via an outer leaf (`CalyxLeaf@3`) but is undeployed, unaudited and still needs a real verifier to enforce the opening/value relation.
2. **Nullifier single-use:** holds at the mapping level (`!nullifierSpent[n]` then set under `nonReentrant`) in deployed v2 and local v3; no real verifier exists to bind a nullifier to a real note, so full double-spend soundness is not live.
3. **Proof only against a root in the active window:** `spend` requires `isKnownRoot[root]` over the last 64 roots (duplicate-counted); tested with a mock verifier. Local v3 adds a separate mature root window for proof-based exits, also mock-tested only.
4. **Proof binds chain id, pool, context, circuit version and fee/recipient:** chain id, pool, circuit/version and expiry are checked in envelope validation; deployed v2 does **not** pass context hash/reader/expiry/purpose to the verifier, so binding is incomplete. Local v3's `IShieldContextVerifier` passes `contextHash` but only a mock implements it; fee/recipient and context soundness depend on the unbuilt real Spend relation.
5. **Unapproved deposit cannot be spent except by ragequit:** on deployed v2 no verifier is registered, so no deposit can be spent; label-gated ragequit path exists for unapproved labels. Local v3 removes direct label-gated ragequit and adds a delayed proof-based mature exit (mock-tested only, undeployed).
6. **Ragequit cannot be blocked by ASP or owner:** **does not hold on deployed v2** — approving the label disables ragequit, and owner/ASP powers are immediate. Local v3's proof-based mature exit is designed not to depend on label/ASP approval and `refundLockedDeposit` is lock-only after delay, but v3 is undeployed/unaudited and no real spend proof exists.
7. **No function lets an admin move user notes:** holds for direct token transfers (no admin withdrawal) on v2 and local v3; on deployed v2 the owner can still register an arbitrary verifier immediately, which is a trust assumption over all spends. Local v3 timelocks verifier/ASP-manager changes but is undeployed.
8. **Verifier version mismatch rejects; migration conservation:** unknown `(circuitId, circuitVersion)` reverts; migration is not implemented, so conservation has no live operation to hold over. Versioned note/vault fields exist, but no migration operation does.
9. **ASP root changes are evented and cannot silently shrink a user's set:** events are emitted on v2, but `approvedAspRoots` is append-only (old roots never expire) and label approval can immediately disable ragequit; the stronger property is not met on v2. Local v3 adds root TTL expiry and a label-independent mature exit, but still lacks the ASP membership tree/screening policy and is undeployed.

The default local run passed 146 Foundry tests and skipped the opt-in native proof bridge. The 52 Shield SDK tests, 6 web tests and 12 relay tests cover envelopes, encryption, vault, tree mirrors, proof experiments, finality floors and transport bounds. The browser vault covers v2 Pass records. Separate v4 Groth16 custody and WHIR research runs use a test ledger and disposable setup and cannot spend v2 or v3 notes. See [the build plan](PRIVACY_BUILD_PLAN.md) for the remaining deployment, screening, private escrow, migration and review requirements.
