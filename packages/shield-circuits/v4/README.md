# Calyx Shield v4 local Spend tests

For the separate [Groth16 development benchmark](groth16/README.md),
including a Chrome-generated proof and two seven-proof Anvil runs, see
its own setup instructions and measurements. The following sections
describe WHIR.

This experiment uses disposable keys and synthetic notes. It does not use a
wallet provider, RPC credentials, live balances, the v2/v3 contracts, Circom
artifacts or a setup ceremony. Keep personal notes and keys out of this runner.

## Reproduce from the repository root

Use Node 24, Nargo 1.0.0 and `provekit-cli` 1.2.1 on `PATH`. Install the
native CLI with `cargo install --locked --version 1.2.1 provekit-cli`.
The optional Solidity integration also requires Foundry.

```sh
npm ci
npm run test:v4:constraints --workspace=@calyx/shield-circuits
npm run test:v4 --workspace=@calyx/shield-circuits
```

The first command after installation runs Noir directly, including invalid
witnesses that bypass the SDK checks. The second prepares fresh ProveKit
keys from the local circuit, proves the payments and verifies the native
WHIR proof bytes. The SDK's witness checker only runs on the prover side.
The verifier checks the public fields against the expected transaction.
`params.mjs` generates the ignored Noir constants from the pinned Solidity
fixture. The test writes synthetic witnesses to a mode-0600 temporary file
and removes the temporary directory on normal exit. An interrupted process
can leave files behind.

### Optional EVM accounting check

Read the test and bridge before opting into Forge FFI: it permits local
subprocess execution. Run only from a trusted checkout.

```sh
npm run test:v4 --workspace=@calyx/shield-circuits -- --forge
```

The runner passes public outputs to `contracts/test/WhirIntegration.t.sol`.
The test deploys a test token and tree, recomputes roots, checks balances
and spends, and calls the native verifier through `ffi.mjs`. The bridge
looks up proof bytes by digest to keep large proofs off the command line.
Every accepted spend requires native verification and equality of all 20
public fields. Plain `forge test` skips this opt-in test. Its gas numbers
exclude native verification. This test cannot run on a public EVM or Anvil.

In a complete local run, accepted native proofs ranged from 461,508 to
464,196 bytes. Proving took 1.86–3.10 seconds and checking the envelope and
native proof took 0.41–0.50 seconds in that run. Load and hardware affect
these timings. A hex-encoded native proof alone exceeds the relay's default
512 KiB body limit. The CLI and FFI bridge never send it to the relay.

### Separate Solidity verifier experiment

This path requires Python 3, curl, Git, rustup with the pinned nightly,
Foundry (including Anvil) and Node 24. Review `evm/bootstrap.py` and the
pinned third-party sources before running: this builds a research fork of
the prover. Use a fresh directory outside the repository. Initial downloads
and Rust compilation can take a long time. Cache the tool directory between
runs. Run only with synthetic data.

```sh
export CALYX_EVM_TOOLS="$(mktemp -d)"
rustup toolchain install nightly-2026-03-04 --profile minimal
python3 packages/shield-circuits/v4/evm/bootstrap.py "$CALYX_EVM_TOOLS"
npm run build:v4:evm --workspace=@calyx/shield-circuits
npm run test:v4:evm --workspace=@calyx/shield-circuits
# Include Gift, Work Payment, release and refund:
npm run test:v4:evm --workspace=@calyx/shield-circuits -- --passes
```

`build:v4:evm` creates an ignored `target/whir-evm-4-*` directory. It
contains the openings source, initcode, ABI, licenses, build settings,
Calyx verifier and parameter contracts, public matrix chunks and a manifest.
It tests deployment against local Anvil without generating a witness. The
test ledger and the CLI toolchain are excluded. The openings code uses
Solidity 0.8.30, Prague, via-IR and 20,000 optimizer runs. Recompile from
the exported directory to preserve the source paths in Solidity metadata.
The Calyx contracts use the repository's `contracts/foundry.toml`.

`evm/backend.mjs` compiles the unmodified Noir circuit with the pinned
backend's embedded compiler. `bootstrap.py` pads both witness blocks to
at least 2^15 positions. At 2^14 the backend selected different query
counts across rounds, a shape the Solidity generator refuses.
`calyx-whir-evm@4` / `spend@4-whir-evm-4` (default) uses Keccak, 25-byte digests,
deduplicated queries, a planner target of 100 per slot and a proof-of-work
budget of 20 per slot. These are experimental settings. They do not
establish a security level. No independent assessment has been performed.
The measured local binary used rustc 1.99.1 with nightly features enabled
only for `bn254_multiplier`, `skyscraper` and `ntt`. The clean bootstrap
selects upstream's nightly toolchain; that fresh build remains untested.

