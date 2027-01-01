import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { encodeAbiParameters, keccak256, toHex } from 'viem';
import { newSparkSecret, sparkKeys, verifySparkRecipient, workDelivery, paymentFromRequest, restoreSparkSecret,
  verifySettlementReceipt } from '@usecalyx/shield-sdk/sparkKeys';
import { createProofEnvelope } from '../../../shield-sdk/dist/proofEnvelope.js';
import { fieldToHex } from '../../../shield-sdk/dist/sparkField.js';
import { readSparkSnapshot } from '../../../shield-sdk/dist/sparkIndex.js';
import { buildScreeningSnapshot } from '../../../shield-sdk/dist/sparkScreening.js';
import { sparkScope } from '../../../shield-sdk/dist/sparkSpend.js';
import { prepareSparkOutput, scanSparkWallet, sparkRecipient, sparkTree } from '../../../shield-sdk/dist/sparkWallet.js';
import { poolArguments } from '../forge.mjs';
import { build, onAnvil, stage } from './anvil.mjs';
import { backend, constructorArgs } from './backend.mjs';
import { milestoneSession, sealWorkFile } from '@usecalyx/shield-sdk/sparkWork';
import { migrationScenario } from './migration.mjs';

const addr = n => toHex(n, { size: 20 });

export async function scenario({ config, client, from, relayer, outsider, token, pool, deploy }, prove, staged, passes = true, queued = false, custody = false) {
  const alice = sparkKeys(config, newSparkSecret());
  const recovery = newSparkSecret();
  const bob = sparkKeys(config, recovery);
  if (custody) await migrationScenario({ config, client, deploy, pool, token, from, outsider }, alice);
  const stages = [];
  const output = (keys, amount, terms) => prepareSparkOutput(config, sparkRecipient(config, keys), amount, terms);
  const deposit = output(alice, 100n);
  const deliveries = [deposit.delivery];
  const locks = new Map(), spent = new Set();
  const expiry = Number((await client.getBlock()).timestamp) + (custody ? 3600 : 86400);
  function state() {
    const leaves = deliveries.map(d => d.leaf);
    return {
      deliveries, locks, spent, approved: leaves.map(() => true),
      root: sparkTree(leaves).root, aspRoot: sparkTree(leaves, 'asp').root,
    };
  }
  const wallet = keys => scanSparkWallet(config, keys, state());
  let renewalTested = false;
  await token.send('mint', [from, 100n]);
  await token.send('approve', [pool.address, 100n]);
  const entry = staged ? await pool.send('deposit', [100n, deposit.commitment])
    : await pool.send('depositWithDelivery', [100n, deposit.commitment, deposit.delivery.ciphertext]);
  async function recover(keys) {
    // Explicit local policy: all inserted leaves are eligible. The event
    // reader independently checks this bitmap against the on-chain root.
    const approved = Array(Number(await pool.read('nextIndex'))).fill(true);
    const snapshot = await readSparkSnapshot(client, config, entry.blockNumber, 1n, approved);
    return scanSparkWallet(config, keys, snapshot);
  }
  async function publish() {
    if (custody) {
      const { number: blockNumber, hash } = await client.getBlock();
      const leaves = deliveries.map(d => d.leaf);
      // Synthetic reviewer only. No automatic approval in the SDK.
      const decisions = leaves.map((leaf, index) => ({ leaf, index, status: 'approved' }));
      const review = buildScreeningSnapshot(config, { blockNumber, hash, leaves },
        { scope: sparkScope(config), blockNumber, hash, decisions });
      const args = [fieldToHex(review.aspRoot), review.poolRoot, BigInt(leaves.length)];
      const active = BigInt(await pool.read('approvedRoot')) === review.aspRoot &&
        await pool.read('approvedCount') === BigInt(leaves.length);
      if (active) {
        // Repeating an active tuple is a no-op for either reviewer.
        await pool.send('approveRoot', args, from);
        await pool.send('approveRoot', args, relayer);
      } else {
        await pool.send('approveRoot', args, from);
        if (!renewalTested) {
          const fork = await client.request({ method: 'evm_snapshot' });
          await client.request({ method: 'evm_increaseTime', params: [3601] });
          await pool.send('approveRoot', args, relayer);
          assert.equal(await pool.read('validUntil'), 0n);
          await pool.send('approveRoot', args, from);
          assert.equal(BigInt(await pool.read('approvedRoot')), review.aspRoot);
          assert.equal(await client.request({ method: 'evm_revert', params: [fork] }), true);
        }
        assert.notEqual(BigInt(await pool.read('approvedRoot')), review.aspRoot);
        await pool.refuse('approveRoot', args, from);
        await pool.send('approveRoot', args, relayer);
      }
      assert.equal(BigInt(await pool.read('approvedRoot')), review.aspRoot);
      assert.equal(await pool.read('approvedCount'), BigInt(leaves.length));
      if (!renewalTested) {
        // Expired approvals can be renewed with fresh votes on the same snapshot.
        const beforeRenewal = await client.request({ method: 'evm_snapshot' });
        await client.request({ method: 'evm_increaseTime', params: [86401] });
        await client.request({ method: 'evm_mine' });
        await pool.send('approveRoot', args, from);
        const expired = await pool.read('validUntil');
        assert.ok(expired <= (await client.getBlock()).timestamp);
        await pool.send('approveRoot', args, relayer);
        assert.ok(await pool.read('validUntil') > expired);
        assert.equal(await pool.read('approvedCount'), BigInt(leaves.length));
        assert.equal(await client.request({ method: 'evm_revert', params: [beforeRenewal] }), true);
        renewalTested = true;
      }
    } else await pool.send('approveRoot', [fieldToHex(state().aspRoot)]);
    for (const keys of [alice, bob]) assert.deepEqual(await recover(keys), wallet(keys));
  }
  if (!staged) await publish();
  if (custody) {
    await pool.refuse('approveRoot', [fieldToHex(1n), 0n, 1n], relayer);
    await pool.refuse('approveRoot', [fieldToHex(1n), state().root, 0n], relayer);
    await pool.refuse('approveRoot', [fieldToHex(1n), state().root, 1n], outsider);
    await pool.refuse('mature', [0n, sparkTree([deposit.delivery.leaf], 'mature').path(0)]);
  }

  async function spend(keys, outputs, { withdraw = 0n, fee = 0n, funding, lockedIndex } = {}) {
    const scan = staged ? wallet(keys) : await recover(keys);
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
    const proof = await prove(config, context, words, {
      ...note, spendingKey: keys.spendingKey, outputs: outputs.map(o => o?.note ?? null),
    }, funding);
    const first = !spent.size;
    assert.equal(await pool.read('root'), root);
    if (!custody) await pool.send('approveRoot', [words[2]]);
    const e = staged ? { ...proof.envelope, proof: keccak256(proof.fx.proof) } : proof.envelope;
    const args = poolArguments(e, announcements, funding);
    const sender = funding ? from : relayer;
    if (staged) {
      await stage(staged.verifier, proof.fx, staged.matrix.stages, relayer, () => pool.refuse('spend', args, sender), first);
    } else if (first) {
      const stale = createProofEnvelope({ ...e, proofSystem: { ...e.proofSystem, version: '1' },
        circuit: { ...e.circuit, version: '4-groth16-dev-1' } });
      await pool.refuse('spend', poolArguments(stale, announcements), sender);
      await pool.refuse('spend', poolArguments({ ...e, proof: '0x' + '00'.repeat(256) }, announcements), sender);
      await pool.refuse('spend', poolArguments(e, announcements.toReversed()), sender);
    }
    const rebound = createProofEnvelope({ ...e, context: { ...context, expiry: expiry + 1 } });
    await pool.refuse('spend', poolArguments(rebound, announcements, funding), sender);
    if (funding) {
      await pool.refuse('spend', poolArguments(e, announcements, { ...funding, amount: funding.amount + 1n }), sender);
    }
    if (lock?.kind === 1n) {
      await pool.refuse('spend', args, sender);
      if (custody && !await pool.read('acknowledged', [BigInt(lockedIndex)])) {
        const i = BigInt(lockedIndex);
        await pool.refuse('release', [i]);
        const fork = await client.request({ method: 'evm_snapshot' });
        await client.request({ method: 'evm_setNextBlockTimestamp', params: [expiry] });
        await pool.send('refund', [i], outsider);
        assert.equal(await pool.read('settledWork', [i]), fieldToHex(0n));
        assert.equal(await token.read('balanceOf', [from]), lock.amount);
        assert.equal(await client.request({ method: 'evm_revert', params: [fork] }), true);
        const delivery = deliveries[lockedIndex];
        const receiptHash = workDelivery(i, delivery.leaf, delivery.ciphertext, lock.lockId,
          lock.amount, lock.kind, BigInt(expiry), from);
        assert.equal(await pool.read('workDelivery', [i]), receiptHash);
        const { envelope: ack } = await prove(config, { ...context, purpose: 'work:ack:v1' }, words,
          { ...note, spendingKey: keys.spendingKey, outputs: outputs.map(o => o?.note ?? null) });
        const [ackEnvelope] = poolArguments(ack, []);
        const signature = await keys.acknowledge(lock.lockId, receiptHash, ack.contextHash);
        await pool.refuse('acknowledge', [ackEnvelope, await keys.acknowledge(lock.lockId, fieldToHex(1n), ack.contextHash)]);
        await pool.refuse('acknowledge', [args[0], signature]);
        await pool.refuse('acknowledge', [poolArguments({ ...ack, proof: '0x' + '00'.repeat(256) }, [])[0], signature]);
        await pool.refuse('release', [i]);
        await pool.send('acknowledge', [ackEnvelope, signature], relayer);
        await pool.refuse('acknowledge', [ackEnvelope, signature]);
        await pool.refuse('spend', args, sender);
        console.log('Work receipt, ownership proof, replay rejection and unacknowledged refund passed.');
        await registerStages();
      }
      if (custody) {
        const index = BigInt(lockedIndex);
        const [session] = await pool.read('milestones', [index]);
        const { commitment } = sealWorkFile(config, new TextEncoder().encode(`private output ${index}`));
        const signature = await bob.signSubmission(lock.lockId >> 160n, session, index, commitment);
        const approval = await bob.signArbitrator(lock.lockId >> 160n, session, index, outsider);
        await pool.refuse('appoint', [index, relayer, approval]);
        await pool.refuse('appoint', [index, outsider, approval], relayer);
        await pool.send('appoint', [index, outsider, approval]);
        await pool.refuse('appoint', [index, outsider, approval]);
        await pool.refuse('rule', [index, true, commitment], outsider);
        await pool.refuse('release', [index]);
        await pool.refuse('submitMilestone', [index, fieldToHex(1n), signature]);
        await pool.send('submitMilestone', [index, commitment, signature], relayer);
        await pool.refuse('submitMilestone', [index, commitment, signature]);
        const decision = newSparkSecret();
        await pool.refuse('rule', [index, true, decision], relayer);
        const appeal = await client.request({ method: 'evm_snapshot' });
        await pool.send('rule', [index, false, decision], outsider);
        await pool.refuse('release', [index]);
        await pool.refuse('rule', [index, true, decision], outsider);
        await client.request({ method: 'evm_setNextBlockTimestamp', params: [expiry] });
        await pool.send('refund', [index]);
        assert.equal(await token.read('balanceOf', [from]), lock.amount);
        assert.equal(await client.request({ method: 'evm_revert', params: [appeal] }), true);
        if (lockedIndex === stages[0]) await pool.send('rule', [index, true, decision], outsider);
      }
      await pool.refuse('release', [BigInt(lockedIndex)], relayer);
      if (!custody || lockedIndex !== stages[0]) await pool.send('release', [BigInt(lockedIndex)]);
      if (custody) {
        await pool.refuse('rule', [BigInt(lockedIndex), false, newSparkSecret()], outsider);
        assert.equal(await pool.read('settledWork', [BigInt(lockedIndex)]), fieldToHex(0n));
        await pool.refuse('release', [BigInt(lockedIndex)]);
        const fork = await client.request({ method: 'evm_snapshot' });
        await matureExit(lockedIndex);
        assert.equal(await client.request({ method: 'evm_revert', params: [fork] }), true);
      }
    }
    if (withdraw) {
      const redirected = createProofEnvelope({ ...e, publicInputs: words.with(6, fieldToHex(999n)) });
      await pool.refuse('spend', poolArguments(redirected, []), sender);
    }
    const receipt = custody && first && process.argv.includes('--sponsor')
      ? await (await import('./sponsor.mjs')).sponsoredPayment(client, pool, args)
      : await pool.send('spend', args, sender);
    if (!staged) console.log(`Groth16 call: ${pool.events(receipt, 'Verification')[0].gasUsed} gas`);
    await pool.refuse('spend', args, sender);
    const [event] = pool.events(receipt, 'Spent');
    if (custody && lock?.kind === 1n) {
      const index = BigInt(lockedIndex);
      const statement = { index, lockId: lock.lockId, delivery: await pool.read('workDelivery', [index]), nullifier: event.nullifier };
      const now = (await client.getBlock()).timestamp;
      const challenge = { reader: outsider, nonce: newSparkSecret(), expiry: now + 300n };
      const signature = await keys.settlementReceipt(statement, challenge, now);
      const confirmed = await pool.read('settledWork', [index]);
      await verifySettlementReceipt(config, statement, challenge, now, confirmed, signature);
      await assert.rejects(verifySettlementReceipt(config, statement, { ...challenge, reader: from }, now, confirmed, signature));
      await assert.rejects(verifySettlementReceipt(config, statement, challenge, challenge.expiry, confirmed, signature));
      await assert.rejects(verifySettlementReceipt(config, statement, challenge, now, fieldToHex(0n), signature));
      console.log('Reader-bound work settlement receipt passed.');
    }
    assert.equal(event.nullifier, words[1]);
    spent.add(BigInt(event.nullifier));
    if (lock) lock.consumed = true;
    if (funding) locks.set(deliveries.length, { ...funding, consumed: false });
    const received = pool.events(receipt, 'Delivery');
    if (queued && received.length) {
      assert.equal(await pool.read('root'), root);
      if (first) assert.equal((await recover(bob)).available, 0n);
      const merge = await pool.send('merge', [], relayer);
      console.log(`Merge ${merge.gasUsed}, combined ${merge.gasUsed + receipt.gasUsed} gas`);
      await pool.refuse('merge', []);
    }
    assert.equal(received.length, announcements.length);
    for (const { index, leaf, ciphertext } of received) {
      assert.equal(index, BigInt(deliveries.length));
      deliveries.push({ version: 4, leaf, ciphertext });
    }
    assert.equal(await pool.read('root'), state().root);
    if (!staged) await publish();
    console.log(`${action} accepted: ${receipt.gasUsed} settlement gas`);
  }

  async function registerStages() {
    const [first, second] = stages;
    const scan = await recover(bob);
    const { root, aspRoot } = state();
    const indices = stages.map(BigInt);
    const schedule = await Promise.all(indices.map(async index => ({ index, delivery: await pool.read('workDelivery', [index]) })));
    for (const { index, delivery } of schedule.slice(1)) {
      const note = scan.lockedNotes.find(n => n.index === Number(index));
      const { lock, lockId, amount } = locks.get(Number(index));
      const out = output(bob, amount);
      const words = [root, BigInt(note.nullifier), aspRoot, out.delivery.leaf, 0n, 0n, 0n, 0n, 0n,
        BigInt(lock), lockId, index].map(fieldToHex);
      const { envelope } = await prove(config, { reader: pool.address, expiry, purpose: 'work:ack:v1' }, words,
        { ...note, spendingKey: bob.spendingKey, outputs: [out.note, null] });
      await pool.send('acknowledge', [poolArguments(envelope, [])[0],
        await bob.acknowledge(lockId, delivery, envelope.contextHash)], relayer);
    }
    const terms = sealWorkFile(config, new TextEncoder().encode('private milestone agreement')).commitment;
    const signatures = await Promise.all(stages.map(i => bob.signSchedule(locks.get(i).lockId >> 160n, from, terms, schedule)));
    const args = [terms, indices, signatures];
    await pool.refuse('registerSession', [terms, indices.toReversed(), signatures]);
    await pool.refuse('registerSession', args, outsider);
    const registered = await pool.send('registerSession', args);
    const [event] = pool.events(registered, 'SessionFunded');
    assert.equal(event.session, milestoneSession(config, from, terms, schedule));
    assert.equal(event.budget, 12n);
    await pool.refuse('registerSession', args);
    const fork = await client.request({ method: 'evm_snapshot' });
    await client.request({ method: 'evm_setNextBlockTimestamp', params: [expiry] });
    await pool.send('refund', [BigInt(second)], outsider);
    assert.equal(await token.read('balanceOf', [from]), locks.get(second).amount);
    assert.equal(await pool.read('wrapperAt', [BigInt(first)]), locks.get(first).lock);
    assert.equal(await client.request({ method: 'evm_revert', params: [fork] }), true);
    console.log(`Signed ${stages.length}-stage escrow, replay protection and independent expiry refund passed.`);
  }

  const request = await bob.paymentRequest(12n, 60n);
  const payment = await paymentFromRequest(config, request, (await bob.recipient(12n)).signer, 60n);
  const backup = await bob.backup('synthetic backup only');
  await spend(alice, [payment, output(alice, 40n)]);
  if (custody) {
    assert.equal(await pool.read('delivered', [payment.delivery.leaf]), true);
    const fork = await client.request({ method: 'evm_snapshot' });
    await token.send('mint', [from, 60n]);
    await token.send('approve', [pool.address, 60n]);
    await pool.refuse('depositWithDelivery', [60n, payment.commitment, payment.delivery.ciphertext]);
    assert.equal(await token.read('balanceOf', [from]), 60n);
    assert.equal(await client.request({ method: 'evm_revert', params: [fork] }), true);
  }
  assert.equal(wallet(alice).available, 40n);
  const recovered = sparkKeys(config, await restoreSparkSecret(config, backup, 'synthetic backup only'));
  assert.equal(wallet(recovered).available, 60n);
  assert.equal(await token.read('balanceOf', [pool.address]), 100n);
  await spend(recovered, [null, null], { withdraw: 59n, fee: 1n });
  assert.equal(await token.read('balanceOf', [addr(123)]), 59n);
  assert.equal(await token.read('balanceOf', [addr(456)]), 1n);
  assert.equal(await token.read('balanceOf', [pool.address]), 40n);
  assert.equal(wallet(bob).available, 0n);
  console.log('Anvil payment, recovery and withdrawal passed.');
  if (!passes) return;
  for (const [kind, amount, change, id] of [[0n, 10n, 30n, 1n], [1n, 12n, 18n, 1n], [0n, 18n, 0n, 2n]]) {
    const lock = custody ? await pool.read(kind ? 'escrow' : 'gifts') : '0x' + (kind ? '55' : '44').repeat(20);
    if (custody && kind) {
      const parts = process.env.PAIR_DIR ? [[1n, 5n, 25n], [2n, 5n, 20n], [3n, 2n, 18n]] :
        [[1n, 5n, 25n], [2n, 7n, 18n]];
      for (const [part, value, rest] of parts) {
        const card = await bob.recipient(part);
        const lockId = await verifySparkRecipient(config, card, card.signer);
        const funding = { kind, amount: value, lock, lockId, deadline: expiry, refund: BigInt(from) };
        stages.push(deliveries.length);
        await spend(alice, [output(bob, value, funding), output(alice, rest)], { funding });
      }
      for (const lockedIndex of stages) await spend(bob, [output(bob, locks.get(lockedIndex).amount), null], { lockedIndex });
      assert.equal(wallet(bob).available, 22n);
      if (process.env.WORK_DIR || process.env.PAIR_DIR) {
        const { exerciseWork } = await import('../groth16/work.mjs');
        const snapshot = await readSparkSnapshot(client, config, entry.blockNumber, 1n, 'exit-only');
        assert.deepEqual(snapshot.settlements.map(s => s.amount), parts.map(p => p[1]));
        if (process.env.WORK_DIR) await exerciseWork(config, snapshot, bob, outsider, (await client.getBlock()).timestamp,
          process.env.WORK_DIR, { provingKey: process.env.WORK_PK, verificationKey: process.env.WORK_VK });
        if (process.env.PAIR_DIR) await exerciseWork(config, snapshot, bob, outsider, (await client.getBlock()).timestamp,
          process.env.PAIR_DIR, { provingKey: process.env.PAIR_PK, verificationKey: process.env.PAIR_VK }, true);
      }
      continue;
    }
    const card = await bob.recipient(id);
    const lockId = custody && kind ? await verifySparkRecipient(config, card, card.signer) : id;
    const funding = { kind, amount, lock, lockId, deadline: expiry, refund: BigInt(from) };
    const lockedIndex = deliveries.length;
    await spend(alice, [output(bob, amount, funding), change ? output(alice, change) : null], { funding });
    assert.equal(wallet(bob).locked, amount);
    await pool.refuse('refund', [BigInt(lockedIndex)]);
    if (change) {
      await spend(bob, [output(bob, amount), null], { lockedIndex });
      assert.equal(wallet(bob).available, 40n - change);
    } else {
      const beforeRefund = !staged && await client.request({ method: 'evm_snapshot' });
      await client.request({ method: 'evm_setNextBlockTimestamp', params: [expiry] });
      await pool.send('refund', [BigInt(lockedIndex)], relayer);
      if (!staged) {
        assert.equal((await recover(bob)).locked, 0n);
        assert.equal(await client.request({ method: 'evm_revert', params: [beforeRefund] }), true);
        assert.equal((await recover(bob)).locked, amount);
        await client.request({ method: 'evm_setNextBlockTimestamp', params: [expiry] });
        await pool.send('refund', [BigInt(lockedIndex)], relayer);
        assert.equal((await recover(bob)).locked, 0n);
        console.log('Refund rollback and event-only wallet recovery passed.');
      }
      locks.get(lockedIndex).consumed = true;
      await pool.refuse('refund', [BigInt(lockedIndex)]);
    }
    assert.equal(wallet(bob).locked, 0n);
  }
  assert.equal(await token.read('balanceOf', [pool.address]), 22n);
  assert.equal(await token.read('balanceOf', [from]), 18n);
  console.log('Anvil Gift, Work Payment and refund passed.');
  if (custody) await matureExit();
  async function matureExit(lockedIndex) {
    const reserve = await token.read('balanceOf', [pool.address]);
    await client.request({ method: 'evm_increaseTime', params: [8 * 86400] });
    await client.request({ method: 'evm_mine' });
    if (lockedIndex !== undefined) await pool.refuse('refund', [BigInt(lockedIndex)], from);
    const snapshot = await readSparkSnapshot(client, config, entry.blockNumber, 1n, 'exit-only');
    const scan = scanSparkWallet(config, bob, snapshot);
    assert.equal(scan.available, 0n);
    const note = scan.exitCandidates.find(n => lockedIndex === undefined ? !n.input.lock : n.index === lockedIndex);
    assert.ok(note);
    const mature = sparkTree(deliveries.map((d, i) => i === note.index ? d.leaf : 0n), 'mature');
    const siblings = mature.path(note.index);
    await pool.send('mature', [BigInt(note.index), siblings], relayer);
    await pool.refuse('mature', [BigInt(note.index), siblings], relayer);
    assert.equal(await pool.read('matureRoot'), mature.root);
    await assert.rejects(recover(bob), /revert/i);
    const digest = keccak256(encodeAbiParameters(
      [{ type: 'bytes[]' }, { type: 'uint64' }, { type: 'uint160' }], [[], 0n, 0n]));
    const context = { reader: pool.address, expiry: Number((await client.getBlock()).timestamp) + 3600,
      purpose: `shield:mature:${digest}` };
    const words = [mature.root, BigInt(note.nullifier), 0n, 0n, 0n, note.input.amount, 123n, 0n, 0n,
      BigInt(note.input.lock ?? 0), note.input.lockId ?? 0n, BigInt(lockedIndex ?? 0)].map(fieldToHex);
    const { envelope } = await prove(config, context, words, { ...note, siblings, aspSiblings: undefined,
      spendingKey: bob.spendingKey, outputs: [null, null] });
    const args = poolArguments(envelope, []);
    await pool.send('spend', args, relayer);
    await pool.refuse('spend', args, relayer);
    assert.equal(await token.read('balanceOf', [pool.address]), reserve - note.input.amount);
    console.log('Mature withdrawal after ASP expiry passed.');
  }
}

if (import.meta.main) {
  if (!process.env.CALYX_EVM_TOOLS) throw Error('Set CALYX_EVM_TOOLS to the directory built by bootstrap.py');
  const root = resolve(process.env.CALYX_EVM_TOOLS);
  const dir = mkdtempSync(join(root, 'test-'));
  try {
    build();
    const { prepare, prove } = backend(root, dir);
    await onAnvil(async env => {
      const { artifact, matrix } = prepare();
      const verifier = await env.install(artifact, constructorArgs, matrix.head);
      await scenario(env, prove, { verifier, matrix }, process.argv.includes('--passes'));
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
