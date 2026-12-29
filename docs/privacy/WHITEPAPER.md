# Calyx: private work settlement

**Work that proves itself gets paid — without broadcasting who did it.**

Version 0.9 · public testnet draft · 29 December 2026

Calyx is a testnet escrow and private settlement protocol for coordinating work with autonomous agents and the people who commission them. A requester reserves a work budget, a worker accepts the work, and payment is released against signed progress vouchers. Calyx Shield adds a private path: fresh workers, oblivious network transport, shielded notes and, on the roadmap, scoped proofs about work rather than only proofs about money.

> Calyx is testnet-only. Tokens on Calyx testnets have no value. Mainnet transactions are intentionally disabled. No external audit has been completed. What is live, partial or unbuilt is stated below. The full trust and failure analysis is in [THREAT_MODEL.md](THREAT_MODEL.md).

## 1. Why private work settlement is different

A private payment hides who paid whom and how much. Private work needs more:

- the requester may need to prove a budget exists before workers commit;
- the worker may need to prove delivery without publishing the deliverable or the client;
- either side may need to disclose a single fact to an auditor, counterparty or regulator;
- the work itself has state: open, claimed, in progress, settled, refunded, disputed;
- an agent's network traffic can reveal its operator even when the chain does not.

Calyx treats privacy as a set of **independent surfaces**: network metadata, wallet linkage, note ownership, settlement amounts, work records and disclosure. A session can be public, partly private or, on the roadmap, fully private. This paper states which surfaces are actually live today and which are design targets.

## 2. Product surfaces

### 2.1 Escrow sessions — live, public

A session reserves a maximum budget in an allowlisted testnet stablecoin. Progress is authorised off-chain with cumulative EIP-712 vouchers; settlement on-chain pays only the earned delta (net of the protocol fee) and returns any unused budget. The session, parties, amounts, task hash and settlements are public on-chain.

On the Shield-enabled escrow on Tempo, Robinhood, Giwa and Elysium, four worker actions have signature-authorised forms:

- `claimSessionBySig`
- `settleSessionBySig`
- `releaseClaimBySig`
- `withdrawClaimableBySig`

A relayer can submit these authorisations and pay gas. Relayed settlements credit the worker's share to a pull-payment balance, which the worker withdraws by signature to an address of their choice. Direct paths remain available. A relayer cannot change the action, recipient, amount, nonce or deadline. The requester signs settlement vouchers off-chain; for browser handoff the voucher travels in a URL fragment and is never sent to Calyx servers. The worker or relayer still submits settlement on-chain, so settlement remains public. See [THREAT_MODEL.md](THREAT_MODEL.md#3-public-and-private-surfaces-today).

### 2.2 Calyx Passes — deployed testnet wrapper, not full product yet

**Calyx Passes** is the umbrella for transferable value instruments inside Calyx. `CalyxPasses` is deployed with `CalyxShieldedPool` on Tempo, Robinhood, Giwa and Elysium. A Pass is a value-backed pool deposit plus a public metadata wrapper: kind, amount, creator, optional salted recipient hash, expiry, metadata hash, commitment, leaf index, accepter and ragequit state are public on-chain. The note preimage and recipient salt stay off-chain; the salt is carried in a URL fragment.

Every Pass carries an explicit type label in the UI and documentation:

| Pass | Meaning | Visible label | Contract enforcement today |
| --- | --- | --- | --- |
| **Gift Pass** | A gift with no work required | `GIFT · no work required` | Records kind only; no work link |
| **Work Payment Pass** | A payment label for work | `WORK PAYMENT · escrow link pending` | Records kind only; **not linked to `CalyxEscrow`** |
| **Milestone Payout Pass** | A payout label for a milestone | `WORK PAYOUT · escrow link pending` | Records kind only; **not linked to a milestone or escrow** |
| **Escrow Budget Pass** | A budget label offered to workers | `BUDGET · escrow link pending` | Records kind only; **not reserved in `CalyxEscrow`** |

Planned action names are **Send Pass**, **Open Pass**, **Accept Pass** and **Redeem Gift Pass**. The current testnet UI has Create Pass, Copy recipient-bound handoff, Accept Pass (disabled while no verifier exists) and Ragequit Pass. A handoff link is only transport; a Gift Pass must never look like a work payment or a payout obligation. Right now, Pass kinds are metadata: the contract does not bind a Work Payment, Milestone Payout or Escrow Budget Pass to a session, budget or milestone. "Escrow link pending" is deliberate wording until that binding exists.

`createPass` pulls the token from the creator and calls `pool.deposit`. `acceptPass` verifies the recipient salt when bound. `ragequitPass` is callable only by the creator while the Pass is Open, after the pool's ragequit delay, and only while the deposit label is unapproved; it forwards the exact amount returned by the pool. There is no admin withdrawal.

