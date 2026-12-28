# Calyx Shield: in-house privacy for Giwa Sepolia and Robinhood Chain Testnet

> Phases 0 and 1 are built: see [SHIELD_PHASE_0_1.md](SHIELD_PHASE_0_1.md) for what shipped, how to run it and what was measured.

Status: **Phases 0 and 1 built; Phases 2–4 are still a plan**. Targets Giwa Sepolia (91342, OP Stack) and Robinhood Chain Testnet (46630, Arbitrum Orbit / Nitro). Does not use Nym.

## 1. What we are protecting, and from whom

Today every Calyx session is fully public: requester address, worker address, token, budget, cumulative payout, timing. Nym Private Agent Mode on BSC only hid the agent's *network* metadata. Nym could never touch the onchain part. Calyx Shield goes after the onchain part, and replaces the network part with infrastructure we run ourselves.

| Leak today | Who sees it | Shield fixes it in |
| --- | --- | --- |
| Which wallet funded a session | Anyone reading the chain | Phase 2 |
| Which wallet got paid, and that one worker did sessions A, B and C | Anyone | Phase 1 (partly), Phase 2 |
| Budget and payout amounts | Anyone | Phase 3 |
| The agent's or browser's IP, tied to the addresses it reads or sends from | RPC provider, the Calyx API, the local network | Network layer (runs alongside Phase 1) |
| That a person uses Calyx at all | Anyone (pool deposits are public) | Not fixable, by design |

Out of scope: hiding that a session *exists* in "open market" mode (workers need to find it), timing analysis by a global observer, and compromised user devices.

## 2. How other projects do it, and what we take

| Project | Model | What we take | What we avoid |
| --- | --- | --- | --- |
| **Tornado Cash** | Fixed-denomination deposits, Groth16 Merkle-membership withdrawals | Commitment / nullifier / Merkle-root pattern; a root-history window | Fixed denominations (escrow amounts vary); no compliance story |
| **Privacy Pools (0xbow)** | Tornado-style pool. An Association Set Provider (ASP) vets deposits and publishes an approved-set root; withdrawals prove membership in both the state tree and the ASP set. Non-approved deposits can only "ragequit" back to the depositor | ASP root and ragequit. A sensible fit for a Robinhood-branded chain | Letting one ASP silently shrink the anonymity set: we publish ASP changes as events |
| **Railgun** | Shielded UTXO notes in EVM, join-split Groth16 circuits, relayers ("broadcasters") pay gas, spending keys derived from a wallet signature | Variable-amount notes, 2-in/2-out join-split, relayer fee paid inside the proof, signature-derived keys, viewing keys | Railgun's general DeFi adapter surface: we only need escrow |
| **Zcash Sapling** | Notes encrypted to the recipient; light clients download everything and trial-decrypt | Note encryption to a viewing key; scanning that downloads everything and decrypts locally, so reads don't reveal which notes are yours | — |
| **ERC-5564 / ERC-6538 (Umbra and others)** | Stealth addresses from a published meta-address, plus an announcement event | Fresh payout address per session for workers, with no circuit needed | Stealth alone hides nothing about amounts and leaks through gas funding, so we pair it with a relayer |
| **Oblivious HTTP (RFC 9458)** | A relay sees the client IP but not the content; a gateway sees the content but not the IP | Our replacement for Nym on the network side | It is two-party trust, not a mixnet; we state that plainly |
| **Kohaku private RPC (EF research)** | A TEE/ORAM server answers `eth_getProof` without learning which slots were read | Later option for private reads | TEE dependency for now; we use download-everything for pool state instead |

## 3. Architecture

```
 Browser app / agent worker
   │  keys: spending key + viewing key (derived from one wallet signature)
   │  proves locally (snarkjs WASM), scans pool events, decrypts own notes
   ▼
 OHTTP relay  (operator A: sees IP, not content)
   ▼
 OHTTP gateway (operator B: sees content, not IP)
   ├── RPC proxy  → Giwa / Robinhood public RPC
   ├── Tx relayer → submits proofs, pays gas, is paid from inside the proof
   └── Calyx feed API
   ▼
 Onchain, per chain:
   CalyxShieldedPool  — notes, Poseidon Merkle tree, nullifiers, ASP root
   CalyxPrivateEscrow — sessions funded from and paid into the pool
   Verifiers          — Groth16, one per circuit
   ERC-5564 announcer + ERC-6538 registry (Phase 1)
```

### 3.1 Keys

Following Railgun: the user signs one fixed EIP-712 message with their wallet. From the signature we derive:
- a **spending key** on Baby Jubjub (spends notes, signs private vouchers);
- a **viewing key** (decrypts incoming notes; can be shared with an auditor without giving spend rights);
- the **shielded address** `0zk…` = encoding of (spending pubkey, viewing pubkey).

