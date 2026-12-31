import assert from 'node:assert/strict';
import test from 'node:test';
import { encodeAbiParameters, keccak256, parseAbiParameters, zeroHash } from 'viem';
import { fieldToHex } from '../dist/sparkField.js';
import { readSparkSnapshot } from '../dist/sparkIndex.js';
import { sparkTree } from '../dist/sparkWallet.js';
import { sparkScope } from '../dist/sparkSpend.js';

const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '33'.repeat(20) };
const root = sparkTree([7n]).root;
const asp = fieldToHex(sparkTree([7n], 'asp').root);
const log = (eventName, args) => ({ address: config.pool, blockNumber: 5n, removed: false, eventName, args });
const delivery = log('Delivery', { index: 0n, leaf: 7n, ciphertext: '0x' });
const spent = log('Spent', { nullifier: fieldToHex(83n) });
const append = (types, values) => keccak256(encodeAbiParameters(parseAbiParameters(types), values));
const addDelivery = (head, index, leaf) => append('bytes32,uint256,uint256,uint256,bytes32',
  [head, 1n, index, leaf, keccak256('0x')]);
const head = append('bytes32,uint256,uint256', [addDelivery(zeroHash, 0n, 7n), 2n, 83n]);
const client = {
  getChainId: async () => 31337,
  getBlockNumber: async () => 1008n,
  getBlock: async ({ blockNumber }) => {
    assert.equal(blockNumber, 1006n);
    return { hash: fieldToHex(8n) };
  },
  readContract: async () => [1n, root, asp, 1n, 0n, sparkScope(config), addDelivery(head, 1n, 9n)],
  getLogs: async ({ fromBlock, toBlock, address, args }) => {
    assert.equal(address, config.pool);
    assert.equal(args, undefined);
    if (fromBlock === 5n && toBlock === 1004n) return [delivery, spent];
    assert.deepEqual([fromBlock, toBlock], [1005n, 1006n]);
    return [log('Delivery', { index: 1n, leaf: 9n, ciphertext: '0x' })].map(e => ({ ...e, blockNumber: 1006n }));
  },
};
const read = overrides => readSparkSnapshot({ ...client, ...overrides }, config, 5n, 3n, [true]);

test('exit recovery authenticates other mature leaves and reconstructs the empty insertion path', async () => {
  const mature = sparkTree([7n, 0n], 'mature');
  const events = [delivery, spent, log('Delivery', { index: 1n, leaf: 9n, ciphertext: '0x' }),
    log('Matured', { index: 0n, root: mature.root })];
  const replay = logs => readSparkSnapshot({ ...client,
    readContract: async ({ functionName }) => functionName === 'matureRoot' ? mature.root :
      [2n, sparkTree([7n, 9n]).root, zeroHash, 1n, 0n, sparkScope(config), addDelivery(head, 1n, 9n)],
    getLogs: async ({ fromBlock }) => fromBlock === 5n ? logs : [],
  }, config, 5n, 3n, 'exit-only');
  const snapshot = await replay(events);
  assert.deepEqual(snapshot.approved, [false, false]);
  assert.deepEqual(snapshot.maturity.path(1, true), sparkTree([7n, 9n], 'mature').path(1));
  assert.throws(() => snapshot.maturity.path(0, true));
  await assert.rejects(replay(events.slice(0, -1)), /Maturity root/);
  await assert.rejects(replay([...events, events.at(-1)]), /maturity event/);
});

test('pool-wide replay pins one block across pages and separates unmerged deliveries', async () => {
  const result = await read();
  assert.deepEqual(result.spent, new Set([83n]));
  assert.deepEqual(result.deliveries.map(d => d.leaf), [7n]);
  assert.deepEqual(result.pendingDeliveries.map(d => d.leaf), [9n]);
});

test('discard a torn snapshot, wrong chain, missing events and incorrect eligibility', async () => {
  let block = 0n;
  await assert.rejects(read({ getBlock: async () => ({ hash: fieldToHex(++block) }) }), /reorganized/);
  await assert.rejects(read({ getChainId: async () => 97 }), /configuration/);
  await assert.rejects(read({ getLogs: async () => [] }), /Incomplete/);
  await assert.rejects(read({ getLogs: async () => [spent, spent] }), /Duplicate/);
  await assert.rejects(read({ getLogs: async () => [{ ...delivery, removed: true }] }), /Unexpected/);
  for (const change of [{ ciphertext: '0x01' }, { nullifier: fieldToHex(85n) }]) {
    await assert.rejects(read({ getLogs: async options => (await client.getLogs(options)).map(e =>
      ({ ...e, args: { ...e.args, ...change } })) }), /digest mismatch/);
  }
  await assert.rejects(readSparkSnapshot(client, config, 5n, 3n, [false]), /Root mismatch/);
});
