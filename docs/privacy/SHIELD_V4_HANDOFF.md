# Shield v4 operator handoff

1 January 2027 · local development only

The v2 pools on Tempo Moderato (42431), Robinhood Chain Testnet (46630),
Giwa Sepolia (91342) and Elysium Testnet (99801) have no registered Spend
verifier. Accepted v2 Passes lack a redemption method. Keep creation and
acceptance off. Preserve open-Pass refunds, history and backups. Neither
the v3 Keccak contracts nor this v4 circuit can spend v2 notes. Do not
import a backup as evidence of a spendable balance. BSC testnet (97)
continues to use Nym Private Agent Mode separately.

## What runs locally

The `CalyxShieldedPoolV4` constructor restricts deployment to chain 31337.
Its proof system label and circuit label are development-only. The constructor
takes two to ten unique nonzero reviewers, a threshold of at least two, and
a nonzero minimum deposit. It creates two `CalyxPassesV4` registries: Gift
and Work Payment/Payout. Each registry accepts calls only from the pool. The
pool binds 20 public signals to the proof and validates token transfers,
public context, original index, lock, nullifier, public field bounds and
encrypted deliveries before mutating wrapper, nullifier or withdrawal state.
The verifier cannot be swapped by an administrator. Only exact-transfer tokens
are supported.

The `openLocalShieldWallet` module in `apps/web/src/lib/shieldSpend.ts`
replays confirmed pool events, derives a recipient and prepares encrypted
deposits and Spend calldata for one input at a time. Its snapshot depth is
chain-aware (`shieldFinalityConfirmations`: one confirmation on 31337, twelve
as the default elsewhere). The UI and wallet require at least two approved
leaves for ordinary spends. This is a demo minimum, not a count of people.
The dedicated worker checks embedded SHA-256 pins for the zkey and vkey,
and checks the pinned snarkjs and WASM
digests and all public signals. It takes no remote proving endpoint. Abort
the wallet on lock, account change or chain change; rescan after each
confirmed spend. Serialize submissions to avoid conflicting selections. The
module is local-only; `/app` has no public v4 configuration or production
transaction submission path. Only the public data in a prepared transaction
may go to a relayer. Never send a witness, signature used for key derivation
or viewing key to one.

The worker expects same-origin `/shield/snarkjs.min.js`, `/shield/spend.wasm`,
`/shield/spend.zkey` and `/shield/vkey.json`. The runner generates
`/shield/worker.js` with the local key digests. An attacker controlling the
origin can still replace the page or worker. Public releases require
independently authenticated code and pins. The browser test uses loopback. Never
copy those inputs to a public site.

## Run the disposable wallet

With the [local compiler prerequisites](../../packages/shield-circuits/v4/groth16/README.md)
and port 8545 free, run from the repository root:

```sh
npm run test:v4:groth16 --workspace=@calyx/shield-circuits -- --custody --wallet
```

This interactive command starts a private loopback Anvil instance, mints
disposable units, and stages only the public prover files plus
`worker.js` under `apps/web/public/shield/`. Use the printed command in
a second terminal to start Next on loopback. Never build or publish the site
with those files present. Open `/app/wallet`, connect a disposable
wallet on a Shield network. In the local panel generate and privately save
a fresh random v4 secret for this deployment. Enter it again on each scan.
The connected wallet signature cannot recover these notes. Transactions use the
first unlocked Anvil account, including requester release; review snapshots
are approved by both unlocked Anvil accounts to meet the local threshold of
two. This reveals the gas payer and does not exercise hosted OHTTP or
independent reviewer operations.

1. Select recovery without reviewer and rescan the empty pool. Approve
   an exact amount, rescan, then deposit. Use integer base units. Repeat for
   a second deposit before testing ordinary spending.
