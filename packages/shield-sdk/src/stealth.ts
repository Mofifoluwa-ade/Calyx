import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, hexToBytes, keccak256, type Address, type Hex } from 'viem';
import { publicKeyToAddress } from 'viem/accounts';

/** ERC-5564 scheme 1: secp256k1 with view tags. */
export const STEALTH_SCHEME_ID = 1n;
/** Canonical ERC-5564 / ERC-6538 deployments (present on Robinhood Chain Testnet). */
export const CANONICAL_ANNOUNCER: Address = '0x55649E01B5Df198D18D95b5cc5051630cfD45564';
export const CANONICAL_REGISTRY: Address = '0x6538E6bf4B0eBd30A8Ea093027Ac2422ce5d6538';

const N = secp256k1.CURVE.n;

export interface StealthMetaAddress {
  spendingPublicKey: Hex; // 33-byte compressed
  viewingPublicKey: Hex; // 33-byte compressed
}

export interface GeneratedStealthAddress {
  stealthAddress: Address;
  ephemeralPublicKey: Hex; // 33-byte compressed
  viewTag: number;
  /** ERC-5564 announcement metadata: view tag first. */
  metadata: Hex;
}

function scalar(key: Hex): bigint {
  const value = BigInt(key);
  if (value <= 0n || value >= N) throw new Error('Invalid secp256k1 private key.');
  return value;
}

export function metaAddressFromKeys(stealthSpendingKey: Hex, stealthViewingKey: Hex): StealthMetaAddress {
  return {
    spendingPublicKey: bytesToHex(secp256k1.getPublicKey(hexToBytes(stealthSpendingKey), true)),
    viewingPublicKey: bytesToHex(secp256k1.getPublicKey(hexToBytes(stealthViewingKey), true)),
  };
}

/** `st:eth:0x<spend><view>` string form, and the raw bytes stored in ERC-6538. */
export function encodeMetaAddress(meta: StealthMetaAddress): { uri: string; bytes: Hex } {
  const bytes = `0x${meta.spendingPublicKey.slice(2)}${meta.viewingPublicKey.slice(2)}` as Hex;
  return { uri: `st:eth:${bytes}`, bytes };
}

export function decodeMetaAddress(value: string): StealthMetaAddress {
  const hex = value.startsWith('st:eth:') ? value.slice(7) : value;
  if (!/^0x[0-9a-fA-F]{132}$/.test(hex)) throw new Error('Stealth meta-address must be 66 bytes (two compressed keys).');
  const meta = { spendingPublicKey: `0x${hex.slice(2, 68)}` as Hex, viewingPublicKey: `0x${hex.slice(68)}` as Hex };
  secp256k1.ProjectivePoint.fromHex(meta.spendingPublicKey.slice(2));
  secp256k1.ProjectivePoint.fromHex(meta.viewingPublicKey.slice(2));
  return meta;
}

function hashedSecret(sharedPoint: Uint8Array): Hex {
  return keccak256(sharedPoint);
}

function addressOfPoint(point: InstanceType<typeof secp256k1.ProjectivePoint>): Address {
  return publicKeyToAddress(bytesToHex(point.toRawBytes(false)));
}

/**
 * Sender side: derive a one-time address for the recipient's meta-address.
 * `ephemeralPrivateKey` is for tests; leave it out in real use.
 */
export function generateStealthAddress(meta: StealthMetaAddress, ephemeralPrivateKey?: Hex): GeneratedStealthAddress {
  const ephemeral = ephemeralPrivateKey ? hexToBytes(ephemeralPrivateKey) : secp256k1.utils.randomPrivateKey();
  const shared = secp256k1.getSharedSecret(ephemeral, hexToBytes(meta.viewingPublicKey), true);
  const secret = hashedSecret(shared);
  const viewTag = hexToBytes(secret)[0];
  const spend = secp256k1.ProjectivePoint.fromHex(meta.spendingPublicKey.slice(2));
  const stealthPoint = spend.add(secp256k1.ProjectivePoint.BASE.multiply(BigInt(secret) % N));
  return {
    stealthAddress: addressOfPoint(stealthPoint),
    ephemeralPublicKey: bytesToHex(secp256k1.getPublicKey(ephemeral, true)),
    viewTag,
    metadata: `0x${viewTag.toString(16).padStart(2, '0')}` as Hex,
  };
}

/**
 * Recipient side: is this announcement for me? The view tag rejects ~255 of
 * 256 foreign announcements with one ECDH and no point addition.
 */
export function checkStealthAddress(options: {
  stealthAddress: Address;
  ephemeralPublicKey: Hex;
  viewTag?: number;
  stealthViewingKey: Hex;
  spendingPublicKey: Hex;
}): boolean {
  const shared = secp256k1.getSharedSecret(hexToBytes(options.stealthViewingKey), hexToBytes(options.ephemeralPublicKey), true);
  const secret = hashedSecret(shared);
  if (options.viewTag !== undefined && hexToBytes(secret)[0] !== options.viewTag) return false;
  const spend = secp256k1.ProjectivePoint.fromHex(options.spendingPublicKey.slice(2));
  const expected = addressOfPoint(spend.add(secp256k1.ProjectivePoint.BASE.multiply(BigInt(secret) % N)));
  return expected.toLowerCase() === options.stealthAddress.toLowerCase();
}

/** Recipient side: the private key that controls a stealth address. */
export function computeStealthPrivateKey(options: {
  ephemeralPublicKey: Hex;
  stealthSpendingKey: Hex;
  stealthViewingKey: Hex;
}): Hex {
  const shared = secp256k1.getSharedSecret(hexToBytes(options.stealthViewingKey), hexToBytes(options.ephemeralPublicKey), true);
  const secret = BigInt(hashedSecret(shared)) % N;
  const key = (scalar(options.stealthSpendingKey) + secret) % N;
  if (key === 0n) throw new Error('Degenerate stealth key.');
  return `0x${key.toString(16).padStart(64, '0')}` as Hex;
}
