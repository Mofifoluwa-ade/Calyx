# Calyx testnet contracts

Calyx is configured for testnets only. The supported chain IDs are:

| Network | Chain ID | Foundry endpoint |
| --- | ---: | --- |
| Robinhood Chain Testnet | 46630 | `robinhood_testnet` |
| Tempo Moderato | 42431 | `tempo_testnet` |
| Giwa Sepolia | 91342 | `giwa_sepolia` |
| Elysium Testnet | 99801 | `elysium_testnet` |

## Live deployment

### Audit-fixed redeployment (2026-12-15)

All four testnets now run the audit-fixed stack from PR #18 (H1–H4, M1–M6, plus L1/L3/L4/L5). The previous contracts remain on-chain with their historical sessions, but the app, SDK and docs point at these new addresses.

### Tempo Moderato (chain ID 42431)

Tempo uses the official testnet **OUSD** stablecoin (`0x20c0000000000000000000006a37DA5C996874BE`), funded by the Tempo faucet (`tempo_fundAddress`). No mock token is deployed on Tempo. OUSD's `transferWithMemo` reverts with custom error data on this predeploy, so OUSD is allowlisted with `memoSupport = false` and settles with standard `transfer`.

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x5F0F85041e2822583A12285570e84B698Fd13509` |
| OUSD token (TIP-20, memo disabled) | `0x20c0000000000000000000006a37DA5C996874BE` |
| `VerifierRegistry` | `0x606a905BDce497cFa7500BA79b505032Fe9956Fb` |

- Verified on-chain with an EIP-712 approve → open → settle flow using OUSD.

### Robinhood Chain Testnet (chain ID 46630)

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x25D210AC73F25D23238e7eb41970d60A8BFf5fa5` |
| USDG (session token, allowlisted, memo disabled) | `0x7E955252E15c84f5768B83c41a71F9eba181802F` |
| Mock `tUSD` (legacy token, allowlisted with TIP-20 memo) | `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` |
| `VerifierRegistry` | `0x3A4Dd0AC64ae7F7fF1139C86Cb6E861cFcA06cbC` |

- Robinhood sessions use canonical testnet **USDG** (6 decimals); legacy mock tUSD is also allowlisted. USDG can be claimed from the Paxos faucet where available; testnet ETH for gas comes from the official Robinhood faucet.
- Verified on-chain with an EIP-712 approve → open → settle flow using the allowlisted legacy mock tUSD.
- Explorer: [escrow](https://explorer.testnet.chain.robinhood.com/address/0x25D210AC73F25D23238e7eb41970d60A8BFf5fa5).

### Giwa Sepolia (chain ID 91342)

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xc013F269b365E6C41C66E0f25Ad5d9F32C588638` |
| Mock `tUSD` (test-only, allowlisted with TIP-20 memo) | `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` |
| `VerifierRegistry` | `0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0` |

- Giwa sessions use the test-only mock tUSD token with the in-app faucet (unrestricted test mint). Memo support is enabled for this token.
- Verified on-chain with an EIP-712 approve → open → settle flow using mock tUSD.
- Explorer: [escrow](https://sepolia-explorer.giwa.io/address/0xc013F269b365E6C41C66E0f25Ad5d9F32C588638).

### Elysium Testnet (chain ID 99801)

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xa458f8c1E315895f66Dd650047681cA5e66f4251` |
| USDC (bridged, session token, allowlisted, memo disabled) | `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` |
| Mock `tUSD` (legacy token, allowlisted with TIP-20 memo) | `0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2` |
| `VerifierRegistry` | `0x165EA84875a3461Ceec5Caae1Fb38979cEDE6b01` |

- HYPE is the native gas token (bridged from HyperEVM testnet 998).
- Sessions use canonical bridged testnet USDC (6 decimals); legacy mock tUSD is also allowlisted.
- Verified on-chain with an EIP-712 approve → open → settle flow using USDC.
- Explorer: [escrow](https://elysium.kinetiq.xyz/testnet-explorer/address/0xa458f8c1E315895f66Dd650047681cA5e66f4251).

### Common configuration

- Owner and fee recipient: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`.
- Protocol fee: 150 bps (1.5%).
- Each deploy script run registers the deployer as a verifier and activates it on the new `VerifierRegistry`. New verifiers in the audit-fixed registry start inactive until owner approval.
- Each new `CalyxEscrow` starts with fresh session state; historical sessions remain on the previous contracts.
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

Use `tempo_testnet`, `giwa_sepolia`, or `elysium_testnet` instead of `robinhood_testnet` for the other supported networks.

The script deploys a test-only `MockTIP20`, `CalyxEscrow`, and `VerifierRegistry`, then explicitly allowlists the mock token in the escrow. The escrow rejects every token that is not allowlisted by its owner. The mock token has six decimals and an unrestricted mint function. It is a faucet-style test asset and must never be deployed to mainnet.

## Configure the web app

After a deployment has been confirmed on the intended testnet:

1. Verify the three deployment addresses and transaction receipts in that network's explorer.
2. Set the matching `NEXT_PUBLIC_CALYX_*_ESCROW` and `NEXT_PUBLIC_CALYX_*_TOKEN` variables from `.env.example`.
3. For local Next.js development, copy only the relevant `NEXT_PUBLIC_CALYX_*` values into `apps/web/.env.local`. In Vercel, add the same public variables to the Calyx project's Preview environment and redeploy the preview.
4. Connect a wallet, switch to the same testnet, mint test tokens from the mock token if needed, approve the escrow, and open a session.

Do not copy addresses from `contracts/broadcast/DeployCalyx.s.sol/4663`: that artifact records standard Anvil deployment addresses and a local development chain ID in its transactions. It is not a live Robinhood testnet deployment.

## Contract behaviour

- Only owner-allowlisted token contracts can be used to open sessions; adding a token is an explicit privileged operation.\n- State-changing entry points that call token contracts use a reentrancy lock.\n- A requester deposits the maximum budget when opening a session.
- A session may be created with a zero worker address so it can be claimed by a worker later.
- A worker must be assigned before settlement; a worker can claim an unassigned session once, and the requester cannot claim their own session.
- The protocol fee rate is snapshotted when a session opens, so later owner fee changes do not alter an active session.
- The requester signs a cumulative settlement voucher bound to the session, amount, escrow address, chain ID, and TIP-20 memo.\n- `VerifierRegistry` records verifier registrations and result events, but escrow settlement does not currently enforce registry attestations. Settlement is requester-authorized, not independently verifier-gated.
- Settlement pays the worker net of the snapshotted protocol fee and returns the unused deposit to the requester.
- Memo transfers are checked against recipient balance deltas before the standard-transfer fallback is attempted, preventing silent no-op memo calls or duplicate payouts.
- Unsettled sessions can be refunded after expiry.
- Voucher signatures reject invalid recovery IDs and high-`s` malleable signatures.

The owner controls token allowlisting, fee settings and fee recipient. For any production deployment, transfer ownership to a reviewed multisig rather than a single hot wallet. This is testnet software, not an audited production escrow. The allowlist and reentrancy changes are defense-in-depth, not a substitute for independent audit, fuzzing and invariant testing.
