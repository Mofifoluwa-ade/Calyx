import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SPEND_PUBLIC_INPUT_COUNT,
  TRANSPARENT_NOTE_VERSION,
  createTransparentNoteTree,
  encodeSpendPublicInputs,
  transparentNoteCommitment,
  transparentNullifier,
} from '../dist/index.js';

const token = '0x1111111111111111111111111111111111111111';
const ownerKey = '0x' + '07'.padStart(64, '0');
const blinding = '0x' + '0b'.padStart(64, '0');
const kind = '0x' + '00'.repeat(32);
const note = { token, amount: 100n, ownerKey, blinding, kind };

test('transparent note commitment matches the fixed pool vector', () => {
  assert.equal(TRANSPARENT_NOTE_VERSION, 2);
  const commitment = transparentNoteCommitment(note);
  // Also asserted by contracts/test/ShieldedPool.t.sol.
  assert.equal(commitment, '0x7d477676e8fc35b1efe6d344c6988e40bcb41db1ec58bd80ca2c9070f97ecfb8');
  assert.notEqual(
    commitment,
    transparentNoteCommitment({ ...note, amount: 101n }),
  );
  assert.notEqual(
    commitment,
    transparentNoteCommitment({ ...note, ownerKey: '0x' + '08'.padStart(64, '0') }),
  );
  assert.throws(() => transparentNoteCommitment({ ...note, amount: 0n }), /amount/);
  assert.throws(() => transparentNoteCommitment({ ...note, ownerKey: '0x1234' }), /32-byte/);
  assert.throws(() => transparentNoteCommitment({ ...note, token: '0x1234' }), /address/);
});

test('transparent nullifier is deterministic and index-bound', () => {
  const commitment = transparentNoteCommitment(note);
  const spendingKey = '0x' + '05'.padStart(64, '0');
  const first = transparentNullifier(commitment, spendingKey, 0);
  assert.equal(first, transparentNullifier(commitment, spendingKey, 0));
  assert.notEqual(first, transparentNullifier(commitment, spendingKey, 1));
  assert.throws(() => transparentNullifier(commitment, spendingKey, -1), /leafIndex/);
});

test('spend public inputs encode in-pool outputs and public exits', () => {
  const root = '0x' + '11'.repeat(32);
  const nullifier = '0x' + '22'.repeat(32);
  const aspRoot = '0x' + '33'.repeat(32);
  const out = '0x' + '44'.repeat(32);
  const inPool = encodeSpendPublicInputs({ root, nullifier, aspRoot, outputCommitment0: out });
  assert.equal(inPool.length, SPEND_PUBLIC_INPUT_COUNT);
  assert.equal(inPool[3], out);
  assert.equal(inPool[4], '0x' + '00'.repeat(32));
  assert.equal(inPool[5], '0x' + '00'.repeat(32));
  assert.equal(inPool[6], '0x' + '00'.repeat(32));
  assert.equal(inPool[8], '0x' + '00'.repeat(32));

  const recipient = '0xbeef00000000000000000000000000000000beef';
  const relayer = '0xcafe00000000000000000000000000000000cafe';
  const exit = encodeSpendPublicInputs({
    root,
    nullifier,
    aspRoot,
    outputCommitment0: out,
    withdrawAmount: 40n,
    recipient,
    fee: 5n,
    relayer,
  });
  assert.equal(exit[5], '0x' + (40n).toString(16).padStart(64, '0'));
  assert.equal(exit[6], '0x' + recipient.slice(2).padStart(64, '0'));
  assert.equal(exit[7], '0x' + (5n).toString(16).padStart(64, '0'));
  assert.equal(exit[8], '0x' + relayer.slice(2).padStart(64, '0'));

  assert.throws(() => encodeSpendPublicInputs({ root, nullifier, aspRoot, withdrawAmount: 10n }), /recipient/);
  assert.throws(() => encodeSpendPublicInputs({ root, nullifier, aspRoot, withdrawAmount: 10n, recipient, fee: 1n }), /relayer/);
  assert.throws(() => encodeSpendPublicInputs({ root, nullifier, aspRoot, withdrawAmount: 10n, recipient: '0x0000000000000000000000000000000000000000' }), /recipient/);
  assert.throws(() => encodeSpendPublicInputs({ root, nullifier, aspRoot, recipient }), /recipient must be empty/);
  assert.throws(() => encodeSpendPublicInputs({ root, nullifier, aspRoot, fee: 1n, relayer }), /fee requires/);
});

test('transparent Merkle tree matches the pool depth-24 zero root', () => {
  const empty = createTransparentNoteTree();
  assert.equal(empty.root(), '0xcdc72595f74c7b1043d0e1ffbab734648c838dfb0527d971b602bc216c9619ef');
  assert.equal(empty.path(0).length, 24);

  const tree = createTransparentNoteTree(4);
  const leafA = transparentNoteCommitment(note);
  const leafB = transparentNoteCommitment({ ...note, amount: 200n });
  assert.equal(tree.insert(leafA), 0);
  assert.equal(tree.insert(leafB), 1);
  assert.equal(tree.size, 2);
  assert.equal(tree.path(0).length, 4);
  assert.equal(tree.path(0)[0], leafB);
  assert.equal(tree.path(1)[0], leafA);
});
