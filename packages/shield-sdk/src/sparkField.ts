import { keccak_256 } from '@noble/hashes/sha3';
import { bytesToHex, hexToBytes, toBytes, type Hex } from 'viem';

/** BN254 scalar field, shared with the existing Calyx circuit baseline and SDK. */
export const SPARK_FIELD =
  21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export type F = bigint;

export function fmod(value: bigint): F {
  const reduced = value % SPARK_FIELD;
  return reduced >= 0n ? reduced : reduced + SPARK_FIELD;
}

export function fadd(a: F, b: F): F {
  const sum = a + b;
  return sum >= SPARK_FIELD ? sum - SPARK_FIELD : sum;
}

export function fsub(a: F, b: F): F {
  return a >= b ? a - b : a + SPARK_FIELD - b;
}

export function fmul(a: F, b: F): F {
  return (a * b) % SPARK_FIELD;
}

export function fpow(base: F, exponent: bigint): F {
  if (exponent < 0n) throw new Error('Expected a non-negative exponent.');
  let result = 1n;
  let b = fmod(base);
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = fmul(result, b);
    b = fmul(b, b);
    e >>= 1n;
  }
  return result;
}

export function finv(a: F): F {
  if (fmod(a) === 0n) throw new Error('Cannot invert zero.');
  return fpow(a, SPARK_FIELD - 2n);
}

const rootCache = new Map<number, F>();

/** Returns a primitive 2^k-th root of unity in the BN254 scalar field. */
export function rootOfUnity2k(k: number): F {
  if (!Number.isInteger(k) || k < 0 || k > 28) throw new Error('Expected root order exponent in [0, 28].');
  if (k === 0) return 1n;
  const order = 1n << BigInt(k);
  const cached = rootCache.get(k);
  if (cached) return cached;
  const exponent = (SPARK_FIELD - 1n) / order;
  for (let candidate = 2n; candidate < 1000n; candidate += 1n) {
    const root = fpow(candidate, exponent);
    if (fpow(root, order / 2n) !== 1n && fpow(root, order) === 1n) {
      rootCache.set(k, root);
      return root;
    }
  }
  throw new Error('Could not find root of unity.');
}

export function log2PowerOfTwo(n: number): number {
  if (!Number.isInteger(n) || n < 1 || n > 2 ** 28 || (n & (n - 1)) !== 0) throw new Error('Unsupported NTT length.');
  return Math.log2(n);
}

/** Forward DFT: A[k] = sum_j a[j] * root^(j*k). */
export function ntt(values: F[], root: F): F[] {
  const n = values.length;
  log2PowerOfTwo(n);
  if (fpow(root, BigInt(n)) !== 1n || (n > 1 && fpow(root, BigInt(n / 2)) === 1n)) {
    throw new Error('Expected a primitive root for this NTT length.');
  }
  const a = values.slice();
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const wlen = fpow(root, BigInt(n / len));
    for (let i = 0; i < n; i += len) {
      let w = 1n;
      for (let j = 0; j < len / 2; j += 1) {
        const u = a[i + j];
        const v = fmul(a[i + j + len / 2], w);
        a[i + j] = fadd(u, v);
        a[i + j + len / 2] = fsub(u, v);
        w = fmul(w, wlen);
      }
    }
  }
  return a;
}

export function intt(values: F[], root: F): F[] {
  const n = values.length;
  const inverseRoot = finv(root);
  const transformed = ntt(values, inverseRoot);
  const invN = finv(BigInt(n));
  return transformed.map((value) => fmul(value, invN));
}

export function assertField(value: F): void {
  if (typeof value !== 'bigint' || value < 0n || value >= SPARK_FIELD) {
    throw new Error('Expected a canonical BN254 scalar field element.');
  }
}

export function toBytes32(value: F): Uint8Array {
  assertField(value);
  return toBytes(value, { size: 32 });
}

/** Reduction for hash challenges only. Wire field elements must be canonical. */
function digestToField(bytes: Uint8Array): F {
  if (bytes.length !== 32) throw new Error('Expected 32 bytes.');
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return fmod(value);
}

export function hexToField(value: Hex): F {
  if (!/^0x[\da-fA-F]{64}$/.test(value)) throw new Error('Expected a 32-byte field word.');
  const raw = BigInt(value);
  assertField(raw);
  return raw;
}

export function fieldToHex(value: F): Hex {
  return bytesToHex(toBytes32(value));
}

export function keccakBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const input = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    input.set(part, offset);
    offset += part.length;
  }
  return keccak_256(input);
}

export function keccakField(...parts: Uint8Array[]): F {
  return digestToField(keccakBytes(...parts));
}

export function keccakHex(...parts: Uint8Array[]): Hex {
  return bytesToHex(keccakBytes(...parts));
}

const ABSORB_TAG = new Uint8Array([0x01]);
const CHALLENGE_TAG = new Uint8Array([0x02]);

/**
 * Chained Keccak transcript for the local Spark prototype:
 *   init: state = keccak256("CalyxSparkTranscript@1")
 *   absorbWord: state = keccak256(state || 0x01 || word)
 *   challenge: state = keccak256(state || 0x02); return uint256(state) % P
 */
export class SparkTranscript {
  private state: Uint8Array;

  constructor(domain: string = 'CalyxSparkTranscript@1') {
    this.state = keccak_256(new TextEncoder().encode(domain));
  }

  absorbWord(word: Uint8Array): void {
    if (word.length !== 32) throw new Error('Transcript words must be 32 bytes.');
    this.state = keccakBytes(this.state, ABSORB_TAG, word);
  }

  absorbField(value: F): void {
    this.absorbWord(toBytes32(value));
  }

  absorbUint(value: number | bigint): void {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error('Unsafe transcript integer.');
    const v = BigInt(value);
    if (v < 0n || v >= 1n << 256n) throw new Error('Transcript integer out of range.');
    this.absorbWord(toBytes(v, { size: 32 }));
  }

  absorbHex(value: Hex): void {
    if (!/^0x[\da-fA-F]{64}$/.test(value)) throw new Error('Transcript hex must be 32 bytes.');
    this.absorbWord(hexToBytes(value));
  }

  challenge(): F {
    this.state = keccakBytes(this.state, CHALLENGE_TAG);
    return digestToField(this.state);
  }

  /** Returns a challenge in [0, bound) with negligible modulo bias. */
  challengeBelow(bound: number): number {
    if (!Number.isSafeInteger(bound) || bound <= 0) throw new Error('Invalid challenge bound.');
    const value = this.challenge();
    return Number(value % BigInt(bound));
  }
}
