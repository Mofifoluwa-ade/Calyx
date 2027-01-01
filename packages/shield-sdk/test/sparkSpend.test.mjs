import assert from 'node:assert/strict';
import test from 'node:test';
import { fieldToHex } from '../dist/sparkField.js';
import {
  checkSparkWitness, sparkLeaf, sparkNote, sparkNullifier, sparkOwner, sparkParent, sparkRoot, sparkScope,
} from '../dist/sparkSpend.js';

const config = { chainId: 91342, pool: '0x' + '11'.repeat(20), token: '0x' + '33'.repeat(20) };
const scope = sparkScope(config);
const empty = [0n];
for (let i = 0; i < 23; ++i) empty.push(sparkParent(i, empty[i], empty[i]));
const input = { amount: 100n, ownerKey: sparkOwner(scope, 7n), blinding: 11n, kind: 0n };
const payment = { amount: 60n, ownerKey: sparkOwner(scope, 13n), blinding: 17n, kind: 0n };
const change = { ...input, amount: 40n, blinding: 19n };
const witness = { input, spendingKey: 7n, index: 0, siblings: empty, aspSiblings: empty, outputs: [payment, change] };
// Independent circomlibjs Poseidon(8) vector: index 0, all other leaves empty.
const transfer = [
  '0x012895475ab5087981eb167eaf84c7910ac71f725f4ed5792e2de448a109f6b8',
  '0x1368c35402a7b766a473989162eac8c36cfa2ffe4623bfcce1d9c4e0621cbaa9',
  '0x1c9ba8a2cef5fd9bdfc2143ad4037a870967a50aa224c3004c4cd76ad82e1259',
  '0x08e6ee5be7cf41288337072db8aad37f535961f07cca5e1760f533121bbd1279',
  '0x1b031d4284c0748bbebc4e1631dc365a6713586ecd48be04fa326668051685ed',
  ...Array(7).fill(fieldToHex(0n)),
];

test('v4 reference: fund 100, pay 60, retain 40, recipient withdraws 59 with fee 1', () => {
  checkSparkWitness(config, transfer, witness);
  // Original deposit at 0, recipient at 1, change at 2. Only the recipient
  // leaf is included in this second ASP snapshot.
  const siblings = empty.slice();
  siblings[0] = sparkNote(scope, input).leaf;
  siblings[1] = sparkParent(0, BigInt(transfer[4]), 0n);
  const leaf = BigInt(transfer[3]);
  const words = [
    sparkRoot('pool', leaf, 1, siblings), sparkNullifier(scope, leaf, 1, 13n), sparkRoot('asp', leaf, 1, empty),
    0n, 0n, 59n, 123n, 1n, 456n, 0n, 0n, 0n,
  ].map(fieldToHex);
  const recipient = { input: payment, spendingKey: 13n, index: 1, siblings, aspSiblings: empty, outputs: [null, null] };
  checkSparkWitness(config, words, recipient);
  assert.throws(() => checkSparkWitness(config, words, { ...recipient, spendingKey: 7n }), /owner/);
  assert.throws(() => checkSparkWitness(config, words.with(5, fieldToHex(60n)), recipient), /conserve/);
  assert.throws(() => checkSparkWitness(config, words.with(8, fieldToHex(0n)), recipient), /routing/);
});

