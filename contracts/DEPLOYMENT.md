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

### Shield Phase 0/1 redeployment (2026-12-28/29, PR #29)

Tempo Moderato, Robinhood Chain Testnet, Giwa Sepolia and Elysium Testnet run the Shield-enabled `CalyxEscrow` (third-pass fixes plus EIP-712 signature-authorized worker actions) and fresh `VerifierRegistry` contracts, using the existing allowlisted tokens (`CALYX_EXISTING_TOKEN`), so no new mock token was deployed. Robinhood and Giwa were upgraded on 2026-12-28; Tempo and Elysium on 2026-12-29. Tempo's deployment needed `--gas-estimate-multiplier 650` because its code-deposit gas schedule is higher. The ERC-5564 announcer and ERC-6538 registry reference contracts were deployed on Giwa and Tempo because the canonical deployments are absent there; Robinhood and Elysium use the canonical deployments.

| Network | `CalyxEscrow` | `VerifierRegistry` | Session token | Shield privacy contracts |
| --- | --- | --- | --- | --- |
| Tempo (42431) | `0x29d93C432F1F7464D6113c9b20e00E3398796a55` | `0x1C78aD7A2cEdC152734a17C33ddf8aA0369dD882` | OUSD `0x20c0000000000000000000006a37DA5C996874BE` (memo disabled) | Canonical ERC-5564 `0x55649E01B5Df198D18D95b5cc5051630cfD45564`; reference ERC-6538 `0x5845Cac877701B52382fDCD4844F088195FC93f9` |
| Robinhood (46630) | `0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc` | `0x559fF006D3A8A3459e932e35918B86531FD99C76` | USDG `0x7E955252E15c84f5768B83c41a71F9eba181802F` (memo disabled) | Canonical ERC-5564 `0x55649E01B5Df198D18D95b5cc5051630cfD45564`; ERC-6538 `0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538` |
| Giwa (91342) | `0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF` | `0xd4663208101EA9af49A79580Cd43E64E91CF2517` | Mock tUSD `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` (memo enabled) | ERC-5564 announcer `0xb0b911a45974b0988Efe74E5015cBC28c48eA22c`; ERC-6538 registry `0xA5a684C9ce6B881b447F6DeAA0cF1a398f7B5327` |
| Elysium (99801) | `0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8` | `0x2c812238A548231E311F7f252169Bc5CFB5B90D2` | Bridged USDC `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` (memo disabled) | Canonical ERC-5564 `0x55649E01B5Df198D18D95b5cc5051630cfD45564`; ERC-6538 `0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538` |

Deployed with the same owner/fee recipient (`0x0ECD411c781A1917899F0b7a5F26823a22cace4e`) and 150 bps fee. Verified on-chain for the new Tempo and Elysium stacks: owner, token allowlist, memo flag and contract code; the earlier Robinhood/Giwa verification also covered the new views and ERC-5564/6538 entry points. The previous contracts remain on-chain with their historical sessions, but the app and docs now point at these addresses. Browser `/app` integration is implemented; hosted relay/gateway operators remain pending.

### Shielded pool and Calyx Passes (2026-12-29, PR #30)

`CalyxShieldedPool` (noteVersion 2, depth-24 Keccak tree) and `CalyxPasses` were deployed on the four Shield testnets using each chain's existing session token via `script/DeployShield.s.sol`. Owner and ASP manager are the deployer `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`; `ragequitDelay` is 3600 seconds. No Spend verifier, ASP root or approved label was set at deployment, and bytecode was verified on-chain at every address.

| Network | `CalyxShieldedPool` | `CalyxPasses` |
| --- | --- | --- |
| Tempo (42431) | `0x7Be80D20cEAeB8301c4A9bA6efC9c4656725b634` | `0x713893b10f65B2455079829c86aef575028aC278` |
| Robinhood (46630) | `0xB94B66891EdB4514DEa92D97447A6Ae0AAe1A907` | `0xB47C8815db180134ffA39fc035c9a4C6fb298206` |
| Giwa (91342) | `0x86B6Cc98D11fE24C50dd08dFB6D6C9B783c1Aff5` | `0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc` |
| Elysium (99801) | `0x6881Aa32f7B0A80FD159c0806Bb8380b175A411e` | `0xd4663208101EA9af49A79580Cd43E64E91CF2517` |

