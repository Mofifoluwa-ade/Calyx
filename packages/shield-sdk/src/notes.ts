import { buildPoseidon } from 'circomlibjs';
import { chacha20poly1305 } from '@noble/ciphers/chacha';
import { secp256k1 } from '@noble/curves/secp256k1';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, hexToBytes, type Hex } from 'viem';
import { BN254_FIELD } from './keys.js';

/**
 * Note helpers matching packages/shield-circuits/circuits/spend.circom:
 *   ownerKey   = Poseidon(spendingKey)
 *   commitment = Poseidon(token, amount, ownerKey, blinding, kind)
 *   nullifier  = Poseidon(commitment, spendingKey, leafIndex)
 */

export const NOTE_KIND = { cash: 0n, escrow: 1n } as const;
export const TREE_DEPTH = 24;

export interface Note {
  token: bigint;
  amount: bigint;
  ownerKey: bigint;
  blinding: bigint;
  kind: bigint;
}

let poseidonPromise: ReturnType<typeof buildPoseidon> | undefined;

export async function poseidonHash(): Promise<(inputs: bigint[]) => bigint> {
  poseidonPromise ??= buildPoseidon();
  const poseidon = await poseidonPromise;
  return (inputs) => poseidon.F.toObject(poseidon(inputs));
}

function field(value: bigint, name: string): bigint {
  if (value < 0n || value >= BN254_FIELD) throw new Error(`${name} is outside the BN254 field.`);
  return value;
}

export function randomFieldElement(): bigint {
  const bytes = new Uint8Array(48);
  globalThis.crypto.getRandomValues(bytes);
  return 1n + BigInt(bytesToHex(bytes)) % (BN254_FIELD - 1n);
}

export async function ownerKeyOf(spendingKey: bigint): Promise<bigint> {
  return (await poseidonHash())([field(spendingKey, 'spendingKey')]);
}

export async function noteCommitment(note: Note): Promise<bigint> {
  if (note.amount >= 2n ** 128n) throw new Error('Note amounts are limited to 128 bits.');
  const hash = await poseidonHash();
  return hash([note.token, note.amount, note.ownerKey, note.blinding, note.kind].map((v, i) => field(v, `note[${i}]`)));
}

export async function noteNullifier(commitment: bigint, spendingKey: bigint, leafIndex: number): Promise<bigint> {
  return (await poseidonHash())([commitment, field(spendingKey, 'spendingKey'), BigInt(leafIndex)]);
}

/** Sparse Poseidon Merkle tree mirror matching circuits/merkle.circom (zero leaf = 0). */
export async function createNoteTree(depth = TREE_DEPTH) {
  const hash = await poseidonHash();
  const zeros: bigint[] = [0n];
  for (let i = 0; i < depth; i += 1) zeros.push(hash([zeros[i], zeros[i]]));
  const layers = Array.from({ length: depth + 1 }, () => new Map<number, bigint>());
  let size = 0;
  const node = (level: number, index: number) => layers[level].get(index) ?? zeros[level];
  return {
    depth,
    zeros,
    get size() {
      return size;
    },
    insert(leaf: bigint): number {
      const index = size;
      if (index >= 2 ** depth) throw new Error('Tree is full.');
      size += 1;
      layers[0].set(index, leaf);
      let current = index;
      for (let level = 0; level < depth; level += 1) {
        const parent = current >> 1;
        layers[level + 1].set(parent, hash([node(level, parent * 2), node(level, parent * 2 + 1)]));
        current = parent;
      }
      return index;
    },
    root(): bigint {
      return node(depth, 0);
    },
    path(index: number): bigint[] {
      const elements: bigint[] = [];
      let current = index;
      for (let level = 0; level < depth; level += 1) {
        elements.push(node(level, current ^ 1));
        current >>= 1;
      }
      return elements;
    },
  };
}

/*
 * Note encryption to the recipient's note viewing key:
 * ephemeral secp256k1 ECDH -> HKDF-SHA256 -> ChaCha20-Poly1305.
 * Ciphertext layout: ephemeralPub(33) || nonce(12) || sealed(token,amount,ownerKey,blinding,kind as 5x32 bytes + 16 tag).
 */
const NOTE_INFO = new TextEncoder().encode('calyx-shield-note-v1');

function noteKey(shared: Uint8Array, ephemeralPub: Uint8Array): Uint8Array {
  return hkdf(sha256, shared, ephemeralPub, NOTE_INFO, 32);
}

function encodeNote(note: Note): Uint8Array {
  const out = new Uint8Array(160);
  [note.token, note.amount, note.ownerKey, note.blinding, note.kind].forEach((value, i) => {
    out.set(hexToBytes(`0x${value.toString(16).padStart(64, '0')}`), i * 32);
  });
  return out;
}

function decodeNote(bytes: Uint8Array): Note {
  const word = (i: number) => BigInt(bytesToHex(bytes.slice(i * 32, (i + 1) * 32)));
  return { token: word(0), amount: word(1), ownerKey: word(2), blinding: word(3), kind: word(4) };
}

export function encryptNote(note: Note, recipientViewingPublicKey: Hex): Hex {
  const ephemeral = secp256k1.utils.randomPrivateKey();
  const ephemeralPub = secp256k1.getPublicKey(ephemeral, true);
  const shared = secp256k1.getSharedSecret(ephemeral, hexToBytes(recipientViewingPublicKey), true);
  const nonce = new Uint8Array(12);
  globalThis.crypto.getRandomValues(nonce);
  const sealed = chacha20poly1305(noteKey(shared, ephemeralPub), nonce, ephemeralPub).encrypt(encodeNote(note));
  const out = new Uint8Array(33 + 12 + sealed.length);
  out.set(ephemeralPub, 0);
  out.set(nonce, 33);
  out.set(sealed, 45);
  return bytesToHex(out);
}

/** Returns the note if it was encrypted to this viewing key, otherwise null. */
export function tryDecryptNote(ciphertext: Hex, noteViewingKey: Hex): Note | null {
  const bytes = hexToBytes(ciphertext);
  if (bytes.length !== 33 + 12 + 160 + 16) return null;
  try {
    const ephemeralPub = bytes.slice(0, 33);
    const nonce = bytes.slice(33, 45);
    const shared = secp256k1.getSharedSecret(hexToBytes(noteViewingKey), ephemeralPub, true);
    const plain = chacha20poly1305(noteKey(shared, ephemeralPub), nonce, ephemeralPub).decrypt(bytes.slice(45));
    return decodeNote(plain);
  } catch {
    return null;
  }
}

export function viewingPublicKey(noteViewingKey: Hex): Hex {
  return bytesToHex(secp256k1.getPublicKey(hexToBytes(noteViewingKey), true));
}