The wallet address and the shielded address are never linked onchain. Agents get keys from an env secret, like they get `CALYX_WORKER_PRIVATE_KEY` today.

### 3.2 Notes

```
note        = (token, amount, ownerPubKey, blinding, kind)   kind ∈ {cash, escrow}
commitment  = Poseidon(token, amount, ownerPubKey, blinding, kind)
nullifier   = Poseidon(commitment, spendingKey, leafIndex)
ciphertext  = ECDH(viewing key) + ChaCha20-Poly1305, emitted with the commitment
```

The pool keeps an incremental Poseidon Merkle tree (depth 24) and the last 64 roots, so proofs don't fail when other transactions land first. Every proof binds `chainId`, the pool address, the relayer address and its fee. That stops cross-chain replay and stops a front-runner from stealing a relayed proof.

### 3.3 Circuits (circom + Groth16)

| Circuit | Proves | Public outputs |
| --- | --- | --- |
| `transfer` (2-in/2-out join-split) | Owns 2 input notes in the tree and the ASP set; outputs balance; fee ≤ inputs | root, ASP root, 2 nullifiers, 2 commitments, token, relayer fee |
| `withdraw` | Same, with one output leaving the pool to a public address | + recipient, amount |
| `openPrivate` | Spends cash notes into one **escrow note** that commits to (budget, requesterKey, workerKey or 0, expiry, taskHash, feeBps) | escrow commitment, expiry, task hash (Phase 2 also publishes the budget) |
| `settlePrivate` | Escrow note exists; requester EdDSA-signed voucher `(sessionTag, cumulative, isFinal, memoHash)`; pays the delta to the worker note, the fee note and the change note | escrow nullifier, new commitments, new escrow commitment if not final |
| `refundPrivate` | `now > expiry + grace` (public `now` checked against `block.timestamp`); requester gets the remainder | escrow nullifier, change commitment |

**Why Groth16 and not Noir/UltraHonk:** verification is roughly 250k gas against the ~1.9M reported for UltraHonk Solidity verifiers. It is also what Tornado, Privacy Pools and Railgun ship. The cost is a per-circuit trusted setup. For testnets we run a small multi-party Phase 2 ceremony on top of the public Perpetual Powers of Tau, and publish its transcript. Both chains are EVM-equivalent and include the BN254 precompiles (0x06–0x08) that the verifier needs. We confirm that with a deploy-and-verify smoke test on each chain in week 1, before writing any more code.

### 3.4 Compliance (Privacy Pools model)

- Every deposit gets a label. The Calyx admin console runs the **ASP**: it approves labels into an association set and publishes the root onchain, with an event for each change.
- Spends must prove membership in the current ASP root. A deposit that is never approved can only **ragequit**, a public withdrawal back to the original depositor.
- Viewing keys allow selective disclosure: a user can prove their history to an auditor without exposing anyone else's.
- On testnet the ASP auto-approves after a short delay, but the code paths are real.

### 3.5 Network layer: what replaces Nym

- **OHTTP relay + gateway** (RFC 9458), with HPKE in both Node and the browser. The relay and the gateway must run on different infrastructure and under different operators, or the split protects nothing. Example: the relay on Fly.io, run by a partner; the gateway on Vercel, run by us.
- Everything the app and the agent need goes through the gateway: RPC reads, the feed, and **proof submission through our relayer**. This also closes the "browser wallet is outside the boundary" gap for private actions. Shielded actions are signed by the derived spending key in the page, not by the injected wallet, so they never touch the wallet's RPC. The wallet is only used for the one-time key-derivation signature and for public deposits.
- **Private reads:** the client downloads the full pool commitment/ciphertext log from the gateway and decrypts locally. It never asks "show me notes for X".
- **Relayer timing:** random 0–60 s submission delay and batching, so the gateway's view of request time doesn't pin down which transaction landed.
- The agent keeps the **enforcing bypass guard**, with the relay host as its only allowed destination.
- Honest limits: OHTTP does not resist two colluding operators or a global timing observer, as a mixnet would. It is cheaper, faster, and fully ours.

## 4. Phases

### Phase 0 — Foundations (1–2 weeks)
- `packages/shield-circuits/`: circom toolchain, Poseidon, Merkle, EdDSA gadgets, circuit unit tests.
- `packages/shield-sdk`: key derivation, note encryption, Merkle mirror, snarkjs proving in Node and in the browser (WASM in a Web Worker).
- Precompile and gas smoke test of a dummy Groth16 verifier on Giwa and Robinhood.
- Threat-model doc and an invariant list for the auditors.

