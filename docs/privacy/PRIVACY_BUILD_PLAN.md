# Calyx privacy build plan

Status: **testnet-only build plan and exact status record, 30 December 2026.**
This document separates what is deployed, what exists only in local tests, and
what is still missing before Calyx privacy is end to end. It does not claim that
the v3 contracts, private escrow, encrypted note vault or full Spend proof are
live. Testnet tokens have no value.

Scope: **Tempo Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia
(91342) and Elysium Testnet (99801)** use Calyx Shield. BNB Smart Chain
Testnet (97) keeps Nym Private Agent Mode. Shield never uses Nym. Mainnet is
disabled.

## 1. Non-negotiable constraints

1. **Four Shield testnets stay consistent.** Tempo, Robinhood, Giwa and Elysium
   are all Shield-enabled; BSC testnet stays on Nym.
2. **No trusted-setup ceremony before privacy end to end.** The end-state proof
   system is transparent, hash-based and post-quantum oriented. The Phase 0
   Groth16 setup stays a testnet-only baseline and is not registered on a pool.
3. **Deployed v2 contracts stay untouched.** `CalyxShieldedPool` and
   `CalyxPasses` on the four testnets have no Spend verifier registered. `/app`
   Pass acceptance stays paused so a Pass is not locked unredeemable.
4. **Versioned from day one.** Proof envelopes, notes, pool versions, Pass
   wrappers and note vaults carry explicit versions and migration fields.
5. **Honest copy.** Public docs, site copy and whitepaper distinguish deployed,
   built-but-unhosted, local-test-only and unbuilt pieces. No company wording;
   use project/team disappearance wording.
6. **No secrets or generated artifacts committed.** Never commit `.env`,
   private keys, `.DS_Store`, `brand-png/`, `demo/`, `contracts/out/**` or
   `contracts/cache/**`.
7. **Explicit Calyx Passes naming.** Gift vs Work Payment/Payout labels stay
   visible; handoff links are transport only, never work obligations.
8. **No admin withdrawal.** Owner/ASP powers must not create a path to move user
   notes. Pausing, if present, affects deposits only.

## 2. Status matrix

| Piece | Status | Tests / evidence | What it does not do |
| --- | --- | --- | --- |
| `CalyxShieldedPool` (v2) | **Deployed testnet slice** on all four Shield chains | 15 forge tests | No Spend verifier, no ASP root, no deposit-to-commitment binding, no timelock, no deposit pause, no ASP root expiry, label-gated ragequit can be disabled, immediate owner/ASP powers |
| `CalyxPasses` (v2) | **Deployed testnet slice** on all four Shield chains | 8 forge tests | No redemption function; accepted Pass is permanently locked; kinds are metadata only, not linked to `CalyxEscrow`; `/app` acceptance paused |
| `CalyxShieldedPoolV3` | **Built locally, undeployed**; tested only with `MockContextVerifier` | 15 forge tests | No real Spend verifier; no audit; no deployment; no browser integration |
| `CalyxPassesV3` | **Built locally, undeployed**; tested only with `MockContextVerifier` | 8 forge tests | No real Spend verifier; no deployment; does not link work kinds to `CalyxEscrow` |
| `CalyxPrivateEscrow` | **Built locally, undeployed**; tested only with `MockContextVerifier` | 12 forge tests | No real Spend verifier; no deployment; session metadata, budget band and amounts remain public on-chain; no encrypted session-detail delivery or browser UI |
| SDK `poolV3` helpers | **Built locally** | SDK tests, cross-checked fixed vectors against Solidity | No prover or verifier |
| Pass note vault (`apps/web/src/lib/passVault.ts`) | **Integrated in the local wallet build** | Storage, migration and backup tests | Requires matching Shield keys; legacy records stay in plaintext until migrated. No recovery service or passkey lock |
| Versioned proof envelope | **Implemented + tested** | Fixed cross-language vectors | Deployed v2 verifier call does not receive `contextHash`; v3 passes `contextHash` via `IShieldContextVerifier`, but only a mock verifier exists |
| Transparent ZKBoo spike | **Demo spike only** | Forge + SDK tests; 137 reps, 113,984-byte proof, ~3.2M Foundry verify gas | Not a Spend proof, not registered |
| Dev Groth16 `Spend(24)` | **Dev baseline only** | Circuit/verifier tests | Single-party setup; not registered; not used for value |
| Transparent Spend | **V4 research only** | 16 Noir constraint checks, native WHIR proofs and seven real proofs verified in Solidity on Anvil | About 17.25–17.40M verification gas over 3 transactions (profile 4). No public pool has a registered verifier. |
| Hosted two-operator OHTTP relay/gateway | **Missing** | Code + Anvil E2E exist | No public endpoint or separate operators; configured `/app` fails closed |
| Note migration operation | **Missing** | Version tags exist | No v1/v2/v3 migration flow |
| ASP membership tree / screening / timelock rollout | **Partly local only** | v3 timelock, deposit-only pause and ASP root TTL are local tests | Not deployed; no production ASP tree or screening policy |
| Work Proofs / scoped disclosure / designated-verifier mode | **Missing** | Design only | No circuits or verifiers |
| External audit / fuzzing / reproducible build report | **Missing** | Internal unit tests only | Not production-ready |

