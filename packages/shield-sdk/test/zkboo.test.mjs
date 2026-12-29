import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ZKBOO_DEMO_CIRCUIT,
  ZKBOO_FIELD_MODULUS,
  ZKBOO_MIN_REPETITIONS,
  evaluateZkBooCircuit,
  proveZkBoo,
  verifyZkBooProof,
} from '../dist/index.js';

const masterSeed = '0x' + '42'.repeat(32);

test('ZKBoo demo circuit computes its public outputs', () => {
  const witness = [3n, 5n];
  assert.deepEqual(evaluateZkBooCircuit(ZKBOO_DEMO_CIRCUIT, witness), [15n, 8n, 53n]);
  assert.deepEqual(evaluateZkBooCircuit(ZKBOO_DEMO_CIRCUIT, [7n, 11n]), [77n, 18n, 557n]);
});

test('ZKBoo proves and verifies the demo relation with default soundness repetitions', () => {
  const started = performance.now();
  const proving = proveZkBoo(ZKBOO_DEMO_CIRCUIT, [3n, 5n], { masterSeed });
  const proveMs = performance.now() - started;
  assert.equal(proving.repetitions, ZKBOO_MIN_REPETITIONS);
  assert.deepEqual(proving.publicInputs, ['0x' + '0f'.padStart(64, '0'), '0x' + '08'.padStart(64, '0'), '0x' + '35'.padStart(64, '0')]);
  // 26 words per repetition, 32 bytes per word.
  assert.equal((proving.proof.length - 2) / 2, ZKBOO_MIN_REPETITIONS * 26 * 32);

  const verifyStarted = performance.now();
  assert.equal(verifyZkBooProof(ZKBOO_DEMO_CIRCUIT, proving.proof, proving.publicInputs), true);
  const verifyMs = performance.now() - verifyStarted;
  console.log(`zkboo spike proof=${(proving.proof.length - 2) / 2} bytes prove=${proveMs.toFixed(1)}ms verify=${verifyMs.toFixed(1)}ms`);
});

test('ZKBoo proof is deterministic for a fixed seed and different for another seed', () => {
  const a = proveZkBoo(ZKBOO_DEMO_CIRCUIT, [3n, 5n], { masterSeed, repetitions: 4 });
  const b = proveZkBoo(ZKBOO_DEMO_CIRCUIT, [3n, 5n], { masterSeed, repetitions: 4 });
  const c = proveZkBoo(ZKBOO_DEMO_CIRCUIT, [3n, 5n], { masterSeed: '0x' + '43'.repeat(32), repetitions: 4 });
  assert.equal(a.proof, b.proof);
  assert.notEqual(a.proof, c.proof);
  assert.equal(verifyZkBooProof(ZKBOO_DEMO_CIRCUIT, a.proof, a.publicInputs, { minRepetitions: 1 }), true);
});

test('ZKBoo rejects tampered proof words, public inputs and wrong circuit metadata', () => {
  const result = proveZkBoo(ZKBOO_DEMO_CIRCUIT, [3n, 5n], { masterSeed, repetitions: 4 });
  const verify = (proof, inputs, circuit = ZKBOO_DEMO_CIRCUIT, options = { minRepetitions: 1 }) =>
    verifyZkBooProof(circuit, proof, inputs, options);

  assert.equal(verify(result.proof, result.publicInputs), true);

  // Tamper one word of each kind in the first repetition:
  // output share, commitment, seed, opened wire.
  const totalWords = (result.proof.length - 2) / 64;
  for (const wordIndex of [0, 9, 10, 12, 14, 20]) {
    const start = 2 + wordIndex * 64;
    const original = result.proof.slice(start, start + 64);
    const flipped = (BigInt('0x' + original) ^ 1n).toString(16).padStart(64, '0');
    const tampered = result.proof.slice(0, start) + flipped + result.proof.slice(start + 64);
    assert.equal(verify(tampered, result.publicInputs), false, `tampered word ${wordIndex}/${totalWords}`);
  }

  for (let i = 0; i < result.publicInputs.length; i += 1) {
    const changed = [...result.publicInputs];
    changed[i] = '0x' + (BigInt(changed[i]) + 1n).toString(16).padStart(64, '0');
    assert.equal(verify(result.proof, changed), false, `tampered public input ${i}`);
  }

  assert.equal(verify(result.proof, result.publicInputs, { ...ZKBOO_DEMO_CIRCUIT, version: '2' }), false);
  assert.equal(verify(result.proof, result.publicInputs, { ...ZKBOO_DEMO_CIRCUIT, id: 'other' }), false);
  assert.equal(verify(result.proof, result.publicInputs.slice(0, 2)), false);
  assert.equal(verify(result.proof.slice(0, -2), result.publicInputs), false);
  assert.equal(verify(result.proof, [...result.publicInputs.slice(0, 2), '0x' + ZKBOO_FIELD_MODULUS.toString(16).padStart(64, '0')]), false);
  assert.equal(verify(result.proof, result.publicInputs, ZKBOO_DEMO_CIRCUIT, { minRepetitions: 5 }), false);
});