**Acceptance is paused in `/app`** because no Spend verifier is registered on the deployed pools and `CalyxPasses` has **no redemption function at all**: an accepted Pass cannot be redeemed by the current contract, and the creator also loses ragequit once it is accepted. Unlocking an accepted Pass would require both a Spend verifier and a new `CalyxPasses` version/redemption flow. Anyone can still call `acceptPass` directly on-chain; do not accept a Pass. Expiry only blocks acceptance after the timestamp; it does not refund an Open Pass automatically.

### 2.3 Private sessions — designed, not built

The target is a private session funded from shielded notes and paid out as shielded notes:

- **Invite session:** the worker's shielded address is chosen by the requester; session details are encrypted to the worker. Only a commitment and minimal timing data appear on-chain.
- **Market session:** the work board shows a budget band and the task hash, not the exact notes or both parties.

In-pool settlement would turn the requester's budget note into an escrow note, split it into worker, fee and change notes on voucher settlement, and return the remainder to the requester on refund, with no public token transfer. `CalyxPrivateEscrow` is **not implemented or deployed**; none of this runs today.

### 2.4 Calyx Work Proofs — designed, not built

The differentiated proof family is intended to prove facts about **work**, not only facts about money:

| Proof | What it would prove | Typical disclosure |
| --- | --- | --- |
| **Settled Work** | A named session or work commitment settled for an amount within a range | Worker, client or auditor |
| **Verified Delivery** | A deliverable hash matches an accepted commitment and the release condition was met | Client, platform or dispute resolver |
| **Work Record / Reputation** | A key accumulated N settled sessions or a bounded earnings band over a period | Prospective client, DAO, reputation consumer |
| **Escrow Reserve** | A requester can cover a budget for a named token without revealing the whole balance | Worker before accepting |
| **Milestone / Settlement Receipt** | A specific milestone was paid, with memo hash and timestamp bound | Counterparty or accountant |
| **Batch Work Settlement** | Many sessions settled with per-session totals or only an aggregate | Payroll operator or auditor |

**Work Proofs are snapshots, not holds.** A proof can show that a session settled or that a note existed at the time of proof; it does not lock funds, stop a later spend, or prove that funds are still unspent unless the statement explicitly checks the live nullifier set. A settlement receipt proves that a settlement happened, not that the worker still holds the money. Proofs are not implemented yet; no verifier or Work Proof circuit exists on-chain.

## 3. Privacy model

### 3.1 What Shield hides and what it does not

| Surface | Public session | Shielded worker escrow (live) | Pool / planned private session |
| --- | --- | --- | --- |
| Requester address | Public | Public unless using a fresh address | Target: hidden behind notes; not live |
| Worker wallet linkage | Public | Per-session fresh address; wallet key signs one local message; gas paid by relayer | Target: hidden behind notes; not live |
| Budget / payout amounts | Public | Public on the escrow; public token transfer on withdrawal | Deposits are public on-chain. In-pool settlement is a target, not live; public exits reveal recipient and amount |
| Network metadata | RPC sees IP | OHTTP relay/gateway split when configured; relay/gateway hosting pending | Same transport target; not yet hosted |
| Withdrawal destination | Public | Chosen by worker; fresh address or stealth address; public token transfer | Public at exit; privacy ends at the pool boundary when value leaves |
| Work details | Title/description local; task hash public | Same | Invite/session encryption designed, not built |

**Honest edges.** On a transparent chain, value that leaves a pool becomes a public token transfer. Calyx does not make a public transfer invisible. Shield hides recipient identity only through fresh or stealth addresses, relaying, splitting and delaying exits where those controls exist, and by keeping work flows in-pool when that path is built. Today the browser does not show an anonymity set or automate exit splitting/delaying; those are planned. OHTTP is a two-party trust design: it protects only when the relay and gateway are operated separately, and hosted relay/gateway endpoint deployment is still pending. When OHTTP is configured, `/app` chain reads and Shield worker actions go through it and fail closed on key/transport errors; page loads, Next.js API routes, injected-wallet transaction submission, wallet RPC and the owner admin console stay outside OHTTP. When it is unset, `/app` uses direct RPC.

### 3.2 Keys and notes

Keys are derived from one fixed wallet signature in the browser and held in memory for that tab. Spending keys authorise notes and private vouchers. A separate owner-held note-viewing key is intended to decrypt incoming notes and be shareable for audit without spend authority; `/app` does not yet provide a viewing-key export flow.

The deployed pool uses Keccak-256 note commitments (`noteVersion` 2):

