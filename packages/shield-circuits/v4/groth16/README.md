# Local Spend v4 Groth16 experiment

Synthetic data only. `calyx-groth16-dev@1` / `spend@4-groth16-dev-1`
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
```

The first command runs the shared positive and negative witness cases.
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

### Event recovery

`readSparkSnapshot` requests all pool deliveries, lock changes and spends
from the deployment block through one confirmed block in 1,000-block pages.
It checks the block hash again after replay, the pool scope, counters, the
ordered event digest and both tree roots. Each rescan starts from scratch.
This detects inconsistent pages against a trusted checkpoint; a provider
that invents the entire chain view is outside that guarantee. The test
uses one confirmation and approves every inserted leaf. A public deployment
needs chain-specific finality and a source of screening decisions.

The scenario uses these public events and locally derived keys to select
inputs. After a refund it rolls Anvil back, rescans and reapplies the refund.
The SDK indexer stays outside the published package allowlist.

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

On 31 December 2026, `--browser --custody` passed all nine real-proof
cases on Anvil. The two extra cases were a released Work Payment exit
after the deadline on a reverted branch, and an unlocked note exit, both
after screening expired. The dedicated Chrome worker produced the accepted
payment proof in 47.527 seconds. The main page heap does not measure worker
memory. Node proving ranged from 22.478 to 98.732 seconds under concurrent
load. The pool runtime was 15,003 bytes (7,685,297 deployment gas), and
the generated verifier was 4,203 bytes (962,023 deployment gas).

| Custody action | Gas including verification |
| --- | ---: |
| Payment | 3,714,395 |
| Withdrawal with fee | 626,257 |
| Gift funding | 3,953,503 |
| Gift redemption | 3,534,509 |
| Work Payment funding | 3,700,289 |
| Work Payment settlement | 3,539,512 |
| Expired Gift funding | 3,648,427 |

Verification alone used 319,764–319,765 gas. Reviewer updates, release,
refund and sparse insertions are separate transactions. These are local
measurements. See the [interactive wallet instructions](../../../../docs/privacy/SHIELD_V4_HANDOFF.md).

`--custody --browser` selects the chain-31337-only `CalyxShieldedPoolV4`
and its separate Gift and Work Payment instances. The recipient redeems
directly by proof. The requester must release Work Payment before redemption.
An expired Gift or unreleased Work Payment refunds publicly to the requester.
Released Work Payments remain reserved for the note holder after expiry.
There is no arbitration. Approval expires after one day. Ordinary unlocked
notes and released Work Payments have a full withdrawal path after seven days via sparse maturity
insertion at their original index. Maturing an individual leaf reveals the
index and can narrow the anonymity set. The local operator approves all
leaves explicitly for the scripted test. `buildScreeningSnapshot` requires
the reviewer to bind decisions to the chain/pool/token scope, block hash,
height, leaf and index. Omitted, pending or blocked entries are ineligible.
No live reviewer is provisioned. `exit-only` replay needs no reviewer bitmap
and returns zero available balance. The pool checks release at withdrawal.

### Preparing an independent ceremony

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
Keep private randomness off logs, backups and shared machines. Erase local
secrets and retire disposable environments. The setup relies on at least
one honest contributor in each phase. A valid initial file alone provides
no phase 2 security. The script cannot certify independence or erasure.

After multiple independent contributions, publish the reviewed final
transcript, verifying key and generated verifier. Use a new public profile
with reviewed code and artifact pins, rerun all spend cases, then verify
deployed bytecode and chain settings before enabling funding. Never use
development keys or a local-only pool on public chains.
