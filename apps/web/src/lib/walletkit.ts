'use client';

import { WagmiAdapter } from '@reown/appkit-adapter-wagmi';
import { createAppKit } from '@reown/appkit/react';
import type { AppKitNetwork } from '@reown/appkit/networks';
import { cookieStorage, createConfig, createStorage, http } from 'wagmi';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS } from './chains';

export const reownProjectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID?.trim() ?? '';

const appKitNetworks = SUPPORTED_CHAINS as unknown as [AppKitNetwork, ...AppKitNetwork[]];

const wagmiAdapter = reownProjectId
  ? new WagmiAdapter({
      projectId: reownProjectId,
      networks: appKitNetworks,
      enableBaseAccount: false,
      ssr: true,
      // Reown and the app can resolve separate @wagmi/core copies in the npm workspace.
      // The storage adapter is runtime-compatible; bridge the duplicated package type boundary.
      storage: createStorage({ storage: cookieStorage }) as unknown as ConstructorParameters<typeof WagmiAdapter>[0]['storage'],
    })
  : null;

// Keep read-only pages renderable before the Reown project ID is configured.
// No injected connector is created as a fallback.
export const wagmiConfig = wagmiAdapter?.wagmiConfig ?? createConfig({
  chains: [...SUPPORTED_CHAINS],
  transports: {
    42431: http(),
    46630: http(),
    91342: http(),
    99801: http(),
  },
});

export const appKit = reownProjectId && wagmiAdapter
  ? createAppKit({
      adapters: [wagmiAdapter],
      projectId: reownProjectId,
      networks: appKitNetworks,
      enableCoinbase: false,
      defaultNetwork: DEFAULT_CHAIN as unknown as AppKitNetwork,
      metadata: {
        name: 'Calyx',
        description: 'Testnet escrow for agent work',
        url: 'https://calyx-inky.vercel.app',
        icons: ['https://calyx-inky.vercel.app/favicon.ico'],
      },
      features: {
        analytics: false,
        email: false,
        socials: [],
      },
      themeMode: 'light',
      themeVariables: {
        '--w3m-accent': '#285b40',
        '--w3m-border-radius-master': '2px',
      },
    })
  : null;

export async function openWalletModal() {
  if (!appKit) {
    throw new Error('Wallet connection is not configured yet. Add NEXT_PUBLIC_REOWN_PROJECT_ID to the web app environment and redeploy.');
  }
  await appKit.open({ view: 'Connect' });
}