2. Enter `refresh` in the operator terminal, check the ordered leaves and
   enter an explicit bitmap, e.g. `11` approves both reviewed leaves.
   Confirm the bitmap at the second reviewer prompt. A mismatch or a changed
   snapshot cancels the proposal before either vote. This simulates two
   reviewers using one terminal. The console submits the same `approveRoot(aspRoot, poolRoot, approvedCount)`
   tuple from both unlocked accounts; the pool activates it only after both
   votes. Uncheck recovery and rescan with that bitmap. Review again after new
    leaves appear. Have the recipient sign a fresh positive ID below 2^92.
    For an ordinary payment, specify the exact amount when signing. For
    Gift, Work Payment or Payout, leave the amount blank when signing.
    Exchange signed JSON privately and confirm the signer over a separate authenticated
    channel. Use the same ID for funding. Record the public position index.
    Rescan after every transaction.
3. For work, review the newly funded leaf. The worker selects Acknowledge
    with the agreed index, requester, kind, amount, ID and deadline. Confirm
    the receipt before the requester selects Release. Both transactions
    must land before expiry. To exercise recovery, then enter `advance8d`.
   Scan in recovery mode, insert the mature note, rescan, then exit to a
   public address. A candidate may still be too young or unreleased; the
   pool enforces both conditions. Concurrent insertions may require a retry.
4. Stop Next, then type `quit` to remove the staged files and stop Anvil.
   After an interrupted run remove only those disposable files before a
   web build. Never reuse these keys or addresses on a public chain.

## Decisions and operator responsibilities

* **Review:** appoint two to ten independent reviewers for each pool and a
  threshold of at least two. Use a confirmed block, all ordered leaves, and
  explicitly approved decisions bound to the scope, block number, block hash,
  leaf and index. Missing, pending and blocked leaves remain excluded.
  `buildScreeningSnapshot` produces an ordered bitmap, pool root and sparse
  approval root. Independently compare the pool root with the canonical
  block. Publish the bitmap, block reference and approved count to all
  wallets. Each reviewer submits the same
  `approveRoot(aspRoot, poolRoot, approvedCount)` tuple; the pool activates
  it only when the configured number of distinct reviewers agree. Append
  `false` for subsequent unreviewed leaves. A wallet checks both tree roots
  against a trusted RPC checkpoint, verifies the reviewed prefix and count,
  and enforces `minApproved`. Each reviewer has one replaceable vote that
  expires after one hour. After approval expiry the same snapshot
  needs fresh reviewer votes. A new approval root invalidates older regular
  Spend proofs. Reviewers can deny service or publish misleading decisions.
  Source criteria, operator identities, an appeals channel and per-chain
  finality thresholds still need approval. The local one-day TTL is
  provisional.
* **Gift:** redemption is a single proof-authorized spend. Anyone may
  trigger a refund to the original requester at or after the deadline if
  the Gift remains unredeemed.
* **Work Payment/Payout:** only the requester may release before expiry,
  after a receipt signature and proof of ownership of the locked input.
  Only unreleased work can refund after expiry. Released payouts remain
  reserved indefinitely for the note holder. The worker should decrypt and
  validate the locked note and terms before performing work. There is no
  independent dispute process. Lost keys or unusable ciphertext can leave
  released funds inaccessible.
* **Reviewer outage:** `readSparkSnapshot(..., 'exit-only')` returns no
  spendable approvals. Rebuild mature paths from `Matured` events and the
  corresponding deliveries. After the provisional seven-day delay, anyone
  can call `mature(index,path)` for an empty slot. The holder proves a full
  withdrawal with the original index and same nullifier. Released work
  remains subject to its registry check. The insertion reveals the index;
  sparse recovery sets may have very little anonymity. The production UI
  for this exit and v2 migration remains outstanding.

## Audit follow-up (31 December 2026)

The review covered privacy code at commit `7b35245` and was source-verified
without running the test suites. No permissionless value-conservation break
was demonstrated assuming an honest ceremony and pinned verifier, but the
review found trust seams and undeployed-path risks. Local fixes in this
working tree:

* **Reviewer quorum and deposit floor:** v4 now requires a fixed set of
  2–10 reviewers, threshold quorum over `(aspRoot, approvedPoolRoot,
  approvedCount)`, reviewer votes bound to one review snapshot, repeat-safe
  active approval, fresh votes after expiry via an approval round, and a
  nonzero minimum deposit. The wallet displays the approved count and
  supports a minimum privacy floor.
* **State changes after verification:** `spend` verifies the proof before
  consuming a wrapper, opening a lock, recording a nullifier, delivering
  outputs or paying out, and rejects out-of-range public inputs.
