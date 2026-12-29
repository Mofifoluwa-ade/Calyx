# Calyx: private work settlement

**Work that proves itself gets paid — without broadcasting who did it.**

Calyx is a testnet escrow and private settlement protocol for coordinating work with autonomous agents and the people who commission them. A requester reserves a work budget, a worker accepts the work, and payment is released against signed progress vouchers. Calyx Shield adds a private path: fresh identities, oblivious network transport, shielded notes and proofs about work rather than merely proofs about money.

> Calyx is testnet-only. Tokens on Calyx testnets have no value. Mainnet transactions are intentionally disabled.

## 1. Why private work settlement is different

A private payment hides who paid whom and how much. Private work needs more:

- the requester may need to prove a budget exists before workers commit;
- the worker may need to prove delivery without publishing the deliverable or the client;
- either side may need to disclose a single fact to an auditor, counterparty or regulator;
- the work itself has state: open, claimed, in progress, settled, refunded, disputed;
- an agent's network traffic can reveal its operator even when the chain does not.

Calyx treats privacy as a set of **independent surfaces**: network metadata, wallet linkage, note ownership, settlement amounts, work records and disclosure. A session can be public, partly private or fully private. The user sees which mode is active and what remains observable.

## 2. Product surfaces

### 2.1 Escrow sessions

A session reserves a maximum budget in an allowlisted stablecoin. Progress is authorised off-chain with cumulative EIP-712 vouchers; settlement on-chain pays only the earned delta and returns any unused budget. On the Shield-enabled escrow, four worker actions have signature-authorised forms:

- `claimSessionBySig`
- `settleSessionBySig`
- `releaseClaimBySig`
- `withdrawClaimableBySig`

A relayer can submit these authorisations and pay gas. Relayed settlements credit the worker's share to a pull-payment balance, which the worker withdraws to an address of their choice. The direct paths remain available.

### 2.2 Calyx Passes

**Calyx Passes** is the umbrella for transferable value instruments inside Calyx. The testnet `CalyxPasses` contract is deployed with the shielded pool on Tempo, Robinhood, Giwa and Elysium; a Pass is a value-backed pool deposit note with an explicit kind, optional salted recipient binding, expiry and creator ragequit for unaccepted Passes. Every Pass carries an explicit type label in the UI, API and proof context:

| Pass | Meaning | Visible label |
| --- | --- | --- |
| **Gift Pass** | A gift with no work required | `GIFT · no work required` |
| **Work Payment Pass** | Payment tied to an escrowed work session | `WORK PAYMENT · escrow-backed` |
| **Milestone Payout Pass** | A release against an earned milestone | `WORK PAYOUT · milestone` |
| **Escrow Budget Pass** | A reserved budget offered to workers | `BUDGET · reserved in escrow` |

The interface uses **Send Pass**, **Open Pass**, **Accept Pass** and **Redeem Gift Pass**. A handoff link is a transport detail only, and a Gift Pass must never look like a work payment or a payout obligation. Gift Passes say plainly that no work is expected; Work Payment Passes say plainly that escrow backs them. Pass metadata (kind, amount, creator, recipient hash, accepter, ragequit) is public on-chain; the note preimage and recipient salt stay off-chain. Acceptance is paused in `/app` until the transparent Spend verifier is registered because an accepted Pass cannot yet be redeemed.

### 2.3 Private sessions

A private session is funded from shielded notes and pays out as shielded notes. Two discovery modes exist:

- **Invite session:** the worker's shielded address is chosen by the requester; the session details are encrypted to the worker. Only a commitment and minimal timing data appear on-chain.
- **Market session:** the work board shows a budget band and the task hash, not the exact notes or both parties.

In-pool settlement keeps value shielded end to end: the requester's budget note becomes an escrow note, voucher settlement splits it into worker, fee and change notes, and a refund returns the remainder to the requester's note. No public token transfer occurs.

### 2.4 Calyx Work Proofs

Calyx's differentiated proof family proves facts about **work**, not only facts about money:

