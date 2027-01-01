import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPoseidon } from 'circomlibjs';
import { toHex } from 'viem';
import { proofContextHash } from '../dist/proofEnvelope.js';
import {
  SPARK_FIELD as P, SparkTranscript, fieldToHex, finv, fmod, fpow, hexToField,
  intt, ntt, rootOfUnity2k,
} from '../dist/sparkField.js';
import { poseidon8 } from '../dist/sparkPoseidon.js';
import { SPARK_CIRCUIT, sparkSpendTranscript } from '../dist/sparkStatement.js';

test('Spark roots and NTT match polynomial evaluation in natural order', () => {
  for (let k = 0; k <= 28; ++k) {
    const root = rootOfUnity2k(k);
    assert.equal(fpow(root, 1n << BigInt(k)), 1n);
    if (k) assert.equal(fpow(root, 1n << BigInt(k - 1)), P - 1n);
    if (k > 6) continue;
    const a = Array.from({ length: 2 ** k }, (_, i) => fmod(BigInt(i ** 2 - 19)));
    const values = ntt(a, root);
    for (let i = 0; i < values.length; ++i) {
      const x = fpow(root, BigInt(i));
      assert.equal(values[i], a.reduceRight((v, c) => (v * x + c) % P, 0n));
    }
    assert.deepEqual(intt(values, root), a);
  }
  assert.throws(() => finv(P));
  assert.throws(() => rootOfUnity2k(29));
  assert.throws(() => ntt([1n, 2n], 1n));
  assert.throws(() => ntt([1n, 2n, 3n], 1n));
});

test('Spark always uses width 9, including for zero-padded inputs', async () => {
  const reference = await buildPoseidon();
  for (const input of [[], [7n, 8n], [P - 1n, 1n, 0n, 2n], [1n, 2n, 3n, 4n, 5n, 6n, 7n, 8n]]) {
    const padded = input.concat(Array(8 - input.length).fill(0n));
    assert.equal(poseidon8(input), reference.F.toObject(reference(padded)));
  }
  assert.throws(() => poseidon8([P]));
  assert.throws(() => poseidon8([-1n]));
  assert.throws(() => poseidon8(Array(9).fill(0n)));
});

const word = n => toHex(n, { size: 32 });
const token = '0x' + '33'.repeat(20);
const publicInputs = Array.from({ length: 12 }, (_, i) => word(i + 1));
const context = {
  reader: '0x' + '22'.repeat(20), expiry: 1_900_000_000, chainId: 91342,
  pool: '0x' + '11'.repeat(20), purpose: 'shield:spend', circuit: SPARK_CIRCUIT, publicInputs,
};
const hash = proofContextHash(context);

test('Spark prefix matches Solidity, with full-width context and chained challenges', () => {
  assert.equal(hash, '0xf760853fe238e5446af0b8c79321632b0b43003794aea12dec17efdb5d6503e9');
  const transcript = sparkSpendTranscript(token, hash, publicInputs);
  const first = transcript.challenge();
  assert.equal(first, 19728162394010588805407725702635508770662224315088952037289800389066461400629n);
  assert.equal(transcript.challenge(), 9303584937560424056549957721275400620853392353144614282935684236613433176441n);
  for (const i of publicInputs.keys()) {
    const changed = publicInputs.slice();
    changed[i] = word(999);
    assert.notEqual(sparkSpendTranscript(token, hash, changed).challenge(), first);
  }
  for (const change of [{ chainId: 42431 }, { pool: token }, { reader: token },
    { purpose: 'escrow:settle' }, { expiry: context.expiry + 1 }]) {
    const changed = proofContextHash({ ...context, ...change });
    assert.notEqual(sparkSpendTranscript(token, changed, publicInputs).challenge(), first);
  }
  assert.notEqual(sparkSpendTranscript(context.pool, hash, publicInputs).challenge(), first);
});

test('Spark distinguishes uint256 transcript words from canonical field encodings', () => {
  for (const value of [P, (1n << 256n) - 1n]) {
    const raw = new SparkTranscript(), hex = new SparkTranscript(), reduced = new SparkTranscript();
    raw.absorbUint(value);
    hex.absorbHex(word(value));
    reduced.absorbField(value % P);
    const challenge = raw.challenge();
    assert.equal(challenge, hex.challenge());
    assert.notEqual(challenge, reduced.challenge());
    assert.throws(() => raw.absorbField(value));
    assert.throws(() => hexToField(word(value)));
  }
  assert.equal(hexToField(fieldToHex(P - 1n)), P - 1n);
  const t = new SparkTranscript();
  assert.throws(() => t.absorbUint(Number.MAX_SAFE_INTEGER + 1));
  assert.throws(() => t.absorbHex('0x' + 'f'.repeat(63)));
  assert.throws(() => t.absorbUint(1n << 256n));
  assert.throws(() => t.challengeBelow(0));
});

test('Spark rejects invalid statement sizes and out-of-range input words', () => {
  assert.throws(() => sparkSpendTranscript(token, hash, publicInputs.slice(1)));
  assert.throws(() => sparkSpendTranscript('0x' + '00'.repeat(20), hash, publicInputs));
  const amount = 1n << 128n, address = 1n << 160n;
  const limits = [P, P, P, P, P, amount, address, amount, address, address, P, 1n << 24n];
  for (const [i, limit] of limits.entries()) {
    const inputs = publicInputs.slice();
    inputs[i] = word(limit);
    assert.throws(() => sparkSpendTranscript(token, hash, inputs));
    inputs[i] = word(limit - 1n);
    sparkSpendTranscript(token, hash, inputs);
  }
});