* **Undeployed v3 paths:** `CalyxShieldedPoolV3`, `CalyxPassesV3` and
  `CalyxPrivateEscrow` constructors are now restricted to chain 31337 and
  marked local prototypes. The stale five-input dev verifier and fixture
  were removed.
* **SDK and browser:** proof envelopes reject expiries beyond one hour; vault
  passphrases require NFC-normalized non-blank input of at least eight
  characters and scrypt work bounds; public task hashes use a random salt and
  length-safe encoding; the local worker now embeds build-time key digests.
  Spark modules are in the workspace package, pending a new npm release.
* **Transport:** OHTTP messages use power-of-two size buckets (no batching),
  fetched key configs and upstream responses are size-capped, cached gateway
  keys expire, gateway rotation accepts multiple key ids, RPC log filters are
  validated safely, relayer delays use CSPRNG randomness, and relayer limits
  include per-worker quotas. The agent worker and browser poll with jittered
  delays.
* **Regression evidence:** the local `--custody` Anvil scenario passed all
  nine real-proof cases after the fixes (verifier 4,080 bytes, 935,397 deploy
  gas, 319,771–319,772 verification gas; pool 15,989 bytes, 7,951,984 deploy
  gas). At `d717ac3`: 146 Foundry tests (0 failed, 1 skipped), 52 Shield SDK
  tests, 12 relay/gateway tests and 6 web library/storage/config tests. A fresh
  `--browser --custody` rerun after the fixes also passed all nine real-proof
  cases; Chrome's accepted payment proof took 25.608 seconds (3,718,731 gas
  including verification), exercising the same-origin artifact manifest and
  pinned worker.

## Re-audit of d717ac3

* N1–N3: the pool bounds counts by the recorded size of each historical root.
  Wallets check the bitmap, sparse root and count at one block. A quorum can
  still attest to false data on-chain. Reviewer rotation remains unresolved.
* N4–N5: the generated worker embeds the key digests. The relay reserves
  replay and quota slots before simulation, releasing them on failure.
  Quotas remain process-local and worker identities can be rotated.
* N6–N7: legacy SDK vaults can use the original password bytes and old KDF
  parameters under the original resource caps. On `needsReencryption`, export
  a fresh backup. The one-hour limit applies at creation and v4 submission;
  parsing is clock-independent and binding checks use the caller's clock.
* N8–N9: the largest default request bucket reserves 55 bytes for OHTTP.
  The relay admits a 2 MiB RPC response plus framing. Single-block tags are
  supported; mixed ranges require numeric heights. The ZKBoo demo is excluded
  from the SDK package and the legacy build no longer emits Solidity.

## Local v4 receipt and recovery protocol

`sparkKeys` uses a fresh 32-byte random secret per deployment and HKDF-SHA256
with chain, pool and token scope. Spend, view and per-ID receipt keys use
different labels. Never derive this secret from a legacy wallet signature.
Keep the secret and deployment coordinates together in private storage.
The local wallet can download a versioned encrypted recovery file. Use a
unique passphrase (12 characters minimum) and test restoration against the
same deployment before depositing. The file contains a public scope and an
authenticated encrypted secret (scrypt N=65536, r=8, p=1; ChaCha20-Poly1305).
The file does not archive chain history. Restoration requires pool events.
There is no hosted recovery. Losing both the secret and access to its
backup can lose the balance.
Existing v1 wallet keys and encrypted Pass backups retain their old recovery
path. For old local v4 notes, use the original wallet and pool to exit or
transfer before switching keys. There is no automatic conversion or v2 spend.
For a single opening use `discloseSparkNote` with a reviewer's fresh public
key; `readSparkDisclosure` checks it against an independently confirmed leaf
and lock terms. It reveals the opening, including owner and blinding, to the
reviewer. It proves neither ownership nor current unspent status.