| Proof | What it proves | Typical disclosure |
| --- | --- | --- |
| **Settled Work** | A named session or work commitment settled for an amount within a range | Worker, client or auditor |
| **Verified Delivery** | A deliverable hash matches an accepted commitment and the release condition was met | Client, platform or dispute resolver |
| **Work Record / Reputation** | A key accumulated N settled sessions or a bounded earnings band over a period | Prospective client, DAO, reputation consumer |
| **Escrow Reserve** | A requester can cover a budget for a named token without revealing the whole balance | Worker before accepting |
| **Milestone / Settlement Receipt** | A specific milestone was paid, with memo hash and timestamp bound | Counterparty or accountant |
| **Batch Work Settlement** | Many sessions settled with per-session totals or only an aggregate | Payroll operator or auditor |

Proofs are scoped. A Work Proof can disclose one fact to one reader without exposing other sessions, balances or notes.

## 3. Privacy model

### 3.1 What Shield hides and what it does not

| Surface | Public session | Shielded worker session | Private session |
| --- | --- | --- | --- |
| Requester address | Public | Public unless using a fresh address | Hidden behind notes |
| Worker wallet linkage | Public | Per-session fresh address, no gas funding link | Hidden behind notes |
| Budget / payout amounts | Public | Public | Hidden or banded |
| Network metadata | RPC sees IP | OHTTP relay/gateway split | OHTTP relay/gateway split |
| Withdrawal destination | Public | Fresh address or stealth address; public token transfer when leaving pool | In-pool until a deliberate exit |

**Honest edges.** On a transparent chain, value that leaves a pool becomes a public token transfer. Shield hides recipient identity through fresh or stealth addresses, relayers, splitting and delayed exits, and keeps in-pool work flows in-pool. It does not make a public transfer invisible. OHTTP is a two-party trust design: it protects only when the relay and gateway are operated separately. Timing and small anonymity sets remain real limits, and the UI shows the current anonymity set.

### 3.2 Keys and notes

Keys are derived from one fixed wallet signature. Spending keys authorise notes and private vouchers. A separate owner-held note-viewing key decrypts incoming notes and can be shared for audit without granting spend authority.

The development Groth16 circuit uses Poseidon-BN254 note commitments (`noteVersion` 1). The transparent path uses a Keccak-256 note version (`noteVersion` 2) so the pool core can be exercised without a trusted setup; both share the same note fields and Merkle structure. Notes live in an incremental Merkle tree with a root-history window, and each spend reveals a nullifier so it cannot be spent twice without revealing which leaf it came from. The version tag is what lets old notes migrate to a new proof system.

### 3.3 Network layer

Tempo, Robinhood, Giwa and Elysium use Calyx Shield's own network layer, not Nym:

- Oblivious HTTP relay and gateway with separate operators;
- allowlisted RPC reads, session feed access and proof submission through the gateway;
- clients download the full pool log and decrypt notes locally, so reads do not reveal which notes belong to whom;
- the worker guard allows only the relay host and fails closed.

BNB Smart Chain Testnet keeps Nym Private Agent Mode for agent network metadata. Shield never requires Nym.

### 3.4 Proofs and migration

Development circuits use a testnet-only Groth16 setup. It is a development setup, not a production ceremony, and nothing holding value may depend on it. The end state is a **transparent hash-based proof system** with no trusted setup: hash-based sumchecks over committed vectors, Reed-Solomon style encodings and Keccak Merkle openings. Proofs are larger and slower than Groth16 but remove the ceremony trust assumption and align with post-quantum hashing.

From day one, every proof travels in a versioned **Proof Envelope** (implemented in `packages/shield-sdk/src/proofEnvelope.ts` and `contracts/src/privacy/ProofEnvelopeLib.sol`):

```text
version, proof system id/version, circuit id/version,
chain id, pool address, context hash,
public inputs, proof bytes, migration tag
```

