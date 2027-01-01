// An in-memory test ledger with real local proofs and disposable keys.
// This script never connects to a chain and cannot move tokens.
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { bytesToHex, encodeAbiParameters, keccak256 } from 'viem';
import { deriveShieldKeys } from '../../shield-sdk/dist/keys.js';
import { createProofEnvelope } from '../../shield-sdk/dist/proofEnvelope.js';
import { fieldToHex } from '../../shield-sdk/dist/sparkField.js';
import { sparkLeaf, sparkScope } from '../../shield-sdk/dist/sparkSpend.js';
import { prepareSparkOutput, scanSparkWallet, sparkRecipient, sparkTree } from '../../shield-sdk/dist/sparkWallet.js';
import { prepare, prove, verify } from './proof.mjs';
import { saveStep } from './forge.mjs';

const dir = mkdtempSync(join(tmpdir(), 'calyx-spend-'));
const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '33'.repeat(20) };
const reader = config.pool;
const now = Math.floor(Date.now() / 1000);
const expiry = now + 3600;
const alice = deriveShieldKeys(bytesToHex(randomBytes(65)));
const bobSignature = bytesToHex(randomBytes(65));
const bob = deriveShieldKeys(bobSignature);
const output = (keys, amount, terms) => prepareSparkOutput(config, sparkRecipient(config, keys), amount, terms);
const deliveries = [];
const spent = new Set();
const locks = new Map();
const registered = new Set();
const passes = '0x' + '44'.repeat(20);
const escrow = '0x' + '55'.repeat(20);
let reserve = 0n;
let step = 0;
const forge = process.argv.includes('--forge');

let cached;
function snapshot() {
  if (cached && cached.deliveries.length === deliveries.length) return cached;
  const leaves = deliveries.map(d => d.leaf);
  // Explicit test policy: all confirmed notes approved, no real screening.
  cached = { deliveries: [...deliveries], spent, locks, approved: leaves.map(() => true), root: sparkTree(leaves).root, aspRoot: sparkTree(leaves, 'asp').root };
  return cached;
}
const wallet = keys => scanSparkWallet(config, keys, snapshot());

// Bind delivery so copying a proof cannot substitute or suppress a ciphertext.
// Wrapper terms are checked separately against verified circuit inputs.
function purpose(announcements, funding, record) {
  const action = funding ? 'lock:fund' : !record ? 'shield:spend' : record.kind === 0n ? 'gift:redeem' : 'escrow:settle';
  const digest = keccak256(encodeAbiParameters(
    [{ type: 'bytes[]' }, { type: 'uint64' }, { type: 'uint160' }],
    [announcements.map(a => a.ciphertext), BigInt(funding?.deadline ?? 0), funding?.refund ?? 0n],
  ));
  return `${action}:${digest}`;
}

function spend(keys, outputs, withdrawal = 0n, recipient = 0n, fee = 0n, relayer = 0n, funding, lockedIndex) {
  const state = snapshot();
  const scan = scanSparkWallet(config, keys, state);
  const record = locks.get(lockedIndex);
  const input = record ? scan.lockedNotes.find(n => n.index === lockedIndex) : scan.notes[0];
  assert.ok(input, 'No matching note');
  const announcements = outputs.filter(Boolean).map(o => o.delivery);
  const context = { reader, expiry, purpose: purpose(announcements, funding, record) };
  const words = [
    state.root, BigInt(input.nullifier), state.aspRoot, ...outputs.map(o => o?.delivery.leaf ?? 0n),
    withdrawal, recipient, fee, relayer, BigInt(record?.lock ?? 0), record?.lockId ?? 0n, BigInt(lockedIndex ?? 0),
  ].map(fieldToHex);
  const start = performance.now();
  const envelope = prove(dir, config, context, words, {
    ...input, spendingKey: keys.spendingKey, outputs: outputs.map(o => o?.note ?? null),
  }, funding);
  console.log(`Proof: ${(envelope.proof.length - 2) / 2} bytes in ${Math.round(performance.now() - start)} ms`);
  return envelope;
}

