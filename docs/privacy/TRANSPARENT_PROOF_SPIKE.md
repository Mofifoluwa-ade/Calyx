# Transparent hash-based proof spike (Phase 2)

Status: **spike complete, testnet-only, not registered as a Spend verifier.**

## Goal

Exercise the default end-state proof direction — transparent, post-quantum,
no trusted setup — through the same versioned verifier seam the production pool
will use. The spike answers three questions before the full Spend proof is
built:

1. Can we prove and verify a hash-committed arithmetic relation with Keccak
   only (no pairings, no trusted setup)?
2. Does the Solidity verifier fit the `IShieldVerifier` interface and reject
   malformed, tampered and mis-bound proofs?
3. What are the proof size, proving time and on-chain gas baselines?

## What was built

| Piece | Path | Purpose |
| --- | --- | --- |
| Prover/verifier | `packages/shield-sdk/src/zkboo.ts` | ZKBoo (MPC-in-the-head) over the BN254 scalar field, 3 parties, Keccak view commitments, Fiat-Shamir transcript binding circuit id/version, statement hash, repetition index and output shares. |
| Solidity verifier | `contracts/src/privacy/TransparentHashVerifier.sol` | Implements `IShieldVerifier`. Hard-codes circuit id `calyx-zkboo-demo` and version `1`; requires at least 137 repetitions. |
| Demo circuit | `calyx-zkboo-demo@1` | Two private field inputs `w0, w1`; `w2 = w0*w1`, `w3 = w0+w1`, `w4 = w2*w0`, `w5 = w4+w3`; public outputs `[w2, w3, w5]`. Two multiplication gates and two addition gates exercise the full ZKBoo decomposition. |
| Fixture | `contracts/test/fixtures/zkboo-demo-proof.{hex,json}` | Deterministic proof from witness `[3, 5]` (outputs `[15, 8, 53]`). Regenerate with `node packages/shield-sdk/scripts/zkboo-fixture.mjs` from the repo root after building the SDK. |
| Tests | `packages/shield-sdk/test/zkboo.test.mjs`, `contracts/test/TransparentHashVerifier.t.sol` | Accept the valid proof; reject tampered output shares, commitments, seeds and wires, tampered public inputs, wrong circuit id/version, malformed/short/non-canonical proofs. |

### Protocol shape

Per repetition:

- Private inputs are additively shared across three parties and the circuit is
  evaluated in three views.
- Addition gates are local. Multiplication gates use the ZKBoo linear
  decomposition with a mask per party derived from that party's seed.
- The prover commits to all three views with
  `Keccak(domain, party, seed, wires...)`.
- The challenge `e ∈ {0,1,2}` is derived by Fiat-Shamir from the domain,
  circuit id/version, statement hash, repetition index, output shares and
  commitments.
- The prover opens views `e` and `e+1`. The verifier checks their commitments,
  checks output shares sum to the public outputs, and checks view `e`'s gate
  transitions using view `e+1` as the neighbour.
- Soundness is `(2/3)^reps`; 137 repetitions gives about `2^-80`. Privacy is
  2-of-3 (the unopened view remains secret-shared).

## Measurements

Local Foundry EVM and Node 20 measurements for the demo circuit at 137
repetitions (single machine, not a benchmark across the four testnets):

| Metric | Value |
| --- | --- |
| Proof size | 113,984 bytes (137 × 26 words × 32 bytes) |
| JS prove time | ~449 ms |
| JS verify time | ~137 ms |
| Solidity verify gas (Foundry, 137 reps) | 3,198,866 gas |
| Groth16 dev verifier gas (5-input baseline) | far lower, but requires the dev setup that is testnet-only |

The proof is 137 repetitions of a tiny circuit, not a Spend statement. Size and
gas scale with reps and wire count; a production circuit needs a smaller proof
encoding (Merkle/commitment openings, batched checks, fewer words) and a
calldata strategy, especially on L1 gas markets.

## What this is not

- **Not a Spend proof.** The demo circuit has no note commitment tree
  membership, no nullifier derivation, no value conservation, no range checks,
  no token/chain binding and no ASP membership. Those constraints still need to
  be designed and compiled into a circuit.
- **Not registered.** `TransparentHashVerifier` is not wired into the pool or
  `VerifierRegistry`, and the pool still uses the dev `MockShieldVerifier` for
  tests. There is no production spend verifier on any chain.
- **Keccak-in-circuit is unsolved in this spike.** The pool's note version 2
  uses Keccak hashes, so a transparent circuit that proves note commitments and
  nullifiers must either prove Keccak in-circuit (expensive in ZKBoo-style
  boolean/arithmetic circuits) or use a hash-based proof system whose openings
  commit to the Keccak evaluations directly (sumcheck-style committed witness).
  Choosing and measuring that construction is the next design task.
- **Concrete blocker for a production Spend proof.** The deployed notes are
  depth-24 Keccak-v2 notes; a naive ZKBoo circuit for that tree and Keccak
  permutation would multiply wire count, proof size and gas far beyond the
  demo's ~114 KB / ~3.2M gas and the 512 KB OHTTP body cap. The separate
  v4 WHIR experiment uses a different tree and cannot spend these notes; its
  profile 4 Solidity verifier costs about 17.25–17.40M verification gas per
  proof on Anvil and remains research-only. No verifier is registered on the
  deployed pools. New funding and
  acceptance of Calyx Passes are paused in `/app`.
- **Not audited.** Do not treat the demo proof or its measurements as a
  security audit of the prover, the field arithmetic or the Solidity verifier.

## Next steps

1. Define the production Spend relation as a constraint system (note
   commitment, nullifier, Merkle membership, value conservation, range, token
   and chain binding, public outputs and optional exit).
2. Compare two transparent constructions on that relation: ZKBoo/MPC-in-the-head
   over an arithmetic/boolean circuit vs. a hash-based sumcheck with
   Reed-Solomon/Merkle witness openings. Measure proof size, prover time and
   verifier gas.
3. Keep the circuit/version tags and `ProofEnvelope` binding from the spike:
   new proof system or circuit version means a new verifier version, with old
   testnet notes migrated by spending them into the new pool version.
4. Register a transparent Spend verifier only after the relation is complete,
   tested end-to-end with wallet/relay/OHTTP, and reviewed. Until then the
   deployed pools remain deposit/ragequit/Pass-metadata only: no spends, no
   accepted-Pass redemption, and no verifier is registered on-chain.
