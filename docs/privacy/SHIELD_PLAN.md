# Calyx Shield plan

Calyx Shield is Calyx's in-house privacy layer for **Tempo Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia (91342) and Elysium Testnet (99801)**. BNB Smart Chain Testnet (97) keeps Nym Private Agent Mode. Shield does not use Nym. Testnet only; tokens have no value.

This file is the canonical implementation plan and invariant list. Detailed design lives in:

- [WHITEPAPER.md](WHITEPAPER.md) — product and privacy model, Work Proofs, Calyx Passes.
- [SHIELD_ROADMAP.md](SHIELD_ROADMAP.md) — phases, scope and migration plan.
- [SHIELD_POOL_DESIGN.md](SHIELD_POOL_DESIGN.md) — pool contracts, notes, proof envelopes, compliance and withdrawal privacy.
- [SHIELD_PHASE_0_1.md](SHIELD_PHASE_0_1.md) — what is built, deployed, measured and tested now.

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
  CalyxShieldedPool    notes, tree roots, nullifiers, ASP root, ragequit
  CalyxPrivateEscrow   private sessions funded/paid in notes
  Versioned verifiers  proof-envelope verification and migration
  ERC-5564 / ERC-6538  stealth announcements / meta-addresses
```

## 3. Keys, notes and identity

- Keys derive from one fixed EIP-712 signature; wallet signatures must be deterministic.
- Spending key and note-viewing key are separate. The viewing key decrypts notes, never spends, and is shareable for audit/disclosure. Prefer scoped one-fact proofs over handing out the master viewing key.
- Note = `(token, amount, ownerKey, blinding, kind, version)` with a versioned commitment and nullifier. Dev Groth16 notes use Poseidon-BN254 (`noteVersion` 1); the transparent-path pool core uses Keccak-256 (`noteVersion` 2).
- Tree depth 24 with zero leaf 0; root history window of 64 roots; nullifiers permanently spent.
- Notes carry a version/migration tag from day one; v1 notes migrate by spending into v2 notes.

## 4. Proof system and envelopes

- Dev Groth16 `Spend(24)` is **testnet-only**; single-party development setup. No value may depend on it.
- End state: transparent hash-based / post-quantum proofs with no trusted setup (hash-based sumcheck commitments, Reed-Solomon coding, Keccak Merkle openings and transcript). Proof-system decision gate after the Phase 2 spike and privacy end-to-end tests.
- An own trusted-setup ceremony for Groth16 runs only if Groth16 remains the chosen end state after privacy end-to-end testing, with a published transcript.
- Every proof is a versioned `ProofEnvelope`: envelope version, proof-system id/version, circuit id/version, chain id, pool, context hash, public inputs, proof bytes, note version.
- Context hash binds reader, expiry, chain, pool, purpose, circuit id/version and statement fields. Proof forwarding is an explicit user choice; designated-verifier mode is planned.
- OHTTP body defaults are sized for large transparent proofs (`CALYX_MAX_BODY_BYTES`, default 512 KB).

## 5. Compliance and controls

- Respect token-level issuer freeze/blocklist; the pool cannot override it.
- ASP screens deposits via labels, publishes approval/removal as events, maintains an on-chain approved root with history.
- Unapproved deposits can always **ragequit** to the original depositor after a delay; no ASP or owner signature required.
- On testnet the ASP auto-approves after a delay so both paths are exercised.
- **No admin withdrawal.** Owner powers: two-step ownership, verifier allowlist, fee/fee-recipient updates, pause deposits only. Increasing fee powers are timelocked; lowering is immediate.

## 6. Calyx Passes

Umbrella name **Calyx Passes** with obvious labels in UI, API and proof context:

- **Gift Pass** — `GIFT · no work required`; actions `Send Gift Pass` / `Redeem Gift Pass`.
- **Work Payment Pass** — `WORK PAYMENT · escrow-backed`.
- **Milestone Payout Pass** — `WORK PAYOUT · milestone`.
- **Escrow Budget Pass** — `BUDGET · reserved in escrow`.

A handoff link is only transport; a Gift Pass must not look like a work payment or payout obligation.

## 7. Calyx Work Proofs

Differentiated proof family: Settled Work, Verified Delivery, Work Record/Reputation, Escrow Reserve, Milestone/Settlement Receipt and Batch Work Settlement. Each proof discloses one scoped fact to one reader and binds reader/expiry/chain/pool/purpose/circuit version.

## 8. Phases

- **Phase 0/1 (built):** notes/keys/stealth/dev circuit/first verifier, Shield escrow on all four EVM testnets, OHTTP relay/gateway/relayer, worker `shield-*` CLI.
- **Phase 2 (in progress):** versioned proof envelopes + transparent proof spike + pool core with roots/nullifiers/ASP/ragequit/versioned verifiers.
- **Phase 3:** private escrow, Calyx Passes UI/API, browser integration, relayed proof submission, note migration.
- **Phase 4:** Work Proofs and scoped disclosure.
- **Phase 5:** audits/fuzzing, two-operator hosting, transparent verifier rollout and migration.

## 9. Invariants

1. Shield never uses Nym; BSC Nym mode is untouched.
2. Testnet only; mainnet chain ids rejected by deploy scripts.
3. No admin withdrawal of pool notes.
4. Token issuer freeze remains effective.
5. Nullifiers are single-use; roots must be in the active window.
6. Proofs bind chain id, pool, context hash and circuit version.
7. Ragequit cannot be blocked by ASP or owner.
8. Migration conserves value (old notes spent = new notes + fees).
9. Dev Groth16 setup is never used for value.
10. Calyx Passes always display Gift vs Work Payment/Payout type.

## 10. Repository map

| Path | Role |
| --- | --- |
| `packages/shield-circuits/` | circom circuits, dev Groth16 setup, tree mirror, chain smoke |
| `packages/shield-sdk/` | keys, stealth, session keys, notes, relay authorizations, proof envelopes, OHTTP/BHTTP |
| `contracts/src/privacy/` | ERC-5564/6538, dev verifier, pool core, private escrow (Phase 2+) |
| `services/shield-relay/` | OHTTP relay, allowlisted gateway, relayer |
| `services/agent-worker/` | Nym mode on BSC; Shield mode on Tempo/Robinhood/Giwa/Elysium |
| `apps/web/` | public escrow flow; private-session, shielded wallet and Passes UI in Phase 3 |
