import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeAbiParameters, keccak256, parseAbiParameters, zeroHash } from 'viem';
import { newSparkSecret, sparkKeys, verifySparkRecipient, discloseSparkNote, readSparkDisclosure, restoreSparkSecret, paymentFromRequest,
  viewingPublicKey, prepareSparkOutput, tryDecryptNote, verifySettlementReceipt } from '../dist/index.js';

const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '22'.repeat(20) };
test('settlement receipt requires a confirmed work commitment and the exact reader challenge', async () => {
  const keys = sparkKeys(config, newSparkSecret());
  const card = await keys.recipient(1n);
  const lockId = await verifySparkRecipient(config, card, card.signer);
  const statement = { lockId, delivery: newSparkSecret(), nullifier: newSparkSecret(), index: 3n };
  const challenge = { reader: config.token, nonce: newSparkSecret(), expiry: 101n };
  const confirmed = keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,bytes32'),
    [statement.delivery, lockId, statement.nullifier]));
  const signature = await keys.settlementReceipt(statement, challenge, 1n);
  const verify = (c, now = 2n, commitment = confirmed) =>
    verifySettlementReceipt(config, statement, c, now, commitment, signature);
  assert.equal(await verify(challenge), card.signer.toLowerCase());
  await assert.rejects(verify(challenge, 101n));
  await assert.rejects(verify(challenge, 2n, zeroHash));
  for (const changed of [{ reader: config.pool }, { nonce: newSparkSecret() }, { expiry: 102n }]) {
    await assert.rejects(verify({ ...challenge, ...changed }));
  }
});
test('recipient pre-opens an exact payment; altered terms, ciphertext or signer cannot authorize it', async () => {
  const keys = sparkKeys(config, newSparkSecret());
  const request = await keys.paymentRequest(9n, 19n);
  const { delivery } = await paymentFromRequest(config, request, request.signer, 19n);
  assert.equal(tryDecryptNote(delivery.ciphertext, keys.noteViewingKey).amount, 19n);
  await assert.rejects(paymentFromRequest(config, request, config.pool, 19n));
  await assert.rejects(paymentFromRequest(config, request, request.signer, 18n));
  for (const change of [{ amount: 18n }, { blinding: 7n }, { ciphertext: '0x' + '00'.repeat(221) },
    { authorization: request.signature }]) {
    await assert.rejects(paymentFromRequest(config, { ...request, ...change }, request.signer, change.amount ?? 19n));
  }
});
test('v4 recovery restores the receipt signer and rejects tampering, wrong passwords and deployment changes', async () => {
  const secret = newSparkSecret();
  const keys = sparkKeys(config, secret);
  const password = 'local test passphrase';
  await assert.rejects(keys.backup('short'));
  const backup = await keys.backup(password);
  assert.ok(!backup.includes(secret.slice(2)));
  const recovered = await restoreSparkSecret(config, backup, password);
  assert.deepEqual(await sparkKeys(config, recovered).recipient(5n), await keys.recipient(5n));
  await assert.rejects(restoreSparkSecret({ ...config, chainId: 42431 }, backup, password));
  await assert.rejects(restoreSparkSecret(config, backup, 'wrong test password'));
  const bad = JSON.parse(backup);
  bad.ciphertext = '0x' + '00'.repeat(48);
  await assert.rejects(restoreSparkSecret(config, JSON.stringify(bad), password));
});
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
