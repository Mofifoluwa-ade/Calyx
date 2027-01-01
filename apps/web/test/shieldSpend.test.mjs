import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeFunctionData, encodeAbiParameters, keccak256, parseAbi, parseAbiParameters, zeroHash } from 'viem';
import { openLocalShieldWallet, parseWorkRequest } from '../src/lib/shieldSpend.ts';
import { sparkKeys, restoreSparkSecret } from '@usecalyx/shield-sdk/sparkKeys';
import { tryDecryptNote } from '@usecalyx/shield-sdk/notes';
import { sparkLeaf, sparkScope } from '@usecalyx/shield-sdk/sparkSpend';
import { sparkTree } from '@usecalyx/shield-sdk/sparkWallet';
import { fieldToHex } from '@usecalyx/shield-sdk/sparkField';

test('worker checks the requested snapshot, payout count and threshold before proving', () => {
  const block = fieldToHex(7n);
  const request = { version: 1, payouts: 2, reader: '0x' + '11'.repeat(20), block,
    minimum: String(1n << 128n), nonce: fieldToHex(8n), expiry: 200 };
  const parse = changes => parseWorkRequest(JSON.stringify({ ...request, ...changes }), block, true);
  assert.equal(parse({}).minimum, 1n << 128n);
  for (const change of [{ version: 2 }, { payouts: 1 }, { block: undefined }, { block: zeroHash },
    { nonce: zeroHash }, { expiry: '200' }, { minimum: '0' }, { minimum: String(1n << 129n) }]) {
    assert.throws(() => parse(change));
  }
  assert.throws(() => parseWorkRequest(JSON.stringify({ ...request, payouts: 1 }), block, false));
});

