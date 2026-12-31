# Calyx Shield — Phase 0 and Phase 1

Status of the in-house privacy work for **Tempo Moderato (42431), Robinhood Chain Testnet (46630), Giwa Sepolia (91342) and Elysium Testnet (99801)**. The plan is in [SHIELD_PLAN.md](SHIELD_PLAN.md); roadmap and design are in [SHIELD_ROADMAP.md](SHIELD_ROADMAP.md), [SHIELD_POOL_DESIGN.md](SHIELD_POOL_DESIGN.md) and [WHITEPAPER.md](WHITEPAPER.md); exact deployed vs local-only vs missing status is in [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md). This file covers what was built, how to run it, what was measured, and what is still public. The trust/failure matrix and open blockers are in [THREAT_MODEL.md](THREAT_MODEL.md); the deployed pool slice (v2) has **no Spend verifier**, no deposit-to-commitment value binding, no ASP membership tree/timelock and no Pass-to-escrow linkage, so privacy funding is not end to end. New v3 pool, v3 Passes, and `CalyxPrivateEscrow` exist **locally only**, are **undeployed**, use `MockContextVerifier` only in tests, are now deprecated chain-31337-gated prototypes and are not wired into `/app`. A separate v4 Groth16 custody prototype is local Anvil-only with a disposable setup.

**Deployed on all four Shield testnets (2026-12-28/29):** the Shield-enabled `CalyxEscrow`, new `VerifierRegistry`, `CalyxShieldedPool` and `CalyxPasses` are live on:

| Chain | `CalyxEscrow` | `VerifierRegistry` | Stealth contracts |
| --- | --- | --- | --- |
| Tempo Moderato (42431) | `0x29d93C432F1F7464D6113c9b20e00E3398796a55` | `0x1C78aD7A2cEdC152734a17C33ddf8aA0369dD882` | canonical ERC-5564 `0x55649E01B5Df198D18D95b5cc5051630cfD45564`; reference ERC-6538 `0x5845Cac877701B52382fDCD4844F088195FC93f9` |
| Robinhood (46630) | `0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc` | `0x559fF006D3A8A3459e932e35918B86531FD99C76` | canonical ERC-5564/6538 |
| Giwa (91342) | `0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF` | `0xd4663208101EA9af49A79580Cd43E64E91CF2517` | reference ERC-5564 `0xb0b911a45974b0988Efe74E5015cBC28c48eA22c`; ERC-6538 `0xA5a684C9ce6B881b447F6DeAA0cF1a398f7B5327` |
| Elysium (99801) | `0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8` | `0x2c812238A548231E311F7f252169Bc5CFB5B90D2` | canonical ERC-5564/6538 |

Tempo's deployment required `--gas-estimate-multiplier 650` because its code-deposit gas schedule is much higher than a standard EVM estimate. The Phase 2 shielded pool and Calyx Passes are also deployed on all four chains; addresses, operator configuration and the exact Vercel env var list are in [SHIELD_DEPLOYMENT.md](SHIELD_DEPLOYMENT.md). Hosted relay/gateway operators are still pending.

BNB Smart Chain Testnet keeps Nym Private Agent Mode ([README.md](README.md)). Shield does not use Nym.

## What a worker gets after Phase 1

The same Shield build is deployed on Tempo, Robinhood, Giwa and Elysium. The OHTTP transport and relayer code is built; hosted relay/gateway operators are still pending, so unconfigured builds use direct RPC and wallet paths.

| Question an observer asks | Before | After Phase 1 (when OHTTP/relayer is configured) |
| --- | --- | --- |
| Which IP is working on Calyx sessions? | RPC provider and Calyx API see it | The relay sees the IP but only ciphertext; the gateway and RPC see the relay's IP |
| Which sessions did this worker take? | One worker address across all sessions | A fresh address per session, derived locally; the escrow does not record the worker's main wallet. Reusing a withdrawal address, timing or unique amounts can still link sessions |
| Where did the worker's gas come from? | The worker's funded wallet | Nowhere: the session address never holds gas; a relayer pays |
| Which wallet belongs to this worker? | The claiming address | The wallet key only signs one message locally and never touches the chain |

**Still public after Phase 1:** the requester's address, budgets and payout amounts, timing, and the link from a session address to the payout address it withdraws to. Withdraw to a fresh address you do not reuse. Phase 2 is intended to remove that last link via the shielded pool, but the deployed pool slice has no Spend verifier and no in-pool private escrow, so that link is **not removed yet**.

