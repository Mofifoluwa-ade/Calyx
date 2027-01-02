# Calyx threat model and residual risks

Status: **testnet-only draft, 31 December 2026.** This document covers the
public escrow, Calyx Shield escrow actions, OHTTP transport, the deployed
`CalyxShieldedPool` and `CalyxPasses` contracts, the locally tested but
undeployed `CalyxShieldedPoolV3`, `CalyxPassesV3`, `CalyxPrivateEscrow`, the
chain-31337-only v4 Groth16 custody prototype, encrypted note vault SDK module,
and the `/app` browser build. BNB Smart Chain
Testnet's Nym Private Agent Mode is covered separately in
[README.md](README.md). Addresses and operator configuration are in
[SHIELD_DEPLOYMENT.md](SHIELD_DEPLOYMENT.md); what exists today is summarised in
[WHITEPAPER.md](WHITEPAPER.md#4-what-is-built-and-what-is-not) and the build
sequence is in [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md).

Calyx has no company, legal entity, foundation or multisig treasury. "Calyx"
here means the open-source repository, the deployed testnet contracts and
whoever operates the web deployment, relay or gateway. Contracts already
deployed on a public testnet remain on-chain if the maintainers stop working;
hosted services, keys and support do not.

## 1. Assets and privacy goals

| Asset or goal | Why it matters | Where it can fail |
| --- | --- | --- |
| Test tokens held by escrow or pool | Testnet-only, no monetary value; logic must still conserve them | Verifier bugs, commitment/deposit mismatch, token issuer controls |
| Note secrets and Pass preimages | Whoever knows them can spend the note once spends exist | Browser storage, XSS, device access, lost backups |
| Worker wallet-to-session unlinkability | A worker should not have one public address across sessions | Escrow calldata, funding, withdrawal address, wallet RPC |
| Network metadata | IP address and which RPC/API endpoint a client asks | Direct RPC, page loads, Next.js APIs, wallet provider, OHTTP operator split |
| Settlement and work privacy | Amounts and work details should stay off public ledgers when a private mode is claimed | Public escrow, Pass metadata, public exits, URL fragments |
| Disclosure minimisation | One fact to one reader, not a master viewing key | Proof context binding, forwarding, verifier interface |
| Availability | Users can exit or ragequit without an operator | ASP approval state, owner powers, hosted transport |

**Not an asset goal today:** hiding the existence of a public work-board
session, hiding a public token transfer, mainnet custody, regulatory
compliance, or anonymity against a global observer. Calyx is not audited and
tokens have no value.

## 2. Actors and what each can see or do

| Actor | Sees | Can do | Cannot do |
| --- | --- | --- | --- |
| Chain observer / explorer | Every escrow field, pool deposit/commitment, Pass record, root, nullifier, verifier registration, public transfer | Read, link public data, correlate amounts and timing | Read note preimages that stay off-chain or decrypt in-pool notes |
| Public RPC provider | The user's IP on direct reads and wallet transactions; requested contracts/accounts | Log, censor, return stale or false read data | Move funds without a signed transaction; read off-chain notes |
| OHTTP relay | Client IP, ciphertext size and timing | Delay, refuse, rate-limit, profile metadata | Read request content when the gateway key is pinned and operators are separate |
| OHTTP gateway and its RPC provider | Decrypted RPC/action content and its timing, the relay's IP. This includes balance reads for the connected wallet and the session worker addresses in submitted actions | Censor, substitute read responses, observe actions before submission | See the client IP when it is reached only by the relay; move funds on its own |
| Relayer inside gateway | Each signed `*BySig` action and its deadline | Submit valid actions, pay gas, delay or refuse. `*BySig` actions carry no relayer fee | Change the action, recipient, amount, nonce or deadline; spend user notes |
| Calyx web host (Vercel) | Page-load IP, user agent, URLs, API calls; serves the JS bundle | Serve a different bundle, read anything the browser gives that bundle, log HTTP requests | Read OHTTP request bodies; submit user transactions without a wallet signature |
| Injected wallet / wallet RPC | Accounts, signatures, transaction submissions, chain switching | Refuse or alter what it displays, observe wallet activity | Sign a different digest without user approval, assuming a correct wallet |
| Browser / device | Keys and unlocked notes in memory, encrypted Pass records, unmigrated plaintext records, URL fragments, wallet session and exported backups | Exfiltrate unlocked material via XSS or a malicious extension | Read other origins' storage; decrypt an exported vault backup with no passphrase |
| Token issuer | Token holders and transfers; can pause or blocklist if the token supports it | Freeze or block transfers, mint test tokens | Read note preimages; move escrowed funds outside token rules |
| Deployer / pool owner | Public chain state; controls owner key | On deployed v2: register or replace any verifier immediately, change ASP manager, approve labels/set ASP roots, transfer ownership. On undeployed v3: queue changes behind `configDelay` (local only) | Call an admin-withdraw function (none exists) — but on deployed v2 can register a malicious verifier immediately once spends exist |
| ASP manager | Labels and proposed ASP roots | On deployed v2: approve or withhold labels, set a permanent ASP root. On undeployed v3: set roots that expire after `aspRootTtl` (local only) | Move funds; on deployed v2 stop an unapproved label from ragequitting if the label is first approved. v3's proof-based mature exit bypasses ASP/label approval (local only) |
| Pass creator / accepter | Public Pass fields and any handoff salt/note they hold | On deployed v2: create/accept/ragequit under contract rules; accept a Pass directly on-chain even while the app disables the button. On undeployed v3: redeem/reclaim through locked-deposit flows (local only) | On deployed v2 cancel an accepted Pass, redeem (no redemption function), or block creator ragequit once the label is approved. On v3 local, a missing real Spend proof means nothing settles yet |

## 3. Public and private surfaces today

| Surface | Public on chain | Kept off-chain / hidden | Live? |
| --- | --- | --- | --- |
| Public `CalyxEscrow` session | Requester, worker, token, budget, claimed amounts, task hash, timing, settlement memos; worker and requester addresses | Written brief in browser storage | Yes |
| Shield escrow worker action | Same public escrow fields; fresh per-session worker address; settlement recipient when value moves publicly | Wallet signing one local message; session seed; eventual withdrawal recipient chosen later | Yes, but OHTTP relay/gateway hosting is pending |
| `CalyxShieldedPool` deposit | Depositor, amount, label, commitment, leaf index, timestamp, root history | Note preimage (owner key, blinding, kind), if the client keeps it | Yes |
| `CalyxPasses` | Pass kind, amount, creator, recipient hash, commitment, leaf index, expiry, metadata hash, accepter, state, ragequit | Note preimage; recipient salt (URL fragment); note owner key | Yes, but acceptance is paused in `/app`; no verifier is registered |
| Pool spend / public exit | Nullifier, root, ASP root used, circuit version, recipient, amount, relayer fee; recipient/amount on the token transfer | Which note was spent; note owner; in-pool outputs if any | **No** — no Spend verifier is registered |
| In-pool private session | Locally built contract records session mode, participants, budget band/amount, commitment, leaf, metadata hash and timing on-chain | Intended session detail/salt stays off-chain, but no encrypted session-detail delivery exists; amounts/budget are still public on-chain | **No** — `CalyxPrivateEscrow` exists locally only, is undeployed and has only a mock verifier |
| Encrypted note vault | Vault JSON contains format/version, KDF/cipher parameters, salt/nonce and ciphertext | Note records encrypted with a user passphrase (scrypt + ChaCha20-Poly1305) | Wallet download/restore for v2 Pass notes; local storage uses separate Shield-derived AES-GCM keys |
| Work Proofs / scoped disclosure | The settled payout the proof refers to | Exact amount, behind a minimum for one payout or the sum of two; the proof binds its reader and expiry | **No** — built and tested locally on chain 31337 only |
| Browser OHTTP reads (when configured) | Chain data itself remains public | Browser IP from upstream RPC (relay sees IP; gateway sees content but not client IP) | Code exists; no hosted relay/gateway yet |
| Browser OHTTP worker actions (when configured) | Signed action content becomes public on-chain | Browser IP from the relayer/upstream RPC; relay sees ciphertext | Code exists; no hosted relay/gateway yet |

Residual visibility that is easy to miss:

- **Page loads and Next.js APIs** (`/api/sessions`, `/api/activity`, `/api/faucet`, `/admin`) go to the Calyx web host outside OHTTP. Vercel sees IP, user agent and URL.
- **Injected-wallet transaction submission and wallet RPC** are outside Calyx's OHTTP path. When OHTTP is configured, receipt waits and read helpers still use the OHTTP read client, but the wallet provider already saw the transaction.
- **URL fragments** carry Pass salts and requester settlement vouchers. They are not sent in HTTP requests, but they remain in browser history, copied messages, screenshots and anything with local browser access.
- **Gateway timing.** After unlock, `/app` reads balances for every paid worker in the loaded history (up to 500 sessions), so that read does not single out your session addresses. The cover is only as large as that history. The gateway still sees balance reads for your connected wallet close to the worker actions you submit, and can guess they belong together. Use a gateway you trust not to correlate them.
- **Fonts** are bundled with the app. Pages do not contact Google or any other font host.
- **Web analytics** are described in [WEB_ANALYTICS.md](WEB_ANALYTICS.md); they do not collect wallet addresses, but the web host still receives normal HTTP logs.

## 4. Trust and failure matrix

| If this fails or acts maliciously | Effect on funds | Effect on privacy | Control or residual risk |
| --- | --- | --- | --- |
| Token contract pauses, freezes or blocklists the pool or recipient | Escrowed or pooled tokens can be stuck or blocked; ragequit can fail while blocked | Public transfer still visible | Issuer controls are respected and disclosed; Calyx cannot override them |
| Escrow / vault / pool contract bug | Funds can be lost or locked | May reveal or corrupt state | Testnet only; internal tests only; no external audit; testnet tokens have no value |
| Owner registers a malicious verifier | Once a verifier is live, a malicious verifier could approve forged spends and drain the pool | Could break nullifier/backing claims | **Open gap on deployed v2:** owner can call `setVerifier` immediately; no timelock or immutable verifier. Local v3 adds a `configDelay` queue and owner-epoch invalidation but is undeployed and has no real verifier. Do not hold value |
| Owner/ASP approves a label or changes ASP root | Can exclude notes or let them spend; on deployed v2 approving a label removes that deposit's ragequit option | Public events, but no timelock on v2 | **Open gap on deployed v2:** immediate owner/ASP powers; `approvedAspRoots` is append-only; ragequit requires an unapproved label. Local v3 adds ASP root TTL, deposit-only pause and proof-based mature exit bypassing labels, but is undeployed |
| Encrypted vault backup leaked with weak passphrase | Note secrets can be brute-forced offline | Full note compromise | Vault uses scrypt (`N=65536, r=8, p=1` default) + ChaCha20-Poly1305; passphrase strength is the user's responsibility; `/app` exports and restores v2 Pass records only |
| Relay and gateway run by one operator (or collude) | None directly | Can link client IP to request content; OHTTP split-trust property is lost | Operators must be separate; not yet hosted |
| Relay refuses service or is unavailable | No direct loss; configured app fails closed and actions stop | IP/timing/size visible to relay | Fail-closed read client; user can run own relay or use wallet directly, which reveals IP/sender |
| Gateway key is not pinned | None directly | A relay that supplied the key could substitute its own and decrypt requests | `/app` refuses a remote relay unless `NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG` is pinned. Only loopback development fetches the key through the relay |
| Someone other than the worker submits a full-budget voucher | The worker is still paid, but `settleSession` transfers to the worker address instead of crediting `claimable`. A Shield worker has no gas there, so the payout is stranded until the address is funded | Funding the address publicly links the funder to that worker | **Open in the deployed escrow.** `/app` turns off direct settlement when the worker address has never sent a transaction, and Wallet → Worker payouts can recover the tokens once gas arrives (not on Tempo). Share vouchers privately |
| Relayer key is compromised | Attacker can submit valid signed `*BySig` actions early or censor; cannot alter or replay them | Relayer sees action content, already public on-chain later | Actions bind exact call, nonce and deadline; keep keys off Vercel; use a dedicated test-gas key |
| RPC provider returns false reads or censors | Client can be shown wrong balances/state; signed transactions still execute on-chain | Sees gateway IP with OHTTP, user IP without it | Users should verify critical state; OHTTP does not authenticate RPC answers |
| Web host is compromised or serves a malicious bundle | A malicious bundle could read in-memory keys and unlocked Pass notes and ask the wallet to sign | Full compromise of browser-held secrets while the app is open | Self-run the SDK/app or verify builds. Storage encryption cannot defend a compromised bundle |
| Device / browser is compromised (XSS, malicious extension) | Note secrets, Pass preimages, wallet sessions, pending vouchers and an unlocked vault can be stolen | Full loss of local privacy | No passkey lock. Local records reveal count and a hash of each public commitment. Old records are plaintext until migrated |
| User clears browser storage or loses device | Note preimages are lost; unaccepted Passes may still be ragequitted by the creator after the delay while the label is unapproved, but accepted Passes in deployed v2 cannot be redeemed or cancelled | Nothing to hide, but funds can be stuck | No recovery service for a lost note or vault passphrase; deployed accepted Passes are locked permanently in v2. Local v3 Passes add redemption/reclaim only in tests with a mock verifier; not deployed |
| Maintainers disappear | Deployed testnet contracts keep running on-chain; hosted app/relay/gateway stop; owner actions may become impossible | Hosted privacy disappears; on-chain data remains public | Open-source SDK/relay code can be self-run; no legal entity, no recovery, no company guarantee |
| Token is fee-on-transfer or changes balance outside transfers | Deposit checks exact balance delta and rejects short deposits; withdrawals may deliver less than `withdrawAmount` | Public transfer amount mismatch | Token allowlist must reject fee-on-transfer/rebasing assets; current testnet tokens are fixed-supply or mock faucet tokens |

## 5. Contract trust details (deployed testnet code)

### `CalyxShieldedPool`

- **No admin withdrawal function.** Owner and ASP roles have no path to call
  `token.transfer` directly. Funds leave only through `ragequit` (original
  depositor, unapproved label, delay elapsed) or `spend` (registered verifier).
- **Owner powers are immediate today:** `setVerifier`, `setAspManager`,
  `setLabelApproved`, `setAspRoot`, and two-step ownership transfer. There is
  no timelock, no pause function and no verifier immutability in the deployed
  contract, even though earlier design notes described a timelocked guard.
- **`ragequit` does not check nullifiers.** The deployed pool records that a
  deposit was ragequit but not whether its note was already spent. If a Spend
  verifier were registered, a depositor could spend the note and then ragequit
  the same deposit while its label is unapproved, taking the value twice from
  other depositors. No verifier is registered, so this is not reachable today.
  **Never register a verifier on the deployed v2 pools**; a new pool is needed.
- **No Spend verifier is registered** and no approved ASP root exists at
  deployment. `spend` reverts with `unknown verifier` and `asp root` checks
  until an owner/ASP configures them.
- **Deposits are not screened by the contract.** The caller supplies an
  arbitrary `label`; the pool records it and relies on the owner/ASP later
  approving or withholding that label. `approvedAspRoots` is never cleared,
  and there is no full ASP membership tree in this deployed slice.
- **Ragequit** requires the original depositor, an unapproved label, the
  deposited amount, and `ragequitDelay` (3600 seconds on the deployed pools).
  An approved label disables ragequit for that deposit. The owner/ASP can
  therefore approve a label and remove the ragequit escape hatch.
- **Root history** is a 64-root rolling window; older roots stop being valid
  as new deposits arrive.
- **Deposit-to-commitment binding is missing.** `deposit(amount, commitment,
  label)` checks that `amount` tokens arrived but does not check that
  `commitment` opens to `amount`. An attacker could deposit a small amount
  while inserting a commitment their later proof opens to a much larger value.
  This breaks the backing invariant as soon as a Spend verifier is live and
  must be fixed in a new pool version before any verifier is registered.

### `CalyxPasses`

- A Pass is a value-backed pool deposit plus a public metadata wrapper.
  `createPass` pulls the token from the creator and calls `pool.deposit`;
  `CalyxPasses` is the pool depositor, and `ragequitPass` forwards the exact
  returned amount to the creator when the Pass is still Open and the pool
  permits ragequit.
- **Pass kind is metadata only.** The contract does not link a Work Payment,
  Milestone Payout or Escrow Budget Pass to a `CalyxEscrow` session, budget,
  milestone or requester; labels such as "escrow link pending" are honest
  descriptions of that gap.
- **Acceptance** sets `Accepted` and records `acceptedBy`. If `recipientHash`
  is set, acceptance requires the recipient address and the salt chosen at
  creation. A recipient-bound Pass reveals the recipient when accepted.
- **Accepted Passes cannot be cancelled or ragequitted** by the creator or
  the contract. `CalyxPasses` has no redemption function at all, so accepting
  a Pass locks the deposit permanently in the current contract; even a future
  Spend verifier would require a new `CalyxPasses` version/redemption flow
  (plus the note preimage) to unlock it. `/app` disables acceptance, but
  anyone can call `acceptPass` directly on-chain.
- **Expiry** only blocks acceptance after the timestamp; it does not refund
  or cancel an expired Open Pass automatically. Creator ragequit remains the
  only recovery path while acceptable conditions hold.
- **No owner or admin** exists in `CalyxPasses`.

### `CalyxEscrow` and `VerifierRegistry`

- Settlement is requester-signed. `CalyxEscrow` checks the EIP-712 voucher
  and generation/nonce rules; it does not independently verify work or read
  `VerifierRegistry`. Registry records are self-reported events and new
  verifiers start inactive until the owner activates them.
- Owner can allowlist tokens, set fee recipient, set protocol fee (cap 10%)
  and manage registry verifiers; ownership transfer is two-step. These powers
  do not let the owner move an open session's budget except through the
  documented fee.

### Locally tested v3 contracts and note vault (UNDEPLOYED, chain-31337-gated, mock verifier only)

These files are in the repository and tested locally with
`MockContextVerifier`; they are **not deployed**, have **no real Spend
verifier**, and are not used by `/app`.

- **`CalyxShieldedPoolV3`** (`contracts/src/privacy/CalyxShieldedPoolV3.sol`,
  15 forge tests; constructors now require `block.chainid == 31337` and are
  deprecated local prototypes): inserts an outer leaf
  `keccak256(abi.encode("CalyxLeaf@3", token, amount, innerCommitment))` so the
  public deposit amount is bound into the tree; inner commitments are
  `keccak256(abi.encode("CalyxNote@3", token, amount, ownerKey, blinding, kind, lock, lockId, 3))`.
  Spend public inputs are 12:
  `[root, nullifier, aspRoot, outputLeaf0, outputLeaf1, withdrawAmount, recipient, fee, relayer, lock, lockId, depositLeafIndex]`.
  `depositLocked` creates lock-bound deposits with unique per-lock ids; locked
  spends require `msg.sender == lock`, the matching record and one-time
  `consumed`; `refundLockedDeposit` is lock-only, delayed and shares
  `consumed`. `matureLeaf` copies a deposit into a separate mature tree after
  `ragequitDelay`; `ragequitWithProof` requires positive withdrawal,
  `aspRoot == 0`, shared nullifier set and bypasses ASP/label approval. Direct
  label-gated ragequit is removed. Verifier and ASP-manager changes are
  queued behind `configDelay`; ownership acceptance bumps `ownerEpoch` and
  cancels stale queued actions. Pause affects deposits only. ASP roots carry
  `aspRootTtl` expiry. `IShieldContextVerifier` receives `contextHash` (new
  interface so the deployed v2 selector is unchanged). **Limits:** undeployed,
  mock verifier only, no audit, no browser integration, no real spend path.
- **`CalyxPassesV3`** (`contracts/src/privacy/CalyxPassesV3.sol`, 8 forge
  tests): wraps v3 locked deposits; `createPass` calls `pool.depositLocked`
  with `lock = passes` and `lockId = passLockId(passId)`; `acceptPass` supports
  salted recipient binding; `redeemPass` validates 12 inputs, lock/lockId/leaf
  and calls `pool.spend`; `ragequitPass` and `reclaimExpiredPass` use
  `pool.refundLockedDeposit` so v3 ASP approval cannot block them. Work kinds
  remain metadata only and are not linked to `CalyxEscrow`. **Limits:**
  undeployed, mock verifier only.
- **`CalyxPrivateEscrow`** (`contracts/src/privacy/CalyxPrivateEscrow.sol`, 12
  forge tests): one locked v3 deposit per session with
  `sessionLockId(sessionId) = bytes32(sessionId + 1)`; Invite/Market modes and
  Open/Active/Settled/Refunded states; salted invite acceptance; Market claim
  disallows the requester; `settleSession` checks Active, unexpired, purpose
  `"escrow:settle"`, 12 inputs, lock/lockId/leaf binding, budget bounds, public
  payout to the assigned worker, in-pool output rules and full-settlement rule
  when no outputs exist, then calls `pool.spend`; cancel/expired reclaim use
  `pool.refundLockedDeposit` and obey the pool delay. **Limits:** undeployed,
  mock verifier only; session participants, metadata hash, budget band/amount
  and timing remain public on-chain; no encrypted session-detail delivery;
  no browser UI; the full Spend relation must enforce commitment opening and
  value conservation.
- **Encrypted note vault** (`packages/shield-sdk/src/vault.ts`, SDK tests):
  versioned JSON envelope (`format = "calyx-note-vault"`, `version = 1`) using
  scrypt (default `N=65536, r=8, p=1`, 16-byte salt) and ChaCha20-Poly1305
  with a 12-byte nonce and the canonical header as AAD. Note records carry
  `noteVersion` and optional `lock`/`lockId`/commitment/leaf metadata; wrong
  passphrase, tampered header/ciphertext, unsupported format/version and
  invalid records reject. The wallet supports export and restore of v2 Pass
  notes. Unlocking requires the original wallet and deterministic Shield keys.
  There is no recovery service or passkey lock.
- **SDK v3 helpers** (`packages/shield-sdk/src/poolV3.ts`): mirror the v3
  commitment/leaf/12-input format with fixed vectors checked against Solidity.
- **Stale dev verifier removed:** the old five-input `SpendVerifier` and its
  fixture are no longer in the repository; only the pinned v4 development
  verifier generated by the local runner exists at test time.

### Local v4 Groth16 custody prototype (UNDEPLOYED, Anvil chain 31337 only)

`CalyxShieldedPoolV4` and its embedded Gift and Work Payment/Payout
`CalyxPassesV4` registries are local prototypes, restricted by constructor to
`block.chainid == 31337` with development-only proof labels
(`calyx-groth16-dev@2` / `spend@4-groth16-dev-2`). The pool verifies a 20-signal
Groth16 Spend statement, uses a nonzero minimum deposit, and requires a fixed
reviewer set of 2–10 unique addresses with a threshold of at least two over
an `(aspRoot, approvedPoolRoot, approvedCount)` snapshot; approval expires
after one day and fresh votes can renew it in a new approval round. Each
Spend verifies the proof before consuming a wrapper, opening a lock, recording
a nullifier, delivering outputs or paying out, and checks the twelve envelope
public inputs are canonical field elements. Released Work Payments stay
reserved for the worker after expiry; unredeemed Gifts and unreleased work can
refund publicly; a delayed sparse maturity insertion lets unlocked notes and
released payouts exit without a reviewer. The wallet enforces chain-aware
snapshot confirmations, checks bitmap and count, and requires at least two
approved leaves for ordinary spends. The generated worker embeds artifact
digests. A compromised origin could still replace the worker or page.

**Limits and deploy gates.** This prototype has only a disposable development
setup and no external audit; it is not deployed. The circuit does not prove
ciphertext delivery or recipient key binding (a sender can submit a valid spend
with unusable ciphertext). Local Work Payment release requires a signed
receipt and proof of locked-note ownership. The nullifier is visible at
acknowledgement and links settlement. The worker must check the agreed
terms and the sender must authenticate the signer separately. Local v4
uses a deployment-specific random secret and separate role keys; legacy
EIP-712 derivation remains unscoped. The dev-2 circuit checks both output
kinds, including unlocked change. Public deployment also needs independent phase 2 contributions,
reviewed profile pins, designated reviewers and an operations policy.

## 6. Known gaps and blockers before privacy end-to-end

1. **No live Spend verifier.** The separate v4 circuit and Anvil proof tests
   cannot spend v2 or v3 notes. Local v4 Groth16 custody uses a disposable
   single-party development setup and measured about 320,000 gas for
   verification and 3.71M gas for a complete payment including verification on
   Anvil; it is not registered anywhere. The earlier WHIR research profile 4
   needed 3 verification transactions and about 17.25–17.40M gas per proof
   (about 20.6M for a complete payment); WHIR soundness-regime choices
   (capacity-style conjectured versus proven Johnson bounds), aggregation,
   production custody and screening remain open. A stalled relayer, changed
   root or expired context can leave a verified ticket unusable. The local
   ledger has no production screening or liveness policy. The transparent
   ZKBoo spike proves a tiny demo circuit (137 repetitions, 113,984 bytes,
   ~3.2M Foundry gas for the demo), not note
   membership/nullifiers/value conservation/ASP membership. No verifier is
   registered on any deployed pool. Local v3 tests use `MockContextVerifier`;
   spends, Pass redemption and private escrow settlement are not live.
2. **Deposit commitment binding is fixed only in undeployed prototypes.**
   Deployed v2 still accepts an arbitrary off-chain commitment without binding
   it to the deposited amount. Do not register a Spend verifier on v2; a new
   reviewed version is required after a real verifier and audit exist.
3. **Proof-envelope context is not cryptographically bound in the deployed v2
   verifier call.** `ProofEnvelopeLib.validateEnvelope` checks the envelope's
   own fields and recomputes `contextHash`, but deployed
   `IShieldVerifier.verifyProof` receives only `circuitId`, `circuitVersion`,
   `proof` and `publicInputs` — not `contextHash`, `reader`, `expiry` or
   `purpose`. Local v3's `IShieldContextVerifier` passes `contextHash`, but
   only a mock verifier implements it; local v4 binds context-hash limbs in its
   Groth16 statement, still without a deployable reviewed profile. The real
   verifier/relation must bind `contextHash` in the verified statement before
   scoped disclosure or expiry semantics rely on envelopes.
4. **Owner verifier power.** On deployed v2 a malicious owner can register a
   verifier immediately. Local v3 adds a `configDelay` timelock and
   owner-epoch cancellation, but it is undeployed and unaudited. A reviewed
   timelock/immutable path is required before value-bearing use.
5. **ASP is not production screening.** On deployed v2 labels are
   caller-supplied, approved roots never expire, there is no membership tree
   and ragequit can be blocked by approving a label. Local v3 adds ASP root
   expiry, a deposit-only pause and a proof-based mature exit that bypasses
   ASP/label approval, but is undeployed and still lacks a real ASP membership
   tree and testnet screening policy. Local v4 adds an explicit reviewer quorum
   over a published root/count snapshot with one-day approvals, fresh-vote
   renewal and a delayed sparse exit, but remains a disposable local prototype.
6. **Pass kinds are not escrow-linked.** Work Payment, Milestone Payout and
   Escrow Budget are labels on a pool deposit in deployed v2 and local v3. Local
   v4 separates Gift and Work Payment/Payout registries and protects released
   work, but work kinds are still not linked to a session, milestone or budget
   in `CalyxEscrow`.
7. **Private escrow/Pass v3, Work Proofs and the v2 refund-and-redeposit route
   are local only; designated-verifier mode and anonymity-set measurement are
   still missing.** Local v3 pool, `CalyxPassesV3` and
   `CalyxPrivateEscrow` are deprecated chain-31337-gated prototypes with
   contract tests using a mock verifier only; they are undeployed and not
   wired into `/app`. They are not live features.
8. **OHTTP hosting and coverage.** No hosted two-operator relay/gateway
   exists yet; unconfigured builds use direct RPC. Requests and responses now
   use power-of-two size-bucket padding (still no batching), upstream and key
   config response sizes are capped, fetched key configs expire, and gateway
   key rotation can accept multiple key ids. OHTTP does not cover page
   loads/API routes/wallet submission/admin, and depends on the relay and
   gateway being separate operators. Relayer sponsorship has no fee-economics
   guard; use disposable test gas only.
9. **Browser note storage.** Migrated Pass notes use AES-GCM under an HKDF key
   derived from the spending key and wallet/chain/pool/Pass/token scope.
   Unlock each wallet and chain to migrate its plaintext records. Legacy
   records lack a pool identifier. Back up each deployment before switching.
   Clearing the browser without a backup can permanently lose the opening.
   Backups require a strong unique passphrase and the original Shield keys.
10. **No external review.** Internal unit tests are not an audit. Testnet
    tokens have no value; mainnet use is disabled.

## 7. Assumptions and non-goals

Calyx assumes the underlying chains and RPCs eventually include valid
transactions, the token contracts behave as documented, the browser's
cryptography is correct, a configured OHTTP relay and gateway are operated
separately, and a pinned gateway key config is authentic. It does not assume
users have fresh addresses, act at convenient times, avoid reusing amounts, or
run on uncompromised devices.

Calyx does not claim invisibility from a global observer, privacy after a
public exit, safety against a compromised device or web deployment, strong
anonymity in a small pool, recovery of lost notes, or that testnet contracts
are production-ready. No company, audit, bounty or legal compliance programme
exists yet.

## 8. Verification and reporting

Evidence, test counts and reproduction commands are in
[WHITEPAPER.md](WHITEPAPER.md#7-evidence) and
[PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md#5-reproduction): the latest local
run had 146 forge tests, 63 Shield SDK tests, 17 web library/storage/config tests
and 14 relay/gateway/relayer tests passing, including the chain-gated undeployed
v3 contract and vault tests. The 31 December source audit follow-up fixed
reviewer quorum/deposit-floor/expiry-renewal and verify-before-mutate checks,
vault/proof-envelope input bounds, artifact pin source, OHTTP response caps
and padding, relay quotas/CSPRNG delays and finality-aware wallet snapshots.
It did not close delivery/recipient binding, EIP-712 domain/viewing-key scope,
output kind range checks, ceremony independence, hosted OHTTP or external
audit gates; see [SHIELD_V4_HANDOFF.md](SHIELD_V4_HANDOFF.md#audit-follow-up-31-december-2026).
Security issues should be reported through the repository's issue tracker
without posting live secrets or private keys; test only on local forks, not
on another person's notes or deployed funds.
