import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeFunctionData, keccak256, zeroAddress } from 'viem';
import { conditionalAction, conditionalAbi, conditionalDeadlineHash, conditionalPurpose,
  localController } from '../src/lib/conditionalEscrow.ts';
import { sparkKeys } from '@usecalyx/shield-sdk/sparkKeys';
import { prepareSparkOutput, sparkRecipient } from '@usecalyx/shield-sdk/sparkWallet';

test('hidden deadline commits bind the deadline and salt without publishing either', () => {
  const salt = `0x${'ab'.repeat(32)}`;
  const commitment = conditionalDeadlineHash(1000n, salt);
  assert.match(commitment, /^0x[0-9a-f]{64}$/);
  assert.notEqual(conditionalDeadlineHash(1001n, salt), commitment);
  assert.notEqual(conditionalDeadlineHash(1000n, `0x${'ac'.repeat(32)}`), commitment);
  assert.throws(() => conditionalDeadlineHash(0n, salt), /Invalid hidden deadline/);
  assert.throws(() => conditionalDeadlineHash(1n << 64n, salt), /Invalid hidden deadline/);
  assert.throws(() => conditionalDeadlineHash(1000n, zeroAddress), /Invalid hidden deadline/);
  assert.throws(() => conditionalDeadlineHash(1000n, `0x${'00'.repeat(32)}`), /Invalid hidden deadline/);
});

test('conditional funding binds the two outcomes, public terms, hidden deadline and all encrypted deliveries', () => {
  const requester = `0x${'11'.repeat(20)}`;
  const worker = `0x${'22'.repeat(20)}`;
  const messages = ['0x01', '0x02', '0x03'];
  const deadlineHash = conditionalDeadlineHash(1000n, `0x${'ab'.repeat(32)}`);
  const terms = [requester, worker, deadlineHash, 17n, 23n, messages];
  const purpose = conditionalPurpose(...terms);
  assert.match(purpose, /^escrow:choice:v2:0x[0-9a-f]{64}$/);
  const third = `0x${'33'.repeat(20)}`;
  const changedHash = conditionalDeadlineHash(1001n, `0x${'ab'.repeat(32)}`);
  for (const [i, value] of [third, third, changedHash, 18n, 24n].entries()) {
    assert.notEqual(conditionalPurpose(...terms.with(i, value)), purpose);
  }
  for (let i = 0; i < 3; i++) {
    assert.notEqual(conditionalPurpose(...terms.with(5, messages.with(i, '0x04'))), purpose);
  }
  assert.throws(() => conditionalPurpose(...terms.with(1, requester)), /Invalid/);
  assert.throws(() => conditionalPurpose(...terms.with(1, zeroAddress)), /Invalid/);
  assert.throws(() => conditionalPurpose(...terms.with(2, zeroAddress)), /Invalid/);
  assert.throws(() => conditionalPurpose(...terms.with(4, 17n)), /Invalid/);
});

test('local escrow binding rejects wrong chains, controllers and zero addresses', async () => {
  const config = { chainId: 31337, pool: `0x${'11'.repeat(20)}`, token: `0x${'22'.repeat(20)}` };
  const controller = `0x${'33'.repeat(20)}`;
  const client = (chainId, reported) => ({
    getChainId: async () => chainId,
    readContract: async ({ functionName }) => {
      assert.equal(functionName, 'controller');
      return reported;
    },
  });
  assert.equal(await localController(client(31337, controller), config, controller), undefined);
  await assert.rejects(localController(client(31337, controller), { ...config, chainId: 1 }), /Wrong local/);
  await assert.rejects(localController(client(97, controller), config, controller), /Wrong local/);
  await assert.rejects(localController(client(31337, `0x${'44'.repeat(20)}`), config, controller), /Wrong local/);
  await assert.rejects(localController(client(31337, controller), config, zeroAddress), /Wrong local/);
});