## Components

### Contracts (`contracts/`)

- `CalyxEscrow` gains signature-authorized worker actions: `claimSessionBySig`, `settleSessionBySig`, `releaseClaimBySig`, `withdrawClaimableBySig`. Each takes an EIP-712 authorization from the worker (EOA or ERC-1271), with an unordered random nonce and a deadline, so anyone can submit it and the worker needs no gas.
  - The authorization binds the exact action: the voucher amount, final flag and memo for a settle; the recipient for a withdraw. A relayer cannot swap in a different voucher or redirect funds.
  - A relayed settle **credits** the worker's share to `claimable` instead of pushing tokens. Tokens pushed to a gasless address would be stuck there. The worker moves the credit with `withdrawClaimableBySig` to an address of its choice.
  - The domain separator is recomputed if the chain id changes, so authorizations cannot be replayed on a fork.
  - Direct (non-relayed) paths are unchanged. The forge suite now has 77 tests, including 18 for the relayed actions.
- `contracts/src/privacy/ERC5564Announcer.sol` and `ERC6538Registry.sol`: spec-matching reference contracts, for chains without the canonical deployments (see measurements).
- The stale five-input `contracts/src/privacy/verifiers/SpendVerifier.sol` and its fixture were removed after the audit; the legacy build writes only ignored package-local outputs, and v4 generates its verifier ephemerally in the local Anvil runner. **Development setup only** (see below).

### Phase 2 slice (started)

- `packages/shield-sdk/src/proofEnvelope.ts` and `contracts/src/privacy/ProofEnvelopeLib.sol`: versioned proof envelopes recording proof-system/circuit versions, chain id, pool, reader, expiry, purpose and public inputs in a context hash. A fixed cross-language vector is asserted by both the SDK and forge tests. **Gap:** `verifyProof` is not passed the context hash/reader/expiry/purpose, so the proof is not yet bound to them.
- `packages/shield-sdk/src/pool.ts`: transparent-path note commitment, nullifier, depth-24 Keccak Merkle tree mirror matching the pool contract, and `encodeSpendPublicInputs` for the 9-input spend ABI (two in-pool output commitments plus optional public withdrawal and relayer fee), with shared fixed vectors.
- `packages/shield-sdk/src/zkboo.ts` + `contracts/src/privacy/TransparentHashVerifier.sol`: transparent hash-based proof spike (ZKBoo over a demo arithmetic circuit, Keccak commitments, Fiat-Shamir, 137 reps) implementing `IShieldVerifier`; not registered as a Spend verifier. Measurements and gaps in `TRANSPARENT_PROOF_SPIKE.md`.
- `contracts/src/privacy/CalyxPasses.sol`: value-backed Pass wrapper over the pool (Gift, Work Payment, Milestone Payout, Escrow Budget) with salted recipient binding, expiry, acceptance and creator-only ragequit of unaccepted Passes; deployed with the pool on all four chains. Pass kind is on-chain metadata only — work kinds are not linked to `CalyxEscrow` and their labels say `escrow link pending`. Acceptance is disabled in `/app` because no Spend verifier is registered and `CalyxPasses` has no redemption function: an accepted Pass is locked permanently in the current contract and loses creator ragequit; direct on-chain `acceptPass` remains possible. 8 forge tests cover create/accept/expiry/open pass/recipient binding/short allowance/ragequit/accepted-cannot-ragequit.
- `contracts/src/privacy/CalyxShieldedPool.sol`: testnet pool core with Keccak-256 note commitments (`noteVersion` 2, commitment computed off-chain so its preimage stays out of calldata), depth-24 incremental Merkle tree, 64-root history window, nullifier set, ASP label events and approved-ASP-root set, ragequit for unapproved deposits, versioned verifier registration and envelope-checked spends. A spend inserts up to two in-pool output commitments and can optionally make a public token withdrawal to a recipient plus a relayer fee; public exits deliberately reveal recipient and amount. No admin withdrawal. Test-only mock verifier and 15 forge tests cover deposits, tamper/expiry/chain/pool rejection, wrong note version, double-spend, in-pool outputs, public exits with relayer fees, malformed exit inputs, ASP events, ragequit and root-window expiry. **Known gaps in this slice:** `deposit` does not bind the deposited amount to the off-chain commitment (backing not established); owner/ASP powers (`setVerifier`, `setLabelApproved`, `setAspRoot`) are immediate with no timelock, pause or root expiry; approving a label disables ragequit; no Spend verifier or approved ASP root is configured, so no spend is live.
- OHTTP body defaults increased to 512 KB (`CALYX_MAX_BODY_BYTES`) for the larger transparent proofs planned for the final path.
- **Local-only, undeployed successors (30 December 2026):** `contracts/src/privacy/CalyxShieldedPoolV3.sol` (15 forge tests), `CalyxPassesV3.sol` (8 forge tests) and `CalyxPrivateEscrow.sol` (12 forge tests) compile and pass locally using `MockContextVerifier` only. V3 binds deposits with an outer leaf `CalyxLeaf@3`, uses 12 spend inputs, adds lock-bound deposits and lock-only delayed refunds, proof-based mature exits that bypass label/ASP approval, ASP root expiry, deposit-only pause, timelocked verifier/ASP-manager changes and `IShieldContextVerifier(contextHash)`. `CalyxPassesV3` adds locked deposit redemption and expiry reclaim; `CalyxPrivateEscrow` adds invite/market session state over one locked deposit per session. None is deployed or audited, no real Spend verifier exists, and `/app` still uses deployed v2 with acceptance paused. Their constructors are now chain-31337-gated local prototypes. SDK `poolV3` helpers mirror the v3 format, and `packages/shield-sdk/src/vault.ts` adds a versioned passphrase-encrypted note backup (scrypt + ChaCha20-Poly1305) with tests; `/app/wallet` integrates backup and restore for Pass records.

