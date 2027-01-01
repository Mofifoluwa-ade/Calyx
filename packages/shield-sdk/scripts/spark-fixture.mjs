// Run with `node packages/shield-sdk/scripts/spark-fixture.mjs` from the repo root.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildPoseidon } from 'circomlibjs';
import { keccak256, toHex } from 'viem';

const source = new URL('../../../node_modules/circomlibjs/src/poseidon_constants_opt.json', import.meta.url);
const target = new URL('../../../contracts/test/fixtures/', import.meta.url);
const constants = JSON.parse(readFileSync(source, 'utf8'));
const encode = n => toHex(BigInt(n), { size: 32 }).slice(2);
const words = ['C', 'M', 'P', 'S'].flatMap(k => constants[k][7].flat());
const data = '0x' + words.map(encode).join('');
if (words.length !== 1368 || keccak256(data) !== '0x4d20a0264ea02f38ec4cc1caa8f7cf590491ad30a591c15d059205fd36f9e984') {
  throw new Error('Unexpected circomlibjs Poseidon(8) parameters');
}
writeFileSync(new URL('spark-t9.hex', target), data + '\n');

const poseidon = await buildPoseidon();
const hash = (...inputs) => poseidon.F.toObject(poseidon(inputs.concat(Array(8 - inputs.length).fill(0n))));
const scope = hash(401n, 91342n, BigInt('0x' + '11'.repeat(20)), BigInt('0x' + '33'.repeat(20)));
const inner = hash(403n, scope, 100n, hash(402n, scope, 7n), 11n, 0n, 0n, 0n);
const leaf = hash(404n, scope, 100n, inner, 0n, 0n);
const zeros = [0n];
for (let i = 0; i < 24; ++i) zeros.push(hash(405n, BigInt(i), zeros[i], zeros[i]));
const roots = [];
const leaves = [leaf, 2n, 3n, 4n, 5n];
for (let count = 1; count <= leaves.length; ++count) {
  let row = leaves.slice(0, count);
  for (let level = 0; level < 24; ++level) {
    if (row.length % 2) row.push(zeros[level]);
    row = Array.from({ length: row.length / 2 }, (_, i) => hash(405n, BigInt(level), row[2*i], row[2*i+1]));
  }
  roots.push(row[0]);
}
writeFileSync(new URL('spark-vectors.hex', target), '0x' + [scope, inner, leaf, zeros[24], ...roots].map(encode).join('') + '\n');
