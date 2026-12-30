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

Every configured network has the same escrow stack deployed and verified. Session tokens are 6-decimal testnet stablecoins.

| Network | Chain ID | Gas token | Session token | Escrow | Verifier registry |
| --- | ---: | --- | --- | --- | --- |
| **Tempo Moderato** | 42431 | USD (faucet-funded) | OUSD `0x20c0000000000000000000006a37DA5C996874BE` | `0x559fF006D3A8A3459e932e35918B86531FD99C76` | `0x65E21b5EDc6AfB1546c73464AEa85E9cf5135D78` |
| **Robinhood Chain Testnet** | 46630 | ETH | USDG `0x7E955252E15c84f5768B83c41a71F9eba181802F` | `0x618671989e6175e49ce3389b189bB38e4C133426` | `0xb0b911a45974b0988Efe74E5015cBC28c48eA22c` |
| **Giwa Sepolia** | 91342 | ETH | Mock tUSD `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` | `0x1529378b39034737A63058e6823BCF07D73e766C` | `0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8` |
| **Elysium Testnet** | 99801 | HYPE | Bridged USDC `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` | `0x44Fb79775AfE152bcf59Ba3507911Dafca573FDF` | `0x74a8125F35eA852F4946D5156F91bC5a4026113D` |
| **BNB Smart Chain Testnet** | 97 | tBNB | Tidepool test USDC `0x38d81431B9f76d9699AF7517040D5221D9dEA252` | `0xc013F269b365E6C41C66E0f25Ad5d9F32C588638` | `0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0` |

- **Tempo** uses official testnet OUSD and Tempo's `tempo_fundAddress` faucet, which also funds test gas. OUSD's memo entry point reverts on the predeploy, so it is allowlisted as plain transfer (`memoSupport = false`).
- **Robinhood** uses canonical testnet USDG with plain transfer (`memoSupport = false`). Legacy mock tUSD sessions remain readable on earlier contracts but the token is not allowlisted on the new escrow.
- **Giwa** uses the existing test-only mock tUSD faucet token with TIP-20 memo support; no new mock token was deployed in the third-pass redeploy.
- **Elysium** uses canonical bridged testnet USDC (plain transfer, `memoSupport = false`). Legacy mock tUSD sessions remain readable on earlier contracts but the token is not allowlisted on the new escrow.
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

## Repository map

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js product: landing, `/app` workspace, `/docs`, `/brand`, `/admin`, 404, session feed and faucet routes. |
| `contracts` | Foundry project: `CalyxEscrow.sol`, `VerifierRegistry.sol`, `MockTIP20`, deployment script, tests and `DEPLOYMENT.md`. |
| `packages/sdk` | TypeScript `SessionEngine` for computing voucher hashes, signing cumulative vouchers and verifying them off-chain. |
| `services/verifier` | Reference verifier runner that evaluates a proposed patch and signs a verification proof. |
| `services/agent-worker` | BSC testnet agent worker with Nym Private Agent Mode, bypass guard, E2E lifecycle and routing-report generator. |
| `docs/privacy` | Private Agent Mode threat model, outbound-flow coverage, Routing Report and limits. |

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
- **Settlement submitter (third-pass fix).** Only the assigned worker can submit a voucher below the full budget; the requester or anyone else can submit only a full-budget voucher. This prevents a requester from undercutting a voucher already handed to the worker.
- **Session data is public.** Balances, sessions and events live on public testnets. Presence analytics use a random browser id that rotates every UTC day and are stored on the server (local file, or Upstash Redis when configured). Without durable storage configured on a serverless host, presence falls back to in-memory and resets on cold start.
- **Web analytics privacy.** No wallet addresses, user agents, page titles, referrers or query strings are collected; Global Privacy Control and Do Not Track are honoured in the browser and on the server; Settings has an opt-out; Vercel Web Analytics runs through the same filter. Presence and events expire after 24 hours, daily counts after 31 days. Data written by earlier versions is scrubbed on read and write. See [`docs/privacy/WEB_ANALYTICS.md`](docs/privacy/WEB_ANALYTICS.md).
- **Nym privacy scope.** Private Agent Mode hides agent network metadata (IP and RPC/API destinations) by carrying all agent flows over the Nym mixnet. It does not provide onchain address or amount privacy; onchain sessions remain public.