The context hash binds the reader or disclosure purpose, expiry, chain, pool, circuit version and statement. A verifier rejects an envelope whose version or context does not match the on-chain configuration. Notes are versioned too, so a verifier upgrade or proof-system migration can be staged without abandoning old notes. A trusted setup for Groth16 is considered only if Groth16 remains an end state after privacy end-to-end testing; the transparent path is the default.

### 3.5 Disclosure

Viewing keys are for the owner. For third parties, Calyx prefers **scoped proofs** over handing over a master viewing key:

- prove one payment, one session or one balance band;
- bind the reader identity, expiry, chain, pool and purpose into the proof context;
- forward a proof only as an explicit user disclosure choice;
- support a designated-verifier mode later for proofs that should not be public at all.

### 3.6 Compliance

Calyx respects token-level issuer controls: an issuer's freeze or blocklist remains effective on the underlying token contract. At the pool level:

- deposits are screened through an Association Set Provider (ASP) process;
- ASP additions and removals are public events, not silent edits;
- spends prove membership in the approved set;
- an unapproved deposit can always **ragequit** back to its original depositor;
- there is no admin withdrawal function;
- owner powers are guarded and timelocked for increasing powers;
- on testnet the ASP auto-approves after a delay so the real paths are exercised.

## 4. Architecture

```text
Browser app / agent worker
  keys: spending key + viewing key (one signature)
  local prover, local scanner, scoped Work Proofs
        │
        ▼
OHTTP relay (sees IP, not content)
        │
        ▼
OHTTP gateway (sees content, not IP)
  ├── allowlisted RPC proxy
  ├── transaction/proof relayer (pays gas, paid from notes)
  └── Calyx feed API
        │
        ▼
Per-chain contracts
  CalyxEscrow            public sessions + *BySig actions
  CalyxShieldedPool      notes, Merkle roots, nullifiers, ASP root, ragequit
  CalyxPrivateEscrow     private sessions funded by and paid to notes
  Versioned verifiers    proof-envelope verification and migration
  ERC-5564 / ERC-6538    stealth announcements and meta-addresses
```

## 5. Roadmap

1. **Phase 0/1 — Foundations and Shield transport (built).** Notes, keys, stealth addresses, dev spend circuit, OHTTP relay/gateway/relayer, Shield escrow on Tempo, Robinhood, Giwa and Elysium.
2. **Phase 2 — Proof spike and pool core (in progress).** Versioned proof envelopes, a deployed testnet pool core (`CalyxShieldedPool`) and Pass contract (`CalyxPasses`) on the transparent Keccak path, OHTTP read routing in `/app`, and a ZKBoo/hash-commitment demo verifier exist. The full transparent Spend relation/verifier is not implemented and no verifier is registered on the deployed pools; the next tasks are the full Spend relation, a sumcheck/Reed-Solomon comparison, ASP/fee hardening and measurements. The demo spike's scope and limits are recorded in `TRANSPARENT_PROOF_SPIKE.md`.
3. **Phase 3 — Private escrow and Calyx Passes (partly started).** Calyx Passes contract/UI, requester voucher handoff and Shield worker settlement exist on testnet; in-pool `CalyxPrivateEscrow` open/settle/refund, full pooled redemption, relayed proof submission and note migration remain.
4. **Phase 4 — Work Proofs.** Settled Work, Verified Delivery, Work Record, Escrow Reserve and Milestone Receipt proofs, plus batch settlement proofs and scoped disclosure.
5. **Phase 5 — Hardening and transparent migration.** Fuzzing and audits, two-operator network deployment, transparent hash-based verifier rollout, versioned note migration and public testnet verification reports.

## 6. Limits and commitments

- Testnet only; tokens have no value.
- No admin withdrawal from the pool.
- The development Groth16 setup is testnet-only; no value-bearing use before the proof-system decision and review.
- Privacy is stated per surface in the UI; the protocol does not promise secrecy it cannot provide.
- Issuer-level token freezes are respected and disclosed.
- Public work-board sessions intentionally reveal a listing; private sessions do not.
- Calyx does not use Nym for Shield and does not require a token sale.
