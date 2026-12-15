import type { Address } from 'viem';
import type { SupportedChainId } from './chains';

export type VerifiedDeployment = {
  escrow: Address;
  token: Address;
  verifier?: Address;
  owner: Address;
};

/**
 * Deployments that have been confirmed on their testnet.
 *
 * These are public addresses, not secrets. A matching NEXT_PUBLIC_CALYX_*
 * environment variable always wins; these values keep the app usable
 * when a preview build is created without dashboard env configuration.
 */
const OWNER: Address = '0x0ECD411c781A1917899F0b7a5F26823a22cace4e';

export const VERIFIED_DEPLOYMENTS: Partial<Record<SupportedChainId, VerifiedDeployment>> = {
  42431: {
    escrow: '0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0',
    token: '0x20c0000000000000000000006a37DA5C996874BE',
    verifier: '0xE9eb20a94035f13fAEa3B4f4C38aE46748c445BB',
    owner: OWNER,
  },
  46630: {
    escrow: '0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD',
    token: '0x7E955252E15c84f5768B83c41a71F9eba181802F',
    verifier: '0xAf4eA8c491DE15FC42ce652eC418Af53a2208f52',
    owner: OWNER,
  },
  91342: {
    escrow: '0x6404d5E2D7b9D64168b06A77e61c9A36Cbd1c3fD',
    token: '0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7',
    verifier: '0xAf4eA8c491DE15FC42ce652eC418Af53a2208f52',
    owner: OWNER,
  },
  99801: {
    escrow: '0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8',
    token: '0x7D29d8047B905000459c0E80c34a26CeedcB47b2',
    verifier: '0x8c59fa73F59CE1F6cf631b202861233043d7C982',
    owner: OWNER,
  },
};

export function verifiedDeployment(chainId: number): VerifiedDeployment | null {
  return VERIFIED_DEPLOYMENTS[chainId as SupportedChainId] ?? null;
}
