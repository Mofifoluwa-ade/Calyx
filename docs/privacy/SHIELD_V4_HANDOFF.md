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
Its proof system label and circuit label are development-only. It creates
two `CalyxPassesV4` registries: Gift and Work Payment/Payout. Each registry
accepts calls only from the pool. The pool binds 20 public signals to the
proof and validates token transfers, public context, original index, lock,
nullifier and encrypted deliveries. The verifier cannot be swapped by an
administrator. Only exact-transfer tokens are supported.

The `openLocalShieldWallet` module in `apps/web/src/lib/shieldSpend.ts`
replays confirmed pool events, derives a recipient and prepares encrypted
deposits and Spend calldata for one input at a time. Its dedicated browser
worker checks public artifact hashes and all public signals. It takes no
remote proving endpoint. Abort the wallet on lock, account change or chain
change; rescan after each confirmed spend. Serialize submissions to avoid
conflicting selections. The module is local-only; `/app` has no public v4
configuration or production transaction submission path. Only the public
data in a prepared transaction may go to a relayer. Never send a witness,
signature used for key derivation or viewing key to one.

The worker expects same-origin `/shield/snarkjs.min.js`, `/shield/spend.wasm`,
`/shield/spend.zkey` and `/shield/vkey.json`. Use the SHA-256 values from
an independently reviewed manifest. Do not trust pins fetched from the
artifact host at proof time. The local browser test serves synthetic inputs
on loopback. Never copy those inputs to a public site.

## Run the disposable wallet

With the [local compiler prerequisites](../../packages/shield-circuits/v4/groth16/README.md)
and port 8545 free, run from the repository root:

```sh
npm run test:v4:groth16 --workspace=@calyx/shield-circuits -- --custody --wallet
```

This interactive command starts a private loopback Anvil instance, mints
disposable units, and stages only the four public prover files under
`apps/web/public/shield/`. Use the printed command in a second terminal
to start Next on loopback. Never build or publish the site with those files
present. Open `/app/wallet`, connect a disposable deterministic wallet on
a Shield network and unlock Shield. The local panel uses the connected
wallet for key derivation only. All transactions use the first unlocked
Anvil account, including requester release. This reveals the gas payer and
does not exercise hosted OHTTP or independent reviewer operations.

1. Select recovery without reviewer and rescan the empty pool. Approve
   an exact amount, rescan, then deposit. Use integer base units.
2. Enter `refresh` in the operator terminal, check the ordered leaves and
   enter an explicit bitmap, e.g. `10` approves only the first of two.
   Uncheck recovery and rescan with that bitmap. Review again after new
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

* **Review:** appoint a reviewer separately for each pool. Use a confirmed
  block, all ordered leaves, and explicitly approved decisions bound to the
  scope, block number, block hash, leaf and index. Missing, pending and
  blocked leaves remain excluded. `buildScreeningSnapshot` produces an
  ordered bitmap, pool root and sparse approval root. Independently compare
  the pool root with the canonical block. Publish the bitmap and block
  reference to all wallets, then submit `approveRoot(aspRoot,poolRoot)` as
  the designated reviewer. Append `false` for subsequent unreviewed leaves.
  A wallet checks both tree roots against a trusted RPC checkpoint. Renew
  before expiry. A new approval root invalidates older regular Spend proofs.
  A reviewer can deny service or publish misleading decisions. Source
  criteria, operator identities, an appeals channel and per-chain finality
  thresholds still need approval. The local one-day TTL is provisional.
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