### Circuits (`packages/shield-circuits/`)

- `circuits/spend.circom`: `Spend(24)`, which proves ownership of a note in a depth-24 Poseidon Merkle tree and outputs its nullifier. Public inputs are `[root, nullifierHash, token, amount, extDataHash]`; 14,490 constraints. It is the building block for Phase 2's pool.
- `npm run build` compiles it and runs a **development** Powers of Tau and zkey setup into ignored package-local outputs only; it no longer exports a Solidity verifier or fixture into `contracts/`. A single party ran this setup, so it is not trustworthy. Before any real use, replace it with a ceremony on top of a public Powers of Tau, with a published transcript.
- `scripts/chain-smoke.mjs <rpc-url>`: read-only BN254 precompile and canonical stealth-contract check. The legacy dev verifier check was removed with that artifact.

### SDK (`packages/shield-sdk/`)

- `keys`: signature-derived keys from one fixed EIP-712 signature (`SHIELD_KEY_TYPED_DATA`): spending, note-viewing, stealth spending/viewing and a session seed. `checkDeterministicSigner` rejects wallets whose signatures are not deterministic.
- `sessionKeys`: `sessionWorkerAccount({ sessionSeed, chainId, escrow, sessionId })`, the deterministic fresh worker address per session.
- `stealth`: ERC-5564 scheme 1 stealth addresses and meta-addresses, for pre-assigned sessions.
- `relay`: signers for the four escrow authorizations (`signClaim`, `signSettle`, `signRelease`, `signWithdraw`) and their JSON wire format.
- `notes`: Poseidon note commitments, nullifiers, an incremental tree mirror and note encryption to a viewing key (for Phase 2).
- `poolV3`: local mirror of v3 commitment/outer-leaf/nullifier helpers, 12-input encoder and fixed vectors matching Solidity (undeployed contracts only).
- `vault`: versioned encrypted note backup (`calyx-note-vault` v1, scrypt + ChaCha20-Poly1305, noteVersion and lock metadata validation); integrated in the wallet for v2 Pass records. No recovery service.
- `bhttp` / `ohttp`: Binary HTTP (RFC 9292) and Oblivious HTTP (RFC 9458) with X25519 / HKDF-SHA256 / AES-128-GCM, plus `createOhttpFetch`.
  - Checked against the independent `ohttp-js` implementation in both directions.
  - The client fetches only the gateway origin and forwards only `content-type` and `accept`.

### Network service (`services/shield-relay/`)

Three roles. **Run the relay under a different operator from the gateway.** The split only protects users if the two do not share logs.