The signed card binds scope, ID, owner, viewing public key and signer.
For payments the recipient creates a fresh encrypted output, decrypts it,
checks the opening against the leaf and signs both leaf and ciphertext.
The sender verifies the signature and agreed amount and uses that exact
output in the proof. Never post the request publicly: it contains the amount
and blinding and links the recipient to the public leaf. A request is not
proof of payment; confirm the delivery from the canonical pool history.
The pool rejects repeated leaves across deposits and spends. If an opening
leaks, a third party could fund the same leaf first. Check the wallet and
request a fresh note if needed. The pool cannot enforce use of the wallet
or prove that arbitrary ciphertext was decrypted.

The work lock ID packs the ID above the 160-bit signer. `work:ack:v1` uses
the existing Spend relation with a separate purpose. The worker wallet
decrypts and checks the note and agreed terms before signing the delivery
and proof context. The pool checks the signature and ownership proof without
consuming the note. Acknowledgement publishes the nullifier and links it to
the position and later spend. It cannot disable the unreleased refund.
The card's owner and viewing public key are stable within a deployment;
do not assume separate IDs hide links from counterparties.

### Settlement receipts (local SDK)

After a proof consumes a released Work Payment or Payout, `settledWork(index)`
commits to the delivery digest, full lock ID and nullifier. A refund, Gift,
acknowledgement or release alone does not create that record. The holder of
the per-ID receipt key can sign `settlementReceipt` for a reader address,
fresh 32-byte nonce and expiry within one hour. The reader must supply its
own expected challenge, clock and confirmed `settledWork(index)` from the
trusted deployment to `verifySettlementReceipt`, then retire the nonce.
Requesting one index can reveal interest to the RPC provider. The signature
is transferable. This links a public payment to the signer; it does not hide
its amount, establish real-world deliverable quality or prove current funds.
The separate Work Proof supports one payout or a pair. Both proofs can be
forwarded. Designated-verifier mode remains open.

### Private Work Proof

Start at `/app`. Overview and Wallet distinguish public token balances
from cumulative releases to per-session worker addresses. These earnings
include previous withdrawals. They are not a spendable private balance.
The Shield shortcut opens Wallet → Worker payouts. Wallet also contains
Payments & Passes and Recovery. Plan milestones in New session and create
or verify challenges in Work → Work Proofs. Old Shield URLs redirect here.

On the four Shield networks, Work and the session action share a claim
preference. New claims default to a fresh Shield worker. If the relay is
unavailable, a worker must explicitly select Public wallet to claim directly.
The choice resets on account or network changes. It does not change existing
claims or hide escrow amounts, deposits or withdrawals. BSC uses its separate
agent mode. The browser never submits BSC actions to the Shield relay.

Public builds let readers draft challenges, plan budgets and inspect backup
headers locally. Only configured loopback development builds load the v4
wallet. Switching tools clears the local wallet; save a verified backup
first. Tool views suppress first-party activity and analytics events.

Local balances describe the confirmed scan, in token base units. The
payment total excludes locked, pending and unapproved notes and is zero
below the configured minimum approved set. Each payment still needs one
unlocked note large enough to cover it. The source selector filters by
operation; release, expiry and maturity rules still apply. For ordinary
spending the wallet checks the confirmed block hash, active reviewer root
and expiry at scan, before and after proving, and after user confirmation.
If the snapshot changes, rescan. Recovery scans load no approval decisions;
delayed exits use the maturity tree independently of the reviewer quorum.

The local proof page supports one payout or the sum of two distinct payouts
from the same spending key. The second statement has its own verifier,
`calyx-pair-groth16-dev@1`, response domain 412 and a 129-bit sum. It checks
ordered positions and distinct indices. The reader requires at least two
qualifying unordered pairs. They can overlap or belong to the same person.
This does not establish an exact income, a date range or an employer count.
Use `workReader(vkBytes, verificationKeySha256, true)` with the pair key.
The browser can verify without unlocking a wallet: create a challenge,
keep the tab open, and paste the returned proof into the verification form.
The local runner uses an offset clock to test expiry. Paste the versioned
challenge into the worker form and select one or two recovered payouts.
The wallet checks the snapshot hash and payout count. If the chain advanced,
rescan and request a challenge at the same confirmed block. Public drafts
omit the snapshot and cannot be used to prove.