## 3. Contract versions and why v3 exists

### 3.1 Deployed v2 (unchanged)

`CalyxShieldedPool` and `CalyxPasses` remain as deployed. No verifier is
registered, so `spend` and Pass redemption cannot run. The known blockers are
recorded in [THREAT_MODEL.md](THREAT_MODEL.md) and [SHIELD_POOL_DESIGN.md](SHIELD_POOL_DESIGN.md):
arbitrary deposit commitments are not bound to the deposited amount, owner/ASP
powers are immediate, ASP roots never expire, approving a label disables
ragequit, and accepted Passes cannot be redeemed or cancelled.

### 3.2 `CalyxShieldedPoolV3` (local only, mock verifier only)

Implemented in `contracts/src/privacy/CalyxShieldedPoolV3.sol` with
`IShieldContextVerifier.sol` and `contracts/test/ShieldedPoolV3.t.sol`:

- **Deposit value binding:** the tree inserts an outer leaf
  `keccak256(abi.encode("CalyxLeaf@3", token, amount, innerCommitment))`; the
  note commitment is
  `keccak256(abi.encode("CalyxNote@3", token, amount, ownerKey, blinding, kind, lock, lockId, 3))`.
  A small deposit can no longer insert an unrelated inflated commitment.
- **12 public inputs:** `[root, nullifier, aspRoot, outputLeaf0, outputLeaf1,
  withdrawAmount, recipient, fee, relayer, lock, lockId, depositLeafIndex]`.
  Outputs are full outer leaves.
- **Locked deposits:** `depositLocked` creates a lock-bound deposit with a
  per-lock unique `lockId`; a non-zero `lock` requires `msg.sender == lock`;
  locked spends require the matching lock record and are one-time through the
  shared `consumed` flag. `refundLockedDeposit` is lock-only, delayed and
  shares `consumed`.
- **Proof-based mature ragequit:** `matureLeaf` copies a deposit leaf into a
  separate mature tree after `ragequitDelay`; `ragequitWithProof` requires a
  positive public withdrawal, `aspRoot == 0`, a known mature root and the shared
  nullifier set. It bypasses ASP membership and label approval. Direct
  label-gated ragequit is removed in v3.
- **Timelocked configuration:** verifier changes and ASP-manager changes wait
  `configDelay`; ownership acceptance bumps `ownerEpoch` and invalidates stale
  queued actions. Pausing affects deposits only, never spends or exits.
- **ASP root expiry:** `approvedAspRoots` remains append-only for history, but a
  root fails after `aspRootTtl`.
- **Context binding interface:** `IShieldContextVerifier` receives
  `contextHash`; the old `IShieldVerifier` ABI stays unchanged for the deployed
  pool.

All 15 tests pass locally (`forge test --match-contract ShieldedPoolV3Test`),
but every proof check uses `MockContextVerifier`. The contract is **not
deployed and has no compatible Spend verifier**.

### 3.3 `CalyxPassesV3` (local only, mock verifier only)

Implemented in `contracts/src/privacy/CalyxPassesV3.sol` with 8 passing forge
tests. It wraps v3 locked deposits:

- `createPass` pulls the token and calls `pool.depositLocked`; the note
  commitment must use `lock = passes` and `lockId = passLockId(passId)`
  (`bytes32(passId + 1)`).
