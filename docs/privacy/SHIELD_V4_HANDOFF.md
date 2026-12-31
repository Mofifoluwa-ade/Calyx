# Shield v4 operator handoff

31 December 2026 · local development only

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
as the default elsewhere) and callers can set `minApproved` as a privacy floor
while the wallet displays the approved count. Its dedicated browser worker
reads same-origin `/shield/artifacts.json`, verifies the profile name and
SHA-256 pins for the zkey and vkey, and checks the pinned snarkjs and WASM
digests and all public signals. It takes no remote proving endpoint. Abort
the wallet on lock, account change or chain change; rescan after each
confirmed spend. Serialize submissions to avoid conflicting selections. The
module is local-only; `/app` has no public v4 configuration or production
transaction submission path. Only the public data in a prepared transaction
may go to a relayer. Never send a witness, signature used for key derivation
or viewing key to one.

The worker expects same-origin `/shield/snarkjs.min.js`, `/shield/spend.wasm`,
`/shield/spend.zkey`, `/shield/vkey.json` and `/shield/artifacts.json`. The
manifest is written by the local runner; a production build must pin it from
an independently reviewed release, not fetch it from an untrusted host at
proof time. The local browser test serves synthetic inputs on loopback. Never
copy those inputs to a public site.

## Run the disposable wallet

With the [local compiler prerequisites](../../packages/shield-circuits/v4/groth16/README.md)
and port 8545 free, run from the repository root:

```sh
npm run test:v4:groth16 --workspace=@calyx/shield-circuits -- --custody --wallet
```

This interactive command starts a private loopback Anvil instance, mints
disposable units, and stages only the public prover files plus
`artifacts.json` under `apps/web/public/shield/`. Use the printed command in
a second terminal to start Next on loopback. Never build or publish the site
with those files present. Open `/app/wallet`, connect a disposable
deterministic wallet on a Shield network and unlock Shield. The local panel
uses the connected wallet for key derivation only. All transactions use the
first unlocked Anvil account, including requester release; review snapshots
are approved by both unlocked Anvil accounts to meet the local threshold of
two. This reveals the gas payer and does not exercise hosted OHTTP or
independent reviewer operations.

1. Select recovery without reviewer and rescan the empty pool. Approve
   an exact amount, rescan, then deposit. Use integer base units.
2. Enter `refresh` in the operator terminal, check the ordered leaves and
   enter an explicit bitmap, e.g. `10` approves only the first of two.
   The console submits the same `approveRoot(aspRoot, poolRoot, approvedCount)`
   tuple from both unlocked accounts; the pool activates it only after both
   votes. Uncheck recovery and rescan with that bitmap. Review again after new
   leaves appear. Use another unlocked wallet's public recipient JSON to
   send a payment, Gift or Work Payment. Record the public position index
   for release/refund. Rescan after every transaction.
3. To exercise recovery, release work before expiry and enter `advance8d`.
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
  against a trusted RPC checkpoint and should enforce a minimum approved
  count (`minApproved`). Renew before expiry; after expiry the same snapshot
  needs fresh reviewer votes. A new approval root invalidates older regular
  Spend proofs. Reviewers can deny service or publish misleading decisions.
  Source criteria, operator identities, an appeals channel and per-chain
  finality thresholds still need approval. The local one-day TTL is
  provisional.
* **Gift:** redemption is a single proof-authorized spend. Anyone may
  trigger a refund to the original requester at or after the deadline if
  the Gift remains unredeemed.
* **Work Payment/Payout:** only the requester may release before expiry.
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
  length-safe encoding; the worker loads digest-pinned artifacts from a
  same-origin manifest rather than page-supplied pins; Spark modules are
  exported and included in the published SDK.
* **Transport:** OHTTP messages use power-of-two size buckets (no batching),
  fetched key configs and upstream responses are size-capped, cached gateway
  keys expire, gateway rotation accepts multiple key ids, RPC log filters are
  validated safely, relayer delays use CSPRNG randomness, and relayer limits
  include per-worker quotas. The agent worker and browser poll with jittered
  delays.
* **Regression evidence:** the local `--custody` Anvil scenario passed all
  nine real-proof cases after the fixes (verifier 4,080 bytes, 935,397 deploy
  gas, 319,771–319,772 verification gas; pool 15,989 bytes, 7,951,984 deploy
  gas). Current suites: 146 Foundry tests (0 failed, 1 skipped), 52 Shield SDK
  tests, 12 relay/gateway tests and 6 web library/storage/config tests. A fresh
  `--browser --custody` rerun after the fixes also passed all nine real-proof
  cases; Chrome's accepted payment proof took 25.608 seconds (3,718,731 gas
  including verification), exercising the same-origin artifact manifest and
  pinned worker.

Residual deploy gates that this local fix does **not** close:

* **Delivery and recipient binding:** the circuit does not prove ciphertext
  contents or recipient key binding. A sender can submit a valid spend with
  unusable ciphertext; Work Payment release is irreversible without the
  worker confirming the locked note and terms first. Recovery of an
  unspent note still depends on the holder's key and the exit path.
* **Disclosure/key scope:** the fixed EIP-712 signature domain does not bind
  chain or pool origin, and the derived viewing key is permanent and
  unscoped. Do not reuse one signing identity across unrelated deployments or
  present the viewing key as a scoped disclosure tool.
* **Circuit kind bounds:** the circuit does not range-check output-one kind
  for unlocked outputs. Production circuit review must add that bound before
  any public profile.
* **Residual operations:** relayer sponsorship has no fee-economics guard
  (use disposable test gas and per-worker limits only); reviewers, ceremony
  independence, hosted two-operator OHTTP, public profile pins, migration and
  recovery hardening remain open. Local v4 is not deployable.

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
