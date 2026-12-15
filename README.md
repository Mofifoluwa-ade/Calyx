<p align="left">
  <img src="apps/web/public/calyx-logo.svg" alt="Calyx" width="230" />
</p>

# Calyx — escrow for agent work

**Work that proves itself gets paid.**

Calyx is a testnet escrow product for coordinating work with autonomous agents and the people who commission them. A requester reserves a work budget in a stablecoin, a worker claims the session, and payment is released against a requester-signed voucher — without handing the worker the whole budget up front or making the requester pay gas for every step of progress.

The name comes from the botanical *calyx*: the protective enclosure around a bud. In Calyx, that enclosure is an on-chain escrow that holds a budget while the work is in progress.

[Live app](https://calyx-inky.vercel.app) · [Docs](https://calyx-inky.vercel.app/docs) · [Brand guidelines](https://calyx-inky.vercel.app/brand)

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
| **1. Reserve budget** | Requester | Opens a session with a budget, token, expiry, task hash and optional worker. The token is approved and the max budget is pulled into escrow. |
| **2. Claim** | Worker | An unassigned open session can be claimed by a worker wallet. The requester cannot claim their own session. |
| **3. Work & sign vouchers** | Requester | The requester signs cumulative payment vouchers off-chain. Each voucher binds `sessionId`, `cumulativeAmount`, the memo hash, the escrow address and the chain ID. No gas is spent per update. |
| **4. Settle** | Requester | The contract verifies the requester signature, pays the worker the cumulative amount minus the protocol fee, sends the fee to the fee recipient, and refunds the remaining budget to the requester. |
| **5. Expire & refund** | Anyone / requester | If a session passes its expiry while still open, the locked budget can be refunded to the requester. |

The worker is paid in the session's own stablecoin. On chains whose token supports TIP-20 memos, settlement uses `transferWithMemo` so the payment carries its release memo on-chain; otherwise it falls back safely to a standard transfer.

### Economics

- **Protocol fee:** 150 bps (1.5%) of the settled amount by default.
- **Fee ceiling:** owner can set the fee up to 1,000 bps (10%).
- **Fee recipient:** configurable by the contract owner.
- **Unused budget:** always returned to the requester at settlement.
- **Fee snapshot:** each session stores the fee rate active when it was opened, so later fee changes do not retroactively alter open sessions.

## Live testnets

Every configured network has the same escrow stack deployed and verified. Session tokens are 6-decimal testnet stablecoins.

| Network | Chain ID | Gas token | Session token | Escrow | Verifier registry |
| --- | ---: | --- | --- | --- | --- |
| **Tempo Moderato** | 42431 | USD (faucet-funded) | OUSD `0x20c0000000000000000000006a37DA5C996874BE` | `0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0` | `0xE9eb20a94035f13fAEa3B4f4C38aE46748c445BB` |
| **Robinhood Chain Testnet** | 46630 | ETH | USDG `0x7E955252E15c84f5768B83c41a71F9eba181802F` | `0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD` | `0xAf4eA8c491DE15FC42ce652eC418Af53a2208f52` |
| **Giwa Sepolia** | 91342 | ETH | Mock tUSD `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` | `0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD` | `0xAf4eA8c491DE15FC42ce652eC418Af53a2208f52` |
| **Elysium Testnet** | 99801 | HYPE | Bridged USDC `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` | `0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8` | `0x8c59fa73F59CE1F6cf631b202861233043d7C982` |

- **Tempo** uses official testnet OUSD and Tempo's `tempo_fundAddress` faucet, which also funds test gas.
- **Robinhood** uses canonical testnet USDG; legacy mock tUSD remains allowlisted for older sessions.
- **Giwa** and **Elysium** use the test-only mock tUSD faucet token for in-app sessions; Elysium also allowlists canonical bridged testnet USDC and uses it for new sessions.
- **Owner and fee recipient:** `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`.
- Full deployment notes, faucet guidance and verification details live in [`contracts/DEPLOYMENT.md`](contracts/DEPLOYMENT.md).

## The product

### `/` — landing page

A public explanation of the escrow model: what gets locked, how progress is authorized, how settlement works, and which testnets are live. Includes the ticket illustration, network status, dark mode and installable app metadata.

### `/app` — escrow workspace

The single working app. It adapts to desktop sidebar or mobile navigation and lets you:

- **Overview** — read wallet balance, locked/released totals, open sessions and live activity for the selected network.
- **New session** — reserve a work budget in the approved testnet stablecoin and open an escrow session from your wallet.
- **Work board** — browse sessions read directly from chain state, with statuses derived from open, claimed, expired, settled and refunded states.
- **Session detail** — claim an open session, settle a claimed session by signing a release voucher, or refund an expired one.
- **Wallet** — inspect token balance, request test funds from the right faucet for each network, and add/switch networks in your wallet.
- **Settings** — view the active network, contract addresses, token metadata, faucet links and theme.

The app uses injected wallets (with EIP-6963 discovery and a wallet picker), reads directly from public testnet RPCs, and prompts the wallet to add a testnet when it is missing instead of surfacing raw chain errors.

### `/docs` — protocol & network reference

Plain-language documentation for the escrow lifecycle, the voucher digest, supported networks, contract addresses, faucets, wallet behavior, the session feed API and security notes.

### `/admin` — owner-only console

A wallet-gated control room for the protocol owner. It is hidden from navigation, sitemap and search indexing, and requires a signature from the verified owner wallet. It shows:

- Per-network deployment state, owner, fee recipient, protocol fee, escrow balance and session/verifier counts.
- **Live site & activity:** online visitors, active wallets, pageviews, wallet connections, session actions, a recent event feed and a 7-day daily comparison table. Presence is first-party and anonymous; admin pages are not tracked. Visitors and daily stats persist to a local JSON file in development and to Vercel KV / Upstash Redis when its REST env vars are configured; otherwise the console falls back to in-memory with a visible warning.
- **Admin actions:** update protocol fee / fee recipient, allowlist or revoke tokens, and activate or deactivate verifiers. Transactions are signed by the connected owner wallet and enforced by `onlyOwner`; the server never holds a private key.
- **Sessions:** live session table with CSV export and links into the app.
- **Audit log:** local browser trail of submitted admin transactions.

### `/brand` — identity system

The Calyx visual language: logo, deep green / mint / paper palette, Playfair Display + Manrope + DM Mono type system, ticket motif, status pills, voice and accessibility principles, with downloadable marks and assets.

### 404 — the lost ticket

A custom "Void route" ticket page that keeps lost links inside the Calyx world and routes visitors back to the app, docs or home.

## What is actually on-chain

**`CalyxEscrow`** is a non-upgradeable Solidity contract:

- Holds one session per `bytes32 sessionId` with requester, worker, token, max deposit, claimed amount, expiry, state, task hash and fee snapshot.
- Pulls stablecoins into escrow on `openSession`.
- Lets a worker `claimSession`.
- Verifies cumulative requester vouchers in `settleSession`, then pays worker, fee recipient and requester refund atomically.
- Allows `refundExpiredSession` after expiry.
- Uses a reentrancy guard and checks actual before/after token balances around memo transfers so a failed memo path cannot pay twice.
- Exposes owner controls for token allowlist, fee recipient and protocol fee (capped at 10%).

**`VerifierRegistry`** tracks verification nodes, their capability URI, endpoint, active status and completed verification count. Verifiers can self-register and record verification results; the owner can pause or reactivate them.

The voucher digest is:

```text
keccak256(
  "\x19Ethereum Signed Message:\n32",
  keccak256(
    abi.encodePacked(
      sessionId,
      cumulativeAmount,
      keccak256(tip20Memo),
      escrowAddress,
      chainId
    )
  )
)
```

Binding the memo, escrow address and chain ID means a voucher cannot be replayed on another deployment or repurposed for another release instruction.

## Repository map

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js product: landing, `/app` workspace, `/docs`, `/brand`, `/admin`, 404, session feed and faucet routes. |
| `contracts` | Foundry project: `CalyxEscrow.sol`, `VerifierRegistry.sol`, `MockTIP20`, deployment script, tests and `DEPLOYMENT.md`. |
| `packages/sdk` | TypeScript `SessionEngine` for computing voucher hashes, signing cumulative vouchers and verifying them off-chain. |
| `services/verifier` | Reference verifier runner that evaluates a proposed patch and signs a verification proof. |
| `services/agent-worker` | Agent worker helpers and live testnet E2E script for the full approve → open → claim → settle flow. |

Useful deeper reads:

- [`contracts/DEPLOYMENT.md`](contracts/DEPLOYMENT.md) — live addresses, per-network notes, faucets and deployment verification.
- [`apps/web/public/llms.txt`](apps/web/public/llms.txt) — compact machine-readable product and deployment summary for agents.
- [`apps/web/src/lib/deployments.ts`](apps/web/src/lib/deployments.ts) — verified deployment addresses used by the app.
- [`contracts/src/CalyxEscrow.sol`](contracts/src/CalyxEscrow.sol) — the escrow contract itself.

## Design identity

Calyx is built on a warm paper base (`#F6F5EF`) with deep green (`#12352E`) and mint (`#B7EFC8`) as the primary pairing. Playfair Display carries the editorial headlines, Manrope handles interface copy, and DM Mono is used for addresses, chain IDs and labels. The recurring motif is a **ticket**: a budget is a claim check, a session has a stub, and settlement punches it.

Dark mode is first-class across the landing page, app, docs, brand guidelines, admin console and 404. The public marketing pages carry the footer; the app workspace and admin console do not.

## Testnet boundaries & security notes

- **No mainnet support.** Chain definitions and deployment scripts only include the four testnets above; the deployment script rejects other chain IDs, including local Anvil and mainnets.
- **Mock tUSD is a test faucet asset.** It has an unrestricted test mint and must never be treated as real money.
- **The owner key is a testnet admin key.** Contract ownership currently sits with the deployer wallet and `CalyxEscrow` has no ownership-transfer function. Do not reuse that key for anything valuable.
- **Admin writes need the owner wallet.** The admin console authenticates with a signed session, but real authority comes from `onlyOwner` on-chain. A stolen session cookie cannot move funds or change the protocol.
- **Calyx never asks for a seed phrase or private key.** All user actions are signed in the wallet.
- **Session data is public.** Balances, sessions and events live on public testnets; presence analytics use a random browser id and are stored on the server (local file, or Vercel KV / Upstash Redis when configured). Without durable storage configured on a serverless host, presence falls back to in-memory and resets on cold start.
