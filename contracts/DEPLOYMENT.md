# Calyx testnet contracts

Calyx is configured for testnets only. The supported chain IDs are:

| Network | Chain ID | Foundry endpoint |
| --- | ---: | --- |
| Robinhood Chain Testnet | 46630 | `robinhood_testnet` |
| Tempo Moderato | 42431 | `tempo_testnet` |
| Giwa Sepolia | 91342 | `giwa_sepolia` |
| Elysium Testnet | 99801 | `elysium_testnet` |
| BNB Smart Chain Testnet | 97 | `bsc_testnet` |

## Live deployment

### Audit + second-pass redeployments (2026-12-15 / 2026-12-16)

All five testnets now run the second-pass audit-fixed stack from PR #22: atomic stale-claim cancellation, escrow-balance-delta payout measurement, plus the PR #18 fixes (H1–H4, M1–M6, L1/L3/L4/L5). The four original testnets were redeployed on 2026-12-16; BNB Smart Chain Testnet was deployed from the same stack on 2026-12-17. Previous contracts remain on-chain with their historical sessions, but the app, SDK and docs point at these new addresses.

### Tempo Moderato (chain ID 42431)

Tempo uses the official testnet **OUSD** stablecoin (`0x20c0000000000000000000006a37DA5C996874BE`), funded by the Tempo faucet (`tempo_fundAddress`). No mock token is deployed on Tempo. OUSD's `transferWithMemo` reverts with custom error data on this predeploy, so OUSD is allowlisted with `memoSupport = false` and settles with standard `transfer`.

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xB1d9bC127b0c58fabFaA43525030586de953441b` |
| OUSD token (TIP-20, memo disabled) | `0x20c0000000000000000000006a37DA5C996874BE` |
| `VerifierRegistry` | `0x1eE90d3c9C1E79C36F1cFDA95072F53adecAb730` |

- Verified on-chain with an EIP-712 approve → open → settle flow using OUSD.

### Robinhood Chain Testnet (chain ID 46630)

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x74a8125F35eA852F4946D5156F91bC5a4026113D` |
| USDG (session token, allowlisted, memo disabled) | `0x7E955252E15c84f5768B83c41a71F9eba181802F` |
| Mock `tUSD` (legacy token, allowlisted with TIP-20 memo) | `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` |
| `VerifierRegistry` | `0xB1d9bC127b0c58fabFaA43525030586de953441b` |

