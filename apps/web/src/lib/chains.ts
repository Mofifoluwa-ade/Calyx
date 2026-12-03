import { type Chain } from 'viem';

/**
 * Supported networks for Calyx sessions.
 * Primary: Tempo Moderato testnet.
 * Also: Robinhood Chain, Giwa Sepolia, Elysium.
 */

export const tempoModerato: Chain = {
  id: 42431,
  name: 'Tempo Moderato',
  nativeCurrency: { name: 'USD', symbol: 'USD', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://rpc.moderato.tempo.xyz'] },
  },
  blockExplorers: {
    default: { name: 'Tempo Explorer', url: 'https://explore.testnet.tempo.xyz' },
  },
  testnet: true,
};

export const robinhood: Chain = {
  id: 4663,
  name: 'Robinhood Chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://rpc.mainnet.chain.robinhood.com', 'https://robinhood.drpc.org'] },
  },
  blockExplorers: {
    default: { name: 'Blockscout', url: 'https://robinhoodchain.blockscout.com' },
  },
};

export const robinhoodTestnet: Chain = {
  id: 46630,
  name: 'Robinhood Chain Testnet',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://rpc.testnet.chain.robinhood.com'] },
  },
  blockExplorers: {
    default: { name: 'Explorer', url: 'https://explorer.testnet.chain.robinhood.com' },
  },
  testnet: true,
};

export const giwaSepolia: Chain = {
  id: 91342,
  name: 'Giwa Sepolia',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://sepolia-rpc.giwa.io'] },
  },
  blockExplorers: {
    default: { name: 'Giwa Explorer', url: 'https://sepolia-explorer.giwa.io' },
  },
  testnet: true,
};

export const elysium: Chain = {
  id: 99901,
  name: 'Elysium',
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://rpc.elysium.kinetiq.xyz'] },
  },
  blockExplorers: {
    default: { name: 'Elyscan', url: 'https://elyscan.live' },
  },
};

export const elysiumTestnet: Chain = {
  id: 99801,
  name: 'Elysium Testnet',
  nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://testnet-rpc.elysium.kinetiq.xyz'] },
  },
  testnet: true,
};

export const SUPPORTED_CHAINS = [
  tempoModerato,
  robinhood,
  robinhoodTestnet,
  giwaSepolia,
  elysium,
  elysiumTestnet,
] as const;

export type SupportedChainId = (typeof SUPPORTED_CHAINS)[number]['id'];

export const DEFAULT_CHAIN = tempoModerato;

export function getChain(chainId: number): Chain | undefined {
  return SUPPORTED_CHAINS.find((c) => c.id === chainId);
}
