import test from 'node:test';
import assert from 'node:assert/strict';
import { transparentNoteCommitment } from '@usecalyx/shield-sdk/pool';
import { openPassVault, passKindBytes32, passNoteOwnerKey } from '../src/lib/passVault.ts';

class Storage {
  data = new Map();
  get length() { return this.data.size; }
  key(i) { return [...this.data.keys()][i] ?? null; }
  getItem(k) { return this.data.get(k) ?? null; }
  setItem(k, v) { this.data.set(k, v); }
  removeItem(k) { this.data.delete(k); }
}

const account = n => '0x' + n.repeat(40);
const scope = { chainId: 91342, creator: account('1'), token: account('2'), passes: account('3'), pool: account('4') };
const word = n => '0x' + n.repeat(64);
const ownerKey = passNoteOwnerKey(42n);
const blinding = word('b');
const note = {
  chainId: scope.chainId, creator: scope.creator, token: scope.token, amount: '12345', kind: 1, passId: '0',
  ownerKey, blinding, recipientHash: word('4'), salt: word('c'), metadataHash: word('d'), label: word('7'),
  expiry: '0', createdAt: 123,
  commitment: transparentNoteCommitment({ ownerKey, blinding, token: scope.token, amount: 12345n, kind: passKindBytes32(1) }),
};

test('encrypts drafts before confirmation, rejects damaged records and isolates wallet, keys and deployments', async () => {
  const storage = new Storage();
  const vault = await openPassVault(scope, 42n, storage);
  await vault.save({ ...note, passId: null });
  assert.equal((await vault.list())[0].passId, null);
  const draft = storage.getItem(storage.key(0));
  await vault.save(note);
  assert.equal(storage.length, 1);
  const saved = storage.getItem(storage.key(0));
  assert.notEqual(saved, draft);
  for (const secret of [note.salt, ownerKey, blinding, note.commitment, scope.creator]) assert.ok(!saved.includes(secret));
  assert.deepEqual(await (await openPassVault(scope, 42n, storage)).list(), [note]);
  for (const other of [{ chainId: 42431 }, { pool: account('5') }, { creator: account('6') }, { token: account('7') }]) {
    assert.deepEqual(await (await openPassVault({ ...scope, ...other }, 42n, storage)).list(), []);
  }
  await assert.rejects((await openPassVault(scope, 43n, storage)).list());
  await assert.rejects(vault.save({ ...note, amount: '500' }), /commitment/);
  const corrupted = JSON.parse(saved);
  corrupted.data = corrupted.data.slice(0, -2) + (corrupted.data.endsWith('00') ? '01' : '00');
  storage.setItem(storage.key(0), JSON.stringify(corrupted));
  await assert.rejects(vault.list());
});

test('migration only removes verified records for the current wallet and chain', async () => {
  const storage = new Storage();
  const vault = await openPassVault(scope, 42n, storage);
  const unrelated = [{ ...note, chainId: 99801 }, { ...note, creator: account('5') }];
  const original = JSON.stringify([note, ...unrelated]);
  storage.setItem('calyx.passNotes', original);
  await assert.rejects((await openPassVault(scope, 43n, storage)).migrate());
  assert.equal(storage.getItem('calyx.passNotes'), original);
  const write = storage.setItem;
  storage.setItem = () => { throw new Error('quota'); };
  await assert.rejects(vault.migrate(), /quota/);
  assert.equal(storage.getItem('calyx.passNotes'), original);
  storage.setItem = write;
  assert.equal(await vault.migrate(), 1);
  assert.equal(await vault.migrate(), 0);
  assert.deepEqual(JSON.parse(storage.getItem('calyx.passNotes')), unrelated);
  assert.deepEqual(await vault.list(), [note]);
});

test('encrypted backup restores to a new browser, rejects mismatched scopes and skips duplicates', async () => {
  const vault = await openPassVault(scope, 42n, new Storage());
  const phrase = 'sample test password only';
  await vault.save(note);
  await assert.rejects(vault.backup('short'));
  const backup = await vault.backup(phrase);
  assert.ok(!backup.includes(note.blinding));
  const storage = new Storage();
  const target = await openPassVault(scope, 42n, storage);
  const changed = JSON.parse(backup);
  changed.kdf.p = 16;
  await assert.rejects(target.restore(JSON.stringify(changed), phrase), /parameters/);
  await assert.rejects(target.restore(backup, 'incorrect password'));
  assert.deepEqual(await target.list(), []);
  const other = await openPassVault({ ...scope, passes: account('f') }, 42n, new Storage());
  await assert.rejects(other.restore(backup, phrase), /scope/);
  assert.equal(await target.restore(backup, phrase), 1);
  assert.equal(await target.restore(backup, phrase), 0);
  assert.deepEqual(await target.list(), [note]);
  storage.setItem(storage.key(0), '{damaged');
  await assert.rejects(target.list());
  await assert.rejects(target.restore(backup, 'incorrect password'));
  assert.equal(storage.getItem(storage.key(0)), '{damaged');
  assert.equal(await target.restore(backup, phrase), 1);
  assert.deepEqual(await target.list(), [note]);
});