| Role | Sees | Does |
| --- | --- | --- |
| Relay (`relay`) | Client IP, ciphertext size and timing | Forwards the body to one gateway with fixed headers; in-memory rate limit; no logs |
| Gateway (`gateway`) | Request content, the relay's IP | Decrypts; reaches only `/rpc/<chainId>` (JSON-RPC method allowlist, bounded `eth_getLogs`) and the relayer; rejects requests without the relay token |
| Relayer (inside the gateway) | The signed action | Accepts only the four `*BySig` calls to the escrow configured on Tempo/Robinhood/Giwa/Elysium; checks the deadline; refuses replays; simulates before sending and again after a random delay; pays gas |

```sh
npm run build --workspace @calyx/shield-relay
node services/shield-relay/dist/cli.js keygen        # prints CALYX_OHTTP_PRIVATE_KEY and the keyConfigList

# Gateway operator
CALYX_OHTTP_PRIVATE_KEY=0x... CALYX_RELAY_TOKEN=... \
CALYX_RELAYER_PRIVATE_KEY=0x... \
CALYX_TEMPO_ESCROW=0x... CALYX_ROBINHOOD_ESCROW=0x... \
CALYX_GIWA_ESCROW=0x... CALYX_ELYSIUM_ESCROW=0x... \
PORT=8788 node services/shield-relay/dist/cli.js gateway

# Relay operator (a different party)
CALYX_GATEWAY_URL=https://gateway.example/gateway CALYX_RELAY_TOKEN=... \
PORT=8787 node services/shield-relay/dist/cli.js relay
```

Optional: `CALYX_SHIELD_CHAINS` (default `42431,46630,91342,99801`), `CALYX_TEMPO_RPC_URL` / `CALYX_ROBINHOOD_RPC_URL` / `CALYX_GIWA_RPC_URL` / `CALYX_ELYSIUM_RPC_URL`, `CALYX_RELAYER_MAX_DELAY_MS` (default 15000), `CALYX_MAX_BODY_BYTES` (default 512 KB for large transparent proofs), and `CALYX_TRUST_FORWARDED_FOR=1` on the relay when it sits behind a proxy you trust. The relayer key needs the chain's test gas token (testnet ETH, or TIP-20 stablecoin gas on Tempo) and nothing else.

### Agent worker (`services/agent-worker/`)

```sh
export CALYX_SHIELD_CHAIN_ID=46630                       # or 42431 / 91342 / 99801
export CALYX_SHIELD_RELAY_URL=https://relay.example/ohttp
export CALYX_SHIELD_GATEWAY_KEY_CONFIG=0x...             # keyConfigList from keygen; pinned, never fetched via the relay
export CALYX_ROBINHOOD_ESCROW=0x...                      # CALYX_TEMPO_ESCROW / GIWA / ELYSIUM for the others
export CALYX_WORKER_PRIVATE_KEY=0x...                    # signs one message locally; needs no funds

node services/agent-worker/dist/cli.js shield-claim [--session 0x...]
node services/agent-worker/dist/cli.js shield-settle --session 0x... --amount 40000000 --voucher 0x... [--final]
node services/agent-worker/dist/cli.js shield-withdraw --session 0x... --token 0x... --to 0xFRESH...
```

- Every request, RPC reads included, is OHTTP through the relay. The routing guard runs in enforcing mode with the relay host as the **only** allowed destination: any other socket is blocked and fails the run. Use a hostname for the relay in production. The guard blocks hostnames before the TCP SYN, but IP literals only after the connect attempt.
- The gateway key config must be pinned out of band. If the client fetched it through the relay, the relay could hand out its own key and read everything.
- `shield-claim` checks that the relayer serves the escrow you configured before it signs anything.

## Measurements

Read-only checks with `packages/shield-circuits/scripts/chain-smoke.mjs`: `eth_call` / `eth_estimateGas` / `eth_getCode` only. The verifier runs through an `eth_call` state override, so nothing was deployed. **All four chains run the same deployed Shield-enabled escrow and verifier stack**; the table records the direct smoke measurements available for Robinhood and Giwa. Tempo and Elysium were deployed and verified on-chain on 2026-12-29, and their full worker/OHTTP lifecycle smoke is still pending.

