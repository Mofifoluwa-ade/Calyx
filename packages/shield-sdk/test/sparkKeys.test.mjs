import assert from 'node:assert/strict';
import test from 'node:test';
import { newSparkSecret, sparkKeys, verifySparkRecipient, discloseSparkNote, readSparkDisclosure,
  viewingPublicKey, prepareSparkOutput, tryDecryptNote } from '../dist/index.js';

const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '22'.repeat(20) };
test('v4 recovery, role separation and authenticated recipient scope', async () => {
  const secret = newSparkSecret();
  const keys = sparkKeys(config, secret);
  const card = await keys.recipient(7n);
  assert.deepEqual(await sparkKeys(config, secret).recipient(7n), card);
  assert.notEqual(card.signer, (await keys.recipient(8n)).signer);
  assert.notEqual(keys.spendingKey, BigInt(keys.noteViewingKey));
  const id = await verifySparkRecipient(config, card, card.signer);
  assert.equal(id >> 160n, 7n);
  await assert.rejects(verifySparkRecipient(config, card, config.token));
  for (const edit of [{ ownerKey: 1n }, { id: 8n }, { viewingKey: '0x02' + '33'.repeat(32) }]) {
    await assert.rejects(verifySparkRecipient(config, { ...card, ...edit }, card.signer));
  }
  for (const edit of [{ chainId: 42431 }, { pool: config.token }, { token: config.pool }]) {
    const other = sparkKeys({ ...config, ...edit }, secret);
    assert.notEqual(keys.spendingKey, other.spendingKey);
    assert.notEqual(keys.noteViewingKey, other.noteViewingKey);
    await assert.rejects(verifySparkRecipient({ ...config, ...edit }, card, card.signer));
    await assert.rejects(other.acknowledge(id, '0x', '0x'), /signer/);
  }
});

test('one-note disclosure authenticates the opening without disclosing wallet keys', async () => {
  const keys = sparkKeys(config, newSparkSecret());
  const reviewer = sparkKeys(config, newSparkSecret()).noteViewingKey;
  const { note, delivery } = prepareSparkOutput(config, await keys.recipient(1n), 17n);
  const record = discloseSparkNote(config, note, viewingPublicKey(reviewer));
  assert.equal(readSparkDisclosure(config, record, reviewer, delivery.leaf).amount, 17n);
  assert.equal(tryDecryptNote(delivery.ciphertext, reviewer), null);
  assert.throws(() => readSparkDisclosure(config, record, reviewer, 1n));
  assert.throws(() => readSparkDisclosure(config, record, keys.noteViewingKey, delivery.leaf));
});