```sh
# Deploy pool + Passes on one testnet (repeat per chain with its RPC/token)
CALYX_EXISTING_TOKEN=<session token> \
forge script script/DeployShield.s.sol:DeployShield \
  --rpc-url tempo_testnet --broadcast --gas-estimate-multiplier 650

# Optional env: CALYX_ASP_MANAGER, CALYX_RAGEQUIT_DELAY,
# CALYX_SPEND_VERIFIER, CALYX_ASP_ROOT, CALYX_APPROVED_LABEL
```

An accepted Pass cannot be redeemed until a transparent Spend verifier is deployed and registered, so the app disables acceptance. See `docs/privacy/SHIELD_DEPLOYMENT.md` for deployment, relay/gateway operator configuration, Vercel env vars and the public/private boundary.

### Third-pass redeployment (2026-12-17, PR #24)

BNB Smart Chain Testnet still runs the third-pass audit-fixed stack: only the assigned worker may submit a settlement voucher below the full budget (the requester or anyone else may submit only a full-budget voucher), so a requester cannot undercut a voucher already handed to the worker. This builds on the second-pass PR #22 fixes (atomic stale-claim cancellation, escrow-balance-delta payout measurement) and the PR #18 fixes (H1–H4, M1–M6, L1/L3/L4/L5). Tempo, Robinhood, Giwa and Elysium moved to the Shield build above, which retains all of these fixes.

Each chain was redeployed with an existing allowlisted token (`CALYX_EXISTING_TOKEN`), so no new mock token was deployed: OUSD on Tempo, USDG on Robinhood, existing mock tUSD on Giwa, canonical bridged USDC on Elysium, and canonical BSC testnet USDC on BNB Smart Chain Testnet. Previous contracts remain on-chain with their historical sessions, but the app, SDK and docs point at these new addresses.

### Tempo Moderato (chain ID 42431)

Tempo uses the official testnet **OUSD** stablecoin (`0x20c0000000000000000000006a37DA5C996874BE`), funded by the Tempo faucet (`tempo_fundAddress`). No mock token is deployed on Tempo. OUSD's `transferWithMemo` reverts with custom error data on this predeploy, so OUSD is allowlisted with `memoSupport = false` and settles with standard `transfer`.

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x29d93C432F1F7464D6113c9b20e00E3398796a55` |
| OUSD token (TIP-20, memo disabled) | `0x20c0000000000000000000006a37DA5C996874BE` |
| `VerifierRegistry` | `0x1C78aD7A2cEdC152734a17C33ddf8aA0369dD882` |
| ERC-5564 announcer (canonical) | `0x55649E01B5Df198D18D95b5cc5051630cfD45564` |
| ERC-6538 registry (reference) | `0x5845Cac877701B52382fDCD4844F088195FC93f9` |
| `CalyxShieldedPool` | `0x7Be80D20cEAeB8301c4A9bA6efC9c4656725b634` |
| `CalyxPasses` | `0x713893b10f65B2455079829c86aef575028aC278` |

- Current Shield-enabled deployment (2026-12-29), verified on-chain: owner, OUSD allowlist, memo disabled and contract code. Tempo deployment gas is higher than standard EVM estimates; use `--gas-estimate-multiplier 650` or a large explicit limit.

### Robinhood Chain Testnet (chain ID 46630)

Current Shield-enabled deployment (2026-12-28):

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc` |
| USDG (session token, allowlisted, memo disabled) | `0x7E955252E15c84f5768B83c41a71F9eba181802F` |
| `VerifierRegistry` | `0x559fF006D3A8A3459e932e35918B86531FD99C76` |
| ERC-5564 announcer (canonical) | `0x55649E01B5Df198D18D95b5cc5051630cfD45564` |
| ERC-6538 registry (canonical) | `0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538` |
| `CalyxShieldedPool` | `0xB94B66891EdB4514DEa92D97447A6Ae0AAe1A907` |
| `CalyxPasses` | `0xB47C8815db180134ffA39fc035c9a4C6fb298206` |

