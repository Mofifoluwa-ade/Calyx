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
};

export function verifiedDeployment(chainId: number): VerifiedDeployment | null {
  return VERIFIED_DEPLOYMENTS[chainId as SupportedChainId] ?? null;
}