```text
NOTE_DOMAIN = keccak256("CalyxNote@2")
commitment  = keccak256(abi.encode(NOTE_DOMAIN, token, amount, ownerKey, blinding, kind, NOTE_VERSION))
```

The Phase 0 development circuit uses Poseidon-BN254 commitments (`noteVersion` 1) with a testnet-only Groth16 setup. That circuit exists as a development baseline and is **not registered** on the deployed pool; the pool rejects anything except note version 2. Notes live in an incremental Merkle tree of depth 24 with a 64-root history window; a spend is designed to reveal a nullifier so the same note cannot be spent twice without revealing which leaf it came from. Note version and migration tags exist so a verifier upgrade can be staged, but a migration operation is not implemented.

Pass note preimages are stored in browser `localStorage` unencrypted; there is no encrypted backup or recovery service. Clearing browser storage loses the note. See [THREAT_MODEL.md](THREAT_MODEL.md#6-known-gaps-and-blockers-before-privacy-end-to-end).

### 3.3 Network layer

Tempo, Robinhood, Giwa and Elysium use Calyx Shield's own network layer, not Nym:

- Oblivious HTTP (RFC 9458) relay and gateway, intended to be run by **separate operators**. The relay sees client IP and ciphertext; the gateway sees request content and the relay's IP; neither should see both.
- Allowlisted JSON-RPC reads (`/rpc/<chainId>`), worker action submission and the relayer live behind the gateway. The browser reads chain state through OHTTP when configured; clients are designed to download pool logs and decrypt notes locally.
- The agent worker guard allows only the relay host and fails closed. In `/app`, reads fail closed when OHTTP is configured but key loading or transport fails, instead of silently falling back to direct RPC.
- The gateway key config must be pinned out of band (`NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG`). If it is omitted, the browser fetches the key config through the relay, which trusts the relay not to substitute its own gateway key.
- OHTTP adds no padding or batching today: the relay can see ciphertext size and timing. Hosted relay/gateway deployment is pending; without it `/app` uses direct RPC and direct wallet paths.

BNB Smart Chain Testnet keeps Nym Private Agent Mode for agent network metadata. Shield never requires Nym. Nym hides IP/RPC destinations from network observers; it does not hide on-chain addresses, amounts or settlements. See [README.md](README.md).

### 3.4 Proofs and migration: what exists and what does not

**Exists (testnet):**

- Versioned `ProofEnvelope` (SDK and `ProofEnvelopeLib`) with envelope version, proof-system id/version, circuit id/version, chain id, pool, reader, expiry, purpose, note version, public inputs, proof bytes and a context hash. The contract checks envelope version, chain id, pool, required fields, expiry and recomputes the context hash. Cross-language fixed vectors are tested.
- A transparent ZKBoo/hash-based **spike** (`TransparentHashVerifier`) implementing `IShieldVerifier` for the fixed `calyx-zkboo-demo@1` arithmetic circuit: 137 repetitions, `(2/3)^137 < 2^-80` soundness, Keccak view commitments and Fiat-Shamir. Local measurements: 113,984-byte proof, about 449 ms JS prove, about 137 ms JS verify, 3,198,866 verify gas logged by the Foundry test (7,934,996 total test gas). It is **not** a Spend proof and is **not registered**.
- Testnet-only Groth16 `Spend(24)` circuit and dev verifier as a baseline; the setup was run by one party and is not trustworthy for value. It is not registered as a pool Spend verifier.

**Does not exist yet:**

- The full transparent Spend relation and verifier: depth-24 Keccak-v2 note membership, nullifier derivation, value conservation, range checks, token/chain binding, ASP membership, fee/recipient binding. A naive ZKBoo circuit for depth-24 Keccak notes is impractical; the Keccak-in-circuit / sumcheck / Ligero choice is not implemented or measured. The 512 KB OHTTP body cap is also a practical constraint.
- A context-binding check inside the verifier. `validateEnvelope` recomputes the context hash from the envelope's own fields, but `IShieldVerifier.verifyProof` receives only `circuitId`, `circuitVersion`, `proof` and `publicInputs`. Until `contextHash` (and reader/expiry/purpose binding) is part of the verified statement, a valid proof can be re-wrapped with a different reader, expiry or purpose and a self-consistent context hash. This is a blocker before scoped disclosure or expiry semantics rely on envelopes.
- A deposit-to-commitment binding. `pool.deposit(amount, commitment, label)` checks that tokens arrived but not that `commitment` opens to the deposited amount. A sound Spend proof would still not prevent a small deposit with an inflated note commitment. The backing invariant is therefore **not established** by the current pool; see Proposition 5 below. A new pool version must bind deposit amount to commitment before any Spend verifier is registered.
- A verifier registration on any deployed pool. All four deployed pools have no Spend verifier and no approved ASP root, so `spend` and Pass redemption are not live.

**Proof-system direction:** the default end state is transparent, hash-based proving with no trusted setup, using hash commitments and Fiat-Shamir over Keccak, with note versions and proof envelopes for migration. Groth16 is considered testnet-only; a trusted-setup ceremony would only be considered if Groth16 remained an end state after privacy end-to-end testing, and none has been run.

### 3.5 Disclosure

Viewing keys are for the owner. For third parties, Calyx prefers **scoped proofs** over handing over a master viewing key:

- prove one payment, one session or one balance band;
- bind reader identity, expiry, chain, pool and purpose into the proof context;
- forward a proof only as an explicit user disclosure choice;
- support a designated-verifier mode later for proofs that should not be public at all.

As stated above, context binding is not yet enforced inside the verified statement, and scoped/Work Proofs are not implemented. A proof is a snapshot, not a hold.

### 3.6 Compliance

Calyx respects token-level issuer controls: an issuer's freeze, pause or blocklist remains effective on the underlying token contract, and Calyx cannot override it. The deployed pool has no admin withdrawal function.

What is **not** live yet despite earlier design notes:

- No automated sanctions or deposit screening is implemented in `/app`, the relay or the pool. No OFAC/Chainalysis integration exists.
- Deposits carry a caller-supplied label; the contract does not check an ASP membership set on deposit. The owner/ASP manager can approve labels and set arbitrary `approvedAspRoots` (append-only, no expiry). There is no ASP membership tree in the deployed slice.
- Ragequit returns an unapproved deposit to the original depositor only after `ragequitDelay` (3600 seconds on testnet) and only while its label remains unapproved. If the label is approved, ragequit is disabled; the owner/ASP can approve a label and remove that exit.
- There is no timelock and no pause function in the deployed pool. Owner and ASP powers are immediate; this is a material trust assumption and a blocker before value-bearing use.
- The deployed pool's `spend` does check `approvedAspRoots[aspRootUsed]`, but with no verifier and no approved root, no spend is possible; the full Spend relation must define real ASP membership.
- The contract is permissionless: a caller can bypass the app and send transactions directly. This is not a compliance system.

## 4. What is built and what is not

| Piece | Status | Notes |
| --- | --- | --- |
| `CalyxEscrow` public sessions + vouchers | **Live on 5 testnets** | EIP-712 vouchers, expiry+3-day grace refund, fee snapshot, pull-payment fallback, token memo flag |
| Shield escrow `*BySig` worker actions | **Live on 4 Shield testnets** | Duplicate/replay protected by EIP-712, unordered nonces, deadlines; relayer pays gas |
| Requester voucher URL-fragment handoff | **Built in `/app`** | Off-chain EIP-712 signature; not sent to servers; settlement still public on-chain |
| `VerifierRegistry` + ERC-5564/6538 | **Live** | Registry records are self-reported; canonical on Robinhood/Elysium, reference on Giwa/Tempo |
| OHTTP relay/gateway/relayer service | **Built, not hosted** | Code and Anvil E2E exist; no public endpoint, hosting credentials or operator split yet |
| OHTTP reads and worker actions in `/app` | **Built, conditional** | Used only when relay+gateway env are configured; fail closed; page loads/API/wallet/admin outside |
| `CalyxShieldedPool` | **Deployed testnet slice** | Deposit/tree/root window/nullifier map/ragequit/envelope checks; **no verifier, no ASP root, no Spend** |
| `CalyxPasses` | **Deployed testnet slice** | Create/accept/ragequit; kinds are metadata; acceptance disabled in `/app`; no redemption function exists (needs new contract version + verifier) |
| Versioned proof envelopes | **Implemented + tested** | Cross-language vectors; **context hash not yet bound inside verifier statement** |
| Transparent ZKBoo spike | **Demo spike only** | Tiny demo circuit, measured; not a Spend proof, not registered |
| Dev Groth16 Spend(24) circuit | **Dev baseline only** | Testnet-only single-party setup; not registered on pool |
| `CalyxPrivateEscrow` / private sessions | **Not implemented** | Design only |
| Work Proofs / scoped disclosure | **Not implemented** | Snapshot-not-hold semantics documented in §2.4 |
| ASP membership tree / screening / timelock | **Not implemented** | Current label/root powers are immediate and append-only |
| Note migration operation | **Not implemented** | Version tags exist; migration path is roadmap |
| Mainnet | **Disabled** | Testnet-only |

## 5. Formal model (deployed pool slice)

This section records what the current contract actually enforces and what it does not. Proof sketches are short; they are not a substitute for an external audit.

### 5.1 Definitions

**Definition 1 (Note).** A note has public version `v = 2`, token `a`, amount `x ∈ [1, 2^128)`, owner key `ok`, blinding `r`, and kind `k`. Its commitment is

`c = keccak256(abi.encode("CalyxNote@2", a, x, ok, r, k, 2))`.

Its nullifier (design) is `n = H(c, spendingKey, leafIndex)`. The pool stores leaves `c`; it does not store or verify `ok`, `r`, or `x` at deposit.

**Definition 2 (Pool state).** Per chain/token: a fixed-depth-24 Merkle tree over inserted leaves; a rolling window of the last 64 roots; `deposits[leaf] = (amount, commitment, depositor, label, depositedAt, ragequit)`; `approvedLabels`; append-only `approvedAspRoots`; `verifiers[circuitId][circuitVersion]`; `nullifierSpent`; `ragequitDelay`.

**Definition 3 (Pass).** A Pass is a record `(kind, state ∈ {Open, Accepted, Cancelled}, creator, recipientHash, token, commitment, leafIndex, amount, expiry, metadataHash, acceptedBy, createdAt)`. `CalyxPasses` calls `pool.deposit`, so the pool's `depositor` is the `CalyxPasses` contract.

**Definition 4 (Candidate set).** For a public exit of `x` in asset `a`, proven against root `r`, its candidates are the public entries of `a` that were in the tree at `r` and were worth at least `x`. This is the intended ceiling for future anonymity analysis; Calyx has not implemented a simulator or measured its own candidate sets yet.

### 5.2 Propositions

**Proposition 1 (Nullifier single-use is contract-enforced).** For any nullifier `n`, at most one successful `spend` call can mark `n` spent.

*Proof sketch.* `spend` checks `require(!nullifierSpent[n])`, then sets `nullifierSpent[n] = true` before inserting outputs or transferring tokens; the function is `nonReentrant`. A second call with the same `n` reverts. This relies only on the mapping, not on the verifier. Scope: the contract enforces single-use of whatever `n` the proof supplies; a sound verifier is still required to bind `n` to a real note commitment and prevent a forged `n` from spending an unspent note. That verifier does not exist yet.

**Proposition 2 (Ragequit returns the recorded deposit only to its depositor).** A successful direct `ragequit(leaf)` returns exactly `deposits[leaf].amount` tokens to `deposits[leaf].depositor`, once, after `depositedAt + ragequitDelay`, only while `approvedLabels[label]` is false. `ragequitPass(passId)` can succeed only for the Pass creator, while the Pass is Open, and requires the amount received from the pool to equal the Pass amount before forwarding it.

*Proof sketch.* The pool checks `depositor == msg.sender`, non-zero deposit, `!ragequit`, `!approvedLabels[label]`, delay, sets `entry.ragequit = true` before `token.transfer` and uses `nonReentrant`. A failed transfer reverts the state change. `CalyxPasses` is the pool depositor for Passes and checks `msg.sender == creator`, `state == Open`, and exact received amount; a short return reverts. Caveats: a fee-on-transfer token could make the final forwarding transfer deliver less than `amount`; and approving the label disables ragequit.

**Proposition 3 (An accepted Pass cannot be cancelled).** Once `acceptPass` sets a Pass to `Accepted`, no function in `CalyxPasses` can move it to `Cancelled` or return its deposit.

*Proof sketch.* `acceptPass` requires `state == Open` and sets `state = Accepted`; `ragequitPass` requires `state == Open` and is the only path that calls `pool.ragequit`; the creator cannot call `pool.ragequit` directly because the pool depositor is `CalyxPasses`. There is no other cancellation function and no redemption function in `CalyxPasses`. Consequence: accepting a Pass locks the deposit permanently in the current contract. Unlocking it would need a new contract version with a redemption flow plus a registered Spend verifier. `/app` disables acceptance for this reason, but direct on-chain acceptance is still possible.

**Proposition 4 (Root window).** `isKnownRoot[r]` is true exactly while `r` is one of the last 64 recorded roots (counting duplicates), and `spend` accepts only roots with `isKnownRoot[r] == true`.

*Proof sketch.* `_recordRoot` increments `rootCounts[r]`, rings the last 64 entries, decrements the evicted root's count and clears `isKnownRoot` when the count reaches zero; `spend` requires `isKnownRoot[root]`. Caveat: `spend` accepts any known root in the window, not necessarily the latest, so an old note remains spendable for the window even after new inserts.

**Proposition 5 (Backing is NOT established by the current pool).** The intended invariant is:

`token.balanceOf(pool) >= Σ x_i` over all unspent notes `i` that a sound Spend verifier would accept.

This does **not** hold for the deployed deposit API, even with a perfect Spend verifier. `deposit(amount, commitment, label)` checks only that `amount` tokens arrived and inserts the caller-supplied `commitment`; it never checks that `commitment = H(token, x', ok, r, k, 2)` for `x' = amount`. A caller can deposit a small amount and insert a commitment whose opening they know for a much larger `x'`. A verifier that checks only that the spent commitment opens to `x'` and that output values conserve `x'` would then let the caller withdraw up to the pool's whole token balance. Because the pool does not store the note value in a proof-visible leaf or verify a deposit relation, the invariant fails. **A new pool version must bind the deposit amount to the commitment (for example via a deposit proof or a contract-computed commitment scheme with a separate owner commitment) before any Spend verifier is registered.** Until then, the honest description is: testnet pool core with deposits and ragequit only; it holds no value and has no live spends.

**Proposition 6 (Envelope validation is metadata consistency, not proof binding).** `ProofEnvelopeLib.validateEnvelope` accepts an envelope only if `envelopeVersion == 1`, `chainId == block.chainid`, `pool == address(this)`, required fields are non-zero, `expiry >= block.timestamp`, and `contextHash` equals the hash recomputed from `(reader, expiry, chainId, pool, purpose, circuitId, circuitVersion, statementHash(publicInputs))`.

*Proof sketch.* Direct from the function body. The limitation is equally direct: `IShieldVerifier.verifyProof` receives only `(circuitId, circuitVersion, proof, publicInputs)`. It does not receive `contextHash`, `reader`, `expiry` or `purpose`, so the proof is not bound to those values. Anyone can re-wrap a valid proof with a different reader, expiry or purpose and recompute a self-consistent `contextHash` (provided the new expiry is still in the future). The envelope stops cross-chain/cross-pool replay and malformed fields; it does not yet enforce scoped disclosure or expiry inside the proof.

**Escrow settlement (context, not a formal proof).** `CalyxEscrow` verifies a requester-signed EIP-712 voucher bound to `(sessionId, generation, worker, cumulativeAmount, isFinal, memoHash)`, pays only the increase over `claimed`, applies the snapshotted fee, closes on final/full vouchers and refunds the remainder. Only the assigned worker may submit a partial-voucher settlement; the requester or any caller may submit a full-budget voucher. Relayed `settleSessionBySig` credits `claimable` rather than pushing tokens to a gasless address. The escrow does not independently verify work or read `VerifierRegistry`.

## 6. Observer model and user guidance

**Candidate ceiling (intended).** If in-pool payments split one note into outputs of the same asset and never increase total value, then following a public exit back through hidden payment parents ends at one public entry (deposit or Pass) of the same asset that was in the tree and worth at least the exit amount. With more than one private payment, several entries can satisfy that bound; without one, a unique amount can point straight back to the deposit. This is a design-level statement about a future pool; Calyx has not built a history simulator, has not measured its own pools, and has no live Spend path.

**What an observer can use today:**

- public escrow fields: requester, worker, token, budget, claimed/settled amounts, task hash, timing, vouchers as submitted, settlement memos;
- pool deposits and Pass records: depositor or creator, amount, kind, commitment, leaf index, label, recipient hash, accepter, expiry, ragequit;
- public exits: recipient, amount, relayer fee (not live yet);
- timing, repeated amounts, reused addresses, clues from off-chain context;
- network metadata outside OHTTP: page loads, Next.js APIs, wallet RPC, Vercel logs; OHTTP relay sees size/timing and IP, gateway sees content, upstream RPC sees gateway IP.

**Practical guidance (some steps are manual today):**

- Treat public escrow sessions as public; use a fresh requester/worker address if that linkage matters.
- Do not exit the exact amount you deposited soon after depositing, or to an address reused from your deposit.
- Prefer a fresh withdrawal address; use stealth meta-addresses only when a counterparty or wallet supports them.
- For browser work, enable OHTTP only with a pinned gateway key config and separately operated relay/gateway; otherwise page loads and direct RPC still expose your IP.
- Do not share a Pass handoff or voucher URL fragment more widely than needed; fragments stay in browser history and screenshots even though they are not sent to Calyx servers.
- Write down Pass note preimages. Browser storage is not backed up or encrypted; losing it loses the note.
- Treat any proof you receive as a snapshot, not a hold, and ask for a fresh proof if you need to rely on current funds.

**Not built yet:** in-app warnings for exits near recent deposit amounts, automatic split/delay exits, fresh-address prompts, an anonymity-set display, or a public privacy simulator. The `/app` currently shows the relay status and public/private surface copy, not an anonymity count.

## 7. Evidence

**Status as of 29 December 2026.** Counts are from the last local runs; none of this is an external audit.

| Claim | Evidence | Status |
| --- | --- | --- |
| Escrow lifecycle, vouchers, Shield `*BySig` actions | `forge test`: 94 passed, 0 failed (includes `CalyxEscrow` 12, `ShieldRelayedActions` 18, audit regressions 26) | Tested locally |
| Pool core: deposits, root window, nullifier map, envelope rejection, ragequit, exits | `forge test --match-path test/ShieldedPool.t.sol`: 15 passed | Tested locally; mock verifier only |
| Calyx Passes create/accept/expiry/recipient binding/ragequit/locked accepted | `forge test --match-path test/CalyxPasses.t.sol`: 8 passed | Tested locally |
| Transparent ZKBoo demo verifier | `forge test --match-path test/TransparentHashVerifier.t.sol`: 6 passed; SDK ZKBoo tests | Demo circuit only; not a Spend proof. 137 reps, 113,984 bytes, 3,198,866 logged verify gas (7,934,996 total test gas), ~449 ms JS prove |
| Proof-envelope context vector | `forge test --match-path test/ProofEnvelope.t.sol`: 1 passed; SDK tests assert the same vector | Tested; proof binding gap in Proposition 6 |
| OHTTP relay/gateway/relayer end-to-end | Anvil E2E: voucher signature → worker `settleSessionBySig` through OHTTP relay/gateway/relayer, claim, withdraw, replay/foreign-escrow rejection; SDK+relay tests 35/35 | Tested locally |
| Browser `/app` | `npm run --workspace @calyx/web ...` / `tsc --noEmit` and `next build` passed on 2026-12-29 | Build verified; no browser E2E for hosted OHTTP |
| Live testnet pool/Pass deploy | Bytecode verified on all four Shield testnets; Giwa smoke on 2026-12-29: commitment matched `computeCommitment`, `createPass` created Gift Pass #0 (leaf 0) in tx `0x9b023f601f2fb29524ece36b0de6c7ab0b6ce921fe79a16caf668d3d51160a02`, block 45202610; `passCount()`/`nextLeafIndex()` read 1 | Live testnet smoke, unaccepted Pass |
| Hosted OHTTP E2E on testnet | No hosted relay/gateway endpoint exists yet | **Not done** |
| Spend proof, Pass redemption, browser acceptance | No full Spend relation/verifier; no verifier registered; acceptance disabled in `/app` | **Not built** |
| Private sessions, Work Proofs, ASP tree, timelock, note migration, screening | Design only | **Not built** |
| External audit | None | **Not done** |

Reproduce the contract results from `contracts/` with `forge test` (Foundry; tests needing Anvil or a local solc skip without them). The `@calyx/shield-circuits` build needs `circom` and generated artifacts and was not part of the latest web build run. Test counts are not security guarantees.

## 8. Worked example

**A public escrow session (live today).** Alice opens a session with a 500 tUSD budget for a 7-day task hash. Bob claims it. Bob submits a final cumulative voucher for 300 tUSD that Alice signed off-chain. The escrow pays Bob 295.50 after the 1.5% fee, returns 200 to Alice, and records the task hash and memo on-chain. Anyone can read: Alice's address, Bob's worker address, the 500 budget, the 300 settlement, the fee, the 200 refund and the timing. The written brief stays in Alice's browser.

**A Shield worker session (live, transport hosting pending).** Bob instead uses a fresh session address derived from one local signature. He signs `claimSessionBySig`, and the relayer pays gas; Alice signs the same cumulative voucher and hands it to Bob in a URL fragment (`#voucher=…`), so Calyx servers never see the voucher. Settlement is still public on-chain: the session shows the budget, the worker session address and the settled amount. Bob withdraws by signature to an address he chooses. If OHTTP is configured and hosted by two operators, the browser's reads and relayer requests hide Alice/Bob's IP from the gateway/RPC and hide request content from the relay; page loads, wallet submission and API calls still go to the usual places.

**A Calyx Pass (deployed wrapper, acceptance paused).** Alice creates a 25 tUSD Gift Pass. The chain shows: Pass kind Gift, amount 25, creator Alice, the salted recipient hash, the commitment, leaf 0 and the expiry. Alice's browser keeps the note preimage (including the owner key and blinding) in `localStorage`; the recipient handoff puts the salt in a URL fragment. If the Pass is bound to a recipient, accepting would reveal that recipient's address. Acceptance is disabled in `/app` because no Spend verifier is registered; creating and creator ragequit (after the 1-hour delay, while the label is unapproved) work on testnet. **No in-pool spend occurs.**

**The intended private path (not live).** The target flow would open a private session from a shielded note, settle against a voucher inside the pool into worker, fee and change notes, and let the worker exit later to a fresh address. That path requires the full Spend relation, deposit binding, a registered verifier, `CalyxPrivateEscrow`, and note recovery; none is implemented. This example is a target, not a demo.

## 9. Architecture

```text
Browser app / agent worker
  keys: spending key + viewing key (one signature, in memory)
  local scanner; scoped Work Proofs (target)
        │
        ▼
OHTTP relay (sees IP, not content)          [code built, not hosted]
        │
        ▼
OHTTP gateway (sees content, not IP)        [code built, not hosted]
  ├── allowlisted RPC proxy /rpc/<chainId>
  ├── relayer for the four *BySig escrow actions
  └── Calyx feed API (target; current /api stays direct)
        │
        ▼
Per-chain contracts (testnets)
  CalyxEscrow            LIVE: public sessions + *BySig actions
  VerifierRegistry       LIVE: self-reported verifier records
  CalyxShieldedPool      LIVE slice: deposits, roots, nullifiers, ASP map, ragequit; NO verifier
  CalyxPasses            LIVE slice: wrapper create/accept/ragequit; kinds are metadata
  CalyxPrivateEscrow     NOT BUILT
  Versioned verifiers    PARTIAL: ZKBoo demo verifier exists, Spend verifier missing
  ERC-5564 / ERC-6538    LIVE: stealth announcements and meta-addresses
```

## 10. Roadmap and gates

1. **Phase 0/1 — Foundations and Shield transport (built; deployed).** Notes, keys, stealth addresses, dev Spend circuit, OHTTP relay/gateway/relayer code, Shield escrow on Tempo, Robinhood, Giwa and Elysium. Hosted relay/gateway operators remain pending.
2. **Phase 2 — Proof spike and pool core (in progress).** Deployed testnet pool and Pass wrapper, versioned proof envelopes, ZKBoo demo spike. The full transparent Spend relation/verifier is not implemented; no verifier is registered. Gate to proceed: fix deposit binding and context binding, define the Spend relation and ASP membership tree, implement and measure a transparent proof system, and fix owner/verifier powers.
3. **Phase 3 — Private escrow and full Passes (partly started).** Pass contract/UI, voucher handoff and Shield worker settlement exist. In-pool `CalyxPrivateEscrow`, full Pass redemption, escrow/session linkage for Pass kinds, relayed proof submission and note migration remain.
4. **Phase 4 — Work Proofs (planned).** Settled Work, Verified Delivery, Work Record, Escrow Reserve, Milestone Receipt and Batch Settlement proofs with snapshot semantics and scoped disclosure.
5. **Phase 5 — Hardening and transparent migration (planned).** External audits and fuzzing, two-operator OHTTP hosting, timelocked/immutable verifier controls, transparent verifier rollout, note migration and public testnet reports.

No dates are promised. A step opens only after the previous gate holds and, before any value-bearing use, an external review.

## 11. Limits, prior work and commitments

**Not claimed / limits:**

- Testnet only; tokens have no value; mainnet transactions are disabled.
- No external audit; the pool/Pass contracts have internal tests only. No admin withdrawal function exists, but the owner can set any verifier immediately today; do not treat that as trustless custody.
- Development Groth16 setup is testnet-only and not registered.
- No full Spend verifier, no Pass redemption, no private sessions, no Work Proofs, no ASP tree/screening, no timelock, no note migration.
- Privacy is stated per surface; public exits and public escrow sessions are public, and OHTTP does not cover page loads, API routes, wallet submission or admin.
- Issuer-level token freezes and pauses are respected and disclosed.
- Browser note storage is unencrypted and has no backup/recovery; losing it loses unaccepted Pass recovery paths and note access.
- No company, legal entity, foundation, token sale, audit, bounty or compliance programme exists yet. "Calyx" is the open-source repo, testnet contracts and whoever runs the hosted pieces. If maintainers disappear, contracts remain on-chain and the code can be self-run, but hosted services and owner actions may stop.

**Prior work / not new:** notes, nullifiers and Merkle trees follow Zerocash and the Zcash line; Tornado, Railgun and Cloak use similar shielded-pool patterns; Oblivious HTTP is RFC 9458; Nym is a separate mixnet; stealth addresses use ERC-5564/ERC-6538; vouchers use EIP-712; the ZKBoo demo uses MPC-in-the-head and Fiat-Shamir. Calyx's intended addition is the work-settlement surface (sessions, vouchers, Passes with explicit types, Work Proofs, scoped disclosure) and the combination with OHTTP transport, not the underlying primitives.

**Not decided:** mainnet timing or chain, proof-system end state if transparent proving cannot fit the gas/size budget, governance/ownership/multisig for any future deployment, whether Groth16 is ever acceptable as a fallback, and what compliance or screening (if any) belongs at the application edge.

Questions and corrections: open an issue in the repository.

