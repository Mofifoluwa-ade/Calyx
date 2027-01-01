import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { concatHex, keccak256, zeroHash } from 'viem';
import { packMatrix, packProfile4Groups } from './matrix.mjs';

test('matrix chunks preserve witness blocks, coefficients, all entries and order', t => {
  const dir = mkdtempSync(join(tmpdir(), 'calyx-matrix-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const write = (name, data) => writeFileSync(join(dir, name + '.txt'), data);
  write('meta', 'm 17\nm_0 19\nw1_size 131072\nnum_public_inputs 20\nentries_a 1\nentries_b 1\nentries_c 15000');
  write('values', '1\n2');
  write('a', '0 131072 0');
  write('b', '1 2 1');
  write('c', Array.from({ length: 15000 }, (_, i) => `${i} ${i} 1`).join('\n'));
  const { head, stages } = packMatrix(dir);
  assert.equal(stages.length, 2);
  let expected = head, count = 0;
  for (const { next, chunk } of stages) {
    assert.equal(expected, keccak256(concatHex([next, chunk])));
    expected = next;
    const data = Buffer.from(chunk.slice(2), 'hex');
    for (let p = 0; p < data.length;) {
      const value = BigInt('0x' + data.subarray(p, p + 32).toString('hex'));
      const n = data.readUInt16BE(p + 32);
      p += 34;
      for (let i = 0; i < n; ++i, ++count, p += 7) {
        const actual = [value, data[p], data.readUIntBE(p + 1, 3), data.readUIntBE(p + 4, 3)];
        assert.deepEqual(actual, count === 0 ? [1n, 4, 0, 0] : count === 1 ? [2n, 1, 1, 2] : [2n, 2, count - 2, count - 2]);
      }
    }
  }
  assert.equal(count, 15002);
  assert.equal(expected, zeroHash);
  write('b', '1 262144 1');
  assert.throws(() => packMatrix(dir), /Invalid matrix/);
  write('b', '1 1 1\n2 2 1');
  assert.throws(() => packMatrix(dir), /Incomplete matrix/);
});


test('profile 4 dense descriptors, merged templates and chain', () => {
  const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
  const groups = new Map([
    [7n, [[0, 5, 7], [3, 300, 200], [8, 2, 3], [20, 2, 3], [11, 4, 5], [17, 4, 5]]],
    [P - 1n, [[1, 5, 7], [8, 2, 3], [20, 2, 3]]],
  ]);
  const { head, stages } = packProfile4Groups(groups);
  assert.equal(stages.length, 1);
  assert.equal(head, keccak256(concatHex([stages[0].next, stages[0].chunk])));
  assert.equal(stages[0].next, zeroHash);
  const data = Buffer.from(stages[0].chunk.slice(2), 'hex');
  assert.equal(data.readUInt16BE(0), 2);
  assert.equal(data.readUInt16BE(2), 2);
  assert.deepEqual([...Array(2)].map((_, i) => data.readUInt16BE(4 + i * 2)), [5, 300]);
  assert.deepEqual([...Array(2)].map((_, i) => data.readUInt16BE(8 + i * 2)), [7, 200]);
  assert.equal(data.length, 114);
  // First record: value 7, tags 0, 3, 24, 25. Residual entries are dense
  // (row 0, col 0) and (row 1, col 1); merged templates keep 8-bit/16-bit
  // local coordinates.
  assert.equal(BigInt('0x' + data.subarray(12, 44).toString('hex')), 7n);
  assert.equal(data[44], 4);
  assert.deepEqual([...data.subarray(45, 57)], [0, 0, 1, 0x00, 0x00, 0x00, 3, 0, 1, 0x00, 0x10, 0x01]);
  assert.deepEqual([...data.subarray(57, 69)], [24, 0, 1, 0x00, 0x02, 0x03, 25, 0, 1, 0x00, 0x04, 0x05]);
  // Second record: value P-1, dense tag 1 and merged template tag 24.
  assert.equal(BigInt('0x' + data.subarray(69, 101).toString('hex')), P - 1n);
  assert.equal(data[101], 2);
  assert.deepEqual([...data.subarray(102, 114)], [1, 0, 1, 0x00, 0x00, 0x00, 24, 0, 1, 0x00, 0x02, 0x03]);
  assert.throws(() => packProfile4Groups(new Map([[1n, [[6, 0, 0]]]])), /Unknown profile 4 template pattern/);
  assert.throws(() => packProfile4Groups(new Map([[1n, [[8, 0, 0], [20, 0, 0], [20, 0, 0]]]])), /Duplicate/);
  assert.throws(() => packProfile4Groups(new Map([[1n, [[8, 468, 0], [20, 468, 0]]]])), /template entry/);
});

test('profile 4 splits records into hash-chained chunks', () => {
  const groups = new Map();
  for (let i = 0; i < 3000; ++i) groups.set(BigInt(i + 1), [[8, i % 468, i % 256], [20, i % 468, i % 256]]);
  const { head, stages } = packProfile4Groups(groups);
  assert.ok(stages.length >= 2);
  let expected = head;
  for (const { next, chunk } of stages) {
    assert.equal(expected, keccak256(concatHex([next, chunk])));
    const size = (chunk.length - 2) / 2;
    assert.ok(size <= 94656);
    expected = next;
  }
  assert.equal(expected, zeroHash);
  // Only the first chunk carries descriptor tables; later chunks start
  // with zero row/column counts.
  assert.equal(Buffer.from(stages[1].chunk.slice(2, 10), 'hex').readUInt32BE(0), 0);
});

test('profile 4 rejects residual records that spill past chunk zero', () => {
  const groups = new Map();
  for (let i = 0; i < 3000; ++i) groups.set(BigInt(i + 1), [[8, i % 468, i % 256], [20, i % 468, i % 256]]);
  groups.set(999999n, [[0, 5, 7]]);
  assert.throws(() => packProfile4Groups(groups), /residual entries must fit in the first chunk/);
});