test('conditional actions verify confirmed events, hidden deadlines, outcomes and private note ownership', async () => {
  const config = { chainId: 31337, pool: `0x${'11'.repeat(20)}`, token: `0x${'22'.repeat(20)}` };
  const controller = `0x${'33'.repeat(20)}`;
  const requester = `0x${'44'.repeat(20)}`;
  const worker = `0x${'55'.repeat(20)}`;
  const id = `0x${'66'.repeat(32)}`;
  const requesterKeys = sparkKeys(config, `0x${'77'.repeat(32)}`);
  const workerKeys = sparkKeys(config, `0x${'88'.repeat(32)}`);
  const outsiderKeys = sparkKeys(config, `0x${'99'.repeat(32)}`);
  const amount = 37n;
  const deadline = 1000n;
  const salt = `0x${'ab'.repeat(32)}`;
  const deadlineHash = conditionalDeadlineHash(deadline, salt);
  const payout = prepareSparkOutput(config, sparkRecipient(config, workerKeys), amount);
  const refund = prepareSparkOutput(config, sparkRecipient(config, requesterKeys), amount);
  const event = () => ({ address: controller, blockNumber: 50n, eventName: 'Funded',
    args: { id, payout: payout.delivery.ciphertext, refund: refund.delivery.ciphertext } });
  const terms = { requester, worker, amount, deadline, salt };
  const state = {
    controller,
    accepted: false,
    timestamp: 100n,
    hash: `0x${'aa'.repeat(32)}`,
    confirmedHash: undefined,
    jobs: () => [requester, worker, state.accepted, deadlineHash,
      BigInt(payout.delivery.leaf), BigInt(refund.delivery.leaf),
      keccak256(payout.delivery.ciphertext), keccak256(refund.delivery.ciphertext)],
    events: [event()],
  };
  const client = {
    getChainId: async () => 31337,
    getBlock: async (args) => args?.blockNumber === undefined
      ? { number: 50n, timestamp: state.timestamp, hash: state.hash }
      : { hash: state.confirmedHash ?? state.hash },
    readContract: async ({ address, functionName, args }) => {
      if (functionName === 'controller') {
        assert.equal(address, config.pool);
        return state.controller;
      }
      assert.equal(functionName, 'jobs');
      assert.equal(address, controller);
      assert.deepEqual(args, [id]);
      return state.jobs();
    },
    getContractEvents: async ({ address, eventName, args }) => {
      assert.equal(address, controller);
      assert.equal(eventName, 'Funded');
      assert.deepEqual(args, { id });
      return state.events;
    },
  };
  const execute = (keys, action, expected = terms) =>
    conditionalAction(client, config, controller, 0n, keys, id, action, expected);

  assert.equal((await execute(workerKeys, 'accept')).data, encodeFunctionData({ abi: conditionalAbi,
    functionName: 'accept', args: [id, payout.delivery.leaf, keccak256(payout.delivery.ciphertext)] }));
  await assert.rejects(execute(requesterKeys, 'accept'), /Unrecoverable/);
  await assert.rejects(execute(workerKeys, 'accept', { ...terms, amount: amount + 1n }), /Unrecoverable/);
  await assert.rejects(execute(workerKeys, 'accept', { ...terms, requester: worker }), /Wrong job/);
  await assert.rejects(execute(workerKeys, 'accept', { ...terms, worker: requester }), /Wrong job/);
  await assert.rejects(execute(workerKeys, 'accept', { ...terms, deadline: deadline + 1n }), /Wrong job/);
  await assert.rejects(execute(workerKeys, 'accept', { ...terms, salt: `0x${'ac'.repeat(32)}` }), /Wrong job/);
  await assert.rejects(execute(requesterKeys, 'release'), /Wrong job/);
  await assert.rejects(execute(requesterKeys, 'refund'), /Wrong job/);

  state.accepted = true;
  assert.equal((await execute(requesterKeys, 'release')).data, encodeFunctionData({ abi: conditionalAbi,
    functionName: 'finish', args: [id, true, payout.delivery.ciphertext, deadline, salt] }));
  await assert.rejects(execute(requesterKeys, 'accept'), /Wrong job/);
  await assert.rejects(execute(requesterKeys, 'release', { ...terms, amount: amount + 1n }), /Unrecoverable/);

  state.timestamp = deadline;
  await assert.rejects(execute(requesterKeys, 'release'), /Wrong job/);
  assert.equal((await execute(requesterKeys, 'refund')).data, encodeFunctionData({ abi: conditionalAbi,
    functionName: 'finish', args: [id, false, refund.delivery.ciphertext, deadline, salt] }));
  await assert.rejects(execute(outsiderKeys, 'refund'), /Unrecoverable/);

  state.timestamp = 100n;
  state.accepted = false;
  state.events = [];
  await assert.rejects(execute(workerKeys, 'accept'), /Unconfirmed/);
  state.events = [event(), event()];
  await assert.rejects(execute(workerKeys, 'accept'), /Unconfirmed/);
  state.events = [{ ...event(), removed: true }];
  await assert.rejects(execute(workerKeys, 'accept'), /Unconfirmed/);
  state.events = [event()];
  state.confirmedHash = `0x${'bb'.repeat(32)}`;
  await assert.rejects(execute(workerKeys, 'accept'), /Unconfirmed/);
  state.confirmedHash = undefined;
  state.events = [{ ...event(), args: { id, payout: refund.delivery.ciphertext,
    refund: refund.delivery.ciphertext } }];
  await assert.rejects(execute(workerKeys, 'accept'), /Wrong delivery/);

  state.events = [event()];
  state.controller = `0x${'dd'.repeat(20)}`;
  await assert.rejects(execute(workerKeys, 'accept'), /Wrong local/);
});
