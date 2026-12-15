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
    escrow: '0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0',
    token: '0x20c0000000000000000000006a37DA5C996874BE',
    verifier: '0xE9eb20a94035f13fAEa3B4f4C38aE46748c445BB',
  },
  46630: {
    escrow: '0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD',
    token: '0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7',
    verifier: '0xAf4eA8c491DE15FC42ce652eC418Af53a2208f52',
  },
  91342: {
    escrow: '0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD',
    token: '0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7',
    verifier: '0xAf4eA8c491DE15FC42ce652eC418Af53a2208f52',
  },
};

export function verifiedDeployment(chainId: number): VerifiedDeployment | null {
  return VERIFIED_DEPLOYMENTS[chainId as SupportedChainId] ?? null;
}
