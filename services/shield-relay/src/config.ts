import type { Address, Hex } from 'viem';
import type { RelayChainConfig } from './relayer.js';

/** Testnets this service is built for. RPCs can be overridden per chain. */
export const SHIELD_CHAINS: Record<number, { name: string; rpcUrl: string; envPrefix: string }> = {
  46630: { name: 'Robinhood Chain Testnet', rpcUrl: 'https://rpc.testnet.chain.robinhood.com', envPrefix: 'ROBINHOOD' },
  91342: { name: 'Giwa Sepolia', rpcUrl: 'https://sepolia-rpc.giwa.io', envPrefix: 'GIWA' },
};

const hexRe = /^0x[0-9a-fA-F]+$/;

/**
 * Reads chain settings from the environment:
 *   CALYX_SHIELD_CHAINS=46630,91342
 *   CALYX_ROBINHOOD_RPC_URL / CALYX_GIWA_RPC_URL     (optional override)
 *   CALYX_ROBINHOOD_ESCROW  / CALYX_GIWA_ESCROW      (needed for relaying)
 */
export function chainsFromEnv(env: NodeJS.ProcessEnv = process.env): { rpc: Record<number, string>; relay: RelayChainConfig[] } {
  const ids = (env.CALYX_SHIELD_CHAINS ?? '46630,91342')
    .split(',')
    .map((value) => Number(value.trim()))
    .filter((value) => value in SHIELD_CHAINS);
  const rpc: Record<number, string> = {};
  const relay: RelayChainConfig[] = [];
  for (const chainId of ids) {
    const known = SHIELD_CHAINS[chainId];
    const rpcUrl = env[`CALYX_${known.envPrefix}_RPC_URL`] || known.rpcUrl;
    rpc[chainId] = rpcUrl;
    const escrow = env[`CALYX_${known.envPrefix}_ESCROW`];
    if (escrow) {
      if (!/^0x[0-9a-fA-F]{40}$/.test(escrow)) throw new Error(`CALYX_${known.envPrefix}_ESCROW is not an address.`);
      relay.push({ chainId, name: known.name, rpcUrl, escrow: escrow as Address });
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
