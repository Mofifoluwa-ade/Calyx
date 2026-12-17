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
    escrow: '0x559fF006D3A8A3459e932e35918B86531FD99C76',
    token: '0x20c0000000000000000000006a37DA5C996874BE',
    verifier: '0x65E21b5EDc6AfB1546c73464AEa85E9cf5135D78',
    owner: OWNER,
  },
  46630: {
    escrow: '0x618671989e6175e49ce3389b189bB38e4C133426',
    token: '0x7E955252E15c84f5768B83c41a71F9eba181802F',
    verifier: '0xb0b911a45974b0988Efe74E5015cBC28c48eA22c',
    owner: OWNER,
  },
  91342: {
    escrow: '0x1529378b39034737A63058e6823BCF07D73e766C',
    token: '0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7',
    verifier: '0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8',
    owner: OWNER,
  },
  99801: {
    escrow: '0x44Fb79775AfE152bcf59Ba3507911Dafca573FDF',
    token: '0x7D29d8047B905000459c0E80c34a26CeedcB47b2',
    verifier: '0x74a8125F35eA852F4946D5156F91bC5a4026113D',
    owner: OWNER,
  },
  97: {
    escrow: '0xc013F269b365E6C41C66E0f25Ad5d9F32C588638',
    token: '0x38d81431B9f76d9699AF7517040D5221D9dEA252',
    verifier: '0x022dde2F8d50F88d9134e3Ad6C5525D9583cD7F0',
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
