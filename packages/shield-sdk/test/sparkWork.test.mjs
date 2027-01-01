import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyMessage, zeroHash } from 'viem';
import { newSparkSecret, sparkKeys, sparkNullifier, milestoneSession, milestoneSubmission,
  sealWorkFile, openWorkFile, workStatement, pairStatement, migrationStep } from '../dist/index.js';

const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '22'.repeat(20) };
const other = { ...config, pool: config.token };
const keys = sparkKeys(config, newSparkSecret());

test('combined proof requires distinct settlements, the same owner and a sufficient sum', () => {
  const challenge = { reader: config.token, nonce: newSparkSecret(), expiry: 200n };
  const snapshot = { hash: newSparkSecret(), settlements: [5n, 7n, 9n].map((amount, index) => ({
    amount, index, leaf: 5n, nullifier: sparkNullifier(keys.scope, 5n, index, keys.spendingKey),
  })) };
  const statement = minimum => pairStatement(config, snapshot, minimum, challenge, 100n);
  assert.equal(statement(12n).candidates, 3);
  assert.equal(statement(14n).candidates, 2);
  assert.equal(statement(16n).candidates, 1);
  assert.equal(statement(17n).candidates, 0);
  assert.deepEqual(statement(12n).witness(keys, [1, 0]).index, [0, 1]);
  assert.throws(() => statement(12n).witness(keys, [1, 1]));
  assert.throws(() => statement(13n).witness(keys, [0, 1]));
  assert.throws(() => statement(12n).witness(keys, [0]));
  snapshot.settlements[1].nullifier = sparkNullifier(keys.scope, 5n, 1, keys.spendingKey + 1n);
  assert.throws(() => statement(12n).witness(keys, [0, 1]));
  snapshot.settlements[1].index = 0;
  assert.throws(() => statement(12n), /Duplicate/);
});

test('Work Proof witness requires the settlement owner, minimum and fresh challenge', () => {
  const challenge = { reader: config.token, nonce: newSparkSecret(), expiry: 200n };
  const snapshot = { hash: newSparkSecret(), settlements: [5n, 7n].map((amount, i) => ({
    amount, index: i + 4, leaf: 2n, nullifier: sparkNullifier(keys.scope, 2n, i + 4, keys.spendingKey),
  })) };
  const s = workStatement(config, snapshot, 7n, challenge, 100n);
  assert.equal(s.candidates, 1);
  assert.equal(s.witness(keys, 1).index, 5);
  assert.throws(() => s.witness(keys, 0));
  assert.throws(() => s.witness(sparkKeys(config, newSparkSecret()), 1));
  assert.throws(() => workStatement(config, snapshot, 1n, challenge, 200n));
  assert.throws(() => workStatement(config, snapshot, 0n, challenge, 100n));
  assert.throws(() => workStatement(config, snapshot, 1n, { ...challenge, nonce: zeroHash }, 100n));
});

test('milestone signatures authorize one ordered schedule and a specific submission', async () => {
  const terms = newSparkSecret();
  const schedule = [4n, 6n].map(index => ({ index, delivery: newSparkSecret() }));
  const digest = list => milestoneSession(config, config.token, terms, list);
  const address = (await keys.recipient(1n)).signer;
  const verify = (signature, raw) => verifyMessage({ address, message: { raw }, signature });
  const sig = await keys.signSchedule(1n, config.token, terms, schedule);
  assert.ok(await verify(sig, digest(schedule)));
  assert.equal(await verify(sig, digest(schedule.toReversed())), false);
  assert.throws(() => digest([schedule[0], schedule[0]]));
  const session = digest(schedule);
  const file = newSparkSecret();
  const submission = await keys.signSubmission(1n, session, 4n, file);
  assert.ok(await verify(submission, milestoneSubmission(session, 4n, file)));
  assert.equal(await verify(submission, milestoneSubmission(session, 6n, file)), false);
});

test('work files are randomized, authenticated and deployment specific', () => {
  const input = new TextEncoder().encode('private terms');
  const { file, key, commitment } = sealWorkFile(config, input);
  assert.notEqual(sealWorkFile(config, input).commitment, commitment);
  assert.deepEqual(openWorkFile(config, file, key, commitment), input);
  assert.throws(() => openWorkFile(other, file, key, commitment));
  assert.throws(() => openWorkFile(config, file, newSparkSecret(), commitment));
  file[0] ^= 1;
  assert.throws(() => openWorkFile(config, file, key, commitment));
});

test('migration fails closed outside Anvil or with a different recovery scope', async () => {
  await assert.rejects(migrationStep({ getChainId: async () => 1 }, config, keys, {}), /deployment/);
  await assert.rejects(migrationStep({ getChainId: async () => 31337 }, other, keys, {}), /deployment/);
});