| Check (measured on Robinhood and Giwa; Tempo and Elysium escrow/verifier stacks were deployed and verified on-chain) | Robinhood Chain Testnet (46630) | Giwa Sepolia (91342) |
| --- | --- | --- |
| BN254 `ecAdd` (0x06) | ok, 22,735 gas (tx total) | ok, 22,735 gas |
| BN254 `ecMul` (0x07) | ok, 27,765 gas | ok, 27,765 gas |
| BN254 pairing (0x08) | ok | ok |
| Historical fixture proof smoke (removed artifact) | valid accepted, tampered rejected | valid accepted, tampered rejected |
| Historical Groth16 verify, tx total | 244,792 gas (~223.8k execution; local forge: 221,586) | 244,792 gas |
| Canonical ERC-5564 announcer `0x55649E01…D45564` | deployed | **not deployed** (reference announcer deployed at `0xb0b911a4…a22c`) |
| Canonical ERC-6538 registry `0x6538E6bf…5d6538` | deployed | **not deployed** (reference registry deployed at `0xA5a684C9…5327`) |

Giwa uses the reference deployments at the addresses above, because the canonical addresses come from the canonical bytecode. The app and SDK need those Giwa addresses as configuration.

To rerun from Node behind an HTTPS proxy, set `NODE_USE_ENV_PROXY=1`.

## Historical Phase 0/1 tests

This table records the earlier baseline. For current local tests, including
the separate v4 proof experiment, see [the build plan](PRIVACY_BUILD_PLAN.md).

| Suite | Result |
| --- | --- |
| `forge test` (contracts) | 146 passed, 0 failed, 1 opt-in native check skipped across 18 suites, including deployed pool-core (15), deployed CalyxPasses (8), chain-gated local-only v3 pool (15), v3 Passes (8), `CalyxPrivateEscrow` (12), proof envelope (1) and transparent ZKBoo spike verifier (6); all v3/escrow tests use `MockContextVerifier` only |
| `@calyx/shield-circuits` | 6 passed (witness, proof, tampering, range check) |
| `@usecalyx/shield-sdk` | 52 passed (keys, stealth, notes, BHTTP/OHTTP padding and tampering, proof-envelope context binding and expiry cap, transparent pool helpers, Spark/v4 helpers, poolV3 vectors, vault NFC/KDF bounds, ZKBoo spike prover/verifier) |
| `@calyx/shield-relay` | 12 passed, including an anvil end-to-end: claim → settle → withdraw through relay → gateway → relayer, four-chain config, key rotation and response caps |
| `@calyx/agent-worker` | 18 passed. The shield CLI runs as a child process against anvil; the session address and the wallet each end with 0 ETH and 0 transactions sent |

The anvil tests need Foundry on `PATH` or in `~/.foundry/bin`; without it they are skipped. Set `CALYX_SOLC` to a local solc binary to build offline. The CalyxPasses suite adds 8 passing forge tests (run with `forge test --match-path test/CalyxPasses.t.sol`).

## Deployment steps (owner)

1. ~~**Redeploy `CalyxEscrow` on Tempo, Robinhood, Giwa and Elysium.**~~ Done 2026-12-28/29; the app deployment records now point at the Shield-enabled addresses above. Existing tokens were re-allowlisted with their memo flags.
2. ~~Deploy the missing ERC-5564/6538 contracts on Giwa and Tempo.~~ Done (addresses above); Robinhood and Elysium use canonical deployments.
3. Pick the two operators, run `keygen` on the gateway side, and publish the key config list somewhere the agent can pin it (the docs page and `llms.txt`). **Pending.**
4. Fund the relayer key with a little test ETH on Robinhood, Giwa and Elysium (or testnet stablecoin gas on Tempo). **Pending.**
5. ~~Wire `/app` to the `*BySig` actions, requester voucher handoff, OHTTP reads and Calyx Passes.~~ Done: `/app` unlocks Shield keys (memory-only), derives per-session worker addresses, recognises Shield workers on session detail, submits claim/release/withdraw authorizations through the OHTTP relay when configured, signs EIP-712 settlement vouchers off-chain for URL-fragment handoff to the worker, settles through the Shield relayer when configured, and shows the stealth meta-address and Shield claimable balances. Chain reads in the dashboard/feed/session/market/Pass board/read helpers go through `createShieldReadClient` (`/rpc/<chainId>`) when relay config is present and fail closed on key/transport errors; unconfigured builds keep direct RPC. The relay requires both `NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL` and `NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN`; `NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG` pins the key config out of band. The wallet reads deployed v2 Passes, backs up encrypted records and supports eligible creator refunds. Funding and acceptance are disabled.
6. The selected practical path is direct Groth16 over BN254 for the v4 Spend relation (roughly 100-bit classical security target, no post-quantum guarantee), with an independent circuit-specific phase 2 ceremony and new public profile before any deployment. WHIR remains a separate research path. **Pending.** `CalyxShieldedPool` + `CalyxPasses` are deployed with no verifier registered, so this stays testnet-only and accepted Passes remain locked permanently in the current contract (a new `CalyxPasses` version with a redemption flow plus a verifier would be needed).