- Robinhood sessions use canonical testnet **USDG** (6 decimals, plain transfer). Legacy and third-pass sessions remain readable on earlier contracts; the app now points at the Shield-enabled escrow.
- USDG can be claimed from the Paxos faucet where available; testnet ETH for gas comes from the official Robinhood faucet.
- Explorer: [escrow](https://explorer.testnet.chain.robinhood.com/address/0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc).

### Giwa Sepolia (chain ID 91342)

Current Shield-enabled deployment (2026-12-28):

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF` |
| Mock `tUSD` (existing test-only token, allowlisted with TIP-20 memo) | `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` |
| `VerifierRegistry` | `0xd4663208101EA9af49A79580Cd43E64E91CF2517` |
| ERC-5564 announcer (reference) | `0xb0b911a45974b0988Efe74E5015cBC28c48eA22c` |
| ERC-6538 registry (reference) | `0xA5a684C9ce6B881b447F6DeAA0cF1a398f7B5327` |
| `CalyxShieldedPool` | `0x86B6Cc98D11fE24C50dd08dFB6D6C9B783c1Aff5` |
| `CalyxPasses` | `0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc` |

- Giwa sessions use the existing test-only mock tUSD token (no new mock token was deployed) with the in-app faucet (unrestricted test mint). Memo support is enabled for this token.
- The reference stealth contracts are used on Giwa because the canonical deployments are absent there; they will not land at the canonical addresses.
- Explorer: [escrow](https://sepolia-explorer.giwa.io/address/0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF).

### Elysium Testnet (chain ID 99801)

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8` |
| USDC (bridged, session token, allowlisted, memo disabled) | `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` |
| `VerifierRegistry` | `0x2c812238A548231E311F7f252169Bc5CFB5B90D2` |
| ERC-5564 announcer (canonical) | `0x55649E01B5Df198D18D95b5cc5051630cfD45564` |
| ERC-6538 registry (canonical) | `0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538` |
| `CalyxShieldedPool` | `0x6881Aa32f7B0A80FD159c0806Bb8380b175A411e` |
| `CalyxPasses` | `0xd4663208101EA9af49A79580Cd43E64E91CF2517` |

- HYPE is the native gas token (bridged from HyperEVM testnet 998).
- Current Shield-enabled deployment (2026-12-29), verified on-chain: owner, USDC allowlist, memo disabled and contract code. Sessions use canonical bridged testnet USDC (6 decimals, plain transfer). Legacy mock tUSD sessions remain readable on earlier contracts but the legacy token is not allowlisted on this redeployment.
- Explorer: [escrow](https://elysium.kinetiq.xyz/testnet-explorer/address/0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8).

### BNB Smart Chain Testnet (chain ID 97)

Deployed 2026-12-17 from the third-pass audit-fixed stack with testnet tBNB gas and **Tidepool testnet USDC (no value, 6 decimals)**. No mock token was deployed in this redeployment.

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xc013F269b365E6C41C66E0f25Ad5d9F32C588638` |
| Tidepool test USDC (no value, 6 decimals, plain transfer) | `0x38d81431B9f76d9699AF7517040D5221D9dEA252` |
| `VerifierRegistry` | `0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0` |

- Owner and fee recipient: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`; protocol fee 150 bps; Tidepool USDC allowlisted with `memoSupport = false`; deployer registered and activated as verifier.
- Get tBNB for gas from the official BNB Chain faucet; the in-app faucet calls Tidepool USDC's `faucet()` function for 100 test USDC. Tidepool also exposes test USDT (`0xC15Cf5600225302675604310094f134e88705E62`) for manual wallet import; Calyx sessions use USDC.
- The earlier generic deploy run on BSC created a test-only `MockTIP20` (`0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2`) for the previous escrow (`0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8`); it was revoked there and is not used by the app. The deploy script now requires `CALYX_EXISTING_TOKEN` on chain 97.
- Earlier BSC runs on this escrow allowlisted canonical testnet USDC (`0xEC1C60D6…`); that token has since been revoked from the allowlist, leaving Tidepool test USDC as the session token.
- Explorer: [escrow](https://testnet.bscscan.com/address/0xc013F269b365E6C41C66E0f25Ad5d9F32C588638).
- This is the network used by the Nym Private Agent Mode worker and routing report.
- Deployment command (from `contracts/`, after `source ../.env`):

```sh
CALYX_EXISTING_TOKEN=0x38d81431B9f76d9699AF7517040D5221D9dEA252 \
CALYX_TOKEN_MEMO_SUPPORT=false \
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
- PR #24 changes (third pass): `settleSession` requires `msg.sender == session.worker` for any voucher below the full budget; anyone may still submit a full-budget voucher. This prevents a requester from closing with a small final voucher and voiding a larger voucher already held by the worker.
- PR #22 changes: `cancelSession` now atomically refunds before claim or after a stale claim (7 days with no settlement), and payout legs measure the escrow's own balance delta so false-return tokens cannot double-credit `claimable`.
- The web app uses these as verified defaults in `apps/web/src/lib/deployments.ts`. A matching `NEXT_PUBLIC_CALYX_*` variable still takes precedence, so update any dashboard env vars that point at the old addresses.

### Tempo deployment gas

Tempo Moderato charges substantially more for contract code deposit than a standard EVM estimate assumes. A normal `forge script --broadcast` run fails with `out of gas` during creation. The Shield-enabled escrow is larger; use a high multiplier such as `--gas-estimate-multiplier 650` and keep the explicit limit under the node's 30,000,000 single-transaction cap:

```sh
CALYX_EXISTING_TOKEN=0x20c0000000000000000000006a37DA5C996874BE \
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url tempo_testnet \
  --broadcast \
  --gas-estimate-multiplier 650 \
  --slow
```

The deploy script rejects every other chain ID, including local Anvil and mainnets. It requires `PRIVATE_KEY` and `CALYX_FEE_RECIPIENT`; it has no development-key fallback.

### Shield deployment commands (2026-12-28)

```sh
# Robinhood: existing USDG, memo disabled
CALYX_EXISTING_TOKEN=0x7E955252E15c84f5768B83c41a71F9eba181802F \
CALYX_TOKEN_MEMO_SUPPORT=false \
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url robinhood_testnet --broadcast --slow

# Giwa: existing mock tUSD, memo enabled
CALYX_EXISTING_TOKEN=0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7 \
CALYX_TOKEN_MEMO_SUPPORT=true \
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url giwa_sepolia --broadcast --slow

# Tempo: existing OUSD, memo disabled (gas multiplier required)
CALYX_EXISTING_TOKEN=0x20c0000000000000000000006a37DA5C996874BE \
CALYX_TOKEN_MEMO_SUPPORT=false \
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url tempo_testnet --broadcast --gas-estimate-multiplier 650 --slow

# Elysium: existing bridged USDC, memo disabled
CALYX_EXISTING_TOKEN=0x7D29d8047B905000459c0E80c34a26CeedcB47b2 \
CALYX_TOKEN_MEMO_SUPPORT=false \
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url elysium_testnet --broadcast --slow

# Giwa ERC-5564/6538 reference contracts
forge create src/privacy/ERC5564Announcer.sol:ERC5564Announcer \
  --rpc-url giwa_sepolia --private-key "$PRIVATE_KEY" --broadcast
forge create src/privacy/ERC6538Registry.sol:ERC6538Registry \
  --rpc-url giwa_sepolia --private-key "$PRIVATE_KEY" --broadcast

# Tempo reference ERC-6538 registry (canonical announcer is already deployed)
forge create src/privacy/ERC6538Registry.sol:ERC6538Registry \
  --rpc-url tempo_testnet --private-key "$PRIVATE_KEY" --broadcast --gas-limit 5000000
```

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