- `acceptPass` supports optional salted recipient binding.
- `redeemPass` requires `Accepted`, a 12-input envelope locked to `CalyxPassesV3`,
  the exact Pass lock id and leaf index, then calls `pool.spend`.
- `ragequitPass` (Open, creator-only) and `reclaimExpiredPass` (Open/Accepted
  after non-zero expiry, anyone, refund always creator) use
  `pool.refundLockedDeposit`; v3 ASP approval cannot block them.
- Pass kinds remain metadata labels; work kinds are still not linked to
  `CalyxEscrow`.

This contract is **not deployed**; `/app` still targets the deployed v2
`CalyxPasses` and acceptance stays paused.

### 3.4 `CalyxPrivateEscrow` (local only, mock verifier only)

Implemented in `contracts/src/privacy/CalyxPrivateEscrow.sol` with 12 passing
forge tests:

- One session is funded by one v3 locked deposit with
  `sessionLockId(sessionId) = bytes32(sessionId + 1)`.
- `SessionMode {Invite, Market}`; `SessionState {Open, Active, Settled, Refunded}`.
- `createSession` requires future expiry and non-zero commitment; Invite requires
  a non-zero `inviteHash`; Market requires zero `inviteHash`, `minBudget > 0`,
  `maxBudget >= minBudget` and budget inside the band.
- `acceptInvite` checks `keccak256(abi.encode(msg.sender, salt)) == inviteHash`;
  `claimSession` is Market-only and disallows the requester as worker.
- `settleSession` requires `Active`, unexpired, purpose `"escrow:settle"`,
  12 inputs, lock/lockId/leaf binding, amount/fee within budget, public payout
  to the assigned worker, zero fee/recipient and at least one output leaf for
  in-pool settlement, or full-budget spend with no outputs. It records the
  nullifier and calls `pool.spend`.
- `cancelOpenSession` (requester, Open) and `reclaimExpiredSession` (anyone,
  Open/Active after expiry, refund to requester) call `pool.refundLockedDeposit`
  and still obey the pool delay.

Limits: **undeployed**, mock verifier only, no encrypted session-detail
delivery, and on-chain session metadata, participants, budget/amounts and timing
remain public. The unbuilt full Spend relation must enforce commitment opening,
value conservation, range checks, lock binding and ASP membership.

### 3.5 SDK mirrors and encrypted note vault

- `packages/shield-sdk/src/poolV3.ts` mirrors v3 commitment/leaf helpers, the
  12-input encoder and fixed vectors used by forge tests; exported as `./poolV3`.
- `packages/shield-sdk/src/vault.ts` implements a versioned note vault backup:
  `format = "calyx-note-vault"`, `version = 1`, scrypt (default `N=65536, r=8,
  p=1`, salt) and ChaCha20-Poly1305 with the header as AAD. Notes carry
  `noteVersion` and optional `lock`/`lockId`; decryption rejects wrong
  passphrase, tampering, unsupported format/version and invalid records.
  Exported as `./vault`.
- `/app/wallet` uses AES-GCM with a per-wallet, chain, deployment and token
  HKDF key derived from the unlocked Shield spending key. New v2 funding
  and acceptance are disabled. Matching legacy plaintext records are removed
  only after encrypted storage and readback. Visit each network and unlock
  with the original wallet. Unmigrated records remain exposed.
- Browser export uses the SDK vault. Import requires the passphrase and the
  same wallet keys and deployment. This protects data at rest; unlocked
  browsers and handoff fragments remain sensitive. There is no recovery
  service. Storage migration does not move funds or upgrade a v2 note.
- The wallet shows matching open deposits among the latest 20 Passes separately
  from spendable funds. V2 acceptance stays disabled even if a verifier is
  subsequently registered. V2 has no redemption entry point.

### 3.6 V4 research (local, incompatible with v2 and v3)

