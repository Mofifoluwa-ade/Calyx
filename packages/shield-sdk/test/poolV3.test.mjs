import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SPEND_PUBLIC_INPUT_COUNT_V3,
  TRANSPARENT_NOTE_VERSION_V3,
  createTransparentNoteTree,
  encodeSpendPublicInputsV3,
  transparentDepositLeafV3,
  transparentNoteCommitmentV3,
  transparentNullifierV3,
} from '../dist/index.js';

const token = '0x1111111111111111111111111111111111111111';
const ownerKey = '0x' + '07'.padStart(64, '0');
const blinding = '0x' + '0b'.padStart(64, '0');
const kind = '0x' + '00'.repeat(32);
const note = { token, amount: 100n, ownerKey, blinding, kind };

test('v3 note commitment, deposit leaf and nullifier match fixed contract vectors', () => {
  assert.equal(TRANSPARENT_NOTE_VERSION_V3, 3);
  const commitment = transparentNoteCommitmentV3(note);
  // Also asserted by contracts/test/ShieldedPoolV3.t.sol.
  assert.equal(commitment, '0x32a3c9e391cad49a5d158c75f13b1211590c3774aed7701b5f10dd666df0e048');

  const leaf = transparentDepositLeafV3(token, 100n, commitment);
  assert.equal(leaf, '0x529c58719eeacfd715d5c3c2de58dbc8a1e136a31544942d25ca91fdb326c4b0');
  assert.notEqual(transparentDepositLeafV3(token, 101n, commitment), leaf);

  const locked = transparentNoteCommitmentV3({
    ...note,
    lock: '0x000000000000000000000000000000000000beef',
    lockId: '0x' + '01'.padStart(64, '0'),
  });
  assert.equal(locked, '0x140978a548c3ccb4605bc9d909833f35dc7b708bff25afa4e45f6de501695ff1');
  assert.notEqual(locked, commitment);
  assert.notEqual(
    transparentNoteCommitmentV3({
      ...note,
      lock: '0x000000000000000000000000000000000000beef',
      lockId: '0x' + '02'.padStart(64, '0'),
    }),
    locked,
  );

  const nullifier = transparentNullifierV3(leaf, '0x' + '05'.padStart(64, '0'), 0);
  assert.equal(nullifier, '0xc7529efb31e01f7fe8ec917b375533427abf6c935a6fc090151842104203a75a');
  assert.equal(nullifier, transparentNullifierV3(leaf, '0x' + '05'.padStart(64, '0'), 0));
  assert.notEqual(nullifier, transparentNullifierV3(leaf, '0x' + '05'.padStart(64, '0'), 1));
  assert.throws(() => transparentNullifierV3(leaf, '0x' + '05'.padStart(64, '0'), -1), /leafIndex/);
});

test('v3 note and lock validation rejects malformed inputs', () => {
  assert.throws(() => transparentNoteCommitmentV3({ ...note, amount: 0n }), /amount/);
  assert.throws(() => transparentNoteCommitmentV3({ ...note, ownerKey: '0x1234' }), /32-byte/);
  assert.throws(() => transparentNoteCommitmentV3({ ...note, token: '0x1234' }), /address/);
  assert.throws(
    () => transparentNoteCommitmentV3({ ...note, lockId: '0x' + '01'.padStart(64, '0') }),
    /lockId must be zero/,
  );
});

test('v3 spend public inputs encode lock and lockId', () => {
  const root = '0x' + '11'.repeat(32);
  const nullifier = '0x' + '22'.repeat(32);
  const aspRoot = '0x' + '33'.repeat(32);
  const out = '0x' + '44'.repeat(32);
  const lock = '0xbeef00000000000000000000000000000000beef';
  const lockId = '0x' + '07'.repeat(32);

  const inPool = encodeSpendPublicInputsV3({ root, nullifier, aspRoot, outputLeaf0: out });
  assert.equal(inPool.length, SPEND_PUBLIC_INPUT_COUNT_V3);
  assert.equal(inPool[3], out);
  assert.equal(inPool[4], '0x' + '00'.repeat(32));
  assert.equal(inPool[9], '0x' + '00'.repeat(32));
  assert.equal(inPool[10], '0x' + '00'.repeat(32));
  assert.equal(inPool[11], '0x' + '00'.repeat(32));

  const locked = encodeSpendPublicInputsV3({
    root,
    nullifier,
    aspRoot,
    outputLeaf0: out,
    lock,
    lockId,
    depositLeafIndex: 7,
  });
  assert.equal(locked[9], '0x' + lock.slice(2).padStart(64, '0'));
  assert.equal(locked[10], lockId);
  assert.equal(locked[11], '0x' + '07'.padStart(64, '0'));

  const recipient = '0xbeef00000000000000000000000000000000beef';
  const relayer = '0xcafe00000000000000000000000000000000cafe';
  const exit = encodeSpendPublicInputsV3({
    root,
    nullifier,
    aspRoot,
    outputLeaf0: out,
    withdrawAmount: 40n,
    recipient,
    fee: 5n,
    relayer,
  });
  assert.equal(exit[5], '0x' + (40n).toString(16).padStart(64, '0'));
  assert.equal(exit[6], '0x' + recipient.slice(2).padStart(64, '0'));
  assert.equal(exit[7], '0x' + (5n).toString(16).padStart(64, '0'));
  assert.equal(exit[8], '0x' + relayer.slice(2).padStart(64, '0'));

  assert.throws(() => encodeSpendPublicInputsV3({ root, nullifier, aspRoot, withdrawAmount: 10n }), /recipient/);
  assert.throws(() => encodeSpendPublicInputsV3({ root, nullifier, aspRoot, lockId }), /lockId must be zero/);
  assert.throws(() => encodeSpendPublicInputsV3({ root, nullifier, aspRoot, lock, lockId }), /depositLeafIndex/);
  assert.throws(() => encodeSpendPublicInputsV3({ root, nullifier, aspRoot, lock, lockId: '0x' + '00'.repeat(32), depositLeafIndex: 1 }), /lockId is required/);
  assert.throws(() => encodeSpendPublicInputsV3({ root, nullifier, aspRoot, lock, lockId: '0x1234', depositLeafIndex: 1 }), /32-byte/);
  assert.throws(() => encodeSpendPublicInputsV3({ root, nullifier, aspRoot, depositLeafIndex: 1 }), /depositLeafIndex must be zero/);
});

test('v3 tree uses the same depth-24 zero-leaf construction', () => {
  const empty = createTransparentNoteTree();
  assert.equal(empty.root(), '0xcdc72595f74c7b1043d0e1ffbab734648c838dfb0527d971b602bc216c9619ef');
  const tree = createTransparentNoteTree(4);
  const leaf = transparentDepositLeafV3(token, 100n, transparentNoteCommitmentV3(note));
  assert.equal(tree.insert(leaf), 0);
  assert.equal(tree.path(0).length, 4);
});
