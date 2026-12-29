# Calyx Shield pool design

This document specifies the Phase 2+ shielded pool, proofs, disclosure and migration. It is a design plus testnet implementation target, not a claim that the pool is production-ready. `CalyxShieldedPool` and `CalyxPasses` are deployed on all four Shield testnets with no Spend verifier registered yet; addresses and operator configuration are in [SHIELD_DEPLOYMENT.md](SHIELD_DEPLOYMENT.md). See [SHIELD_ROADMAP.md](SHIELD_ROADMAP.md) and [WHITEPAPER.md](WHITEPAPER.md).

Testnet only. Tokens have no value. Scope: Tempo Moderato (42431), Robinhood (46630), Giwa (91342), Elysium (99801). BSC (97) stays on Nym.

## 1. Contracts

### 1.1 `CalyxShieldedPool`

One pool per chain and token (or one pool with token-tagged notes; per-token trees keep anonymity sets and asset risks separate). Responsibilities:

- **Deposit:** pull the token (balance-delta check, no fee-on-transfer surprises) and insert a note commitment into an incremental Merkle tree (versioned hash scheme). The commitment is computed off-chain so its preimage never enters calldata. Emit the commitment and a screening label; encrypted note delivery is off-chain/announcer work in progress. A deposit can be screened out by the ASP; it remains ragequittable.
- **Commitment tree:** depth 24, zero leaf = 0, root history ring buffer of the last 64 roots. A proof may use any root in the window so concurrent transactions do not invalidate each other. The dev Groth16 notes use Poseidon-BN254 (`noteVersion` 1); the Phase 2 transparent-path pool core uses Keccak-256 (`noteVersion` 2) so it needs no trusted setup. Both are versioned, and v1→v2 migration spends old notes into new ones.
- **Nullifiers:** `mapping(bytes32 => bool) nullifierSpent`; double-spend is impossible. The dev hash scheme uses `Poseidon(commitment, spendingKey, leafIndex)`; the transparent hash scheme uses the version-2 Keccak equivalent, bound in the proof envelope.
- **ASP registry:** approve/remove labels, publish the ASP root on-chain with an event per change. Spends prove membership in a current approved ASP root. The Phase 2 slice keeps an approved-ASP-root set plus events, not an ASP membership tree; the full Spend relation must define and bind ASP membership, and a bounded ASP root history is part of the hardening work. Deployed pools have no approved ASP root yet.
- **Ragequit:** a deposit whose label is not approved can be withdrawn by the original depositor to the original depositor address after the screening delay. Public event; no ASP cooperation required.
- **Fees:** relayer fee is paid inside the proof as a note or included in the public fee bound to the recipient/relayer in the proof context. A fee cannot exceed the input note value; change is returned as a note to the owner.
- **Versioned verifiers:** `verifyProof(bytes32 circuitId, bytes32 circuitVersion, bytes calldata proof, bytes32[] calldata publicInputs)`; the pool stores the allowed verifier per `(circuitId, circuitVersion)`. Unknown versions revert. This is what makes a proof-system migration possible.
- **No admin withdrawal.** Owner powers are limited to allowlisted verifiers, ASP root updates through the ASP role, fee/guard parameters with timelocks for increases, and pausing deposits (never withdrawals/ragequit).

### 1.2 `CalyxPrivateEscrow`

Separate from the public `CalyxEscrow` so the public escrow's approvals remain auditable and its state machine does not acquire private-circuit coupling.

- **Open private session:** spend cash note(s) into an escrow note committing to token, budget, requester key, worker key or 0 for market, expiry, task hash and fee bps. Invite mode encrypts session details to the worker; market mode publishes only a budget band and task hash.
- **Settle:** verify requester-signed voucher (or private equivalent) and spend the escrow note into worker, fee and change notes. The worker's note is encrypted to the worker viewing key.
- **Refund:** after expiry + grace, spend the escrow note into a change note to the requester.
- **In-pool loop:** budget and payout stay as notes; no public transfer occurs. A worker who wants public funds exits deliberately in a separate withdraw step.

### 1.3 `CalyxPasses` (product layer, deployed testnet contract)

Implemented in `contracts/src/privacy/CalyxPasses.sol` and deployed with the pool on Tempo, Robinhood, Giwa and Elysium. A Pass is a value-backed pool deposit with an explicit kind, creator, optional salted recipient hash, expiry and metadata hash. `createPass` pulls the pool token and calls `pool.deposit`; `acceptPass` requires the recipient salt when the Pass is bound; `ragequitPass` forwards the pool's delayed unapproved-deposit ragequit to the creator and requires the exact amount returned. No admin withdrawal exists. Pass kind, amount, creator, recipient hash, accepter and ragequit are public on-chain; the note preimage and salt stay off-chain. The salt is a testnet convenience (a public handoff URL fragment), not a production identity scheme. The contract is tested by `contracts/test/CalyxPasses.t.sol`.

Because the pool has no registered Spend verifier, an accepted Pass cannot be redeemed yet; `/app` therefore disables acceptance and keeps creator ragequit available for unaccepted Passes after the screening delay. Pass kinds are not secrets where the user needs clarity:

| Pass kind | Label | Work required | Escrow-backed |
| --- | --- | --- | --- |
| Gift Pass | `GIFT · no work required` | no | no |
| Work Payment Pass | `WORK PAYMENT · escrow-backed` | yes | yes |
| Milestone Payout Pass | `WORK PAYOUT · milestone` | yes | yes |
| Escrow Budget Pass | `BUDGET · reserved in escrow` | open-market listing | yes |

Product copy uses the Pass type and action (`Send Pass`, `Open Pass`, `Accept Pass`, `Redeem Gift Pass`) rather than an ambiguous link label; a handoff link is only transport and the UI shows the Pass type and action.

## 2. Notes and keys

```text
noteVersion 1 (dev Groth16, testnet-only): Poseidon-BN254 hashes
noteVersion 2 (transparent path):          Keccak-256 hashes

ownerKey   = H(spendingKey)
commitment = H(domain, token, amount, ownerKey, blinding, kind, noteVersion)
nullifier  = H(commitment, spendingKey, leafIndex)
ciphertext = ECDH(viewing key) + AEAD(note fields)
```

- Keys derive from one fixed wallet signature; signing is deterministic and checked.
- Spending key and note-viewing key are separate. A viewing key decrypts notes but cannot spend or forge nullifiers.
- The viewing key is shareable for audit/disclosure. For most disclosures, issue a scoped proof instead of sharing the master viewing key.
- Notes carry `version` and `migrationTag`. A migration operation spends old-version notes and creates new-version notes, so a verifier upgrade does not strand balances.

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

Rules:

- The on-chain pool recomputes the expected context hash from its own chain id, address, active circuit version and the statement fields; any mismatch rejects.
- Cross-chain and cross-pool replay fails because chain id and pool address are bound.
- Proof forwarding is a choice: a user can produce a proof context addressed to a named reader with an expiry. A relayed proof cannot be re-addressed by the relayer.
- Designated-verifier mode (later): the proof is encrypted or bound to a verifier key so it is verified without becoming a public disclosure.
- Version bumps are explicit: old verifier versions stay accepted only while the migration window is open, and migration events are public.

## 4. Transparent proof path (end state)

The final proof system is transparent and hash-based:

- no trusted setup and no ceremony keys;
- hash-based sumcheck/commitment scheme over a committed witness vector;
- Reed-Solomon style encoding for proximity/opening checks;
- Keccak Merkle commitments and Fiat-Shamir transcript over domain-separated statements;
- post-quantum orientation: security relies on hash collision/preimage resistance and standard coding assumptions rather than pairing-friendly curves;
- proofs are large (hundreds of KB), so the OHTTP gateway body cap is raised (`CALYX_MAX_BODY_BYTES`, default 512 KB) and clients batch/split where needed.

The dev Groth16 `Spend(24)` circuit stays in the repo as a testnet-only baseline for circuit logic and wallet/relayer end-to-end tests. It must not hold value. No trusted-setup ceremony is run before privacy end-to-end testing; if Groth16 remains an end state after the spike, run an own multi-party ceremony with a published transcript and then bind it to a new verifier version.

## 5. ASP, compliance and ragequit

- Token-level issuer freeze/blocklist is respected; the pool cannot override the underlying token.
- Deposits receive a label at deposit time. The ASP approves labels into the association set or leaves them out.
- ASP changes emit events and update an on-chain ASP root with history.
- Spends prove membership in an ASP root; the proof signals which ASP root it used.
- An unapproved deposit can **ragequit** to the original depositor after the delay, with a public event. No admin or ASP signature is needed.
- On testnet the ASP auto-approves after a short delay so the approved and ragequit paths are exercised.
- No admin withdrawal. Owner guard: two-step ownership, timelock for fee/fee-recipient/guard increases, immediate lowering, and ability to pause deposits only. Pausing withdrawals or ragequit is not an owner power.

## 6. Withdrawal privacy on transparent chains

A token transfer that leaves the pool is public. Calyx limits the leak by:

- allowing in-pool work flows to settle note-to-note with no public transfer;
- using fresh session addresses and ERC-5564 stealth addresses for exits;
- relaying exits so the exit address is not funded from a linked wallet;
- splitting and delaying exits where the user chooses;
- showing the anonymity set and the public-transfer warning in the UI.

This is stated plainly: privacy ends at the pool boundary when value exits publicly.

## 7. Invariants and test targets

1. A commitment cannot be inserted without the matching token transfer (balance-delta measured).
2. A nullifier can be spent once.
3. A proof only verifies against a root in the active root window.
4. A proof binds chain id, pool, context hash, circuit version and fee/recipient.
5. An unapproved deposit cannot be spent except by ragequit to the original depositor.
6. Ragequit cannot be blocked by the ASP or owner.
7. No function lets an admin move user notes.
8. Verifier version mismatch rejects; migration conservation holds (sum of old notes = sum of new notes minus fees).
9. ASP root changes are evented and cannot silently shrink a user's set without a visible root change.

Test matrix: forge unit/fuzz tests for pool, private escrow and verifier registry; SDK tests for envelopes, context binding, encryption, tree mirror and migration; anvil end-to-end for deposit → private open → settle → exit/ragequit through the OHTTP relay; chain smoke measurements on Tempo, Robinhood, Giwa and Elysium.