On Anvil, the reader picks a confirmed block, payout minimum, reader address,
random 32-byte nonce and expiry within an hour. Each party independently calls
`readSparkSnapshot` in `exit-only` mode at that block (choose confirmations
relative to the current head). Compare block hashes. The reader must trust
the deployment, RPC and local verification key. Never take the worker's
snapshot, verification key or policy as input to the reader.

Select **Work Proof** in the local wallet, enter the original work index
and the agreed challenge. Send just the resulting JSON. The reader calls
`workReader(vkBytes, verificationKeySha256)` from `groth16/work.mjs` once,
then calls the returned function with `{ config, snapshot, minimum, challenge }`,
the JSON object and a clock returning Unix seconds as bigint. Use a fresh
nonce per request; the replay cache lasts only for the reader process.

The proof establishes knowledge of the spending key for one settled work
note worth at least the minimum. It hides the selected index and amount
among the eligible public settlements. The SDK builds the tree in event
order using Poseidon domain 410. Domain 411 binds the response to the
challenge, scope, threshold, root and secret. The reader and prover require
at least two qualifying entries. Entries can have the same owner. Repeated
thresholds, timing and narrow snapshots can identify a payout. The proof
is transferable and cannot establish job quality, an independent employer,
a real-world identity or a total earned across jobs.

### Milestone escrow

Use `sealWorkFile(config, bytes)` for the agreement and each deliverable.
Keep the file and key off-chain; exchange them over an authenticated private
channel. Check `openWorkFile(config, file, key, commitment)` before signing
or releasing. The wallet recovery secret does not recover file keys.

1. Fund one Work Payment or Payout per milestone with a fresh signed
   recipient ID. Review the amounts, requester, deadlines and note indices.
   Acknowledge each recovered note. Each remains a standalone work position
   until the registration transaction confirms.
2. The worker uses **Sign schedule** with the encrypted agreement hash and
   ordered note indices. The requester uses **Register schedule** with
   the same fields and signature array. Registration groups 1–32 already
   funded notes atomically. Check the confirmed session before starting work.
3. The worker uses **Submit milestone** once per index with the encrypted
   deliverable hash. The requester checks the file and selects **Release**.
   The worker redeems into the shielded balance or takes a delayed exit.
   Any caller can refund expired unreleased stages to the requester.
   Release survives expiry. Submission alone does not guarantee payment.
   Stages can settle in
   any order. Public metadata includes amounts, deadlines, requester,
   session grouping, signatures, commitments and timing.

**Optional arbitration.** After registration and before submission, the
worker can sign consent to one arbitrator per stage. The requester submits
the consent with that address. After submission and before expiry, the
arbitrator may release to the worker or reserve a refund at the original
deadline. The decision hash commits to an encrypted file. The requester
may still release before a ruling; no decision can reverse a release.
Silence leaves the usual expiry policy intact. Anvil simulates the judge
using an unlocked account. The parties must independently trust the judge:
the contract cannot audit the evidence, enforce impartiality or hear appeals.

**Local sponsorship.** Set `CALYX_ANVIL_SHIELD_POOL` on a disposable
gateway with a funded local relayer. Both the relay URL and gateway origin
in the local browser configuration must point to distinct loopback origins.
The sponsor targets one Anvil pool at `127.0.0.1:8545`. Only canonical
zero-fee Spend calldata for payments, withdrawals, redemption and delayed
exits is allowed. The sponsor checks the target, chain, deadline and
nullifier, simulates before queueing and again before sending, and caps
the padded gas limit at five million. No direct payment fallback is used
when sponsorship is selected. Pool reads remain direct to local Anvil.
The sponsorship budget, replay cache and quotas are development-only;
this configuration must never be used with real value.

### Legacy refunds

The interactive local runner seeds a disposable v2 direct deposit at index 0.
Open the v4 wallet in recovery mode. Select **Migrate v2**, enter the original
deposit index and, for a Pass, its ID (including zero). Rescan and repeat
after each confirmation. The original depositor or open Pass creator must
wait for the pool delay, refund, reset any mismatched allowance, approve the
exact amount, then redeposit. A failed redeposit leaves the refund in the
wallet; revoke any remaining allowance if abandoning migration. Check the
new note by rescanning and obtain reviewer approval before spending.

