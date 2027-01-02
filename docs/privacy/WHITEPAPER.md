# Calyx: private work settlement

**Work that proves itself gets paid — without broadcasting who did it.**

Version 0.11 · public testnet draft · 31 December 2026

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

Planned action names are **Send Pass**, **Open Pass**, **Accept Pass** and **Redeem Gift Pass**. The wallet shows Pass history and eligible creator refunds. New funding and acceptance are disabled. A handoff link is only transport; a Gift Pass must never look like a work payment or a payout obligation. Right now, Pass kinds are metadata: the contract does not bind a Work Payment, Milestone Payout or Escrow Budget Pass to a session, budget or milestone. "Escrow link pending" is deliberate wording until that binding exists.

`createPass` pulls the token from the creator and calls `pool.deposit`. `acceptPass` verifies the recipient salt when bound. `ragequitPass` is callable only by the creator while the Pass is Open, after the pool's ragequit delay, and only while the deposit label is unapproved; it forwards the exact amount returned by the pool. There is no admin withdrawal.

**Acceptance is paused in `/app`** because no Spend verifier is registered on the deployed pools and `CalyxPasses` has **no redemption function at all**: an accepted Pass cannot be redeemed by the current contract, and the creator also loses ragequit once it is accepted. Unlocking an accepted Pass would require both a Spend verifier and a new `CalyxPasses` version/redemption flow. Anyone can still call `acceptPass` directly on-chain; do not accept a Pass. Expiry only blocks acceptance after the timestamp; it does not refund an Open Pass automatically.

A local-only successor, `CalyxPassesV3` (8 forge tests), wraps v3 locked deposits and adds `redeemPass` for accepted Passes plus `reclaimExpiredPass` after expiry, using lock-bound deposits and delayed lock-only refunds so v3 ASP approval cannot block refunds. It is a **deprecated chain-31337-gated prototype**, not deployed, tested only with `MockContextVerifier`, has no real Spend verifier, and still treats work kinds as metadata not linked to `CalyxEscrow`. `/app` targets the deployed v2 contract and keeps acceptance paused.

### 2.3 Private sessions — local contracts built, not deployed or live

The target is a private session funded from shielded notes and paid out as shielded notes:

- **Invite session:** the worker's shielded address is chosen by the requester; session details are intended to be encrypted to the worker. Only a commitment and minimal timing data would appear on-chain.
- **Market session:** the work board shows a budget band and the task hash, not the exact notes or both parties.

In-pool settlement would turn the requester's budget note into an escrow note, split it into worker, fee and change notes on voucher settlement, and return the remainder to the requester on refund, with no public token transfer.

A local-only, deprecated chain-31337-gated contract, `CalyxPrivateEscrow` (12 forge tests), implements session lifecycle over `CalyxShieldedPoolV3` locked deposits: one locked deposit per session, Invite (salted `inviteHash`) and Market (public budget band) modes, salted invite acceptance, worker claim, proof-bound `settleSession` checking purpose/lock/lockId/leaf/worker/budget/output rules, and delayed cancel/expiry reclaim through the pool. It is **not deployed**, is tested only with `MockContextVerifier`, has no real Spend verifier, has no encrypted session-detail delivery or browser UI, and its on-chain session participants, metadata hash, budget/amounts and timing remain public. None of this runs today on any testnet.

The local v4 prototype groups acknowledged work notes into signed milestone schedules. Before submission, both parties can appoint a trusted arbitrator for a stage. After submission and before expiry, the arbitrator can release the payout or reserve a refund for the original deadline. If no one releases the payout, expiry permits a refund. A release protects the worker even after expiry. The requester, amounts, grouping, deadlines and decisions are visible. Agreement files, deliverables and ruling files can be encrypted separately.

### 2.4 Calyx Work Proofs — local minimum-payout proofs

The proposed proof family covers several questions about work:

| Proof | What it would prove | Typical disclosure |
| --- | --- | --- |
| **Settled Work** | A named session or work commitment settled for an amount within a range | Worker, client or auditor |
| **Verified Delivery** | A deliverable hash matches an accepted commitment and the release condition was met | Client, platform or dispute resolver |
| **Work Record / Reputation** | A key accumulated N settled sessions or a bounded earnings band over a period | Prospective client, DAO, reputation consumer |
| **Escrow Reserve** | A requester can cover a budget for a named token without revealing the whole balance | Worker before accepting |
| **Milestone / Settlement Receipt** | A specific milestone was paid, with memo hash and timestamp bound | Counterparty or accountant |
| **Batch Work Settlement** | Many sessions settled with per-session totals or only an aggregate | Payroll operator or auditor |

