import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bytesToHex, encodeAbiParameters, keccak256, toHex } from 'viem';
import { deriveShieldKeys } from '../../../shield-sdk/dist/keys.js';
import { createProofEnvelope } from '../../../shield-sdk/dist/proofEnvelope.js';
import { fieldToHex } from '../../../shield-sdk/dist/sparkField.js';
import { prepareSparkOutput, scanSparkWallet, sparkRecipient, sparkTree } from '../../../shield-sdk/dist/sparkWallet.js';
import { poolArguments } from '../forge.mjs';
import { build, onAnvil, stage } from './anvil.mjs';
import { backend, constructorArgs } from './backend.mjs';

if (!process.env.CALYX_EVM_TOOLS) throw Error('Set CALYX_EVM_TOOLS to the directory built by bootstrap.py');
const root = resolve(process.env.CALYX_EVM_TOOLS);
const dir = mkdtempSync(join(root, 'test-'));
const { prepare, prove } = backend(root, dir);
const addr = n => toHex(n, { size: 20 });

async function scenario({ config, client, from, relayer, token, pool, install }) {
  const { artifact, matrix } = prepare();
  const alice = deriveShieldKeys(bytesToHex(randomBytes(65)));
  const signature = bytesToHex(randomBytes(65));
  const bob = deriveShieldKeys(signature);
  const output = (keys, amount, terms) => prepareSparkOutput(config, sparkRecipient(config, keys), amount, terms);
  const deposit = output(alice, 100n);
  const deliveries = [deposit.delivery];
  const locks = new Map(), spent = new Set();
  const expiry = Number((await client.getBlock()).timestamp) + 86400;
  function state() {
    const leaves = deliveries.map(d => d.leaf);
    return {
      deliveries, locks, spent, approved: leaves.map(() => true),
      root: sparkTree(leaves).root, aspRoot: sparkTree(leaves, 'asp').root,
    };
  }
  const wallet = keys => scanSparkWallet(config, keys, state());
  const verifier = await install(artifact, constructorArgs, matrix.head);
  await token.send('mint', [from, 100n]);
  await token.send('approve', [pool.address, 100n]);
  await pool.send('deposit', [100n, deposit.commitment]);

  async function spend(keys, outputs, { withdraw = 0n, fee = 0n, funding, lockedIndex } = {}) {
    const scan = wallet(keys);
    const lock = locks.get(lockedIndex);
    const note = lock ? scan.lockedNotes.find(n => n.index === lockedIndex) : scan.notes[0];
    const announcements = outputs.filter(Boolean).map(o => o.delivery);
    const digest = keccak256(encodeAbiParameters(
      [{ type: 'bytes[]' }, { type: 'uint64' }, { type: 'uint160' }],
      [announcements.map(d => d.ciphertext), BigInt(funding?.deadline ?? 0), funding?.refund ?? 0n],
    ));
    const action = funding ? 'lock:fund' : !lock ? 'shield:spend' : lock.kind === 0n ? 'gift:redeem' : 'escrow:settle';
    const context = { reader: pool.address, expiry, purpose: `${action}:${digest}` };
    const { root, aspRoot } = state();
    const words = [
      root, BigInt(note.nullifier), aspRoot, ...outputs.map(o => o?.delivery.leaf ?? 0n),
      withdraw, withdraw ? 123n : 0n, fee, fee ? 456n : 0n,
      BigInt(lock?.lock ?? 0), lock?.lockId ?? 0n, BigInt(lockedIndex ?? 0),
    ].map(fieldToHex);
    const proof = prove(config, context, words, {
      ...note, spendingKey: keys.spendingKey, outputs: outputs.map(o => o?.note ?? null),
    }, funding);
    const first = !spent.size;
    assert.equal(await pool.read('root'), root);
    await pool.send('approveRoot', [words[2]]);
    const e = { ...proof.envelope, proof: keccak256(proof.fx.proof) };
    const args = poolArguments(e, announcements, funding);
    const sender = funding ? from : relayer;
    await stage(verifier, proof.fx, matrix.stages, relayer, () => pool.refuse('spend', args, sender), first);
    const rebound = createProofEnvelope({ ...e, context: { ...context, expiry: expiry + 1 } });
    await pool.refuse('spend', poolArguments(rebound, announcements, funding), sender);
    if (funding) {
      await pool.refuse('spend', poolArguments(e, announcements, { ...funding, amount: funding.amount + 1n }), sender);
    }
    if (lock?.kind === 1n) {
      await pool.refuse('spend', args, sender);
      await pool.refuse('release', [BigInt(lockedIndex)], relayer);
      await pool.send('release', [BigInt(lockedIndex)]);
    }
    if (withdraw) {
      const redirected = createProofEnvelope({ ...e, publicInputs: words.with(6, fieldToHex(999n)) });
      await pool.refuse('spend', poolArguments(redirected, []), sender);
    }
    const receipt = await pool.send('spend', args, sender);
    await pool.refuse('spend', args, sender);
    const [event] = pool.events(receipt, 'Spent');
    assert.equal(event.nullifier, words[1]);
    spent.add(BigInt(event.nullifier));
    if (lock) lock.consumed = true;
    if (funding) locks.set(deliveries.length, { ...funding, consumed: false });
    const received = pool.events(receipt, 'Delivery');
    assert.equal(received.length, announcements.length);
    for (const { index, leaf, ciphertext } of received) {
      assert.equal(index, BigInt(deliveries.length));
      deliveries.push({ version: 4, leaf, ciphertext });
    }
    assert.equal(await pool.read('root'), state().root);
    console.log(`${action} accepted: ${receipt.gasUsed} settlement gas`);
  }

  await spend(alice, [output(bob, 60n), output(alice, 40n)]);
  assert.equal(wallet(alice).available, 40n);
  const recovered = deriveShieldKeys(signature);
  assert.equal(wallet(recovered).available, 60n);
  assert.equal(await token.read('balanceOf', [pool.address]), 100n);
  await spend(recovered, [null, null], { withdraw: 59n, fee: 1n });
  assert.equal(await token.read('balanceOf', [addr(123)]), 59n);
  assert.equal(await token.read('balanceOf', [addr(456)]), 1n);
  assert.equal(await token.read('balanceOf', [pool.address]), 40n);
  assert.equal(wallet(bob).available, 0n);
  console.log('Anvil payment, recovery and withdrawal passed.');
  if (!process.argv.includes('--passes')) return;
  for (const [kind, amount, change, id] of [[0n, 10n, 30n, 1n], [1n, 12n, 18n, 1n], [0n, 18n, 0n, 2n]]) {
    const lock = '0x' + (kind ? '55' : '44').repeat(20);
    const funding = { kind, amount, lock, lockId: id, deadline: expiry, refund: BigInt(from) };
    const lockedIndex = deliveries.length;
    await spend(alice, [output(bob, amount, funding), change ? output(alice, change) : null], { funding });
    assert.equal(wallet(bob).locked, amount);
    await pool.refuse('refund', [BigInt(lockedIndex)]);
    if (change) {
      await spend(bob, [output(bob, amount), null], { lockedIndex });
      assert.equal(wallet(bob).available, 40n - change);
    } else {
      await client.request({ method: 'evm_setNextBlockTimestamp', params: [expiry] });
      await pool.send('refund', [BigInt(lockedIndex)], relayer);
      locks.get(lockedIndex).consumed = true;
      await pool.refuse('refund', [BigInt(lockedIndex)]);
    }
    assert.equal(wallet(bob).locked, 0n);
  }
  assert.equal(await token.read('balanceOf', [pool.address]), 22n);
  assert.equal(await token.read('balanceOf', [from]), 18n);
  console.log('Anvil Gift, Work Payment and refund passed.');
}

try {
  build();
  await onAnvil(scenario);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
