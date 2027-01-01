import assert from 'node:assert/strict';
import { zeroHash, toHex } from 'viem';
import { migrationStep } from '@usecalyx/shield-sdk/sparkMigration';
import { scanSparkWallet } from '@usecalyx/shield-sdk/sparkWallet';
import { readSparkSnapshot } from '@usecalyx/shield-sdk/sparkIndex';
import { artifact } from './anvil.mjs';

export async function migrationScenario({ client, deploy, config, pool, token, from, outsider }, keys) {
  const fork = await client.request({ method: 'evm_snapshot' });
  const block = await client.getBlockNumber({ cacheTime: 0 });
  const legacy = await deploy(artifact('CalyxShieldedPool', 'CalyxShieldedPool'), [token.address, from, 60n]);
  const passes = await deploy(artifact('CalyxPasses', 'CalyxPasses'), [legacy.address]);
  const adapter = await deploy(artifact('CalyxLegacyMigration', 'CalyxLegacyMigration'), [passes.address, pool.address]);
  await token.send('mint', [from, 40n]);
  await token.send('approve', [legacy.address, 10n]);
  const word = n => toHex(n, { size: 32 });
  await legacy.send('deposit', [10n, word(1), word(20)]);
  await token.send('approve', [passes.address, 30n]);
  for (const n of [2, 3]) await passes.send('createPass', [0, 15n, word(n), word(20), zeroHash, 0n, zeroHash]);
  await passes.send('acceptPass', [1n, zeroHash], outsider);
  const step = (index, passId) => migrationStep(client, config, keys, { adapter: adapter.address,
    legacy: legacy.address, passes: passes.address, account: from, index, passId });
  const send = async ({ to, data }, sender = from) => {
    const hash = await client.request({ method: 'eth_sendTransaction', params: [{ from: sender, to, data, gas: '0xffffff' }] });
    return (await client.waitForTransactionReceipt({ hash })).status;
  };
  assert.equal((await step(0n)).step, 'wait');
  await assert.rejects(step(2n, 1n), /Accepted/);
  await legacy.send('setLabelApproved', [word(20), true]);
  await assert.rejects(step(0n), /blocks/);
  await legacy.send('setLabelApproved', [word(20), false]);
  await client.request({ method: 'evm_increaseTime', params: [61] });
  await client.request({ method: 'evm_mine' });
  for (const [index, pass] of [[0n, undefined], [1n, 0n]]) {
    for (const action of ['refund', 'approve', 'redeposit']) {
      const next = await step(index, pass);
      assert.equal(next.step, action);
      if (action === 'redeposit') assert.equal(await send(next, outsider), 'reverted');
      assert.equal(await send(next), 'success');
      if (action === 'redeposit') assert.equal(await send(next), 'reverted');
    }
    assert.equal((await step(index, pass)).step, 'complete');
  }
  assert.equal(await token.read('balanceOf', [legacy.address]), 15n);
  assert.equal(await token.read('balanceOf', [pool.address]), 25n);
  assert.equal(await token.read('balanceOf', [adapter.address]), 0n);
  const snapshot = await readSparkSnapshot(client, config, block, 1n, 'exit-only');
  assert.equal(scanSparkWallet(config, keys, snapshot).exitCandidates.reduce((n, c) => n + c.input.amount, 0n), 25n);
  assert.equal(await client.request({ method: 'evm_revert', params: [fork] }), true);
  console.log('V2 direct and Pass refunds, migration, replay protection and recovered v4 balance passed.');
}