The local browser supports two narrower questions. Did one settled payout meet a minimum? Did two distinct payouts under one spending key meet a combined minimum? The reader chooses the question and verifies the proof off-chain against confirmed settlements. At least two payouts or two pairs must qualify. Pairs can overlap and one person can own all the qualifying notes. A proof records past payments and says nothing about the worker's current balance. It can be forwarded. Small sets and repeated requests can identify payments. See the [protocol and limitations](SHIELD_V4_HANDOFF.md#private-work-proof).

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

The browser asks the wallet to sign the same message twice and checks that both signatures derive the same spending key. Keys stay in memory for that tab. The note-viewing key can decrypt incoming notes without granting spend authority. The app does not yet offer viewing-key export.

The deployed pool uses Keccak-256 note commitments (`noteVersion` 2):

```text
NOTE_DOMAIN = keccak256("CalyxNote@2")
commitment  = keccak256(abi.encode(NOTE_DOMAIN, token, amount, ownerKey, blinding, kind, NOTE_VERSION))
```

The Phase 0 development circuit uses Poseidon-BN254 commitments (`noteVersion` 1) with a testnet-only Groth16 setup. That circuit is **not registered** on the deployed pool; the deployed pool accepts only note version 2. Notes live in an incremental Merkle tree of depth 24 with a 64-root history window. Spending reveals a nullifier to prevent reuse. No public migration is active.

Local-only `CalyxShieldedPoolV3` (deprecated chain-31337-gated prototype, undeployed, mock verifier only) uses `noteVersion` 3:
`commitment = keccak256(abi.encode("CalyxNote@3", token, amount, ownerKey, blinding, kind, lock, lockId, 3))`
and inserts an outer leaf
`keccak256(abi.encode("CalyxLeaf@3", token, amount, commitment))` so the public deposit amount is bound into the tree. Outputs in v3 are full outer leaves, and spend public inputs are 12 (adding `lock`, `lockId` and `depositLeafIndex`).

