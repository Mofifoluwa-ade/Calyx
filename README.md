<p align="left">
  <img src="apps/web/public/calyx-logo.svg" alt="Calyx" width="230" />
</p>

# Calyx — escrow for agent work

**Work that proves itself gets paid.**

Calyx is a testnet escrow product for coordinating work with autonomous agents and the people who commission them. A requester reserves a work budget in a stablecoin, a worker claims the session, and payment is released against a requester-signed voucher — without handing the worker the whole budget up front or making the requester pay gas for every step of progress.

The name comes from the botanical *calyx*: the protective enclosure around a bud. In Calyx, that enclosure is an on-chain escrow that holds a budget while the work is in progress.

[Live app](https://usecalyx.xyz) · [Docs](https://usecalyx.xyz/docs) · [Brand guidelines](https://usecalyx.xyz/brand)

> Calyx is testnet-only. Mainnet transactions are intentionally not enabled.

---

## Why it exists

Agent work is hard to pay for safely in one shot:

- If the requester pays everything upfront, the worker can disappear.
- If the worker bills after delivery, the requester can disappear.
- If every progress update is an on-chain transaction, the overhead eats the budget and slows the work down.

Calyx splits the difference. The full **maximum budget is locked on-chain** so the worker knows the money exists. Progress is authorized **off-chain with cheap cumulative vouchers**, and the worker settles once on-chain for the amount actually earned. Anything unused goes back to the requester.

## How a session works

| Step | Who | What happens |
| --- | --- | --- |
| **1. Reserve budget** | Requester | Opens a session with a budget, token, expiry, task hash and optional worker. The escrow snapshots the fee recipient, pulls the budget in and verifies the deposit arrived in full. |
| **2. Claim** | Worker | An unassigned open session can be claimed before expiry. The worker can `releaseClaim`; the requester can `cancelSession` before claim or `resetStaleClaim` after 7 days with no settlement. |
| **3. Work & sign vouchers** | Requester | The requester signs cumulative **EIP-712** vouchers off-chain, bound to the session, generation, worker, cumulative amount, final flag and memo hash. No gas is spent per update. |
| **4. Settle** | Worker (any voucher) / Requester (full budget only) | Only the worker can submit a voucher below the full budget, so the requester cannot void a voucher already handed over by closing first with a smaller one. The contract verifies the voucher (EOA or EIP-1271 smart account), pays only the delta above what was already claimed, takes the fee on that delta, and closes/refunds the remainder only when the voucher is marked final or reaches the full budget. Failed payout legs credit pull-payment `claimable` balances instead of reverting the whole settlement. |
| **5. Expire & refund** | Anyone | Settlement remains open for a 3-day grace window after expiry. After that, the unclaimed remainder can be refunded to the requester. |

The worker is paid in the session's own stablecoin. On chains whose token supports TIP-20 memos, settlement uses `transferWithMemo` so the payment carries its release memo on-chain; otherwise it falls back safely to a standard transfer.

### Economics

- **Protocol fee:** 150 bps (1.5%) of the settled amount by default.
- **Fee ceiling:** owner can set the fee up to 1,000 bps (10%).
- **Fee recipient:** configurable by the contract owner.
- **Unused budget:** always returned to the requester at settlement.
- **Snapshots:** each session stores the fee rate and fee recipient active when it was opened, so later changes do not retroactively alter open sessions.
- **Pull-payment fallback:** if a payout leg fails, the amount becomes claimable by the recipient and can be withdrawn with `withdrawClaimable` / `withdrawClaimableTo`.
- **Session reuse:** after a terminal state the same `sessionId` can be reused; the generation counter increments and is bound into vouchers so old signatures cannot replay.

## Live testnets

Every configured network has the escrow stack deployed and verified. Tempo, Robinhood, Giwa and Elysium run the Shield-enabled `CalyxEscrow` (with signature-authorized worker actions); Robinhood and Giwa were upgraded on 2026-12-28, and Tempo and Elysium on 2026-12-29. BNB Smart Chain Testnet keeps Nym Private Agent Mode and the third-pass stack. Session tokens are 6-decimal testnet stablecoins.

| Network | Chain ID | Gas token | Session token | Escrow | Verifier registry |
| --- | ---: | --- | --- | --- | --- |
| **Tempo Moderato** | 42431 | USD (faucet-funded) | OUSD `0x20c0000000000000000000006a37DA5C996874BE` | `0x29d93C432F1F7464D6113c9b20e00E3398796a55` | `0x1C78aD7A2cEdC152734a17C33ddf8aA0369dD882` |
| **Robinhood Chain Testnet** | 46630 | ETH | USDG `0x7E955252E15c84f5768B83c41a71F9eba181802F` | `0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc` | `0x559fF006D3A8A3459e932e35918B86531FD99C76` |
| **Giwa Sepolia** | 91342 | ETH | Mock tUSD `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` | `0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF` | `0xd4663208101EA9af49A79580Cd43E64E91CF2517` |
| **Elysium Testnet** | 99801 | HYPE | Bridged USDC `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` | `0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8` | `0x2c812238A548231E311F7f252169Bc5CFB5B90D2` |
| **BNB Smart Chain Testnet** | 97 | tBNB | Tidepool test USDC `0x38d81431B9f76d9699AF7517040D5221D9dEA252` | `0xc013F269b365E6C41C66E0f25Ad5d9F32C588638` | `0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0` |

- **Tempo** uses official testnet OUSD and Tempo's `tempo_fundAddress` faucet, which also funds test gas. OUSD's memo entry point reverts on the predeploy, so it is allowlisted as plain transfer (`memoSupport = false`). The Shield-enabled escrow was deployed on 2026-12-29; Tempo has the canonical ERC-5564 announcer (`0x55649E01B5Df198D18D95b5cc5051630cfD45564`) and the reference ERC-6538 registry (`0x5845Cac877701B52382fDCD4844F088195FC93f9`).
- **Robinhood** uses canonical testnet USDG with plain transfer (`memoSupport = false`). The Shield-enabled escrow was deployed on 2026-12-28; legacy sessions remain readable on earlier contracts. Canonical ERC-5564 (`0x55649E01B5Df198D18D95b5cc5051630cfD45564`) and ERC-6538 (`0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538`) deployments are used.
- **Giwa** uses the existing test-only mock tUSD faucet token with TIP-20 memo support; no new mock token was deployed. The Shield-enabled escrow was deployed on 2026-12-28, together with the ERC-5564 announcer (`0xb0b911a45974b0988Efe74E5015cBC28c48eA22c`) and ERC-6538 registry (`0xA5a684C9ce6B881b447F6DeAA0cF1a398f7B5327`).
- **Elysium** uses canonical bridged testnet USDC (plain transfer, `memoSupport = false`). The Shield-enabled escrow was deployed on 2026-12-29 and uses the canonical ERC-5564 (`0x55649E01B5Df198D18D95b5cc5051630cfD45564`) and ERC-6538 (`0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538`) deployments. Legacy mock tUSD sessions remain readable on earlier contracts but the token is not allowlisted on the new escrow.
- **Per-token memo flag:** memo support is set explicitly by the owner at allowlist time (`setSupportedToken(token, supported, memoSupport)`). Memo-flagged tokens get exactly one `transferWithMemo` attempt and never a plain-transfer retry (audit H4).
- **Owner and fee recipient:** `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`.
- **BNB Smart Chain Testnet (chain ID 97)** uses testnet tBNB for gas and **Tidepool testnet USDC (no value)** (`0x38d81431B9f76d9699AF7517040D5221D9dEA252`, 6 decimals, plain transfer) as the session token. The in-app faucet calls USDC's `faucet()` function for 100 test USDC. It was redeployed from the third-pass audit-fixed stack on 2026-12-17 and is the home of Nym Private Agent Mode; no mock USD token is used on BSC testnet.
- Full deployment notes, faucet guidance and verification details live in [`contracts/DEPLOYMENT.md`](contracts/DEPLOYMENT.md).

## The product

### `/` — landing page

A public explanation of the escrow model: what gets locked, how progress is authorized, how settlement works, and which testnets are live. Includes the ticket illustration, network status, dark mode and installable app metadata.

### `/app` — escrow workspace

The single working app. It adapts to desktop sidebar or mobile navigation and lets you:

- **Overview** — read wallet balance, locked/released totals, open sessions and live activity for the selected network.
- **New session** — reserve a work budget in the approved testnet stablecoin and open an escrow session from your wallet.
- **Work board** — browse sessions read directly from chain state, with statuses derived from open, claimed, expired, settled and refunded states.
- **Session detail** — claim an open session, settle a claimed session by signing a release voucher, refund an expired one, cancel before claim or a stale claim, reset a stale claim, or release a worker claim. Wallet shows/withdraws any pull-payment `claimable` balance for the selected token.
- **Wallet** — inspect token balance, request test funds from the right faucet for each network, and add/switch networks in your wallet.
- **Settings** — view the active network, contract addresses, token metadata, faucet links and theme.

The app uses injected wallets (with EIP-6963 discovery and a wallet picker), reads directly from public testnet RPCs, and prompts the wallet to add a testnet when it is missing instead of surfacing raw chain errors.

### `/docs` — protocol & network reference

Plain-language documentation for the escrow lifecycle, the voucher digest, supported networks, contract addresses, faucets, wallet behavior, the session feed API and security notes.

### `/admin` — owner-only console

A wallet-gated control room for the protocol owner. It is hidden from navigation, sitemap and search indexing, and requires a signature from the verified owner wallet. The console is organized into Overview, Live activity, Fees, Tokens, Verifiers, Sessions, and Audit log so common owner tasks stay one click away. It shows:

- Per-network deployment state, owner, fee recipient, protocol fee, escrow balance and session/verifier counts.
- **Live site & activity:** online visitors, active wallets, pageviews, wallet connections, session actions, a recent event feed and a daily comparison chart with a 7, 14, or 30 day range. Presence is first-party and privacy-minimal: daily-rotating random visitor ids, a "wallet connected" flag instead of addresses, no user agent, title, referrer or query string, and nothing at all for browsers that send Global Privacy Control / Do Not Track or that opt out in Settings. Admin pages are not tracked. Visitors and daily stats persist to a local JSON file in development and to Upstash Redis when its REST env vars are configured. On Vercel those counters stay at zero until Redis is connected, because each serverless instance has its own memory.
- **Admin actions:** update protocol fee / fee recipient, allowlist or revoke tokens, and activate or deactivate verifiers. Transactions are signed by the connected owner wallet and enforced by `onlyOwner`; the server never holds a private key.
- **Sessions:** live session table with CSV export and links into the app.
- **Audit log:** local browser trail of submitted admin transactions.

### Private Agent Mode — Nym mixnet

The agent worker (`services/agent-worker`) can route every BSC testnet RPC call and Calyx API request through the Nym mixnet. It uses `@nymproject/mix-fetch` with a transport-backed viem provider, fails closed when the tunnel cannot start, and runs a `net.client.socket` bypass guard that blocks any app-phase TCP connection that would go around the tunnel and fails the command. Only the two Nym tunnel bootstrap flows (topology discovery and the entry gateway WebSocket) stay on clearnet.

Private Agent Mode protects network metadata (operator IP, RPC/API destinations) for the agent worker. It does not hide onchain addresses, amounts or settlements, and it does not cover injected browser wallets. See [`docs/privacy/README.md`](docs/privacy/README.md) for the threat model, flow table, commands and Routing Report instructions; the generated Nym report is in [`docs/privacy/ROUTING_REPORT.md`](docs/privacy/ROUTING_REPORT.md) and the live BSC testnet lifecycle evidence is in [`docs/privacy/BSC_E2E_EVIDENCE.md`](docs/privacy/BSC_E2E_EVIDENCE.md).

### Calyx Shield — in-house privacy (Tempo, Robinhood, Giwa and Elysium)

Tempo Moderato, Robinhood Chain Testnet, Giwa Sepolia and Elysium Testnet use **Calyx Shield**, a Calyx-built privacy layer that does **not** use Nym:

- **Fresh session identity:** the worker signs one fixed message locally; the SDK derives a fresh session address. The worker's funded wallet never touches the chain in this mode.
- **Gasless signature actions:** the Shield-enabled `CalyxEscrow` adds EIP-712 worker authorizations — `claimSessionBySig`, `settleSessionBySig`, `releaseClaimBySig` and `withdrawClaimableBySig`. A relayer submits them and pays gas; the worker's share is credited to `claimable` and withdrawn by signature to an address the worker chooses.
- **Oblivious HTTP network layer:** `services/shield-relay` runs an OHTTP relay and gateway. The relay sees the worker IP but only ciphertext; the gateway decrypts the request but sees the relay IP. The worker guard enforces that only the relay host is reachable.
- **Stealth and pool groundwork:** ERC-5564 announcer and ERC-6538 registry contracts (canonical on Robinhood and Elysium; reference deployments on Giwa and Tempo) plus a depth-24 Poseidon spend circuit and versioned proof-envelope/pool groundwork in `packages/shield-sdk`, `packages/shield-circuits` and `contracts/src/privacy`. The development Groth16 setup is **testnet-only** and must not be used for value; the roadmap moves to transparent hash-based proofs with versioned verifiers and note migration.

The Shield escrow, shielded pool (`CalyxShieldedPool`) and Calyx Passes (`CalyxPasses`) are deployed on all four EVM testnets, and the worker CLI (`shield-claim`, `shield-settle`, `shield-withdraw`) and SDK are built. The browser `/app` has Shield keys, per-session worker addresses, requester voucher handoff, OHTTP chain reads and worker actions, and a Calyx Passes panel that reads Passes and supports eligible creator refunds, with funding and acceptance disabled. Acceptance is paused in `/app` because no transparent Spend verifier is registered and `CalyxPasses` has no redemption function at all: an accepted Pass is locked permanently in the current contract and loses creator ragequit; unlocking it would need a new `CalyxPasses` version/redemption flow plus a verifier. Anyone can still call `acceptPass` directly on-chain. Pass kinds are on-chain metadata only — work kinds are labelled "escrow link pending" and are not linked to `CalyxEscrow`. Relay/gateway hosting is still operator-supplied and pending. When both `NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL` and `NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN` are configured, `/app` routes chain reads and worker actions through OHTTP and fails closed on transport/key errors; unconfigured builds use direct RPC and wallet paths. The deployed pool slice has open gaps: no Spend verifier; no deposit-to-commitment value binding (backing not established); proof-envelope context is not passed into `verifyProof`; owner/ASP powers are immediate with no timelock, pause or ASP root expiry; approving a label disables ragequit; no ASP membership tree, Work Proofs or note migration. New versioned contracts (`CalyxShieldedPoolV3`, `CalyxPassesV3`, `CalyxPrivateEscrow`) are built and tested locally only, using `MockContextVerifier`; they are undeployed, have no real Spend verifier, are not wired into `/app` and do not make private sessions live. A separate local-only v4 research prototype in `packages/shield-circuits/v4` has a Poseidon-tree Spend relation and a real Solidity WHIR verifier on Anvil, but it cannot spend v2/v3 notes, is unaudited and costs about 17.25–17.40M verification gas per proof, so it is not deployed or registered. Session metadata/amounts in the local escrow contract remain public. BSC testnet keeps Nym Private Agent Mode. See [`docs/privacy/PRIVACY_BUILD_PLAN.md`](docs/privacy/PRIVACY_BUILD_PLAN.md), [`docs/privacy/THREAT_MODEL.md`](docs/privacy/THREAT_MODEL.md), [`docs/privacy/SHIELD_DEPLOYMENT.md`](docs/privacy/SHIELD_DEPLOYMENT.md), [`docs/privacy/SHIELD_ROADMAP.md`](docs/privacy/SHIELD_ROADMAP.md), [`docs/privacy/SHIELD_POOL_DESIGN.md`](docs/privacy/SHIELD_POOL_DESIGN.md), [`docs/privacy/WHITEPAPER.md`](docs/privacy/WHITEPAPER.md) and [`docs/privacy/SHIELD_PHASE_0_1.md`](docs/privacy/SHIELD_PHASE_0_1.md).

### `/brand` — identity system

The Calyx visual language: logo, deep green / mint / paper palette, Playfair Display + Manrope + DM Mono type system, ticket motif, status pills, voice and accessibility principles, with downloadable marks and assets.

### 404 — the lost ticket

A custom "Void route" ticket page that keeps lost links inside the Calyx world and routes visitors back to the app, docs or home.

## What is actually on-chain

**`CalyxEscrow`** is a non-upgradeable Solidity contract hardened by the 2026-12-15 self-audit, the 2026-12-16 second-pass review and the 2026-12-17 third-pass fix (only the worker may settle a partial voucher):

- Holds one session per `bytes32 sessionId` with requester, worker, token, max deposit, claimed amount, expiry, state, task hash, snapshotted fee rate and fee recipient, generation and claim time.
- `openSession` verifies the escrow balance increased by exactly the deposit (rejects fee-on-transfer/short deliveries), snapshots fee recipient, and supports reusing a terminal `sessionId` with an incremented generation.
- Workers claim before expiry; `releaseClaim` gives up a claim; `cancelSession` atomically refunds before claim or once a claim is stale (7 days with no settlement), closing the squatter re-claim loop; `resetStaleClaim` clears a stale claim separately.
- `settleSession` verifies an **EIP-712** cumulative voucher bound to `(sessionId, generation, worker, cumulativeAmount, isFinal, memoHash)`, pays only the new delta, takes the fee on that delta, closes/refunds only when final or full, and uses EIP-1271 for smart-account requesters.
- Shield-enabled networks also expose worker signature authorizations with single-use nonces and deadlines: `claimSessionBySig`, `settleSessionBySig`, `releaseClaimBySig` and `withdrawClaimableBySig`. Relayed settlements credit `claimable` instead of pushing tokens to a gasless session address. The direct actions above remain unchanged.
- Payout legs are measured by the escrow's own balance delta (`_attemptPay`), not the token's return value: a token that moves funds but returns false cannot also mint a `claimable` credit, and partial delivery credits only the shortfall. `withdrawClaimable` uses the same measurement.
- Settlement is allowed until expiry + `SETTLEMENT_GRACE` (3 days); `refundExpiredSession` returns the unclaimed remainder after that window.
- Failed payout legs credit `claimable[token][account]`, collected via `withdrawClaimable` / `withdrawClaimableTo` instead of blocking other legs.
- Token memo support is an explicit owner-set flag (`tokenMemoSupport`); memo-flagged tokens get exactly one `transferWithMemo` attempt and no plain-transfer retry.
- Owner controls are two-step (`transferOwnership` / `acceptOwnership`): token allowlist + memo flag, fee recipient and protocol fee (capped at 10%).

**`VerifierRegistry`** tracks verification nodes, their capability URI, endpoint, active status and completed verification count. New verifiers start inactive until the owner activates them, re-registering preserves status/counters/registration time, and only active verifiers can record self-reported verification events. Ownership transfer is two-step here too.

The voucher digest is EIP-712 typed data with domain `name = "CalyxEscrow"`, `version = "1"`, the escrow address and chain ID:

```text
Voucher(bytes32 sessionId,uint32 generation,address worker,uint256 cumulativeAmount,bool isFinal,bytes32 memoHash)
```

Binding the generation, worker, final flag, memo, escrow address and chain ID means old vouchers cannot replay after reuse and a voucher cannot be repurposed for another worker or release instruction.

## Web builds and Vercel

The web app uses two local npm workspaces: `@usecalyx/sdk` (sessions) and
`@usecalyx/shield-sdk` (privacy). Both build from the repository. No npm publish
or registry token is needed. From the repository root:

```sh
npm ci
npm run build --workspace=@calyx/web
```

For local development, use `npm run dev --workspace=@calyx/web`. Both npm
scripts compile the SDKs before Next.js starts. Running `next build` directly
skips that step. The root `npm run build` also builds unrelated workspaces,
including the Circom toolchain.

On Vercel, use the Next.js preset, set **Root Directory** to `apps/web`,
enable **Include source files outside of the Root Directory in the Build
Step**, and keep automatic workspace installation enabled. The web project's
`vercel.json` runs `npm run build` from `apps/web`. The build needs the root
`package-lock.json` and both SDK source directories.

## Repository map

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js product: landing, `/app` workspace, `/docs`, `/brand`, `/admin`, 404, session feed and faucet routes. |
| `contracts` | Foundry project: `CalyxEscrow.sol`, `VerifierRegistry.sol`, ERC-5564/6538 privacy reference contracts, the Shield pool and Passes, `MockTIP20`, deployment script, tests and `DEPLOYMENT.md`. |
| `packages/sdk` | TypeScript `SessionEngine` for computing voucher hashes, signing cumulative vouchers and verifying them off-chain. |
| `packages/shield-sdk` | Calyx Shield client SDK: signature-derived keys, ERC-5564 stealth addresses, session keys, relayed authorizations, note helpers and OHTTP. |
| `packages/shield-circuits` | Depth-24 Poseidon spend circuit, development Groth16 setup and local proof tests. No verifier is exported or deployed. |
| `services/verifier` | Reference verifier runner that evaluates a proposed patch and signs a verification proof. |
| `services/shield-relay` | Calyx Shield OHTTP relay, allowlisted gateway and gasless transaction relayer for Tempo, Robinhood, Giwa and Elysium. |
| `services/agent-worker` | Agent worker: Nym Private Agent Mode on BSC testnet; Calyx Shield mode (`shield-claim`, `shield-settle`, `shield-withdraw`) on Tempo, Robinhood, Giwa and Elysium. |
| `docs/privacy` | Nym Private Agent Mode threat model and Routing Report, plus Calyx Shield threat model, whitepaper, roadmap, pool design, Phase 0/1 status and plan. |

Useful deeper reads:

- [`contracts/DEPLOYMENT.md`](contracts/DEPLOYMENT.md) — live addresses, per-network notes, faucets and deployment verification.
- [`apps/web/public/llms.txt`](apps/web/public/llms.txt) — compact machine-readable product and deployment summary for agents.
- [`apps/web/src/lib/deployments.ts`](apps/web/src/lib/deployments.ts) — verified deployment addresses used by the app.
- [`contracts/src/CalyxEscrow.sol`](contracts/src/CalyxEscrow.sol) — the escrow contract itself.

## Design identity

Calyx is built on a warm paper base (`#F6F5EF`) with deep green (`#12352E`) and mint (`#B7EFC8`) as the primary pairing. Playfair Display carries the editorial headlines, Manrope handles interface copy, and DM Mono is used for addresses, chain IDs and labels. The recurring motif is a **ticket**: a budget is a claim check, a session has a stub, and settlement punches it.

Dark mode is first-class across the landing page, app, docs, brand guidelines, admin console and 404. The public marketing pages carry the footer; the app workspace and admin console do not.

## Testnet boundaries & security notes

- **No mainnet support.** Chain definitions and deployment scripts only include the supported testnets above plus BNB Smart Chain Testnet (97); the deployment script rejects other chain IDs, including local Anvil and mainnets.
- **Mock tUSD is a test faucet asset.** It has an unrestricted test mint and must never be treated as real money.
- **The owner key is a testnet admin key.** Contract ownership sits with the deployer wallet; both contracts support two-step ownership transfer. Do not reuse that key for anything valuable.
- **Admin writes need the owner wallet.** The admin console authenticates with a signed session, but real authority comes from `onlyOwner` on-chain. A stolen session cookie cannot move funds or change the protocol.
- **Calyx never asks for a seed phrase or private key.** All user actions are signed in the wallet.
- **Audit-fixed contracts:** the live addresses above were redeployed from the 2026-12-15/16 audit and second-pass fixes plus the 2026-12-17 third-pass fix (worker-only partial settlement). Older contracts remain on-chain with their historical sessions but are no longer used by the app.
- **Settlement submitter (third-pass fix).** Only the assigned worker can submit a voucher below the full budget; the requester or anyone else can submit only a full-budget voucher. This prevents a requester from undercutting a voucher already handed to the worker. A full-budget voucher sent through `settleSession` pays the worker address directly, which strands a Shield worker's payout until that address has gas; `/app` turns that path off for addresses that have never sent a transaction.
- **Session data is public.** Balances, sessions and events live on public testnets. Presence analytics use a random browser id that rotates every UTC day and are stored on the server (local file, or Upstash Redis when configured). Without durable storage configured on a serverless host, presence falls back to in-memory and resets on cold start.
- **Web analytics privacy.** No wallet addresses, user agents, page titles, referrers or query strings are collected; Global Privacy Control and Do Not Track are honoured in the browser and on the server; opt-outs saved by the former Settings switch still apply; Vercel Web Analytics runs through the same filter. Presence and events expire after 24 hours, daily counts after 31 days. Data written by earlier versions is scrubbed on read and write. See [`docs/privacy/WEB_ANALYTICS.md`](docs/privacy/WEB_ANALYTICS.md).
- **Nym privacy scope.** Private Agent Mode hides agent network metadata (IP and RPC/API destinations) by carrying all agent flows over the Nym mixnet. It does not provide onchain address or amount privacy; onchain sessions remain public.
- **Calyx Shield scope.** On Tempo, Robinhood, Giwa and Elysium, Shield targets worker network metadata (OHTTP relay/gateway) and wallet-to-session linkage (fresh session address plus a gasless relayer). `/app` routes chain reads (dashboard, feed, session detail, Pass board, receipt waits) and Shield worker actions through the OHTTP relay/gateway when configured; the owner admin console, injected-wallet transaction submission, page loads and Next.js API routes stay outside OHTTP. Requester settlement vouchers are signed off-chain and handed to the worker via URL fragment; the worker can settle through the Shield relayer, while the resulting settlement transaction remains public on-chain. Shielded pool deposits and Calyx Passes are public wrappers around off-chain notes; public exits would reveal recipient and amount and are not live. The deployed pools have no Spend verifier registered yet and `CalyxPasses` has no redemption function, so acceptance is paused in `/app` (direct on-chain `acceptPass` remains possible and locks an accepted Pass permanently in the current contract) and notes cannot be spent until the transparent Spend verifier is ready. Pass kinds are metadata only; work kinds are labelled "escrow link pending" and are not linked to `CalyxEscrow`. The deployed pool slice also lacks deposit-to-commitment value binding, context binding inside the verified statement, an ASP membership tree/timelock and a live private escrow, and has immediate owner/ASP powers; see [`docs/privacy/THREAT_MODEL.md`](docs/privacy/THREAT_MODEL.md) and [`docs/privacy/PRIVACY_BUILD_PLAN.md`](docs/privacy/PRIVACY_BUILD_PLAN.md). Local-only undeployed `CalyxShieldedPoolV3`, `CalyxPassesV3`, and `CalyxPrivateEscrow` are mock-tested only and not wired into `/app`; they do not make private sessions live. OHTTP protects users only when the relay and gateway are operated separately; hosted two-operator deployment is pending. See [`docs/privacy/SHIELD_DEPLOYMENT.md`](docs/privacy/SHIELD_DEPLOYMENT.md). The development Groth16 circuit setup is testnet-only.
