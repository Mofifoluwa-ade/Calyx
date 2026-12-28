import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, hexToBytes, type Address, type Hex } from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';

/**
 * A fresh worker address per session, derived from the worker's session
 * seed. Nothing onchain links two of these addresses, or links any of them
 * to the worker's funded wallet: the address never receives gas, because
 * every action goes through the relayer as a signed authorization.
 *
 * Deterministic, so a worker can always re-derive the key for a session it
 * claimed (no backup of per-session keys needed). Binding chain and escrow
 * means the same session id on another deployment gets a different address.
 */
export function deriveSessionWorkerKey(options: {
  sessionSeed: Hex;
  chainId: number;
  escrow: Address;
  sessionId: Hex;
}): Hex {
  if (!/^0x[0-9a-fA-F]{64}$/.test(options.sessionId)) throw new Error('sessionId must be 32 bytes.');
  const info = new TextEncoder().encode(
    `calyx-session-worker:${options.chainId}:${options.escrow.toLowerCase()}:${options.sessionId.toLowerCase()}`,
  );
  const n = secp256k1.CURVE.n;
  const okm = hkdf(sha256, hexToBytes(options.sessionSeed), undefined, info, 48);
  const key = (BigInt(bytesToHex(okm)) % (n - 1n)) + 1n;
  return `0x${key.toString(16).padStart(64, '0')}` as Hex;
}

export function sessionWorkerAccount(options: Parameters<typeof deriveSessionWorkerKey>[0]): PrivateKeyAccount {
  return privateKeyToAccount(deriveSessionWorkerKey(options));
}