The wallet build encrypts stored Pass records with a Shield-derived AES-GCM key. Unlock each wallet and network to migrate legacy plaintext. Exported backups use scrypt and ChaCha20-Poly1305. Restore requires the same Shield keys and the backup passphrase. See [THREAT_MODEL.md](THREAT_MODEL.md#6-known-gaps-and-blockers-before-privacy-end-to-end) and [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md).

### 3.3 Network layer

Tempo, Robinhood, Giwa and Elysium use Calyx Shield's own network layer, not Nym:

- Oblivious HTTP (RFC 9458) relay and gateway, intended to be run by **separate operators**. The relay sees client IP and ciphertext; the gateway sees request content and the relay's IP; neither should see both.
- Allowlisted JSON-RPC reads (`/rpc/<chainId>`), worker action submission and the relayer live behind the gateway. The browser reads chain state through OHTTP when configured; clients are designed to download pool logs and decrypt notes locally.
- The agent worker guard allows only the relay host and fails closed. In `/app`, reads fail closed when OHTTP is configured but key loading or transport fails, instead of silently falling back to direct RPC.
- The gateway key config must be pinned out of band (`NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG`). If it is omitted, the app refuses the relay, because a relay that supplied the key could substitute its own. Only loopback development may fetch it.
- OHTTP messages use power-of-two size-bucket padding, but there is no batching: the relay can still see timing and bucket sizes. Upstream responses and key configs are size-capped; fetched key configs expire and gateway rotation can accept multiple key ids. Hosted relay/gateway deployment is pending; without it `/app` uses direct RPC and direct wallet paths.

BNB Smart Chain Testnet keeps Nym Private Agent Mode for agent network metadata. Shield never requires Nym. Nym hides IP/RPC destinations from network observers; it does not hide on-chain addresses, amounts or settlements. See [README.md](README.md).

### 3.4 Proofs and migration: what exists and what does not

**Exists (testnet):**

- Versioned `ProofEnvelope` (SDK and `ProofEnvelopeLib`) with envelope version, proof-system id/version, circuit id/version, chain id, pool, reader, expiry, purpose, note version, public inputs, proof bytes and a context hash. The contract checks envelope version, chain id, pool, required fields, expiry and recomputes the context hash. Cross-language fixed vectors are tested.
- A transparent ZKBoo/hash-based **spike** (`TransparentHashVerifier`) implementing `IShieldVerifier` for the fixed `calyx-zkboo-demo@1` arithmetic circuit: 137 repetitions, `(2/3)^137 < 2^-80` soundness, Keccak view commitments and Fiat-Shamir. Local measurements: 113,984-byte proof, about 449 ms JS prove, about 137 ms JS verify, 3,198,866 verify gas logged by the Foundry test (7,934,996 total test gas). It is **not** a Spend proof and is **not registered**.
- Testnet-only Groth16 `Spend(24)` circuit and dev verifier as a baseline; the setup was run by one party and is not trustworthy for value. It is not registered as a pool Spend verifier.

**Does not exist yet:**

- A registered Spend verifier for the v2/v3 relation: depth-24 Keccak-v2 note membership, nullifier derivation, value conservation, range checks, token/chain binding, ASP membership, fee/recipient binding. A naive ZKBoo circuit for depth-24 Keccak notes is impractical. The local v4 prototype instead uses a Poseidon-tree relation: its selected Groth16 custody path is chain-31337-only with a disposable development setup and about 320k verification gas, while its separate WHIR research profile verifies on Anvil at about 17.25–17.40M gas per proof (~20.6M complete payment). Neither can spend v2/v3 notes; both are unaudited. WHIR soundness-regime choices, aggregation, production custody, public-profile browser artifacts and the independent Groth16 ceremony remain open.
- A context-binding check inside the verifier on deployed v2. `validateEnvelope` recomputes the context hash from the envelope's own fields, but `IShieldVerifier.verifyProof` receives only `circuitId`, `circuitVersion`, `proof` and `publicInputs`. Until `contextHash` (and reader/expiry/purpose binding) is part of the verified statement, a valid proof can be re-wrapped with a different reader, expiry or purpose and a self-consistent context hash. Local v3 adds `IShieldContextVerifier` passing `contextHash`, but only a mock verifier exists; the real statement/verifier must bind it. This is a blocker before scoped disclosure or expiry semantics rely on envelopes.
- A deposit-to-commitment binding on deployed v2. `pool.deposit(amount, commitment, label)` checks that tokens arrived but not that `commitment` opens to the deposited amount. A sound Spend proof would still not prevent a small deposit with an inflated note commitment. The backing invariant is therefore **not established** by the deployed pool; see Proposition 5 below. Local v3 binds the deposited amount into an outer leaf (`CalyxLeaf@3`) but is undeployed, unaudited and still needs a real verifier; do not register a verifier on deployed v2.
- A verifier registration on any deployed pool. All four deployed pools have no Spend verifier and no approved ASP root, so `spend` and Pass redemption are not live. Local-only v3 pool, `CalyxPassesV3` and `CalyxPrivateEscrow` are tested only with `MockContextVerifier` and are not deployed.

**Proof-system direction:** Calyx selected direct Groth16 over BN254 for v4. A local test ledger measured about 320,000 gas for verification and 3.60–3.72M for a complete payment. These measurements use disposable keys. The target is roughly 100 bits of classical security, with no quantum-resistance claim. Public use requires an independently verified, circuit-specific multi-party setup and new public profile/pins. No independent phase 2 contributions have been made. WHIR remains a separate research path.

The [local v4 wallet and custody implementation](SHIELD_V4_HANDOFF.md) requires explicit approval for ordinary spends. Each reviewer has one vote lasting an hour. A quorum activates a snapshot for one day. The pool bounds the count by the historical tree size, enforces a minimum deposit and verifies proofs before updating custody state. The wallet checks the bitmap, root and count and requires at least two approved leaves. Both may belong to one person.

Local v4 uses a fresh secret for each deployment and supports encrypted recovery files. For ordinary payments the recipient signs a note they have already decrypted. Share the request privately: it reveals the opening. The circuit checks both output kinds but cannot guarantee arbitrary ciphertext delivery outside the wallet.

A Work Payment requires a signed worker receipt and proof of locked-note ownership before requester release. The receipt exposes the nullifier, linking acknowledgement and settlement. Released Work Payments stay reserved for the worker after the deadline. Unredeemed Gifts and unreleased work can refund at expiry. A delayed public withdrawal lets holders of unlocked notes and released payouts exit if screening stops. Insertion reveals the leaf index. V4 cannot redeem legacy notes. Legacy key scope, independent setup, hosted OHTTP and external review remain open.

### 3.5 Disclosure

Viewing keys are for the owner. For third parties, Calyx prefers **scoped proofs** over handing over a master viewing key:

- prove one payment, one session or one balance band;
- bind reader identity, expiry, chain, pool and purpose into the proof context;
- forward a proof only as an explicit user disclosure choice;
- support a designated-verifier mode later for proofs that should not be public at all.

The deployed v2 statement lacks context binding. The local Work Proof binds the reader, nonce, snapshot and expiry. It remains transferable.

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
| `CalyxShieldedPool` (v2) | **Deployed testnet slice** | Deposit/tree/root window/nullifier map/ragequit/envelope checks; **no verifier, no ASP root, no Spend**; deposit amount not bound to commitment |
| `CalyxPasses` (v2) | **Deployed testnet slice** | Create/accept/ragequit; kinds are metadata; acceptance disabled in `/app`; no redemption function exists (needs new contract version + verifier) |
| `CalyxShieldedPoolV3` | **Deprecated chain-31337-gated local prototype, undeployed** | 15 forge tests with `MockContextVerifier` only; outer-leaf amount binding, 12 inputs, locked deposits, delayed lock refunds, ASP root expiry, deposit-only pause, timelocked verifier/ASP-manager changes, proof-based mature exits; no real Spend verifier |
| `CalyxPassesV3` | **Deprecated chain-31337-gated local prototype, undeployed** | 8 forge tests with `MockContextVerifier` only; locked deposit create/accept/redeem/reclaim; work kinds still metadata only; not linked to `/app` |
| `CalyxPrivateEscrow` / private sessions | **Deprecated chain-31337-gated local prototype, undeployed** | 12 forge tests with `MockContextVerifier` only; Invite/Market session state over one locked v3 deposit, proof-bound settlement, delayed cancel/reclaim; session metadata/amounts still public on-chain; no UI or encrypted detail delivery |
| Encrypted note vault | **Wallet integration** | Migrated v2 Pass records use AES-GCM. Versioned backups use scrypt + ChaCha20-Poly1305 |
| Versioned proof envelopes | **Implemented + tested** | Cross-language vectors and one-hour SDK expiry cap; **deployed v2 context hash not bound inside verifier statement**; local v3 passes `contextHash` via `IShieldContextVerifier` with a mock verifier, and local v4 binds context-hash limbs in the Groth16 circuit |
| Transparent ZKBoo spike | **Demo spike only** | Tiny demo circuit, measured; not a Spend proof, not registered |
| Dev Groth16 Spend(24) circuit | **Dev baseline only** | Testnet-only single-party setup; not registered on pool |
| Local v4 Groth16 custody / Passes | **Local prototype, chain 31337** | Disposable setup; threshold reviewer quorum with fresh-vote renewal, minimum deposit, verify-before-mutate, separate Gift and Work Payment registries, released-payout protection and sparse mature exits; not deployable |
| Work Proofs / scoped disclosure | **Partial, local only** | One- and two-payout minimum proofs, one-note disclosure and signed receipts. |
| ASP membership tree / screening / timelock rollout | **Not implemented live** | Deployed v2 powers are immediate/append-only; local v3 adds timelocks/root TTL/mature exits, and local v4 adds explicit reviewer-quorum snapshots with one-day approval expiry, but both are undeployed and lack production screening policy or appeals |
| Note migration operation | **Local only** | Eligible v2 refund and publicly linked redeposit. No route for accepted Passes or approved labels. |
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

**Escrow settlement (context, not a formal proof).** `CalyxEscrow` verifies a requester-signed EIP-712 voucher bound to `(sessionId, generation, worker, cumulativeAmount, isFinal, memoHash)`, pays only the increase over `claimed`, applies the snapshotted fee, closes on final/full vouchers and refunds the remainder. Only the assigned worker may submit a partial-voucher settlement; the requester or any caller may submit a full-budget voucher. Relayed `settleSessionBySig` credits `claimable` rather than pushing tokens to a gasless address. A full-budget voucher submitted through the direct `settleSession` call does push, which can strand a Shield worker's payout until its address is given gas. The escrow does not independently verify work or read `VerifierRegistry`.

### 5.3 Local v3 contracts (not deployed; deprecated chain-31337 prototypes; mock verifier only)

`CalyxShieldedPoolV3` changes the contract-level rules above but is **not deployed**, is **unaudited**, restricts deployment to chain 31337 and its proof checks use `MockContextVerifier` only. Its intended properties and limits:

- **Amount binding:** the tree leaf is `keccak256(abi.encode("CalyxLeaf@3", token, amount, innerCommitment))`, so the leaf commits to the deposited amount. This closes the v2 contract-level inflation bug only if a real verifier proves the leaf opens to the note fields and enforces value conservation; that verifier does not exist.
- **Locked deposits:** `depositLocked` records `lock`, `lockId` and a unique per-lock id. A locked spend requires `msg.sender == lock`, matching record and unconsumed state; `refundLockedDeposit` is lock-only after `ragequitDelay` and shares the same `consumed` flag. This lets `CalyxPassesV3` and `CalyxPrivateEscrow` enforce their state machines, assuming the full Spend relation binds `lock`/`lockId` in the note commitment.
- **Mature exit:** `matureLeaf` copies an eligible deposit into a separate mature tree after `ragequitDelay`; `ragequitWithProof` requires positive withdrawal, `aspRoot == 0`, a known mature root and the shared nullifier set, bypassing ASP/label approval. Still requires the real Spend verifier.
- **Configuration controls:** verifier/ASP-manager changes wait `configDelay`, ownership acceptance bumps `ownerEpoch` and cancels stale queued actions, ASP roots expire after `aspRootTtl`, and pause affects deposits only.
- **Context interface:** `IShieldContextVerifier` passes `contextHash` to the verifier; the real verifier must bind it in the statement/transcript.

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
- Back up encrypted Pass records after migration. Keep the passphrase separate. Restore requires the same Shield keys and network.
- Treat any proof you receive as a snapshot, not a hold, and ask for a fresh proof if you need to rely on current funds.

**Not built yet:** in-app warnings for exits near recent deposit amounts, automatic split/delay exits, fresh-address prompts, an anonymity-set display, or a public privacy simulator. The `/app` currently shows the relay status and public/private surface copy, not an anonymity count.

## 7. Evidence

**Status as of 31 December 2026.** Counts are from the last local runs; none of this is an external audit.

| Claim | Evidence | Status |
| --- | --- | --- |
| Escrow lifecycle, vouchers, Shield `*BySig` actions, pool and Pass suites | `forge test`: 146 passed, 0 failed, 1 opt-in native proof test skipped by default | Tested locally |
| Local-only `CalyxShieldedPoolV3` | `forge test --match-contract ShieldedPoolV3Test`: 15 passed | Tested locally with `MockContextVerifier` only; chain-31337-gated, undeployed |
| Local-only `CalyxPassesV3` | `forge test --match-contract CalyxPassesV3Test`: 8 passed | Tested locally with `MockContextVerifier` only; chain-31337-gated, undeployed |
| Local-only `CalyxPrivateEscrow` | `forge test --match-contract CalyxPrivateEscrowTest`: 12 passed | Tested locally with `MockContextVerifier` only; chain-31337-gated, undeployed |
| Transparent ZKBoo demo verifier | `forge test --match-path test/TransparentHashVerifier.t.sol`: 6 passed; SDK ZKBoo tests | Demo circuit only; not a Spend proof. 137 reps, 113,984 bytes, 3,198,866 logged verify gas (7,934,996 total test gas), ~449 ms JS prove |
| Proof-envelope context vector | `forge test --match-path test/ProofEnvelope.t.sol`: 1 passed; SDK tests assert the same vector | Tested; deployed v2 proof binding gap in Proposition 6; local v3 context seam mock-only |
| OHTTP relay/gateway/relayer end-to-end | Anvil E2E: voucher signature → worker `settleSessionBySig` through OHTTP relay/gateway/relayer, claim, withdraw, replay/foreign-escrow rejection; relay tests 12 passed (including key rotation, log-filter validation and response caps) | Tested locally |
| Shield SDK, web and relay | 63 SDK tests, 17 web tests and 14 relay tests passed | Includes legacy vault recovery, scoped keys, milestone signatures, concurrent relay submissions and large RPC responses |
| Local v4 Groth16 custody | Ten real-proof cases passed on Anvil, including a Chrome worker payment and worker acknowledgement | Disposable setup; no public profile or deployment |
| Audit follow-up | Reviewer vote expiry, snapshot verification, relay reservations, v3 chain restriction and stale verifier removal | Remaining gates listed in the threat model and handoff |
| Browser `/app` | `tsc --noEmit` and `next build` passed locally | No hosted browser E2E |
| Live testnet pool/Pass deploy | Deployed v2 only; bytecode verified on all four Shield testnets; Giwa smoke on 2026-12-29: commitment matched `computeCommitment`, `createPass` created Gift Pass #0 (leaf 0) in tx `0x9b023f601f2fb29524ece36b0de6c7ab0b6ce921fe79a16caf668d3d51160a02`, block 45202610; `passCount()`/`nextLeafIndex()` read 1 | Live testnet smoke, unaccepted Pass; v3/PassesV3/PrivateEscrow not deployed |
| Hosted OHTTP E2E on testnet | No hosted relay/gateway endpoint exists yet | **Not done** |
| WHIR v4 research | Profile 4 sparse R1CS layout, dense descriptors and merged template tags reduced Solidity verification to about 17.25–17.40M gas over 3 transactions. Solidity verified seven WHIR proofs on Anvil for payment, withdrawal, Gift and Work Payment flows; optimized Poseidon and paired output insertion brought payment settlement to 3.27M gas, for about 20.6M total. | Research only; still too expensive for public use, incompatible with v2/v3, and WHIR soundness regime/aggregation remain open. No public verifier registration. Funding and acceptance paused. |
| Milestone schedules, Work Proofs, screening, migration | Local v4 development setup and disposable tokens. Deprecated v3 tests use mocks. | **Local only** |
| External audit | None | **Not done** |

Reproduce the contract results from `contracts/` with `forge test` (Foundry; tests needing Anvil or a local solc skip without them). The `@calyx/shield-circuits` build needs `circom` and generated artifacts and was not part of the latest web build run. Test counts are not security guarantees.

## 8. Worked example

**A public escrow session (live today).** Alice opens a session with a 500 tUSD budget for a 7-day task hash. Bob claims it. Bob submits a final cumulative voucher for 300 tUSD that Alice signed off-chain. The escrow pays Bob 295.50 after the 1.5% fee, returns 200 to Alice, and records the task hash and memo on-chain. Anyone can read: Alice's address, Bob's worker address, the 500 budget, the 300 settlement, the fee, the 200 refund and the timing. The written brief stays in Alice's browser.

**A Shield worker session (live, transport hosting pending).** Bob unlocks Shield by signing the same message twice, then uses a fresh session address. He signs `claimSessionBySig`, and the relayer pays gas. Alice hands Bob a signed voucher in a URL fragment. Settlement is public on-chain: the session shows the budget, worker session address and settled amount. Bob withdraws by signature to an address he chooses. Without hosted two-operator OHTTP, direct RPC requests can reveal his IP address.

**A Calyx Pass (deployed wrapper, funding and acceptance paused).** Alice has a 25 tUSD Gift Pass. The chain shows the kind, amount, creator, salted recipient hash, commitment, leaf index and expiry. Unlocking Shield migrates the old local note to encrypted storage. The wallet permits a creator refund after the one-hour delay while the Pass is open and the label is unapproved. **No in-pool spend occurs.**

**The intended private path (not live).** A private session would open from a shielded note, settle inside the pool into worker, fee and change notes, and let the worker exit later to a fresh address. The local v3 contracts are deprecated chain-31337 prototypes using `MockContextVerifier` in tests. The separate local v4 prototype cannot spend v2 or v3 notes and uses a disposable Groth16 setup. Browser private sessions and live shielded settlement remain unavailable.

## 9. Architecture

```text
Browser app / agent worker
  keys: spending key + viewing key (repeatability check, in memory)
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
  CalyxShieldedPool      LIVE v2 slice: deposits, roots, nullifiers, ASP map, ragequit; NO verifier
  CalyxShieldedPoolV3    LOCAL ONLY (chain-31337-gated, mock verifier, undeployed): leaf binding, 12 inputs, locks, timelocks, mature exits
  CalyxPasses            LIVE v2 slice: wrapper create/accept/ragequit; kinds are metadata; no redemption
  CalyxPassesV3          LOCAL ONLY (chain-31337-gated, mock verifier, undeployed): locked deposits, redeem/reclaim
  CalyxPrivateEscrow     LOCAL ONLY (chain-31337-gated, mock verifier, undeployed): invite/market sessions over locked v3 deposits
  Note vault SDK         Wallet build: encrypted Pass backup and restore
  Versioned verifiers    LOCAL: v4 Groth16 development custody and WHIR research; no live Spend verifier
  ERC-5564 / ERC-6538    LIVE: stealth announcements and meta-addresses
```

## 10. Roadmap and gates

1. **Phase 0/1 — Foundations and Shield transport (built; deployed).** Notes, keys, stealth addresses, dev Spend circuit, OHTTP relay/gateway/relayer code, Shield escrow on Tempo, Robinhood, Giwa and Elysium. Hosted relay/gateway operators remain pending.
2. **Phase 2 — Proof and pool core (in progress).** V2 is deployed without a Spend verifier. Local v3 tests use a mock verifier and chain-gated prototypes. The local v4 Groth16 custody prototype with a disposable setup requires independent ceremony, review, screening operations, recovery testing and separate deployments on all four Shield networks.
3. **Phase 3 — Private escrow and full Passes (local).** V4 groups acknowledged notes into signed schedules. Agreements and deliverables can be encrypted. Amounts, deadlines, grouping and requester remain public. Arbitration and live redemption remain open.
4. **Phase 4 — Work Proofs (partly local).** One- and two-payout minimum statements are local. Arbitrary-length earnings, reserve and batch claims remain proposed.
5. **Phase 5 — Hardening and migration (planned).** External audits and fuzzing, two-operator OHTTP hosting, timelocked/immutable verifier controls, reviewed v4 Groth16 public profile ceremony/rollout (WHIR remains research), note migration and public testnet reports.

No dates are promised. A step opens only after the previous gate holds and, before any value-bearing use, an external review.

## 11. Limits, prior work and commitments

**Not claimed / limits:**

- Testnet only; tokens have no value; mainnet transactions are disabled.
- No external audit; the pool/Pass contracts have internal tests only. No admin withdrawal function exists, but the owner can set any verifier immediately today; do not treat that as trustless custody.
- Development Groth16 setups are testnet/local-only and not registered; local v4 keys are disposable and carry no production assurance.
- No live Spend verifier, Pass redemption, private sessions, Work Proofs, ASP screening or cross-version note migration. The deployed v2 contracts have immediate owner/ASP powers and no timelock. V4 has only been tested locally and cannot spend v2/v3 notes.
- Local-only v3/PassesV3/PrivateEscrow contracts are tested only with `MockContextVerifier`, are chain-31337-gated, undeployed and unaudited; session metadata/amounts in the local escrow contract remain public.
- Privacy is stated per surface; public exits and public escrow sessions are public, and OHTTP does not cover page loads, API routes, wallet submission or admin.
- Issuer-level token freezes and pauses are respected and disclosed.
- Older Pass records stay in plaintext until the original wallet unlocks Shield on each network. Losing both local storage and a usable backup loses the note.
- Calyx consists of the open-source repository, testnet contracts and hosted services. If the team disappears, contracts remain on-chain and the code can be self-run, but hosted services and owner actions may stop.

**Prior work:** Calyx combines established shielded-pool techniques with Oblivious HTTP (RFC 9458), stealth addresses (ERC-5564/ERC-6538) and EIP-712 vouchers. Its focus is work settlement, typed Passes and scoped disclosure.

**Not decided:** mainnet timing or chain, future proof upgrades, governance, reviewer identities, screening criteria and appeals.

Questions and corrections: open an issue in the repository.