The adapter uses actual returned token balances, with a single completion
flag per legacy index per adapter. It cannot prove the provenance of fungible
tokens. Refunds and redeposits are publicly linked. Use independently trusted
deployment addresses. Accepted v2 Passes, approved labels, nondeposit notes
and other pool versions lack this route. No deployed contract is changed.

Residual deployment gates:

* **Delivery and recipient binding:** the circuit does not prove ciphertext
  contents or recipient key binding. A sender can submit a valid spend with
  unusable ciphertext. Ordinary payments have no receipt gate. The pool
  cannot establish a real-world identity or prove the signer decrypted
  ciphertext. Verify the expected signer independently.
* **Disclosure/key scope:** legacy EIP-712 derivation remains unscoped.
  A compromised local page can capture the v4 recovery secret. Never share
  a deployment viewing key. Production backup and migration remain open.
* **Circuit review:** dev-2 constrains both output kinds to 0, 1 or 2.
  Input commitments retain the v4 encoding. Use the original profile for
  old pools. The dev-1 rehearsal transcript cannot be used with dev-2.
* **Residual operations:** relayer sponsorship has no fee-economics guard
  (use disposable test gas and per-worker limits only); reviewers, ceremony
  independence, hosted two-operator OHTTP, public profile pins, migration and
  recovery hardening remain open. Local v4 is not deployable.

## Conditional escrow v2 (local experiment)

`contracts/test/ConditionalEscrow.sol` is a separate, disposable chain-31337
fixture. It keeps the amount out of the single-job funding, release and refund
arguments and events, and commits the deadline while the job is open. It uses
the existing dev-2 circuit, pins and verifier. Only the transaction protocol
changes. No public pool accepts this operation. The earlier local v1 purpose
`escrow:choice:v1:` used a public deadline and was never deployed. Version v2
changes the purpose tag and controller calldata/getter layout; v1 local state
does not carry over.

The requester prepares two Spend proofs using one approved unlocked note.
Both must have identical root, nullifier, screening root and change leaf.
Withdrawals, fees, input locks and wrapper registration are zero. Under the
Spend relation and the binding assumptions on the note and nullifier hashes,
the input and change values are the same, so the two first outputs have equal
value. The outputs are distinct, nonzero notes. Both envelopes name the
immutable controller as reader. The purpose `escrow:choice:v2:` plus a hex
digest binds the requester, worker, `keccak256(abi.encode(deadline, salt))`
deadline commitment, ordered outcome leaves and all three encrypted
deliveries. Neither proof is an ordinary pool payment.

Funding spends the input once, delivers change immediately, reserves both
outcome leaves against duplicate insertion and keeps one tree slot free.
The controller publishes the encrypted deliveries so participants can recover
the selected ciphertext from logs. The worker receives the deadline and salt
privately, verifies the on-chain commitment locally, checks the payout and
accepts without revealing the deadline. Before expiry the requester releases
by revealing the deadline and salt; the contract verifies the commitment and
`block.timestamp < deadline`. At or after expiry anyone can insert the fixed
refund after revealing the same commitment and `block.timestamp >= deadline`.
Finalization removes the job and inserts precisely one note atomically. The
selected note needs individual screening before ordinary spending, or can use
the usual delayed exit.

Run `node packages/shield-circuits/v4/groth16/run.mjs --conditional` with
the same dev-2 environment as the Spend tests. Add `--wallet` in an interactive
terminal for the loopback browser. The printed manifest includes a seventh
field, the controller. Use **New session → Milestones** for the local job
actions. Start with separate worker and requester recovery secrets. The
worker creates an exact signed payment request, shares it privately and
authenticates the signer independently. The requester funds with a reviewed
note, saves the job ID from confirmation and shares the deadline and salt
privately with the worker. Enter the same ID, base units, deadline and salt
to accept with the worker secret, then release or refund with the requester
secret. Use the Anvil clock. Keep backups before switching tools. Save the
deadline and random salt separately: the recovery secret and event logs do
not recover the salt. Losing the opening can prevent both release and refund.
A recovery-only scan can resolve a job without an active reviewer root,
provided the private deadline and salt are available.

