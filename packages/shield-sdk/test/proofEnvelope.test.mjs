import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PROOF_ENVELOPE_VERSION,
  assertProofEnvelopeBinding,
  createProofEnvelope,
  parseProofEnvelope,
  proofContextHash,
  serializeProofEnvelope,
} from '../dist/index.js';

const pool = '0x1111111111111111111111111111111111111111';
const reader = '0x2222222222222222222222222222222222222222';
const publicInputs = ['0x' + '01'.padStart(64, '0'), '0x' + '02'.padStart(64, '0'), '0x' + '03'.padStart(64, '0')];

function fixture(overrides = {}) {
  return createProofEnvelope({
    proofSystem: { id: 'transparent-hash', version: '1' },
    circuit: { id: 'spend', version: '1' },
    chainId: 91342,
    pool,
    context: { reader, expiry: 1_900_000_000, purpose: 'audit:settled-work' },
    noteVersion: 2,
    publicInputs,
    proof: '0x1234',
    ...overrides,
  });
}

test('proof context hash matches the fixed cross-language vector', () => {
  const envelope = fixture();
  // This value is also asserted by contracts/test/ProofEnvelope.t.sol.
  assert.equal(envelope.envelopeVersion, PROOF_ENVELOPE_VERSION);
  assert.equal(
    proofContextHash({
      reader,
      expiry: 1_900_000_000,
      chainId: 91342,
      pool,
      purpose: 'audit:settled-work',
      circuit: { id: 'spend', version: '1' },
      publicInputs,
    }),
    envelope.contextHash,
  );
});

test('envelope serialization round-trips and detects tampering', () => {
  const envelope = fixture();
  const encoded = serializeProofEnvelope(envelope);
  assert.deepEqual(parseProofEnvelope(encoded), envelope);

  const changed = JSON.parse(encoded);
  changed.contextHash = '0x' + 'ff'.repeat(32);
  assert.throws(() => parseProofEnvelope(changed), /context hash/);

  const wrongVersion = { ...JSON.parse(encoded), envelopeVersion: 2 };
  assert.throws(() => parseProofEnvelope(wrongVersion), /Unsupported proof envelope version/);
});

test('context binding rejects different chain, pool, reader, purpose, circuit and expiry', () => {
  const envelope = fixture();
  const expected = {
    chainId: 91342,
    pool,
    circuit: { id: 'spend', version: '1' },
    reader,
    purpose: 'audit:settled-work',
  };
  assert.doesNotThrow(() => assertProofEnvelopeBinding(envelope, expected, 1_800_000_000));
  assert.throws(() => assertProofEnvelopeBinding(envelope, { ...expected, chainId: 46630 }), /different chain/);
  assert.throws(() => assertProofEnvelopeBinding(envelope, { ...expected, pool: '0x3333333333333333333333333333333333333333' }), /different pool/);
  assert.throws(() => assertProofEnvelopeBinding(envelope, { ...expected, reader: '0x3333333333333333333333333333333333333333' }), /different reader/);
  assert.throws(() => assertProofEnvelopeBinding(envelope, { ...expected, purpose: 'other' }), /different purpose/);
  assert.throws(() => assertProofEnvelopeBinding(envelope, { ...expected, circuit: { id: 'spend', version: '2' } }), /circuit version/);
  assert.throws(() => assertProofEnvelopeBinding(envelope, expected, 1_950_000_000), /expired/);

  const tampered = { ...envelope, publicInputs: [publicInputs[0], publicInputs[1], '0x' + '09'.padStart(64, '0')] };
  assert.throws(() => assertProofEnvelopeBinding(tampered, expected, 1_800_000_000), /tampered/);
});

test('malformed envelopes are rejected', () => {
  assert.throws(() => createProofEnvelope({
    proofSystem: { id: 'transparent-hash', version: '1' },
    circuit: { id: 'spend', version: '1' },
    chainId: 91342,
    pool,
    context: { reader, expiry: 1_900_000_000, purpose: 'audit' },
    noteVersion: 1,
    publicInputs: ['0x1234'],
    proof: '0x1234',
  }), /32-byte/);
  assert.throws(() => createProofEnvelope({
    proofSystem: { id: 'transparent-hash', version: '1' },
    circuit: { id: 'spend', version: '1' },
    chainId: 91342,
    pool,
    context: { reader, expiry: 1_900_000_000, purpose: 'audit' },
    noteVersion: 1,
    publicInputs,
    proof: '0x',
  }), /proof/);
});