test('wallet prepares recoverable encrypted deposits locally and refuses public chains and cancelled operations', async () => {
  const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '22'.repeat(20) };
  const keys = sparkKeys(config, '0x' + '33'.repeat(32));
  const root = sparkTree([]).root;
  const client = {
    getChainId: async () => 31337,
    getBlockNumber: async () => 1n,
    getBlock: async () => ({ hash: fieldToHex(1n) }),
    readContract: async ({ functionName }) => functionName === 'approvedPoolRoot' ? fieldToHex(root) :
      functionName === 'checkpoint' ? [0n, root, fieldToHex(root), 0n, 0n, sparkScope(config), zeroHash] : 0n,
    getLogs: async () => [],
  };
  const ctrl = new AbortController();
  const open = c => openLocalShieldWallet(client, c, 1n, keys, [], ctrl.signal);
  for (const chainId of [97, 42431, 46630, 91342, 99801]) await assert.rejects(open({ ...config, chainId }), /verifier/);
  const wallet = await open(config);
  const password = 'synthetic recovery test';
  const restored = sparkKeys(config, await restoreSparkSecret(config, await wallet.backup(password), password));
  assert.deepEqual(await wallet.signedRecipient(1n), await restored.recipient(1n));
  assert.equal(wallet.available, 0n);
  const { data, to } = wallet.deposit(23n);
  assert.equal(to, config.pool);
  const { args } = decodeFunctionData({ abi: parseAbi(['function depositWithDelivery(uint128,uint256,bytes)']), data });
  const note = tryDecryptNote(args[2], keys.noteViewingKey);
  assert.equal(note.amount, 23n);
  assert.equal(note.ownerKey, wallet.recipient.ownerKey);
  assert.equal(note.token, BigInt(config.token));
  await assert.rejects(wallet.prepare(0, { type: 'redeem' }), /eligible/);
  const leaf = sparkLeaf(sparkScope(config), args[0], args[1]);
  const history = keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,uint256,uint256,bytes32'),
    [zeroHash, 1n, 0n, leaf, keccak256(args[2])]));
  const recovery = await openLocalShieldWallet({
    ...client,
    readContract: async ({ functionName }) => {
      if (functionName === 'matureRoot') return root;
      assert.equal(functionName, 'exitCheckpoint');
      return [1n, sparkTree([leaf]).root, zeroHash, 0n, 0n, sparkScope(config), history];
    },
    getLogs: async () => [{ address: config.pool, blockNumber: 1n, eventName: 'Delivery',
      args: { index: 0n, leaf, ciphertext: args[2] } }],
  }, config, 1n, restored, 'exit-only', ctrl.signal);
  assert.equal(recovery.available, 0n);
  assert.equal(recovery.review, undefined);
  assert.equal(recovery.meetsFloor, false);
  assert.equal(recovery.available, 0n);
  await assert.rejects(recovery.checkReview(), /floor/);
  assert.deepEqual(recovery.exitCandidates, [{ index: 0, amount: 23n, locked: false, inserted: false }]);
  const insert = decodeFunctionData({ abi: parseAbi(['function mature(uint256,uint256[24])']),
    data: recovery.insertMature(0).data });
  assert.deepEqual(insert.args, [0n, sparkTree([leaf], 'mature').path(0)]);
  assert.throws(() => recovery.insertMature(1), /candidate/);
  await assert.rejects(recovery.prepare(0, { type: 'exit', recipient: config.token }), /eligible/);
  const approvedClient = {
    ...client,
    readContract: async ({ functionName }) => functionName === 'approvedPoolRoot' ? fieldToHex(sparkTree([leaf]).root) :
      functionName === 'checkpoint' ? [1n, sparkTree([leaf]).root, fieldToHex(sparkTree([leaf], 'asp').root),
      0n, 0n, sparkScope(config), history] : 1n,
    getLogs: async () => [{ address: config.pool, blockNumber: 1n, eventName: 'Delivery',
      args: { index: 0n, leaf, ciphertext: args[2] } }],
  };
  await assert.rejects(openLocalShieldWallet({ ...approvedClient,
    readContract: args => args.functionName === 'approvedCount' ? 2n : approvedClient.readContract(args) },
    config, 1n, keys, [true], ctrl.signal), /snapshot mismatch/);
  const floored = await openLocalShieldWallet(approvedClient, config, 1n, keys, [true], ctrl.signal);
  assert.equal(floored.approvedCount, 1);
  assert.equal(floored.available, 0n);
  assert.equal(floored.belowFloor, 23n);
  assert.equal(floored.meetsFloor, false);
  assert.deepEqual(floored.review, { size: 1, minimum: 2, until: 1n });
  await assert.rejects(floored.prepare(0, { type: 'withdraw', amount: 1n, recipient: config.token }), /floor/);
  const next = decodeFunctionData({ abi: parseAbi(['function depositWithDelivery(uint128,uint256,bytes)']),
    data: wallet.deposit(11n).data }).args;
  const leaves = [leaf, sparkLeaf(sparkScope(config), next[0], next[1])];
  const digest = keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,uint256,uint256,bytes32'),
    [history, 1n, 1n, leaves[1], keccak256(next[2])]));
  const reviewed = sparkTree(leaves).root;
  const approved = fieldToHex(sparkTree(leaves, 'asp').root);
  let timestamp = 100n;
  let active = approved;
  let until = 200n;
  let blockHash = fieldToHex(1n);
  const reviewedWallet = await openLocalShieldWallet({
    ...client,
    getBlock: async () => ({ timestamp, number: 1n, hash: blockHash }),
    readContract: async ({ functionName }) => ({
      checkpoint: [2n, reviewed, approved, 0n, 0n, sparkScope(config), digest],
      approvedPoolRoot: fieldToHex(reviewed), approvedCount: 2n, rootSize: 2n, validUntil: until, approvedRoot: active,
    })[functionName],
    getLogs: async () => [...await approvedClient.getLogs(), { address: config.pool, blockNumber: 1n,
      eventName: 'Delivery', args: { index: 1n, leaf: leaves[1], ciphertext: next[2] } }],
  }, config, 1n, restored, [true, true], ctrl.signal);
  const prepare = () => reviewedWallet.prepare(0, { type: 'withdraw', amount: 1n, recipient: config.token });
  assert.equal(reviewedWallet.meetsFloor, true);
  assert.equal(reviewedWallet.available, 34n);
  assert.equal(reviewedWallet.belowFloor, 0n);
  assert.equal(await reviewedWallet.checkReview(), 100n);
  until = 300n;
  await assert.rejects(reviewedWallet.checkReview(), /Review changed/);
  until = 200n;
  blockHash = fieldToHex(2n);
  await assert.rejects(prepare(), /Review changed/);
  blockHash = fieldToHex(1n);
  active = zeroHash;
  await assert.rejects(prepare(), /Review changed/);
  active = approved;
  timestamp = 200n;
  await assert.rejects(prepare(), /expired/);
  ctrl.abort();
  await assert.rejects(reviewedWallet.checkReview(), /abort/i);
  assert.throws(() => wallet.deposit(1n), /abort/i);
});
