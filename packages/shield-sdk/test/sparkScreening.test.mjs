import test from 'node:test';
import assert from 'node:assert/strict';
import { sparkScope } from '../dist/sparkSpend.js';
import { sparkTree } from '../dist/sparkWallet.js';
import { buildScreeningSnapshot } from '../dist/sparkScreening.js';

test('only explicit approvals enter the sparse tree at original indices', () => {
  const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '33'.repeat(20) };
  const snapshot = { blockNumber: 1n, hash: '0x' + 'ab'.repeat(32), leaves: [9n, 2n, 4n, 6n] };
  const approved = { index: 2, leaf: 4n, status: 'approved' };
  const build = patch => buildScreeningSnapshot(config, snapshot, {
    ...snapshot, scope: sparkScope(config), decisions: [approved, { index: 0, leaf: 9n, status: 'blocked' },
      { index: 3, leaf: 6n, status: 'pending' }], ...patch,
  });
  assert.deepEqual(build({}).approved, [false, false, true, false]);
  assert.equal(build({}).aspRoot, sparkTree([0n, 0n, 4n, 0n], 'asp').root);
  for (const patch of [{ scope: 1n }, { blockNumber: 2n }, { hash: '0x' + '12'.repeat(32) },
    { decisions: [approved, approved] }, { decisions: [{ ...approved, leaf: 6n }] }]) {
    assert.throws(() => build(patch), /screening/i);
  }
});