test('v4 reference rejects wrong scope, paths, hidden index, missing outputs and inflation', () => {
  for (const slot of [0, 1]) {
    const output = { ...witness.outputs[slot], kind: 3n };
    const words = transfer.with(3 + slot, fieldToHex(sparkNote(scope, output).leaf));
    assert.throws(() => checkSparkWitness(config, words,
      { ...witness, outputs: witness.outputs.with(slot, output) }), /output kind/);
  }
  for (const changed of [{ chainId: 42431 }, { token: config.pool }, { pool: config.token }]) {
    assert.throws(() => checkSparkWitness({ ...config, ...changed }, transfer, witness), /owner/);
  }
  const check = (delta, words = transfer) => checkSparkWitness(config, words, { ...witness, ...delta });
  assert.throws(() => check({ index: 1 }), /nullifier/);
  assert.throws(() => check({ index: 2 ** 24 }), /index/);
  assert.throws(() => check({}, transfer.with(11, fieldToHex(1n))), /index/);
  assert.throws(() => check({ aspSiblings: empty.with(13, 1n) }), /ASP/);
  assert.throws(() => check({ siblings: empty.with(18, 1n) }), /pool membership/);
  assert.throws(() => check({ siblings: empty.slice(1) }), /siblings/);
  assert.throws(() => check({ outputs: [payment, null] }), /Missing output/);
  assert.throws(() => check({ outputs: [payment, payment] }, transfer.with(4, transfer[3])), /slots/);
  const extra = { ...change, amount: 41n };
  const altered = transfer.with(4, fieldToHex(sparkNote(scope, extra).leaf));
  assert.throws(() => check({ outputs: [payment, extra] }, altered), /conserve/);
  assert.throws(() => check({ aspSiblings: undefined }, transfer.with(2, fieldToHex(0n))), /mature/);
});

test('v4 reference binds locked deposits to the actual lock and keeps one nullifier on mature exit', () => {
  const locked = { ...input, lock: '0x' + '44'.repeat(20), lockId: 8n };
  const { leaf, commitment, lock, lockId } = sparkNote(scope, locked);
  assert.notEqual(sparkLeaf(scope, 100n, commitment), leaf);
  assert.notEqual(sparkLeaf(scope, 99n, commitment, lock, lockId), leaf);
  assert.throws(() => sparkLeaf(scope, 100n, commitment, lock, 0n), /lock/);
  assert.throws(() => sparkLeaf(scope, 1n << 128n, commitment), /amount/);
  const index = 127;
  const words = [
    sparkRoot('pool', leaf, index, empty), sparkNullifier(scope, leaf, index, 7n),
    sparkRoot('asp', leaf, index, empty), 0n, 0n, 100n, 123n, 0n, 0n, lock, lockId, BigInt(index),
  ].map(fieldToHex);
  const claim = { ...witness, input: locked, index, outputs: [null, null] };
  checkSparkWitness(config, words, claim);
  for (const i of [9, 10, 11]) {
    assert.throws(() => checkSparkWitness(config, words.with(i, fieldToHex(0n)), claim), /lock/);
  }
  const exit = words.with(2, fieldToHex(0n));
  const mature = { ...claim, aspSiblings: undefined };
  assert.throws(() => checkSparkWitness(config, exit, mature), /membership/);
  exit[0] = fieldToHex(sparkRoot('mature', leaf, index, empty));
  checkSparkWitness(config, exit, mature);
  assert.throws(() => checkSparkWitness(config, exit, { ...mature, index: 0 }), /index/);
});

test('a shielded payment can fund exactly one registered Gift or Work Payment in slot zero', () => {
  for (const kind of [0n, 1n, 2n]) {
    const terms = { lock: '0x' + '44'.repeat(20), lockId: 7n, amount: payment.amount, kind };
    const locked = { ...payment, ...terms };
    const words = transfer.with(3, fieldToHex(sparkNote(scope, locked).leaf));
    const proofInput = { ...witness, outputs: [locked, change] };
    checkSparkWitness(config, words, proofInput, terms);
    if (kind !== 1n) continue;
    assert.throws(() => checkSparkWitness(config, words, proofInput), /unlocked/);
    for (const field of [{ lockId: 8n }, { amount: 61n }, { kind: 0n }, { lock: config.pool }]) {
      assert.throws(() => checkSparkWitness(config, words, proofInput, { ...terms, ...field }), /terms/);
    }
    const second = { ...change, lock: terms.lock, lockId: 8n };
    assert.throws(() => checkSparkWitness(config, words.with(4, fieldToHex(sparkNote(scope, second).leaf)),
      { ...proofInput, outputs: [locked, second] }, terms), /unlocked/);
    assert.throws(() => checkSparkWitness(config, words.with(5, fieldToHex(1n)), proofInput, terms), /funding/);
  }
});
