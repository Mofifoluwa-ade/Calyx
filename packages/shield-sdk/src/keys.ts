import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, hexToBytes, type Hex } from 'viem';

/** BN254 scalar field: circuit values (spending key, blinding) live here. */
export const BN254_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

/**
 * The one message a user signs to derive every Calyx Shield key. It names no
 * chain or contract, so the same wallet gets the same keys everywhere. It is
 * EIP-712 typed data so wallets show readable text, not a hex blob.
 */
export const SHIELD_KEY_TYPED_DATA = {
  domain: { name: 'Calyx Shield', version: '1' },
  types: {
    ShieldKeyRequest: [
      { name: 'purpose', type: 'string' },
      { name: 'warning', type: 'string' },
    ],
  },
  primaryType: 'ShieldKeyRequest',
  message: {
    purpose: 'Derive my Calyx Shield private keys.',
    warning: 'Only sign this on the Calyx app. Anyone with this signature can spend your shielded funds.',
  },
} as const;

export interface ShieldKeys {
  /** BN254 field element that authorizes spending notes in circuits. */
  spendingKey: bigint;
  /** secp256k1 key that decrypts incoming note ciphertexts. Shareable with auditors. */
  noteViewingKey: Hex;
  /** ERC-5564 stealth meta-address keys (secp256k1). */
  stealthSpendingKey: Hex;
  stealthViewingKey: Hex;
  /** Seed for per-session worker addresses (see sessionKeys.ts). */
  sessionSeed: Hex;
}

function expand(ikm: Uint8Array, label: string, length = 32): Uint8Array {
  return hkdf(sha256, ikm, new TextEncoder().encode('calyx-shield-v1'), new TextEncoder().encode(label), length);
}

/** Reduce 48 bytes into [1, modulus) with negligible bias. */
function toScalar(bytes: Uint8Array, modulus: bigint): bigint {
  const value = BigInt(bytesToHex(bytes));
  return (value % (modulus - 1n)) + 1n;
}

function toSecp256k1Key(bytes: Uint8Array): Hex {
  const scalar = toScalar(bytes, secp256k1.CURVE.n);
  return `0x${scalar.toString(16).padStart(64, '0')}` as Hex;
}

/**
 * Derive every Shield key from the wallet's signature over
 * SHIELD_KEY_TYPED_DATA (Railgun-style). The wallet address and the derived
 * keys are never linked onchain.
 *
 * The signature must be deterministic (RFC 6979). Most EOAs are; some smart
 * accounts and hardware wallets are not. Use `checkDeterministicSigner` once
 * before trusting a wallet with funds.
 */
export function deriveShieldKeys(signature: Hex): ShieldKeys {
  const sig = hexToBytes(signature);
  if (sig.length < 64) throw new Error('Expected a 64 or 65 byte signature.');
  // Only r and s carry entropy; v is ignored so 27/28 and 0/1 encodings agree.
  const ikm = sig.slice(0, 64);
  return {
    spendingKey: toScalar(expand(ikm, 'spending', 48), BN254_FIELD),
    noteViewingKey: toSecp256k1Key(expand(ikm, 'note-viewing', 48)),
    stealthSpendingKey: toSecp256k1Key(expand(ikm, 'stealth-spending', 48)),
    stealthViewingKey: toSecp256k1Key(expand(ikm, 'stealth-viewing', 48)),
    sessionSeed: bytesToHex(expand(ikm, 'session-seed', 32)),
  };
}

/** Signs the key request twice; throws if the wallet's signatures differ. */
export async function checkDeterministicSigner(sign: () => Promise<Hex>): Promise<void> {
  const first = await sign();
  const second = await sign();
  if (first.slice(0, 130).toLowerCase() !== second.slice(0, 130).toLowerCase()) {
    throw new Error(
      'This wallet does not sign deterministically, so it cannot derive stable Shield keys. Use a different wallet.',
    );
  }
}
