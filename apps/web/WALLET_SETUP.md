# Wallet connection setup

Calyx uses **Reown AppKit (WalletConnect)** with its Wagmi adapter for EVM wallet discovery, connection, account state and network switching. The application does not select `window.ethereum` providers or prefer MetaMask directly.

## 1. Create a Reown project

1. Open [Reown Cloud](https://cloud.reown.com).
2. Create an AppKit project for a Next.js application.
3. Add the Calyx production origin and the preview origins you intend to use to the project's allowed domain list.
4. Copy the project's public Project ID.

## 2. Configure the web app

Set this environment variable for the **web application** in Vercel and in local development:

```dotenv
NEXT_PUBLIC_REOWN_PROJECT_ID=your_reown_project_id
```

For local development, place it in `apps/web/.env.local` (do not commit the file). Redeploy the Vercel preview after adding or changing the value.

The Project ID is a public identifier used by AppKit to connect to Reown's relay service; it is not a wallet private key. Never put a wallet seed phrase or private key in this variable.

## 3. Supported networks

Calyx exposes only these EVM testnets to AppKit:

- Tempo Moderato (42431)
- Robinhood Chain Testnet (46630)
- Giwa Sepolia (91342)
- Elysium Testnet (99801)

Mainnet networks are deliberately not registered. The dashboard's Mainnet selector remains disabled.

## 4. What the integration handles

- Wallet discovery and connection through the AppKit modal.
- WalletConnect-compatible mobile wallets and supported browser wallets.
- Account and chain state through Wagmi.
- Disconnect and supported testnet switching.
- Contract writes through the connected Wagmi wallet client.
- Read-only wallet and escrow data through the existing Viem public clients.

The wallet page displays live on-chain data only. Test-token balances and faucet controls appear only when the selected testnet has configured Calyx token and escrow addresses. Native gas balance can be read even before Calyx contracts are deployed.

## 5. Missing configuration behavior

If `NEXT_PUBLIC_REOWN_PROJECT_ID` is absent, the site still builds and read-only views remain available, but wallet connection is unavailable with an explanatory message. Configure the Project ID and redeploy to enable AppKit.