Limits: the worker check is local decryption plus an on-chain address
acknowledgement. It does not prove decryption or spending-key ownership
on-chain. A malformed delivery can still make funds inaccessible. The hidden
deadline is verified locally before acceptance and revealed publicly at
release or refund submission, including reverted transactions and pending
transactions visible to the RPC provider or mempool. This is not permanent
deadline confidentiality. Acceptance after expiry cannot authorize a late
release because settlement still enforces expiry. The requester, worker account, timing, existence of change and
outcome are public. Deposits, exits, knowledge of possible inputs or small
sets can reveal the amount by inference. The demo uses unlocked Anvil accounts
and synthetic reviewers. It does not support milestone grouping, arbitration,
Work Proof settlement records or sponsorship for conditional jobs.

The earlier v1 local seven-proof run used two 100-unit deposits. It released 37
units, refunded the remaining 63 on a second job, recovered the payout
from the worker secret and spent both outcomes onward. The pool retained
200 backing units. In the updated run, opening cost 4,307,662 gas with
immediate change and 1,256,902 without change. Release and refund each
cost about 3.05M gas. Pool and controller runtimes were 22,753 and
5,031 bytes. These are synthetic Anvil measurements with the dev-2
verifier. Local `--browser` runs checked the same scenario after a fresh
Chrome proof (21.632–65.999 s depending on concurrent load). Replayed
funding, wrong caller/worker/deadline/message, duplicate outcome,
unauthorized settlement and post-resolution attempts revert without
consuming the note or reservation.

The earlier v1 local browser workflow also passed against fresh Anvil contracts: two
separate recovery secrets, two deposits, matching reviewer approvals, a
two-proof funding transaction, worker decryption and acceptance, requester
recovery rescan and release, and the final tree, reservation and backing
balance checks. The confirmation dialogs exposed the independent signer,
never the amount in the transaction arguments, and the public accounts and
deadline.

Wallet helper tests cover the matching purpose vector, wrong chain or
controller, missing/duplicate/removed events, changed confirmation block,
wrong delivery hash, wrong recovery secret, amount, requester, worker or
deadline, and ordering of accept, release and refund.

V2 validation completed after restarting the interrupted runs:

* Seven real dev-2 Spend proofs passed release, expiry refund, recovery and
  onward spending, retaining 200 backing units. The unchanged pool runtime
  is 22,753 bytes and the v2 controller is 5,153 bytes.
* Funding used 4,331,662 gas with change and 1,280,878 without change;
  acceptance used 33,432–33,444 gas; release/refund used
  3,045,107/3,050,039 gas. Settlement calldata is 420 bytes.
* The fresh Chrome workflow passed separate secrets, reviewer approvals,
  two-proof funding, private deadline-commitment checking at acceptance,
  requester recovery rescan and release. On-chain checks confirmed the
  cleared job, zero reservations, four inserted leaves and 105 backing units.
* Eight affected wallet/helper/privacy tests, TypeScript, the full
  Foundry suite and the production Next build (20 generated pages) passed.
  These local checks do not establish audit or
  production readiness.

## Before any public deployment

1. Follow the [ceremony procedure](../../packages/shield-circuits/v4/groth16/README.md).
   A phase 2 initial file is **never** a final key. Independent contributors
   and verifiers must operate separately. Publish signed receipts, inputs,
   complete transcripts, public proving files and the reviewed final pins.
2. Follow the [two-operator runbook](../../services/shield-relay/OPERATIONS.md).
   An OHTTP relay and a transaction sponsor serve different purposes.
   The existing signed-action sponsor does not accept v4 pool calldata.
   Do not imply that an ordinary wallet transaction hides its sender.
3. Review the final circuit, token behavior, contracts and recovery path.
   Generate a distinct public profile and immutable runtime pins. Re-run
   the full proof, policy, rollback and delayed-exit suites. Test fee limits
   and precompiles on each network before accepting any deposits.
4. Publish chain-specific deployment blocks, pool/token/registry addresses,
   code hashes, reviewer configuration and independent recovery instructions.
   Verify deployed bytecode and run disposable browser-to-redemption smoke
   tests before enabling any public controls.

Public deposits, exits, fees, gas payers, wrapper terms, release, refunds,
timing and transaction sizes remain observable. A successful proof alone
does not imply anonymity or reliable ciphertext delivery.
