import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NOTE_KIND,
  createNoteTree,
  encryptNote,
  noteCommitment,
  noteNullifier,
  ownerKeyOf,
  poseidonHash,
  randomFieldElement,
  tryDecryptNote,
  viewingPublicKey,
} from '../dist/index.js';

test('commitments and nullifiers match the circuit definitions', async () => {
  const hash = await poseidonHash();
  const spendingKey = 12345n;
  const ownerKey = await ownerKeyOf(spendingKey);
  assert.equal(ownerKey, hash([spendingKey]));
  const note = { token: 1n, amount: 2n, ownerKey, blinding: 3n, kind: NOTE_KIND.cash };
  const commitment = await noteCommitment(note);
  assert.equal(commitment, hash([1n, 2n, ownerKey, 3n, 0n]));
  assert.equal(await noteNullifier(commitment, spendingKey, 5), hash([commitment, spendingKey, 5n]));
  await assert.rejects(() => noteCommitment({ ...note, amount: 2n ** 128n }), /128 bits/);
});

test('the tree mirror matches the circuits package fixture tree', async () => {
  const hash = await poseidonHash();
  const tree = await createNoteTree(24);
  const { createTree } = await import('../../shield-circuits/lib/tree.mjs');
  const reference = await createTree(24);
  for (let i = 1n; i <= 5n; i += 1n) {
    tree.insert(hash([i, i]));
    reference.insert(hash([i, i]));
  }
  assert.equal(tree.root(), reference.root());
  assert.deepEqual(tree.path(3), reference.path(3));
});

test('notes decrypt only with the recipient viewing key and resist tampering', async () => {
  const viewingKey = `0x${'0a'.repeat(32)}`;
  const otherKey = `0x${'0b'.repeat(32)}`;
  const note = { token: 7n, amount: 1_500_000n, ownerKey: 99n, blinding: randomFieldElement(), kind: NOTE_KIND.cash };
  const ciphertext = encryptNote(note, viewingPublicKey(viewingKey));
  assert.deepEqual(tryDecryptNote(ciphertext, viewingKey), note);
  assert.equal(tryDecryptNote(ciphertext, otherKey), null);
  const flipped = `${ciphertext.slice(0, -2)}${ciphertext.endsWith('00') ? '01' : '00'}`;
  assert.equal(tryDecryptNote(flipped, viewingKey), null);
  assert.notEqual(encryptNote(note, viewingPublicKey(viewingKey)), ciphertext);
});
