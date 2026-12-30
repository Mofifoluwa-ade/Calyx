import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveShieldKeys } from '../dist/keys.js';
import { prepareSparkOutput, scanSparkWallet, sparkRecipient, sparkTree } from '../dist/sparkWallet.js';
import { sparkRoot } from '../dist/sparkSpend.js';

const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '33'.repeat(20) };
const alice = deriveShieldKeys('0x' + '45'.repeat(65));
const bob = deriveShieldKeys('0x' + '76'.repeat(65));

test('locked funds need the matching registry entry and never inflate available balance', () => {
  const terms = { lock: '0x' + '44'.repeat(20), lockId: 12n, amount: 7n, kind: 1n };
  const { delivery } = prepareSparkOutput(config, sparkRecipient(config, bob), 7n, terms);
  const snapshot = {
    deliveries: [delivery], root: sparkTree([delivery.leaf]).root, aspRoot: sparkTree([delivery.leaf], 'asp').root,
    approved: [true], spent: new Set(),
  };
  const scan = patch => scanSparkWallet(config, bob, {
    ...snapshot, locks: new Map([[0, { ...terms, consumed: false, ...patch }]]),
  });
  const wallet = scan({});
  assert.equal(wallet.locked, 7n);
  assert.equal(wallet.lockedNotes[0].input.lockId, 12n);
  assert.equal(wallet.available, 0n);
  assert.equal(wallet.notes.length, 0);
  assert.equal(scan({ consumed: true }).locked, 0n);
  assert.equal(scan({ lockId: 13n }).locked, 0n);
  assert.equal(scanSparkWallet(config, bob, snapshot).available, 0n);
});

test('v4 scans only authenticated owned notes, separates pending and ineligible, rebuilds after rollback', () => {
  const output = (recipient, amount) => prepareSparkOutput(config, sparkRecipient(config, recipient), amount).delivery;
  const deliveries = [output(bob, 5n), output(alice, 8n), output(alice, 12n)];
  const leaves = deliveries.map(note => note.leaf);
  const pool = sparkTree(leaves);
  const asp = sparkTree([leaves[0], leaves[1], 0n], 'asp');
  const snapshot = { deliveries, root: pool.root, aspRoot: asp.root, approved: [true, true, false], spent: new Set() };
  const scan = patch => scanSparkWallet(config, alice, { ...snapshot, ...patch });
  const first = scan({});
  assert.equal(first.available, 8n);
  assert.equal(first.awaitingApproval, 12n);
  assert.equal(first.notes.length, 1);
  const [note] = first.notes;
  assert.equal(note.index, 1);
  assert.equal(sparkRoot('pool', leaves[1], 1, note.siblings), pool.root);
  assert.equal(sparkRoot('asp', leaves[1], 1, note.aspSiblings), asp.root);
  const pending = new Set([BigInt(note.nullifier)]);
  assert.equal(scan({ pending }).pending, 8n);
  assert.equal(scan({ pending }).available, 0n);
  assert.equal(scan({ pending, spent: pending }).pending, 0n);
  assert.equal(scan({ spent: pending }).available, 0n);
  assert.equal(scan({}).available, 8n);
  assert.equal(scanSparkWallet(config, bob, snapshot).available, 5n);
  assert.throws(() => scan({ root: 3n }), /snapshot/);
  assert.throws(() => scan({ approved: [true, true, true] }), /snapshot/);
  const replaced = deliveries.with(1, { ...deliveries[1], ciphertext: deliveries[2].ciphertext });
  assert.equal(scan({ deliveries: replaced }).available, 0n);
  const other = { ...config, chainId: 42431 };
  assert.throws(() => prepareSparkOutput(other, sparkRecipient(config, bob), 1n), /another pool/);
  assert.equal(scanSparkWallet(other, alice, snapshot).available, 0n);
});
