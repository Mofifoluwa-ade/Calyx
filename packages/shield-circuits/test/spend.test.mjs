import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as snarkjs from 'snarkjs';
import { createTree, poseidon } from '../lib/tree.mjs';

const build = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../build');
const wasm = path.join(build, 'spend_js/spend.wasm');
const zkey = path.join(build, 'spend_final.zkey');
// snarkjs keeps bn128 worker threads alive; stop them so the test process exits.
after(async () => {
  await globalThis.curve_bn128?.terminate();
});

const vkey = JSON.parse(readFileSync(path.join(build, 'spend_vkey.json'), 'utf8'));

async function scenario() {
  const hash = await poseidon();
  const tree = await createTree();
  tree.insert(hash([7n, 7n]));
  const note = { token: 0xabcn, amount: 10_000_000n, spendingKey: 0x5ec12e7n, blinding: 0x77n, kind: 0n };
  const commitment = hash([note.token, note.amount, hash([note.spendingKey]), note.blinding, note.kind]);
  const leafIndex = tree.insert(commitment);
  const input = {
    root: tree.root(),
    nullifierHash: hash([commitment, note.spendingKey, BigInt(leafIndex)]),
    token: note.token,
    amount: note.amount,
    extDataHash: 99n,
    spendingKey: note.spendingKey,
    blinding: note.blinding,
    kind: note.kind,
    leafIndex: BigInt(leafIndex),
    pathElements: tree.path(leafIndex),
  };
  return { input, tree, hash };
}

test('a note owner can prove membership and the proof verifies', async () => {
  const { input } = await scenario();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasm, zkey);
  assert.equal(await snarkjs.groth16.verify(vkey, publicSignals, proof), true);
  assert.deepEqual(publicSignals, [input.root, input.nullifierHash, input.token, input.amount, input.extDataHash].map(String));
});

test('changing a public signal after proving fails verification', async () => {
  const { input } = await scenario();
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasm, zkey);
  for (let i = 0; i < publicSignals.length; i += 1) {
    const changed = [...publicSignals];
    changed[i] = (BigInt(changed[i]) + 1n).toString();
    assert.equal(await snarkjs.groth16.verify(vkey, changed, proof), false, `signal ${i}`);
  }
});

test('a different spending key cannot produce a witness', async () => {
  const { input } = await scenario();
  await assert.rejects(() => snarkjs.groth16.fullProve({ ...input, spendingKey: input.spendingKey + 1n }, wasm, zkey));
});

test('a note that is not in the tree cannot produce a witness', async () => {
  const { input } = await scenario();
  await assert.rejects(() => snarkjs.groth16.fullProve({ ...input, blinding: input.blinding + 1n }, wasm, zkey));
});

test('a wrong nullifier or a lie about the amount cannot produce a witness', async () => {
  const { input } = await scenario();
  await assert.rejects(() => snarkjs.groth16.fullProve({ ...input, nullifierHash: input.nullifierHash + 1n }, wasm, zkey));
  await assert.rejects(() => snarkjs.groth16.fullProve({ ...input, amount: input.amount + 1n }, wasm, zkey));
});

test('amounts above 128 bits are rejected', async () => {
  const { input } = await scenario();
  await assert.rejects(() => snarkjs.groth16.fullProve({ ...input, amount: 2n ** 128n }, wasm, zkey));
});
