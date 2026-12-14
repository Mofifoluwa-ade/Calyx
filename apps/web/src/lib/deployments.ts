import type { Address } from 'viem';
import type { SupportedChainId } from './chains';

export type VerifiedDeployment = {
  escrow: Address;
  token: Address;
  verifier?: Address;
};

/**
 * Deployments that have been confirmed on their testnet.
 *
 * These are public addresses, not secrets. A matching NEXT_PUBLIC_CALYX_*
 * environment variable always wins; these values keep the app usable
 * when a preview build is created without dashboard env configuration.
 */
export const VERIFIED_DEPLOYMENTS: Partial<Record<SupportedChainId, VerifiedDeployment>> = {
  42431: {
    escrow: '0x47531A54aE6E1B94DdEA9140Ac8fa022b89d8561',
    token: '0x929f3995554f7165C3F7ef257B94Ba716a98937A',
    verifier: '0x1848fc7Aae16436e84C079dB6E2AC45cDd858A61',
  },
  46630: {
    escrow: '0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8',
    token: '0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2',
    verifier: '0x8c59fa73F59CE1F6cf631b202861233043d7C982',
  },
  91342: {
    escrow: '0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8',
    token: '0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2',
    verifier: '0x8c59fa73F59CE1F6cf631b202861233043d7C982',
  },
};

export function verifiedDeployment(chainId: number): VerifiedDeployment | null {
  return VERIFIED_DEPLOYMENTS[chainId as SupportedChainId] ?? null;
}