`SparkTree` and `SparkPoseidon` match SDK depth-24 vectors. Moving the two
parameter contracts to separate deployments reduced the tree harness init
code from 47,289 to 3,115 bytes. Each parameter deployment takes 44,143 bytes
of init code. The tree checks their combined digest. The optimized
runtime-memory Poseidon lowered the first deposit leaf plus path to
3,459,124 gas, steady single-path insertion to 2,735,941 gas and a
first-time paired two-output path to 3,286,130 gas. These exclude token
transfers, proof checks and full pool accounting. The
tree is abstract and cannot hold tokens. The SDK scanner consumes a complete
confirmed snapshot, checks roots and decrypts matching outputs locally.
Live event indexing, ASP policy and chain reorg handling remain integration work.

`packages/shield-circuits/v4` contains a separate Noir circuit for ownership,
depth-24 pool and ASP paths, mature exits, two output slots, fees, withdrawal,
nullifier, value conservation and wrapper funding. The 12 envelope inputs
are supplemented by the circuit's scope, two context limbs, binding hash
and four lock terms. The lock amount and kind are public. A native ProveKit
experiment uses its own `calyx-whir` descriptor. It cannot verify deployed
v2 or local v3 notes. The Forge integration requires a local native verifier
and explicit FFI opt-in. It cannot run on a public EVM. The native run passed
payment, recipient withdrawal, Gift redemption, Work Payment release, expired
refund and a separate delayed exit. The Forge test checked the first five
flows against a test token and a test-controlled approval root. It left 22
units in the pool after a 59-unit withdrawal, 1-unit fee and 18-unit refund
from a 100-unit deposit. The delayed exit was checked separately in memory.

The separate `calyx-whir-evm@3` profile ran seven proofs through Solidity
on a disposable Anvil chain, without FFI. The sparse R1CS and two-template
matrix layout cut verification from profile 2's roughly 920M gas across 96
transactions to about 26.1–26.2M gas across 3 transactions; profile 3 used
31,478 constraints (59 Poseidon(8) sections account for 27,612, or 87.7%)
and 301,858 sparse entries. Profile 4 keeps the same sparse R1CS, openings
build and constructor pins but packs paired template tags into ten combined
factors and uses dense row/column descriptors for residual entries. The
19,726 effective entries (15,118 residual, 4,608 template) form 1,744
records in 135,941 bytes (94,642 + 41,299) under head
`0x8acdf786bf60950bba73b33570379e75b8ca65054fde6159a33e41b64f718dbb`.
The evaluator precomputes dense weights and uses pointer loops; per-entry
bounds checks are omitted because the immutable hash chain fixes every
chunk, while `packMatrix` validates templates, descriptors, dense indices
and residual chunk placement at build time. The profile 4 seven-proof run
passed payment, recovery, withdrawal, Gift, Work Payment release and expired
Gift refund. Proofs were 121,659–123,941 bytes. Openings cost 8.46–8.61M
gas and matrix evaluation 8.79M gas over two transactions, for
17.25–17.40M verification gas over three transactions plus settlement.
With optimized `SparkPoseidon`, payment settlement is 3.27M gas and a
complete payment is about 20.6M gas. This remains too expensive for ordinary
public rollout, and WHIR soundness-regime choices (capacity-style
conjectured versus proven Johnson bounds) and aggregation still need a
decision. The test ledger has controlled eligibility, synthetic tokens and
fixed wrapper identities. It does not implement a production pool, the v3
contracts or browser proving. See the [reproduction commands and
measurements](../../packages/shield-circuits/v4/README.md).

## 4. Remaining build sequence and gates

### Gate A — Production transparent Spend relation and review (blocker)

Local v4 research now implements a transparent, hash-based Spend relation and
a real Solidity verifier. It cannot be registered yet: verification still
costs about 17.25–17.40M gas per spend (about 20.6M including payment
settlement), production custody and screening are unbuilt, and the proof
system lacks independent review. WHIR soundness regime, target chain, batch
latency and implementation-location decisions remain open. The v3 relation below
remains the compatibility checklist; the v4 prototype uses poseidon trees and
a separate envelope version:

1. depth-24 membership over Keccak outer leaves;
2. note opening with token, amount, ownerKey, blinding, kind, lock, lockId,
   noteVersion;
3. nullifier derivation bound to the note and leaf;
4. value conservation and range checks for two outputs, public withdrawal and
   relayer fee;
5. token/chain/pool/root binding and ASP root membership with expiry;
6. `contextHash` included in the verified statement/Fiat-Shamir transcript;
7. lock record and deposit leaf index binding.

