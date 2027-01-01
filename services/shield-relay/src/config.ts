import type { Address, Hex } from 'viem';
import type { RelayChainConfig } from './relayer.js';

/** Testnets this service is built for. RPCs can be overridden per chain. */
export const SHIELD_CHAINS: Record<
  number,
  {
    name: string;
    rpcUrl: string;
    envPrefix: string;
    nativeCurrency: { name: string; symbol: string; decimals: number };
  }
> = {
  42431: {
    name: 'Tempo Moderato',
    rpcUrl: 'https://rpc.moderato.tempo.xyz',
    envPrefix: 'TEMPO',
    nativeCurrency: { name: 'USD', symbol: 'USD', decimals: 18 },
  },
  46630: {
    name: 'Robinhood Chain Testnet',
    rpcUrl: 'https://rpc.testnet.chain.robinhood.com',
    envPrefix: 'ROBINHOOD',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  },
  91342: {
    name: 'Giwa Sepolia',
    rpcUrl: 'https://sepolia-rpc.giwa.io',
    envPrefix: 'GIWA',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  },
  99801: {
    name: 'Elysium Testnet',
    rpcUrl: 'https://testnet-rpc.elysium.kinetiq.xyz',
    envPrefix: 'ELYSIUM',
    nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
  },
};

const hexRe = /^0x[0-9a-fA-F]+$/;

/**
 * Reads chain settings from the environment:
 *   CALYX_SHIELD_CHAINS=42431,46630,91342,99801
 *   CALYX_TEMPO_RPC_URL / CALYX_ROBINHOOD_RPC_URL / CALYX_GIWA_RPC_URL / CALYX_ELYSIUM_RPC_URL
 *   CALYX_TEMPO_ESCROW / CALYX_ROBINHOOD_ESCROW / CALYX_GIWA_ESCROW / CALYX_ELYSIUM_ESCROW
 *     (escrow addresses are needed for relaying)
 */
export function chainsFromEnv(env: NodeJS.ProcessEnv = process.env): { rpc: Record<number, string>; relay: RelayChainConfig[] } {
  const ids = (env.CALYX_SHIELD_CHAINS ?? '42431,46630,91342,99801')
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((value) => value in SHIELD_CHAINS);
  const rpc: Record<number, string> = {};
  const relay: RelayChainConfig[] = [];
  const pool = env.CALYX_ANVIL_SHIELD_POOL;
  if (pool) {
    if (!/^0x[0-9a-fA-F]{40}$/.test(pool) || !BigInt(pool)) throw Error('Invalid Anvil pool.');
    relay.push({ chainId: 31337, name: 'Local Shield', rpcUrl: 'http://127.0.0.1:8545',
      escrow: pool as Address, localV4: true });
  }
  for (const chainId of ids) {
    const known = SHIELD_CHAINS[chainId];
    const rpcUrl = env[`CALYX_${known.envPrefix}_RPC_URL`] || known.rpcUrl;
    rpc[chainId] = rpcUrl;
    const escrow = env[`CALYX_${known.envPrefix}_ESCROW`];
    if (escrow) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(escrow)) throw new Error(`CALYX_${known.envPrefix}_ESCROW is not an address.`);
      relay.push({ chainId, name: known.name, rpcUrl, escrow: escrow as Address, nativeCurrency: known.nativeCurrency });
    }
  }
  return { rpc, relay };
}

export function hexFromEnv(name: string, bytes: number, env: NodeJS.ProcessEnv = process.env): Hex | undefined {
  const value = env[name];
  if (!value) return undefined;
  if (!hexRe.test(value) || value.length !== 2 + bytes * 2) throw new Error(`${name} must be ${bytes} hex bytes.`);
  return value as Hex;
}
