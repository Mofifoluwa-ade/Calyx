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
    escrow: '0xB1d9bC127b0c58fabFaA43525030586de953441b',
    token: '0x20c0000000000000000000006a37DA5C996874BE',
    verifier: '0x1eE90d3c9C1E79C36F1cFDA95072F53adecAb730',
    owner: OWNER,
  },
  46630: {
    escrow: '0x74a8125F35eA852F4946D5156F91bC5a4026113D',
    token: '0x7E955252E15c84f5768B83c41a71F9eba181802F',
    verifier: '0xB1d9bC127b0c58fabFaA43525030586de953441b',
    owner: OWNER,
  },
  91342: {
    escrow: '0x12De14eD27921819985f8703490EE4F555BCCDBe',
    token: '0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7',
    verifier: '0x3A133a13364C3c871CB3046468E919120F734778',
    owner: OWNER,
  },
  99801: {
    escrow: '0xE9eb20a94035f13fAEa3B4f4C38aE46748c445BB',
    token: '0x7D29d8047B905000459c0E80c34a26CeedcB47b2',
    verifier: '0xcDfc656f21A011C296A5DeE89E30eE5269FA1674',
    owner: OWNER,
  },
  97: {
    escrow: '0xE6Fd8A3E53a2b9BE8723e70FAc0D9E906ef84eB8',
    token: '0x4e9103FE69309AFdDc3b8dA7db05FBA1567112A2',
    verifier: '0x8c59fa73F59CE1F6cf631b202861233043d7C982',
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
