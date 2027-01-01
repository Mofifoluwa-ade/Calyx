# Local Spend v4 Groth16 experiment

Synthetic data only. `calyx-groth16-dev@2` / `spend@4-groth16-dev-2`
uses envelope v1 and note v4. It is a separate classical BN254 experiment
(roughly 100-bit classical security target; no independent assessment or
post-quantum guarantee). Neither the disposable setup nor this test ledger
is suitable for public registration. No change to the WHIR proof format.

Use Node 24, Foundry, `npm ci` and Circom 2.2.2. The measured compiler is
`circom2@0.2.22` from npm; set `CIRCOM` to its absolute executable path.
From the repository root:

```sh
npm run test:v4:groth16 --workspace=@calyx/shield-circuits -- --constraints
npm run test:v4:groth16 --workspace=@calyx/shield-circuits -- --browser --queued
npm run test:v4:groth16 --workspace=@calyx/shield-circuits -- --conditional
```

The first command runs the shared positive and negative witness cases.
The conditional run uses the same pinned Spend relation twice for each
single-job reservation. See the [conditional escrow notes](../../../../docs/privacy/SHIELD_V4_HANDOFF.md#conditional-escrow-v1-local-experiment).
The second compiles with `--O2`, checks SHA-256 pins for R1CS and WASM,
generates a local power-15 accumulator and a new development phase 2,
and checks the generated verifier runtime hash before testing. An existing
trusted local development phase-2-ready accumulator can be supplied with
`DEV_PTAU`. `DEV_CIRCOM_BUILD` optionally points to a cached directory
containing `spend.r1cs` and `spend_js/spend.wasm`; both pins still apply.
Setup can be slow. Per-run key and runtime hashes are ephemeral. Any circuit
or encoding change requires new versions, pins and a full seven-proof rerun.

`--browser` uses a fresh headless Chrome profile (`CHROME_PATH` outside
the default macOS installation). A loopback server serves a **synthetic**
payment witness, WASM, verification and proving keys. Chrome returns the
proof for the first payment. The runner compares all public signals and
submits the browser proof to Anvil. Chrome's JS heap and Node RSS readings
are samples, not peak prover memory. Never use real wallet inputs here.

`--queued` repeats the seven-proof scenario on a fresh Anvil instance
with one deferred payment at a time. The nullifier is spent immediately.
Until anyone calls `merge`, new deposits and spends are blocked. Pending
deliveries must stay out of the spendable balance. This measures latency
and gas shifting; it does not batch multiple payments. The ledger uses
test-controlled ASP roots and fixed wrapper identities. No production
custody, screening, escrow dispute flow or live browser integration.

### Development profile 2

Circom 2.2.2 `--O2` produces 24,530 constraints, 24,499 wires and the same
20 public inputs. Both output kinds must be in {0, 1, 2}. Input encoding,
note v4, proof envelope v1 and the BN254 assumptions are unchanged. The
constraint suite recomputes the leaf for each positive and negative case.
See `pins.mjs` for the new build hashes. Discard old dev-1 keys and worker
files for new deployments. The earlier rehearsal cannot seed this relation.

The seven-proof immediate-insertion test ledger passed on Anvil with the
dev-2 initial key. Verifier runtime was 4,080 bytes, calls used 319,762–319,763
gas, and the payment used 3,601,781 gas including verification. `pins.mjs`
also records the corresponding verification key and runtime digests. These
are reproducibility checks for a disposable setup only.

### Work Proof development profile 1

`calyx-work-groth16-dev@1` is a separate, off-chain BN254 Groth16 proof
(roughly 100-bit classical target). Circom 2.2.2 `--O2` produces 10,855
constraints and 10,884 wires. Public signals in order: response, settlement
root, scope, minimum, challenge high and low limbs. `work.mjs` pins the
R1CS, WASM and phase-one input; each local setup produces new disposable
keys. No independent phase two or public verifier. Spend dev-2 is unchanged.

```sh
export WORK_DIR=.data/shield-v4/work-local
export DEV_PTAU=.data/shield-v4/rehearsal-15.ptau
node packages/shield-circuits/v4/groth16/work-test.mjs --setup
# Export WORK_PK and WORK_VK from that local setup's printed SHA-256 values.
node packages/shield-circuits/v4/groth16/work-test.mjs --browser
node packages/shield-circuits/v4/groth16/run.mjs --custody --browser
```

Use a new output directory with an existing parent. Set `CIRCOM` as above.
`--custody` uses fourteen Spend proofs, including a two-stage escrow. With
`WORK_DIR` set it also tests Work Proofs over the replayed settlement log.
Add `--wallet` instead of `--browser` for the interactive local wallet.
See [the handoff](../../../../docs/privacy/SHIELD_V4_HANDOFF.md#private-work-proof)
for the trust model and disclosure limits.

In a synthetic run Chrome proved the statement in 26.815 seconds. The
Node-generated JSON envelope was 874 bytes. The negative witness tests
intentionally print Circom constraint errors for altered amounts, keys,
indices, leaves and paths. The reader also rejected changes to the minimum,
reader, root, version and response, plus expired and reused challenges.

### Two-payout minimum and sponsored custody

`calyx-pair-groth16-dev@1` uses a separate local Groth16 setup with the same
BN254 assumptions (roughly 100-bit classical target). Circom 2.2.2 `--O2`
produces 21,078 constraints, 21,130 wires, five public inputs and a response.
The worker proves ownership of two different settled positions with the
same key. The two 128-bit amounts sum to at least the 129-bit threshold.
Two qualifying pairs may overlap. The profile uses a different challenge
domain and response tag 412. A reader must pin the appropriate verification
key and select the statement before accepting any proof.

```sh
export PAIR_DIR=.data/shield-v4/pair-local
node packages/shield-circuits/v4/groth16/pair-test.mjs --setup
# Export PAIR_PK and PAIR_VK from the local setup output.
node packages/shield-circuits/v4/groth16/pair-test.mjs --browser
npm run build --workspace=@calyx/shield-relay
node packages/shield-circuits/v4/groth16/run.mjs --custody --sponsor
```

Use the same `CIRCOM` and `DEV_PTAU` variables as for single-payout proofs.
`--sponsor` sends the first real payment through a disposable OHTTP relay,
gateway and local transaction sponsor. The remaining transactions use Anvil
directly. The fixture cannot establish independent operator privacy.

### Event recovery

`readSparkSnapshot` requests all pool deliveries, lock changes and spends
from the deployment block through one confirmed block in 1,000-block pages.
It checks the block hash again after replay, the pool scope, counters, the
ordered event digest and both tree roots. Each rescan starts from scratch.
This detects inconsistent pages against a trusted checkpoint; a provider
that invents the entire chain view is outside that guarantee. The test
uses one confirmation and approves every inserted leaf; the web wallet
exposes `shieldFinalityConfirmations` and a minimum approved-count floor. A
public deployment needs chain-specific finality and a source of screening
decisions. The workspace exports `@usecalyx/shield-sdk/sparkIndex` pending a new npm release;
note secrets and derived keys stay local.

The scenario uses these public events and locally derived keys to select
inputs. After a refund it rolls Anvil back, rescans and reapplies the refund.

### 31 December 2026: local Anvil results

Both seven-proof runs passed, including recovery after refund rollback.
Chrome generated the first accepted payment proof in 32.218 s (one sample,
136,805,080 bytes used JS heap). The 14 Node proving calls took 17.478–24.735 s
with 396–515 MiB process RSS sampled after proving. Proofs were 256 bytes;
the separate 20 public words add 640 bytes to a raw verifier call.
The verifier runtime was 4,202 bytes, deployment cost 961,819 gas, and the
external call used 319,753–319,754 gas, included in the numbers below.
Each of the 20 independently changed public words was rejected.

| Action | Immediate gas | Deferred submission | Deferred including merge |
| --- | ---: | ---: | ---: |
| Payment | 3,601,760 | 642,955 | 3,691,946 |
| Withdrawal with fee | 615,844 | 615,820 | 615,820 |
| Gift funding | 3,859,901 | 788,064 | 3,950,087 |
| Gift redemption | 3,466,827 | 609,434 | 3,539,090 |
| Work Payment funding | 3,606,759 | 771,024 | 3,696,977 |
| Work Payment settlement | 3,469,842 | 607,470 | 3,542,129 |
| Expired Gift funding | 3,598,872 | 741,492 | 3,671,148 |

Separate eligibility updates, requester release and refund transactions
are excluded. Immediate insertion was cheaper overall for each payment
with outputs. The experiment did not reach a sub-1M complete payment.

### Custody integration

With arbitration enabled, the 14-proof run used a 21,580-byte pool and
4,080-byte verifier. The OHTTP sponsor submitted the first payment for
3,787,121 gas. The fixture checked worker consent, a requester refund award
on a reverted branch, a worker award and ordinary requester release.
Supplying `PAIR_DIR`, `PAIR_PK` and `PAIR_VK` switches the scenario to
18 Spend proofs over three stages (5, 5 and 2 units), plus a two-payout
proof. `WORK_DIR` and its pins additionally exercise the single statement.

Pair setup SHA-256 pins (development only):

| Artifact | SHA-256 |
| --- | --- |
| R1CS | `c347bf7f2f07e1ace2d1997f911b1f83ac16fa8e44f230153730c11488e927ba` |
| Witness WASM | `c7fa9702880a2f38958c7aa9274cf0edf0cbc13ad108f5cab586e86bccbfa7c2` |
| Initial key | `1aabe6f164e84a6276147f1daa20a2ad481f37c1ee4cf7e767a4fceb9aa60f4c` |

The local contribution is random. Pin the resulting proving and verification
keys separately for each setup; the initial key is never a release key.

The expanded fourteen-proof run passed on Anvil with a 20,302-byte pool.
It funded a 12-unit session in two notes, settled 5 and 7 units separately,
and exercised an independent expiry refund on a reverted branch. The first
payment proof took 50.317 s in Chrome (one sample). On a separate branch,
10 units from a direct v2 deposit and 15 from an open Pass were refunded
and recovered as v4 notes. The accepted Pass retained 15 in v2. The adapter
retained zero. These scenarios use synthetic assets and disposable keys.

On 1 January 2027 the dev-2 ten-proof custody run passed. Chrome generated
the payment proof in 45.120 s (one sample), costing 3,787,133 gas on Anvil.
The pool runtime was 18,529 bytes. Verification used 320,048–320,049 gas.
The run checked signed payment requests, encrypted recovery, duplicate leaf
rejection, work acknowledgement, reader-bound settlement receipts, refunds,
rollback recovery and delayed exits. Only the payment proof used Chrome.
The remaining measurements below refer to dev-1.

The dev-1 `--browser --custody` run passed ten real-proof cases, including
the new `work:ack:v1` proof, rejection of invalid and repeated receipts,
and a refund when no receipt arrived. Chrome generated the payment proof in
18.412 s (3,742,399 gas including verification). The pool is 18,167 bytes
and the verifier remains 4,080 bytes. The circuit and its public inputs are
unchanged. See the [receipt protocol](../../../../docs/privacy/SHIELD_V4_HANDOFF.md#local-v4-receipt-and-recovery-protocol).

After the re-audit of `d717ac3`, all nine `--browser --custody` cases passed
with expiring votes, historical root sizes and embedded worker key digests.
Chrome produced the accepted payment proof in 52.191 seconds (3,741,257 gas
including verification). Pool runtime: 16,140 bytes; verifier: 4,080 bytes.
The following measurements describe earlier builds.

An earlier 31 December 2026 `--browser --custody` run (before the audit
quorum/deposit changes) passed all nine real-proof cases on Anvil, including
Chrome's accepted payment proof in 47.527 seconds. Node proving ranged from
22.478 to 98.732 seconds under concurrent load.

After the 31 December audit follow-up (2–10 reviewer quorum with fresh-vote
renewal, minimum deposit, verify-before-mutate and canonical public-input
checks), the local `--custody` scenario passed all nine real-proof cases
again on disposable keys: payment, recovery, withdrawal with fee, Gift
funding/redemption, Work Payment funding/release, expired Gift refund,
event-only recovery after rollback and sparse mature exits. The pool runtime
is 15,989 bytes (7,951,984 deployment gas), and the generated verifier is
4,080 bytes (935,397 deployment gas). Node proving took 16.9–30.4 seconds
in that local run with 391–496 MiB sampled RSS. A fresh `--browser --custody`
rerun after the audit fixes also passed all nine cases: Chrome's accepted
payment proof took 25.608 seconds, and that browser-produced payment used
3,718,731 gas including verification.

| Custody action | Gas including verification |
| --- | ---: |
| Payment | 3,718,767 |
| Withdrawal with fee | 630,595 |
| Gift funding | 3,957,854 |
| Gift redemption | 3,538,907 |
| Work Payment funding | 3,704,640 |
| Work Payment settlement | 3,543,959 |
| Expired Gift funding | 3,652,790 |

Verification alone used 319,771–319,772 gas. Reviewer updates, release,
refund and sparse insertions are separate transactions. These are disposable
local measurements, not a production benchmark. See the
[interactive wallet instructions](../../../../docs/privacy/SHIELD_V4_HANDOFF.md).

`--custody --browser` selects the chain-31337-only `CalyxShieldedPoolV4`
and its separate Gift and Work Payment instances. The recipient redeems
directly by proof. Work requires worker acknowledgement, then requester release.
An expired Gift or unreleased Work Payment refunds publicly to the requester.
Released Work Payments remain reserved for the note holder after expiry.
There is no arbitration. Approval expires after one day. Ordinary unlocked
notes and released Work Payments have a full withdrawal path after seven days via sparse maturity
insertion at their original index. Maturing an individual leaf reveals the
index and can narrow the anonymity set. The local operator approves all
leaves explicitly for the scripted test. `buildScreeningSnapshot` requires
the reviewer to bind decisions to the chain/pool/token scope, block hash,
height, leaf and index. Omitted, pending or blocked entries are ineligible.
No live reviewer is provisioned. The local `--custody` pool configures two
Anvil accounts as reviewers with threshold two; each review snapshot needs
both votes, expires after one day and can be renewed with fresh votes. The
wallet checks the reviewed prefix, bitmap and count and requires two or more approved leaves. `exit-only` replay
needs no reviewer bitmap and returns zero available balance. The pool checks
release at withdrawal. The runner embeds key hashes in `/shield/worker.js`.
A compromised origin can still replace the worker itself. Approval of local
artifacts is for Anvil only; never publish or register them.

### Preparing an independent ceremony

The offline checker is preparation only. No independent ceremony has run.
The current circuit still needs independent review. Any changed
relation needs new pins, profile, setup and full proof runs.

Run `node release.mjs policy.json "$TRUSTED_POLICY_SHA256" "$BUNDLE"` offline
with a separately authenticated policy digest. Policy JSON contains `profile`
(`calyx-groth16-public@N`, positive integer N) and ordered `contributors` and
`reviewers` arrays of Ed25519 public PEM strings. Each group needs at least
two distinct keys, with no overlap. Check identity and independence separately.

* Bundle `phase1.ptau`, `round-N/{receipt.json,receipt.sig,spend.zkey}` for
  each contributor starting at 1, and the last key as `spend.zkey`.
* `release.json` contains `profile`, `policySha256`, and `sha256` mapping each
  filename in `release.mjs`'s `files` list to lowercase hex. `verifier.runtime`
  is raw deployed bytecode. Install solc 0.8.24 before going offline.
* Contributors sign exact receipt bytes and reviewers sign exact release
  bytes with detached raw Ed25519 signatures (`review-N.sig`, starting at 1).
  Example: `openssl pkeyutl -sign -rawin -inkey "$SIGNING_KEY_FILE" -in receipt.json -out receipt.sig`.
  Keep signing keys outside the bundle. Review worker source, embedded pins
  and build provenance before signing. The checker authenticates worker bytes;
  it does not audit their behavior or establish trust in a live origin.
* The checker verifies each contribution prefix, re-exports the verification
  key and Solidity source and compares an offline Forge rebuild of the runtime.
  It never registers a verifier. Policy and signature tests use synthetic
  keys; a complete signed external bundle has yet to be exercised.

Use the [public power-15 transcript](https://circom.info/powersOfTau28_hez_final_15.ptau).
Compile `spend.circom` with the exact pinned compiler and settings above.
Before inviting contributions, freeze and review the circuit and publish
the R1CS, WASM, build instructions, tool versions and hashes. Run these
commands from this directory, using a new output directory for each step:

```sh
node ceremony.mjs init "$R1CS" "$PTAU" round-0
node ceremony.mjs contribute "$R1CS" "$PTAU" round-1 round-0/spend.zkey "$PREVIOUS_SHA256" "$PUBLIC_ALIAS"
node ceremony.mjs verify "$R1CS" "$PTAU" verification round-1/spend.zkey "$ROUND_1_SHA256"
```

Each participant independently rebuilds the circuit, checks the previous
hash against an authenticated publication and contributes on their own
machine. Publish the resulting zkey, receipt and signed hashes; verify the
chain of contributions and each participant's inclusion independently.
Receipts now record UTC time, R1CS digest, Node/platform and snarkjs version
and are written owner-readable, but they are unsigned local records: the
script still cannot certify independence, erasure or attestations. Keep
private randomness off logs, backups and shared machines. Erase local
secrets and retire disposable environments. The setup relies on at least
one honest contributor in each phase. A valid initial file alone provides
no phase 2 security. The script cannot certify independence or erasure.

After multiple independent contributions, publish the reviewed final
transcript, verifying key and generated verifier. Use a new public profile
with reviewed code and artifact pins, rerun all spend cases, then verify
deployed bytecode and chain settings before enabling funding. Never use
development keys or a local-only pool on public chains.