- Robinhood sessions use canonical testnet **USDG** (6 decimals); legacy mock tUSD is also allowlisted. USDG can be claimed from the Paxos faucet where available; testnet ETH for gas comes from the official Robinhood faucet.
- Verified on-chain with an EIP-712 approve → open → settle flow using the allowlisted legacy mock tUSD.
- Explorer: [escrow](https://explorer.testnet.chain.robinhood.com/address/0x74a8125F35eA852F4946D5156F91bC5a4026113D).

### Giwa Sepolia (chain ID 91342)

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x12De14eD27921819985f8703490EE4F555BCCDBe` |
| Mock `tUSD` (test-only, allowlisted with TIP-20 memo) | `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` |
| `VerifierRegistry` | `0x3A133a13364C3c871CB3046468E919120F734778` |

- Giwa sessions use the test-only mock tUSD token with the in-app faucet (unrestricted test mint). Memo support is enabled for this token.
- Verified on-chain with an EIP-712 approve → open → settle flow using mock tUSD.
- Explorer: [escrow](https://sepolia-explorer.giwa.io/address/0x12De14eD27921819985f8703490EE4F555BCCDBe).

### Elysium Testnet (chain ID 99801)

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xE9eb20a94035f13fAEa3B4f4C38aE46748c445BB` |
| USDC (bridged, session token, allowlisted, memo disabled) | `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` |
| Mock `tUSD` (legacy token, allowlisted with TIP-20 memo) | `0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2` |
| `VerifierRegistry` | `0xcDfc656f21A011C296A5DeE89E30eE5269FA1674` |

- HYPE is the native gas token (bridged from HyperEVM testnet 998).
- Sessions use canonical bridged testnet USDC (6 decimals); legacy mock tUSD is also allowlisted.
- Verified on-chain with an EIP-712 approve → open → settle flow using USDC.
- Explorer: [escrow](https://elysium.kinetiq.xyz/testnet-explorer/address/0xE9eb20a94035f13fAEa3B4f4C38aE46748c445BB).

### BNB Smart Chain Testnet (chain ID 97)

Deployed 2026-12-17 from the audit-fixed stack with testnet tBNB gas (`MockTIP20` `tUSD`, 6 decimals, memo enabled).

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8` |
| Mock `tUSD` (test-only, allowlisted with TIP-20 memo) | `0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2` |
| `VerifierRegistry` | `0x8c59fa73F59CE1F6cf631b202861233043d7C982` |

- Owner and fee recipient: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`; protocol fee 150 bps; token allowlisted with `memoSupport = true`; deployer registered and activated as verifier.
- Get tBNB for gas from the official BNB Chain faucet, then mint 1,000 mock tUSD from the in-app faucet.
- Explorer: [escrow](https://testnet.bscscan.com/address/0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8).
- This is the network used by the Nym Private Agent Mode worker and routing report.
- Deployment command (from `contracts/`, after `source ../.env`):

```sh
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url bsc_testnet \
  --broadcast \
  --slow
```

### Common configuration

- Owner and fee recipient: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`.
- Protocol fee: 150 bps (1.5%).
- Each deploy script run registers the deployer as a verifier and activates it on the new `VerifierRegistry`. New verifiers in the audit-fixed registry start inactive until owner approval.
- Each new `CalyxEscrow` starts with fresh session state; historical sessions remain on the previous contracts.
- PR #22 changes: `cancelSession` now atomically refunds before claim or after a stale claim (7 days with no settlement), and payout legs measure the escrow's own balance delta so false-return tokens cannot double-credit `claimable`.
- The web app uses these as verified defaults in `apps/web/src/lib/deployments.ts`. A matching `NEXT_PUBLIC_CALYX_*` variable still takes precedence, so update any dashboard env vars that point at the old addresses.

### Tempo deployment gas

Tempo Moderato charges substantially more for contract code deposit than a standard EVM estimate assumes. A normal `forge script --broadcast` run fails with `out of gas` during creation. The audit-fixed escrow is larger, so use a 1000% multiplier to stay under the node's 30,000,000 single-transaction cap:

```sh
CALYX_EXISTING_TOKEN=0x20c0000000000000000000006a37DA5C996874BE \
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url tempo_testnet \
  --broadcast \
  --gas-estimate-multiplier 1000 \
  --slow
```

The deploy script rejects every other chain ID, including local Anvil and mainnets. It requires `PRIVATE_KEY` and `CALYX_FEE_RECIPIENT`; it has no development-key fallback.

### Existing-token memo flags

When `CALYX_EXISTING_TOKEN` is set, the script allowlists it with `memoSupport = false` unless `CALYX_TOKEN_MEMO_SUPPORT=true` is explicitly set. Only set the memo flag for a token whose `transferWithMemo` actually succeeds; memo-flagged tokens get exactly one `transferWithMemo` attempt and no plain-transfer retry (audit H4).

## Build and test

From the repository root:

```sh
cd contracts
forge test -vvv
```

## Deploy to one testnet

1. Fund a dedicated deployer with that testnet's gas token.
2. Put `PRIVATE_KEY` and `CALYX_FEE_RECIPIENT` in the repository-root `.env` file (copy `.env.example` first). Never commit it or share the key in chat.
3. From the repository root, load the environment, then enter the contracts directory:

```sh
source .env
cd contracts
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url robinhood_testnet \
  --broadcast
```

On Windows PowerShell, load the same root `.env` before changing directories:

```powershell
Get-Content .env | ForEach-Object {
  if ($_ -match '^\s*([^#][^=]*)=(.*)$') {
    Set-Item -Path "Env:$($matches[1])" -Value $matches[2]
  }
}
Set-Location contracts
forge script script/DeployCalyx.s.sol:DeployCalyx --rpc-url robinhood_testnet --broadcast
```

Use `tempo_testnet`, `giwa_sepolia`, `elysium_testnet`, or `bsc_testnet` instead of `robinhood_testnet` for the other supported networks.

The script deploys a test-only `MockTIP20`, `CalyxEscrow`, and `VerifierRegistry`, then explicitly allowlists the mock token in the escrow. The escrow rejects every token that is not allowlisted by its owner. The mock token has six decimals and an unrestricted mint function. It is a faucet-style test asset and must never be deployed to mainnet.

## Configure the web app

After a deployment has been confirmed on the intended testnet:

1. Verify the three deployment addresses and transaction receipts in that network's explorer.
2. Set the matching `NEXT_PUBLIC_CALYX_*_ESCROW` and `NEXT_PUBLIC_CALYX_*_TOKEN` variables from `.env.example`.
3. For local Next.js development, copy only the relevant `NEXT_PUBLIC_CALYX_*` values into `apps/web/.env.local`. In Vercel, add the same public variables to the Calyx project's Preview environment and redeploy the preview.
4. Connect a wallet, switch to the same testnet, mint test tokens from the mock token if needed, approve the escrow, and open a session.

Do not copy addresses from `contracts/broadcast/DeployCalyx.s.sol/4663`: that artifact records standard Anvil deployment addresses and a local development chain ID in its transactions. It is not a live Robinhood testnet deployment.

## Contract behaviour

- Only owner-allowlisted token contracts can open sessions; allowlisting explicitly sets each token's TIP-20 memo flag (`setSupportedToken(token, supported, memoSupport)`).
- State-changing entry points use a reentrancy lock.
- `openSession` verifies the exact deposit arrived (rejecting fee-on-transfer/short deliveries), snapshots the fee rate and fee recipient, and supports reusing a terminal sessionId with an incremented generation.
- A worker must be assigned before settlement; a worker can `releaseClaim`, a requester can atomically cancel/refund before claim or after a stale claim (7 days with no settlement), and `resetStaleClaim` clears a stale claim separately.
- Settlement uses EIP-712 cumulative vouchers bound to session, generation, worker, cumulative amount, final flag and memo hash, with EIP-1271 support for contract requesters. Only the new delta is paid; a final voucher or full budget closes the session and refunds the unused deposit.
- Payout legs are measured by the escrow's own balance delta (`_attemptPay`), not the token return value; undelivered portions credit pull-payment `claimable` balances withdrawable with `withdrawClaimable` / `withdrawClaimableTo`.
- Settlement is allowed until expiry + `SETTLEMENT_GRACE` (3 days); after that `refundExpiredSession` returns the unclaimed remainder.
- `VerifierRegistry` records self-reported verifier events; new verifiers start inactive until owner approval, re-registering preserves status/counters/registeredAt, and settlement does not enforce verifier attestations.
- Ownership is two-step (`transferOwnership` / `acceptOwnership`) on both contracts.

For any production deployment, transfer ownership to a reviewed multisig rather than a single hot wallet. This is testnet software, not an audited production escrow.
