# Calyx testnet contracts

Calyx is configured for testnets only. The supported chain IDs are:

| Network | Chain ID | Foundry endpoint |
| --- | ---: | --- |
| Robinhood Chain Testnet | 46630 | `robinhood_testnet` |
| Tempo Moderato | 42431 | `tempo_testnet` |
| Giwa Sepolia | 91342 | `giwa_sepolia` |
| Elysium Testnet | 99801 | `elysium_testnet` |

## Live deployment

### Tempo Moderato (chain ID 42431)

Tempo uses the official testnet **OUSD** stablecoin (`0x20c0000000000000000000006a37DA5C996874BE`), funded by the Tempo faucet (`tempo_fundAddress`). No mock token is deployed on Tempo.

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0` |
| OUSD token (TIP-20) | `0x20c0000000000000000000006a37DA5C996874BE` |
| `VerifierRegistry` | `0xE9eb20a94035f13fAEa3B4f4C38aE46748c445BB` |

- Verified with the full approve → open → settle flow using OUSD. See [the explorer](https://explore.testnet.tempo.xyz/address/0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0).

### Robinhood Chain Testnet (chain ID 46630) and Giwa Sepolia (chain ID 91342)

Both chains used the same deployer nonce, so they share deterministic addresses:

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD` |
| USDG (Robinhood session token, allowlisted) | `0x7E955252E15c84f5768B83c41a71F9eba181802F` |
| Mock `tUSD` token (Giwa; legacy Robinhood sessions) | `0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7` |
| `VerifierRegistry` | `0xAf4eA8c491DE15FC42ce652eC418Af53a2208f52` |

- **Robinhood** sessions use the canonical testnet **USDG** token (6 decimals), which is allowlisted on the escrow alongside legacy mock tUSD. USDG can be claimed from the Paxos faucet where available; testnet ETH for gas comes from the official Robinhood faucet.
- **Giwa** sessions use the test-only mock tUSD token with the in-app faucet.
- Robinhood explorer: [escrow](https://explorer.testnet.chain.robinhood.com/address/0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD).
- Giwa explorer: [escrow](https://sepolia-explorer.giwa.io/address/0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD).

### Elysium Testnet (chain ID 99801)

Deployed from deployer nonce 0:

| Contract | Address |
| --- | --- |
| `CalyxEscrow` | `0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8` |
| USDC (bridged, session token) | `0x7D29d8047B905000459c0E80c34a26CeedcB47b2` |
| Mock `tUSD` token (legacy, allowlisted) | `0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2` |
| `VerifierRegistry` | `0x8c59fa73F59CE1F6cf631b202861233043d7C982` |

- Verified with the full approve → open → settle flow on Elysium using mock tUSD; canonical USDC was allowlisted and the app now targets USDC for Elysium sessions.
- HYPE is the native gas token (bridged from HyperEVM testnet 998).
- Elysium sessions use canonical bridged testnet USDC (6 decimals); mock tUSD remains allowlisted for legacy test sessions.

### Common configuration

- Owner and fee recipient: `0x0ECD411c781A1917899F0b7a5F26823a22cace4e`.
- The mock token is allowlisted, has 6 decimals and an unrestricted test mint.
- Protocol fee: 150 bps (1.5%).
- All four configured testnets now have live deployments.

The web app uses these as verified defaults in `apps/web/src/lib/deployments.ts`. A matching `NEXT_PUBLIC_CALYX_*` variable still takes precedence, so a different deployment can override them without a code change.

### Tempo deployment gas

Tempo Moderato charges substantially more for contract code deposit than a standard EVM estimate assumes. A normal `forge script --broadcast` run fails with `out of gas` during creation. Deploy with a raised estimate:

```sh
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url tempo_testnet \
  --broadcast \
  --gas-estimate-multiplier 1500 \
  --slow
```

The node caps a single transaction at 30,000,000 gas. A 1500% multiplier stays under that cap and completes the three-contract deployment.

To redeploy Tempo against an existing token such as OUSD instead of deploying a new MockTIP20, set `CALYX_EXISTING_TOKEN`:

```sh
CALYX_EXISTING_TOKEN=0x20c0000000000000000000006a37DA5C996874BE \
forge script script/DeployCalyx.s.sol:DeployCalyx \
  --rpc-url tempo_testnet \
  --broadcast \
  --gas-estimate-multiplier 1500 \
  --slow
```

The deploy script rejects every other chain ID, including local Anvil and mainnets. It requires `PRIVATE_KEY` and `CALYX_FEE_RECIPIENT`; it has no development-key fallback.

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