### Phase 1 — Stealth payouts and the network layer (2–3 weeks)
Ships real unlinkability for workers with no circuits.
- Deploy the ERC-5564 announcer and the ERC-6538 registry on both chains (or reuse canonical deployments if present).
- Escrow change: EIP-712 worker authorizations (built as `claimSessionBySig`, `settleSessionBySig`, `releaseClaimBySig`, `withdrawClaimableBySig`), so the relayer pays gas and the fresh worker address never needs ETH from a linked wallet.
- Workers get a new address per session: derived from their session seed for open-market claims, or an ERC-5564 stealth address for pre-assigned sessions. Payouts are credited there and withdrawn by signature; the SDK sweeps them into the pool once Phase 2 exists.
- OHTTP relay, gateway and tx relayer services. The agent worker's `--mode private` gets a second backend: `ohttp` for Giwa/Robinhood, `nym` stays on BSC.
- **Still public after Phase 1:** requester address, amounts, and the session ↔ stealth-address link (but not stealth address ↔ real worker).

### Phase 2 — Shielded pool with shielded funding and payouts (4–6 weeks)
- `CalyxShieldedPool` with `deposit`, `transfer`, `withdraw`, `ragequit`, ASP root, relayer fee.
- `CalyxPrivateEscrow`, a separate contract so the audited `CalyxEscrow` stays untouched: `openPrivate` funds a session from notes; `settlePrivate` / `refundPrivate` pay out as new notes.
- In this phase the **budget and payout amounts stay public**. The open-market work board needs a visible budget, and it keeps the circuits simpler. Requester and worker identities are hidden.
- App: "Private session" toggle on New Session for Giwa and Robinhood; a shielded balance on Wallet; shield/unshield actions; viewing-key export in Settings.

### Phase 3 — Sealed sessions: amounts hidden (4–6 weeks)
- Escrow notes hold the budget. Settlement and refund run entirely in circuit, and the fee is paid as a note to the protocol's shielded key.
- Two discovery modes:
  - **Invite**: a pre-assigned worker; the session is encrypted to the worker's viewing key. Nothing about it is public except its commitment.
  - **Market**: the listing shows a budget band (for example 10–50 USDG), not the exact amount.
- This needs new escrow semantics, so the stale-claim, cancel and grace rules are re-specified as circuit constraints.

### Phase 4 — Hardening (in parallel, then gating)
- Circuit audit plus contract audit (pool, private escrow, verifiers), the same discipline as the three passes CalyxEscrow already had.
- Fuzz tests: nullifier double-spend, root-window expiry, fee/recipient binding, ragequit, the ASP revocation path.
- Published ceremony transcript and reproducible circuit builds.
- Routing report v2 for OHTTP, with the same four sections as the Nym report (flows, source-IP comparison, bypass check, latency).

## 5. Repository changes

| Path | New |
| --- | --- |
| `packages/shield-circuits/` | circom sources, tests, ceremony scripts, built zkeys (with git-lfs or a release download) |
| `contracts/src/privacy/` | `CalyxShieldedPool.sol`, `CalyxPrivateEscrow.sol`, `PoseidonMerkle.sol`, `AssociationSetRegistry.sol`, generated `*Verifier.sol` |
| `packages/shield-sdk/` | keys, notes, encryption, scanner, prover, relayer client |
| `services/shield-relay/` | OHTTP relay, gateway and transaction relayer (proof submission, gas, fee checks and batching join it in Phase 2) |
| `services/agent-worker/` | `ohttp` backend and shielded worker flow |
| `apps/web/` | private session flow, shielded wallet, ASP admin tab, docs |

## 6. Rough costs (to be measured in Phase 0)

| Action | Estimate on L2 |
| --- | --- |
| Groth16 verify | ~250k gas |
| Poseidon Merkle insert, depth 24, in Solidity | ~0.6–1M gas per commitment (both chains are cheap L2s; a Huff/Yul Poseidon or a lean IMT reduces this) |
| Browser proof, 2-in/2-out | a few seconds on a laptop, more on phones |

These are estimates, not measurements.

## 7. Risks and honest caveats

- **Tiny anonymity sets on testnet.** A pool with five users protects nobody. Pooling all tokens per chain into one tree helps; the docs must say so in the UI ("anonymity set: N deposits").
- **Amount fingerprinting in Phases 1–2.** A 37.42 USDG budget is unique. The UI nudges round budgets.
- **Timing.** Depositing then opening a session a minute later links them. The SDK warns, and the relayer adds delay.
- **ASP trust.** Whoever runs the ASP can shrink a user's set. Events plus ragequit make that visible and survivable, but it is a real power.
- **Circuit bugs are fund bugs.** Nothing ships to users before the circuit audit.
- **Regulatory.** Robinhood Chain is aimed at regulated assets. The ASP and viewing-key design is what makes this defensible; dropping it would be a mistake.

## 8. Decisions needed before Phase 0

1. Phase order: ship Phase 1 (stealth + OHTTP) first, or go straight to the pool?
2. Proof system: Groth16/circom (recommended), or Noir if developer experience matters more than gas.
3. Compliance: run the ASP from the admin console (recommended), or a permissionless pool.
4. Who operates the OHTTP relay, so that it is not the same party as the gateway?
