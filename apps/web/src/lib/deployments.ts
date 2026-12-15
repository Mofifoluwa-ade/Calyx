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
    escrow: '0x5F0F85041e2822583A12285570e84B698Fd13509',
    token: '0x20c0000000000000000000006a37DA5C996874BE',
    verifier: '0x606a905BDce497cFa7500BA79b505032Fe9956Fb',
    owner: OWNER,
  },
  46630: {
    escrow: '0x25D210AC73F25D23238e7eb41970d60A8BFf5fa5',
    token: '0x7E955252E15c84f5768B83c41a71F9eba181802F',
    verifier: '0x3A4Dd0AC64ae7F7fF1139C86Cb6E861cFcA06cbC',
    owner: OWNER,
  },
  91342: {
    escrow: '0xc013F269b365E6C41C66E0f25Ad5d9F32C588638',
    token: '0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7',
    verifier: '0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0',
    owner: OWNER,
  },
  99801: {
    escrow: '0xa458f8c1E315895f66Dd650047681cA5e66f4251',
    token: '0x7D29d8047B905000459c0E80c34a26CeedcB47b2',
    verifier: '0x165EA84875a3461Ceec5Caae1Fb38979cEDE6b01',
    owner: OWNER,
  },
};

export function verifiedDeployment(chainId: number): VerifiedDeployment | null {
  return VERIFIED_DEPLOYMENTS[chainId as SupportedChainId] ?? null;
}

export function verifiedOwnerAddresses(): Address[] {
  const owners = Object.values(VERIFIED_DEPLOYMENTS)
    .map((deployment) => deployment?.owner)
    .filter((value): value is Address => Boolean(value));
  return [...new Set(owners)];
}

export function isVerifiedOwner(address?: string | null): boolean {
  if (!address) return false;
  const lower = address.toLowerCase();
  return verifiedOwnerAddresses().some((owner) => owner.toLowerCase() === lower);
}