Profile 3 skips Gaussian elimination (`CALYX_SPARSE_R1CS=1`) to keep the
31,478 constraints and 301,858 R1CS entries sparse instead of expanding
the 1,045,735 entries of the eliminated profile 2. `bootstrap.py` also
installs `evm/layout.rs`. That pass permutes rows and witness columns,
leaving the public prefix and both commitment blocks intact. It aligns 59
identical Poseidon sections into slots, with two templates selected by
block length, and preserves consecutive multi-output witness builders.
`packMatrix` checks every copy in each template against that multiset
before emitting it. The 59 copies become two template entries; the tag's
high bits select the copy sum and its low bits select one matrix block.
The compact stream has 24,838 entries with two-byte row and column fields.
It is 183,486 bytes, fits in two chunks below the 96 KiB contract limit,
and is hash-chained under the pinned matrix head. `--compact` selects the
profile 3 build; `--baseline` selects profile 2.

Profile 4 keeps the same sparse R1CS, openings build and constructor pins
but packs the matrix more compactly. Paired template tags collapse to 10
combined factor tags. Residual entries use dense row and column descriptors
stored once at the start of the first chunk; template entries keep local
16-bit/8-bit coordinates. The 19,726 entries (15,118 residual and 4,608
template) are grouped into 1,744 coefficient records and packed into two
chunks of 94,642 and 41,299 bytes, 135,941 bytes total, under the pinned
matrix head. The evaluator expands small weight tables, precomputes dense
row/column weights, and uses a pointer-based loop instead of high-level
field arrays. Runtime entry bounds checks are omitted because the immutable
hash chain fixes every chunk; `packMatrix` validates all templates,
descriptors, bounds and dense indices at build time. Any change to layout,
templates, packing or pins requires a new version and a new complete proof
run.

The test ledger also pairs two output insertions in its tree. The generic
`_appendPair` finds the first common ancestor of the two consecutive
indices, computes that shared path once, and leaves the same root and
frontier as two separate insertions. With the optimized `SparkPoseidon`,
the steady single-path tree cost is about 2.74M gas and the paired
two-output path is about 3.29M gas for a first-time pair.

`CalyxProfile4WhirVerifier` checks the openings contract's runtime code
hash at construction. It binds the complete matrix to a hash chain starting
at `matrixHead`. The first transaction checks the proof's openings and
emits the outstanding matrix evaluation. Each subsequent `advance` checks
the exact next chunk, the claim hash and the running sum. The pool accepts
a 32-byte proof digest only after the last sum matches and all 20 expected
fields match. A recorded result can be queried repeatedly; the spending
pool must enforce current roots, expiry, wrapper rules and single use.
The earlier `CalyxCompactWhirVerifier` and `CalyxWhirVerifier` contracts
remain for differential comparison; only the profile selected by the build
pins is installed.

The test sends transactions only to its own loopback Anvil instance. It
uses a disposable token, latest-root-only test ledger, test-controlled
eligibility and fixed wrapper identities. No FFI runs inside the EVM.
The constructor rejects any openings runtime other than the pinned build.
Both the compiled matrix head and the constructor parameters are fixed
before proving starts. A public deployment would need independently reproduced
and reviewed pins for the exact runtime and circuit, durable distribution
of all chunks and public-chain size, fee and liveness checks. Never take
these pins from a submitted proof. The WHIR formats cannot be mixed.

### Measured on disposable Anvil, Prague rules

The pinned seven-proof run passed payment, recipient recovery and withdrawal,
Gift funding and redemption, Work Payment funding and release, and funding
an expired Gift followed by a public refund. The test rejected changed proof
bytes, public fields, context, matrix data, claims, funding amount, wrong
release caller, incomplete verification, replay, redirection and early or
repeated refunds. It does not exercise production Pass or escrow contracts.

| Measurement | Local result |
| --- | ---: |
| Openings runtime / deployment gas | 23,578 bytes / 5,129,587 |
| CalyxProfile4 verifier runtime / deployment gas | 11,449 bytes / 2,764,707 |
| Proof bytes / proving time | 121,659–123,941 / 16.1–28.8 s |
| Openings check | 8,457,514–8,612,421 gas |
| Matrix data per proof | 135,941 bytes in 2 transactions (94,642 + 41,299) |
| Matrix verification | 8,791,551–8,791,887 gas |
| Largest matrix transaction | 7,115,547 gas |
| Payment / withdrawal settlement | 3,273,559 / 306,878 gas |
| Gift funding / redemption settlement | 3,524,749 / 3,150,230 gas |
| Work funding / release settlement | 3,288,691 / 3,153,305 gas |
| Expired Gift funding settlement | 3,281,927 gas |