function apply(envelope, announcements, funding, time = now) {
  const words = envelope.publicInputs.map(BigInt);
  if (spent.has(words[1])) throw new Error('Already spent.');
  const state = snapshot();
  assert.equal(words[0], state.root);
  assert.equal(words[2], state.aspRoot);
  assert.notEqual(words[2], 0n);
  const index = Number(words[11]);
  const record = words[9] ? locks.get(index) : undefined;
  if (words[9]) {
    if (!record || record.consumed || time >= record.deadline || record.lockId !== words[10] ||
        BigInt(record.lock) !== words[9] || !record.released) throw new Error('Lock unavailable.');
  }
  if (funding) {
    assert.ok(funding.deadline > time && funding.refund > 0n && !record);
    assert.ok((funding.kind === 0n && funding.lock === passes) ||
      ((funding.kind === 1n || funding.kind === 2n) && funding.lock === escrow));
    assert.ok(!registered.has(`${funding.lock}:${funding.lockId}`));
  }
  assert.ok(announcements.every(a => a.version === 4 && /^0x[\da-f]{442}$/.test(a.ciphertext)));
  assert.deepEqual(announcements.map(a => a.leaf), words.slice(3, 5).filter(Boolean));
  assert.ok(reserve >= words[5] + words[7]);
  const start = performance.now();
  verify(dir, config, envelope, { reader, purpose: purpose(announcements, funding, record), funding });
  if (forge) saveStep(dir, step++, envelope, announcements, funding);
  console.log(`Verified in ${Math.round(performance.now() - start)} ms`);
  spent.add(words[1]);
  reserve -= words[5] + words[7];
  if (record) record.consumed = true;
  if (funding) {
    registered.add(`${funding.lock}:${funding.lockId}`);
    locks.set(deliveries.length, { ...funding, consumed: false, released: funding.kind === 0n });
  }
  deliveries.push(...announcements);
}

function refund(index, time) {
  const record = locks.get(index);
  if (!record || record.consumed || time < record.deadline) throw new Error('Refund unavailable.');
  record.consumed = true;
  reserve -= record.amount;
  return { recipient: record.refund, amount: record.amount };
}