No trusted-setup ceremony. Decide and measure the construction (for example
hash-sumcheck/Ligero/STARK-style commitment; naive ZKBoo for depth-24 Keccak is
not viable). Register nothing until the relation, verifier, proof size/gas
measurements and independent review of the proof system are done.

Exit criteria: SDK prover/verifier, Solidity verifier implementing
`IShieldContextVerifier`, cross-language fixed vectors, tamper/replay tests,
proof size and gas measurements within the OHTTP body cap or an explicit
batching/splitting design, and no mock verifier in the E2E path.

### Gate B — v3 testnet deployment and app integration

Only after Gate A:

1. Deploy `CalyxShieldedPoolV3` and `CalyxPassesV3` on all four Shield chains
   consistently (BSC unchanged on Nym), with a real verifier queued through the
   timelock.
2. Deploy `CalyxPrivateEscrow` if the session flow is ready; otherwise leave it
   local and say so.
3. Wire `/app` to v3 reads, note scanning, prover, vault import/export and
   private session UI; keep the deployed v2 pools readable and unchanged.
4. Re-enable Pass acceptance only when redemption is actually possible and
   tested end to end. Keep Gift vs Work Payment/Payout labels explicit.
5. Exercise note migration from earlier versions without changing user funds;
   document the migration path and test conservation.

### Gate C — Hosted OHTTP two-operator deployment

Publish a relay and gateway run by separate operators with a pinned gateway key
config, fund the relayer test-gas key, and measure source-IP separation, bypass
checks and latency. Until then `/app` keeps failing closed when OHTTP is
configured and using direct RPC when it is not.

### Gate D — Work Proofs, screening and hardening

Implement scoped Work Proofs and designated-verifier mode on the real proof
stack; define a testnet ASP membership tree/policy; add fuzzing and invariant
tests; complete external review; publish measurements and honest anonymity-set
documentation. No mainnet value-bearing use before external review.

## 5. Reproduction

From the repo root (Node 20+ is used for the SDK in this workspace):

```sh
cd contracts
/Users/sage/.foundry/bin/forge test
# Default run: 146 passed, 0 failed, 1 skipped; the native WHIR check is opt-in.
#   ShieldedPoolV3Test 15, CalyxPassesV3Test 8, CalyxPrivateEscrowTest 12,
#   deployed ShieldedPoolTest 15, CalyxPassesTest 8, TransparentHashVerifierTest 6,
#   SparkTreeTest 7, WhirMatrixTest 8.

cd ..
# Use Node 24 for the browser storage tests.
npm run build --workspace @usecalyx/shield-sdk
npm test --workspace @usecalyx/shield-sdk
node --test apps/web/test/passVault.test.mjs
# Local v4 prototype; requires Nargo 1.0.0. Native proof and optional Forge
# integration instructions are in packages/shield-circuits/v4/README.md.
npm run test:v4:constraints --workspace @calyx/shield-circuits
```

All v3 and private escrow tests use `MockContextVerifier`. The v4 experiment
uses a different commitment and tree and cannot enable v3 settlement.

## 6. Definition of done for privacy end to end

Privacy end to end is **not** reached until all of the following hold and are
documented honestly:

- a real transparent Spend verifier for the v3 12-input relation, with
  `contextHash` bound inside the verified statement;
- v3 pool, v3 Passes and private escrow deployed consistently on the four
  Shield testnets with the real verifier registered after the timelock;
- browser note scanning, proving, vault-based encrypted backup/restore and note
  migration exercised end to end;
- at least one in-pool private payment/session settlement that reveals no
  public token transfer, plus deliberate public exit behavior documented;
- hosted two-operator OHTTP with measured source-IP separation;
- Pass acceptance/redemption live with Gift vs Work Payment/Payout labels
  enforced in UI and contracts;
- tests for double-spend, root expiry, fee/recipient/lock binding, ASP root
  expiry, mature ragequit, replay and migration conservation, plus external
  review;
- public docs updated to describe only what is actually deployed and measured.

Until then, the honest summary is: **deployed v2 pool/Pass slice with no
verifier, local v3 contract tests with a mock verifier, browser encryption
and backup for v2 Pass records, experimental v4 circuits, and no hosted OHTTP.**