Each proof required **3 verification transactions and about 17.25–17.40
million gas**, plus settlement. A complete payment cost about 20.6 million
gas. Profile 4 roughly halves the profile 3 matrix cost (17.57M to 8.79M
gas) and reduces verification from about 26.1–26.2M gas; compared with
profile 2's roughly 920 million verification gas, it is about a 98.1%
reduction. It is still too expensive for ordinary public-chain use. The
public matrix is identical across spends yet submitted with every proof.
The remaining costs are dominated by the generated openings verifier
(8.46–8.61M gas), matrix evaluation (8.79M gas), and tree settlement
(about 3.27M gas for a payment). Naive batching does not amortize per-proof
challenges; further savings require smaller entries, bytecode-resident
matrix storage, WHIR parameter/codegen improvements under an explicit
soundness regime, or folding/recursive verification. Do not assume this
build is deployable everywhere. The test ledger's paired tree insertion is
not a production pool or fee policy. Do not register this profile on a
public pool. The raw proof fits within the default relay body limit even as
hex in this run, but no staged relay integration was tested. Public amounts
at entry and exit, public locks, gas payers, timing and a small set of
possible senders can still identify participants.

### Why gas is still high

1. **Openings verification (8.46–8.61M gas).** The generated verifier
   performs BN254 field arithmetic and Merkle opening checks in the EVM.
   Parameter retuning can lower this, but the soundness regime dominates:
   capacity-style conjectured proximity parameters were disproven in 2025
   (Crites–Stewart). Under proven Johnson-bound parameters, the WHIR PCS
   alone is estimated at 5.65M gas at 2^22 and roughly 3.1–4.2M at 2^15.
   Reaching under 2M for a single spend appears possible only under
   conjectured/capacity-style parameters; proven Johnson parameters point to
   roughly 4–6.5M, and under 2M per user requires aggregation.
2. **Matrix evaluation (8.79M gas).** The sparse R1CS has 31,478 constraints
   and 301,858 entries; 59 Poseidon(8) sections account for 27,612
   constraints (87.7%). Profile 4 compresses these to 19,726 effective
   entries (15,118 residual plus 4,608 merged-template entries) in 135,941
   bytes. Calldata alone is about 2.17M gas at 16 gas/nonzero byte, before
   modular arithmetic, memory and hash-chain checks. Bytecode-resident
   storage may remove calldata cost but not the arithmetic.
3. **Tree settlement (about 2.74M for a steady path; 3.27M payment).**
   Poseidon(8) costs about 112.8k gas per hash in the tree harness, so a
   depth-24 path is expensive. Queued batch insertion can amortize this part
   but delays spendability until a permissionless merge.

Any changed circuit, layout, descriptor, matrix encoding, openings bytecode
or soundness parameter requires a new profile/version/pins and a complete
seven-proof rerun; do not silently weaken soundness or zero knowledge to hit
a gas target.

## Statement and limits

Envelope v1, system `calyx-whir@1`, circuit `spend@4-whir-1`, note v4.
The first 12 public fields follow `sparkStatement.ts`. Then come pool scope,
the high and low 128-bit limbs of the context hash, a domain-409 Poseidon
binding, and wrapper address, ID, amount and kind. All four lock fields must
be zero for a regular spend. The purpose commits to the action, ordered
encrypted deliveries, deadline and refund address. Changing the circuit,
transcript or encoding requires a new version.

The local scenario deposits 100, pays 60 with 40 change, then withdraws 59
with a fee of 1. Change funds a Gift Pass of 10, a Work Payment Pass of 12
and an expired Gift Pass of 18. The EVM accounting check ends with a reserve
of 22. A separate native mature exit withdraws 10, leaving 12.
The recipient checks a decrypted note against its actual leaf and owner.
A sender can still withhold a usable ciphertext. A recipient must check
delivery before relying on a payment. The test approves every note; there is
no production screening, finality, dispute policy or migration. Lock terms,
withdrawals, refunds, timing and public addresses are observable.

The native backend and application circuit are unaudited here. Delivery
uses secp256k1. There is no end-to-end post-quantum guarantee, browser
prover or production deployment. Do not register this experiment.