try {
  prepare(dir);
  const deposit = output(alice, 100n);
  if (forge) writeFileSync(join(dir, 'step-deposit'), fieldToHex(deposit.commitment));
  assert.equal(deposit.delivery.leaf, sparkLeaf(sparkScope(config), 100n, deposit.commitment));
  reserve += 100n;
  deliveries.push(deposit.delivery);
  assert.equal(wallet(alice).available, 100n);
  assert.equal(wallet(bob).available, 0n);
  const payment = output(bob, 60n);
  const change = output(alice, 40n);
  const transfer = spend(alice, [payment, change], 0n, 0n, 0n, 0n);
  const announcements = [payment.delivery, change.delivery];
  const rebound = createProofEnvelope({ ...transfer, context: { ...transfer.context, expiry: expiry + 1 } });
  assert.throws(() => apply(rebound, announcements), /public inputs mismatch/);
  assert.throws(() => apply(transfer, [{ ...payment.delivery, ciphertext: change.delivery.ciphertext }, change.delivery]), /purpose/);
  const offset = Math.floor(transfer.proof.length / 2);
  const changed = transfer.proof.slice(0, offset) + (transfer.proof[offset] === 'a' ? 'b' : 'a') + transfer.proof.slice(offset + 1);
  assert.throws(() => apply({ ...transfer, proof: changed }, announcements), /verify failed/);
  apply(transfer, announcements);
  assert.throws(() => apply(transfer, announcements), /Already spent/);
  assert.equal(wallet(alice).available, 40n);
  assert.equal(wallet(bob).available, 60n);
  assert.equal(reserve, 100n);
  // Rebuild using only the recipient's repeated signature and public events.
  const recovered = deriveShieldKeys(bobSignature);
  assert.equal(wallet(recovered).available, 60n);
  const exit = spend(recovered, [null, null], 59n, 123n, 1n, 456n);
  const redirected = createProofEnvelope({ ...exit, publicInputs: exit.publicInputs.with(6, fieldToHex(666n)) });
  assert.throws(() => apply(redirected, []), /public inputs mismatch/);
  apply(exit, []);
  assert.equal(wallet(bob).available, 0n);
  assert.equal(wallet(alice).available, reserve);
  assert.equal(reserve, 40n);
  console.log('Local Spend passed: 100 → 60 + 40 → withdrawal 59 + fee 1; rewrap, tampering, replay and redirection rejected.');

  // Use the change note to fund a Gift Pass, then a Work Payment Pass.
  // Release models a requester action. No authenticated on-chain caller here.
  for (const [kind, lock, budget, left] of [[0n, passes, 10n, 30n], [1n, escrow, 12n, 18n]]) {
    const terms = { lock, lockId: 1n, kind, amount: budget, deadline: expiry, refund: 777n };
    const locked = output(bob, budget, terms);
    const rest = output(alice, left);
    const index = deliveries.length;
    const fund = spend(alice, [locked, rest], 0n, 0n, 0n, 0n, terms);
    const messages = [locked.delivery, rest.delivery];
    assert.throws(() => apply(fund, messages, { ...terms, amount: budget + 1n }), /public inputs mismatch/);
    assert.throws(() => apply(fund, messages, { ...terms, refund: 999n }), /purpose/);
    apply(fund, messages, terms);
    assert.equal(wallet(alice).available, left);
    assert.equal(wallet(bob).locked, budget);
    assert.throws(() => refund(index, now), /unavailable/);
    const payout = output(bob, budget);
    const redeem = spend(bob, [payout, null], 0n, 0n, 0n, 0n, undefined, index);
    if (kind === 1n) {
      assert.throws(() => apply(redeem, [payout.delivery]), /Lock unavailable/);
      locks.get(index).released = true;
    }
    apply(redeem, [payout.delivery]);
    assert.throws(() => refund(index, expiry), /unavailable/);
    assert.equal(wallet(bob).locked, 0n);
    assert.equal(wallet(bob).available, 40n - left);
    assert.equal(reserve, 40n);
    console.log(`${kind === 0n ? 'Gift redemption' : 'Work payment settlement'} passed.`);
  }
  const terms = { lock: passes, lockId: 2n, kind: 0n, amount: 18n, deadline: expiry, refund: 777n };
  const unclaimed = output(bob, 18n, terms);
  const index = deliveries.length;
  apply(spend(alice, [unclaimed, null], 0n, 0n, 0n, 0n, terms), [unclaimed.delivery], terms);
  const late = spend(bob, [null, null], 18n, 123n, 0n, 0n, undefined, index);
  if (forge) saveStep(dir, step++, late, []);
  assert.deepEqual(refund(index, expiry), { amount: 18n, recipient: 777n });
  assert.throws(() => apply(late, [], undefined, expiry), /Lock unavailable/);
  assert.throws(() => refund(index, expiry), /unavailable/);
  assert.equal(wallet(bob).locked, 0n);
  assert.equal(wallet(bob).available, reserve);
  assert.equal(reserve, 22n);
  console.log('Expired refund passed; repeated refund and late redemption rejected.');
  // Only this previously approved output has passed the test maturity delay.
  // Preserve its original pool position across the sparse maturity tree.
  const [eligible] = wallet(recovered).notes;
  const mature = sparkTree(deliveries.map((d, i) => i === eligible.index ? d.leaf : 0n), 'mature');
  const matureWords = [
    mature.root, BigInt(eligible.nullifier), 0n, 0n, 0n, eligible.input.amount, 123n, 0n, 0n, 0n, 0n, 0n,
  ].map(fieldToHex);
  const matureExit = prove(dir, config, { reader, expiry, purpose: 'shield:mature' }, matureWords, {
    ...eligible, siblings: mature.path(eligible.index), aspSiblings: undefined,
    spendingKey: recovered.spendingKey, outputs: [null, null],
  });
  assert.equal(matureExit.publicInputs[0], fieldToHex(mature.root));
  verify(dir, config, matureExit, { reader, purpose: 'shield:mature' });
  assert.ok(!spent.has(BigInt(eligible.nullifier)));
  spent.add(BigInt(eligible.nullifier));
  reserve -= BigInt(matureExit.publicInputs[5]);
  assert.equal(wallet(bob).available, reserve);
  assert.equal(reserve, 12n);
  console.log('Sparse mature withdrawal passed; normal scan excludes the spent note.');
  if (forge) {
    assert.equal(step, 8);
    execFileSync('forge', ['test', '--ffi', '--match-contract', '^WhirIntegrationTest$', '-vv'], {
      cwd: fileURLToPath(new URL('../../../contracts/', import.meta.url)), stdio: 'inherit',
      env: { ...process.env, CALYX_WHIR_TEST_DIR: dir },
    });
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