## Known limits

- **One operator running both relay and gateway gets nothing from OHTTP.** The privacy comes from the split. Nym does not have this trust assumption; OHTTP trades it for latency and reliability.
- **Timing and size.** The relay uses power-of-two size-bucket padding but no batching. The relayer's CSPRNG delay (default 1–15s) with per-worker quotas breaks the link between request time and inclusion time, but it does not mix transactions; sponsorship has no fee-economics guard, so use disposable test gas only.
- **The relayer sees the signed action.** That is the same as the chain seeing it a few seconds later. It cannot alter or redirect the action.
- **OHTTP scope in `/app` is now broad but not universal.** When both public relay/gateway env vars are set, chain reads (`loadDashboardData`, `readRawSession`, `readClaimable`, market feed/session, `readShieldSessionGeneration`, Pass board, generation reads and transaction-receipt waits) and Shield worker actions go through the OHTTP relay/gateway. Because configured builds fail closed, a relay/key failure stops reads instead of falling back to direct RPC. Still outside OHTTP: injected-wallet transaction submission and wallet RPC, the owner admin console (direct RPC), page loads and Next.js API routes (`/api/sessions`, `/api/activity`, `/api/faucet`), and everything when relay env is unset. When the key config is not pinned, the browser fetches it through the relay, which means trusting the relay not to substitute a different gateway key; pin `NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG` in production. The relay/gateway must be operated separately for the split-trust property, and the browser bundle still needs the public relay URL/gateway origin/key config at build time. See `SHIELD_DEPLOYMENT.md`.
- **The circuit setup is for development only.** Nothing holding value may depend on the local v4 development verifier until an independent ceremony has run; it is generated only inside the Anvil test runner and is not registered on any deployed pool.
- **Spend proof is not live.** The ZKBoo spike is a demo circuit only (137 reps, 113,984-byte proof, 3,198,866 logged verify gas); the full Spend relation/verifier for depth-24 Keccak-v2/v3 notes is missing. A separate local-only v4 prototype has a Poseidon-tree relation: its Groth16 custody path uses a disposable development setup (~320k verification gas, ~3.71M payment) and its WHIR research profile costs about 17.25–17.40M verification gas per proof. The v4 prototype cannot spend v2/v3 notes, accepts only chain 31337, and is unaudited. Local v3 adds the `IShieldContextVerifier(contextHash)` seam and outer-leaf deposit binding, but only `MockContextVerifier` exists and v3 is a deprecated chain-gated prototype. No Spend verifier is registered on any deployed pool.
- **Pool trust assumptions are open on deployed v2.** The deployed pool has no timelock/pause; the owner can register any verifier immediately, and the ASP manager/owner can approve labels, set append-only ASP roots, and thereby disable ragequit. Local v3 adds timelock, ASP root TTL, deposit-only pause and proof-based mature exits, but it is undeployed/unaudited. See [THREAT_MODEL.md](THREAT_MODEL.md) and [PRIVACY_BUILD_PLAN.md](PRIVACY_BUILD_PLAN.md).
- **Local-only contracts are not live.** `CalyxShieldedPoolV3`, `CalyxPassesV3` and `CalyxPrivateEscrow` are deprecated chain-31337-gated prototypes, not deployed, have no real Spend verifier, are not wired into `/app`, and session metadata/amounts in the local escrow contract remain public. The v4 Groth16 custody prototype is also chain-31337-only with a disposable setup. Wallet backup and restore cover v2 Pass records only.
- **Pre-assigned sessions:** the SDK has ERC-5564 stealth addresses, but the New Session flow does not yet let a requester pick a worker's meta-address. Phase 1 covers open-market sessions, where the worker claims with a per-session address.
