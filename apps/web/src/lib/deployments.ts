import type { Address } from 'viem';
import type { SupportedChainId } from './chains';

export type VerifiedDeployment = {
  escrow: Address;
  token: Address;
  verifier?: Address;
  owner: Address;
  /** Calyx ShieldedPool deployed on this testnet (noteVersion 2). */
  shieldPool?: Address;
  /** CalyxPasses deployed on this testnet, bound to shieldPool. */
  passes?: Address;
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
    escrow: '0x29d93C432F1F7464D6113c9b20e00E3398796a55',
    token: '0x20c0000000000000000000006a37DA5C996874BE',
    verifier: '0x1C78aD7A2cEdC152734a17C33ddf8aA0369dD882',
    shieldPool: '0x7Be80D20cEAeB8301c4A9bA6efC9c4656725b634',
    passes: '0x713893b10f65B2455079829c86aef575028aC278',
    owner: OWNER,
  },
  46630: {
    escrow: '0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc',
    token: '0x7E955252E15c84f5768B83c41a71F9eba181802F',
    verifier: '0x559fF006D3A8A3459e932e35918B86531FD99C76',
    shieldPool: '0xB94B66891EdB4514DEa92D97447A6Ae0AAe1A907',
    passes: '0xB47C8815db180134ffA39fc035c9a4C6fb298206',
    owner: OWNER,
  },
  91342: {
    escrow: '0x63F4f22c18B9035Cd6f5D4A3d10C27F8D32955eF',
    token: '0xE3Bc488Ae206A02ccF2892148eCaF915Ff505ef7',
    verifier: '0xd4663208101EA9af49A79580Cd43E64E91CF2517',
    shieldPool: '0x86B6Cc98D11fE24C50dd08dFB6D6C9B783c1Aff5',
    passes: '0x31392c90F9F5C6b8B5A55d2A709EBED167c65Ffc',
    owner: OWNER,
  },
  99801: {
    escrow: '0xBFc376563ebB0bd60fA2A4a4b98Cd7ED12Aca3a8',
    token: '0x7D29d8047B905000459c0E80c34a26CeedcB47b2',
    verifier: '0x2c812238A548231E311F7f252169Bc5CFB5B90D2',
    shieldPool: '0x6881Aa32f7B0A80FD159c0806Bb8380b175A411e',
    passes: '0xd4663208101EA9af49A79580Cd43E64E91CF2517',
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
