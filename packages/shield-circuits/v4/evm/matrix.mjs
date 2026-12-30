import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bytesToHex, concatHex, keccak256, zeroHash } from 'viem';
import { SPARK_FIELD } from '../../../shield-sdk/dist/sparkField.js';

// Template tags in profile 4 collapse every copy of a repeated section and
// sum the runtime factors for tags that share one local coordinate. The keys
// are the sorted profile-3 template tags at a coordinate; the values are the
// profile-4 tag numbers. A new circuit template shape needs a new profile.
export const PROFILE4_PATTERNS = new Map([
  ['8,20', 24],
  ['11,17', 25],
  ['6,7,18,19', 26],
  ['9,10,15,16', 27],
  ['14,23', 28],
  ['10,16', 29],
  ['9,15', 30],
  ['7,19', 31],
  ['6,18', 32],
  ['8,11,17,20', 33],
]);

// Big-endian row and column indices match the native final-claim evaluator.
// Every triple is included, including constants, public inputs and padding
// constraints. Only the verifier build, never a proof, selects this digest.
export function packMatrix(dir, mode = 2) {
  const profile = mode === true ? 3 : !mode ? 2 : mode;
  if (![2, 3, 4].includes(profile)) throw new Error('Unsupported matrix profile.');
  const compact = profile >= 3;
  const lines = name => readFileSync(join(dir, name + '.txt'), 'utf8').trim().split(/\r?\n/);
  const meta = Object.fromEntries(lines('meta').map(line => line.split(' ', 2)));
  const cols = Number(meta.m), rows = Number(meta.m_0), split = Number(meta.w1_size);
  if (Number(meta.num_public_inputs) !== 20 || ![cols, rows].every(n => Number.isInteger(n) && n >= 1 && n <= 24) ||
      !Number.isSafeInteger(split) || split <= 20 || split > 2 ** cols) throw new Error('Unsupported circuit dimensions.');
  const values = lines('values').map(BigInt);
  const groups = new Map();
  if (compact && (cols !== 15 || rows !== 15 || split !== 16100 || Number(meta.num_constraints) !== 31478 ||
      Number(meta.num_witnesses) !== 32177)) throw Error('Wrong compact matrix shape.');
  const copies = Array.from({ length: 60 }, () => []);
  function append(value, entry) {
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(entry);
  }
  for (const [tag, name] of ['a', 'b', 'c'].entries()) {
    const triples = lines(name);
    if (triples.length !== Number(meta['entries_' + name])) throw new Error('Incomplete matrix.');
    for (const line of triples) {
      const parts = line.split(' ').map(Number);
      const [row, column, v] = parts;
      const block = column >= split;
      const col = column - (block ? split : 0);
      if (parts.length !== 3 || !parts.every(Number.isSafeInteger) || row < 0 || row >= 2 ** rows ||
          col < 0 || col >= 2 ** cols || values[v] === undefined || values[v] < 0n || values[v] >= SPARK_FIELD) {
        throw new Error('Invalid matrix entry.');
      }
      if (!compact) {
        append(values[v], [tag + (block ? 4 : 0), row, col]);
        continue;
      }
      const slot = row >> 9;
      const layer = tag + (block ? 3 : 0);
      if (row >= 31478 || column >= 32177) throw Error('Out of bounds compact entry.');
      if (slot > 0 && slot <= 59 && (row & 511) < 468) {
        if (column !== 0 && col >> 8 !== slot) throw Error('Unexpected cross-slot column.');
        copies[slot].push([column === 0 ? 6 + tag : layer, row & 511, col & 255, v]);
      } else {
        append(values[v], [layer, row, col]);
      }
    }
  }
  if (compact) {
    // Compare complete multisets, including coefficient ids and duplicates.
    // An unequal copy must stop the build, never be dropped as padding.
    for (const [first, last, offset] of [[1, 34, 6], [35, 59, 15]]) {
      const expected = JSON.stringify(copies[first].sort());
      for (let k = first; k <= last; k++) {
        if (copies[k].length !== 4860 || JSON.stringify(copies[k].sort()) !== expected) {
          throw Error(`Matrix template mismatch at slot ${k}`);
        }
      }
      for (const [layer, row, col, v] of copies[first]) append(values[v], [offset + layer, row, col]);
    }
  }
  if (profile === 4) return packProfile4Groups(groups);
  const width = compact ? 2 : 3;
  const stride = 1 + width * 2;
  const chunks = [];
  const buf = Buffer.alloc((compact ? 94 : 80) * 1024);
  let pos = 0;
  function flush() {
    chunks.push(bytesToHex(buf.subarray(0, pos)));
    pos = 0;
  }
  for (const [value, entries] of groups) {
    for (let i = 0; i < entries.length;) {
      if (pos + 34 + stride > buf.length) flush();
      const count = Math.min(entries.length - i, Math.floor((buf.length - pos - 34) / stride));
      buf.write(value.toString(16).padStart(64, '0'), pos, 32, 'hex');
      buf.writeUInt16BE(count, pos + 32);
      pos += 34;
      for (let j = 0; j < count; ++j) {
        const [tag, row, col] = entries[i++];
        buf[pos] = tag;
        buf.writeUIntBE(row, pos + 1, width);
        buf.writeUIntBE(col, pos + 1 + width, width);
        pos += stride;
      }
    }
  }
  if (pos) flush();
  let head = zeroHash;
  const stages = chunks.reverse().map(chunk => {
    const next = head;
    head = keccak256(concatHex([next, chunk]));
    return { next, chunk };
  }).reverse();
  return { head, stages };
}


// Profile 4 groups each coefficient value into runs of one tag. Template
// entries collapse same-coordinate copies and use the merged factor tags
// above. Residual entries use dense row/column indices; chunk zero carries
// both descriptor tables and every chunk starts with its own row/column
// counts (subsequent chunks carry zero). The caller has already verified
// every template copy and the matrix shape. Build-time checks here are the
// bounds validation for the compact evaluator; chunks are fixed by the
// hash chain under the pinned matrix head.
export function packProfile4Groups(groups) {
  const patternEntries = [];
  const rows = new Set();
  const cols = new Set();
  for (const [value, entries] of groups) {
    if (value < 0n || value >= SPARK_FIELD) throw Error('Invalid profile 4 coefficient.');
    const residual = [];
    const coordinates = new Map();
    for (const [tag, row, col] of entries) {
      if (!Number.isInteger(tag) || tag < 0 || tag > 23 || !Number.isInteger(row) || row < 0 || row >= 32768 ||
          !Number.isInteger(col) || col < 0 || col >= 32768) throw Error('Invalid profile 4 entry.');
      if (tag < 6) {
        residual.push([tag, row, col]);
        rows.add(row);
        cols.add(col);
      } else {
        if (row >= 468 || col >= 256) throw Error('Invalid profile 4 template entry.');
        const key = `${row},${col}`;
        if (!coordinates.has(key)) coordinates.set(key, { row, col, tags: [] });
        coordinates.get(key).tags.push(tag);
      }
    }
    const combined = residual.slice();
    for (const { row, col, tags } of coordinates.values()) {
      tags.sort((a, b) => a - b);
      if (new Set(tags).size !== tags.length) throw Error('Duplicate profile 4 template tag.');
      const key = tags.join(',');
      const tag = PROFILE4_PATTERNS.get(key);
      if (tag === undefined) throw Error(`Unknown profile 4 template pattern ${key}.`);
      combined.push([tag, row, col]);
    }
    combined.sort((a, b) => a[0] - b[0]);
    const runs = [];
    for (const entry of combined) {
      if (!runs.length || runs[runs.length - 1].tag !== entry[0]) {
        runs.push({ tag: entry[0], entries: [] });
      }
      runs[runs.length - 1].entries.push(entry);
    }
    if (runs.length === 0 || runs.length > 255) throw Error('Invalid profile 4 run count.');
    patternEntries.push({ value, runs });
  }
  if (rows.size > 4096 || cols.size > 4096) throw Error('Profile 4 descriptor table exceeds 12 bits.');
  const rowList = [...rows].sort((a, b) => a - b);
  const colList = [...cols].sort((a, b) => a - b);
  if ((rowList.length && rowList[rowList.length - 1] > 0xffff)
      || (colList.length && colList[colList.length - 1] > 0xffff)) {
    throw Error('Profile 4 descriptor exceeds 16 bits.');
  }
  const rowIndex = new Map(rowList.map((value, index) => [value, index]));
  const colIndex = new Map(colList.map((value, index) => [value, index]));
  // A slightly smaller target than WhirStages.MAX_CHUNK leaves headroom and
  // reproduces the reviewed two-chunk layout (94,642 + 41,299 bytes).
  const maxChunk = 94656;
  const header = Buffer.alloc(4 + rowList.length * 2 + colList.length * 2);
  header.writeUInt16BE(rowList.length, 0);
  header.writeUInt16BE(colList.length, 2);
  for (let i = 0; i < rowList.length; ++i) header.writeUInt16BE(rowList[i], 4 + i * 2);
  for (let i = 0; i < colList.length; ++i) {
    header.writeUInt16BE(colList[i], 4 + rowList.length * 2 + i * 2);
  }
  if (header.length > maxChunk) throw Error('Profile 4 descriptor header exceeds chunk limit.');
  const chunks = [];
  let buf = Buffer.alloc(maxChunk);
  let pos = 0;
  header.copy(buf, pos);
  pos += header.length;
  for (const { value, runs } of patternEntries) {
    let size = 33;
    for (const { tag, entries: run } of runs) {
      if (!run.length || run.length > 0xffff) throw Error('Invalid profile 4 run length.');
      size += 3 + run.length * 3;
    }
    if (size > maxChunk - 4) throw Error('Profile 4 record exceeds chunk limit.');
    if (pos + size > maxChunk) {
      chunks.push(buf.subarray(0, pos));
      buf = Buffer.alloc(maxChunk);
      buf.writeUInt32BE(0, 0);
      pos = 4;
    }
    // Later chunks carry zero descriptor counts; the evaluator allocates
    // dense row/column weights only for the first chunk. Residual records
    // must therefore fit in chunk zero.
    if (chunks.length > 0 && runs.some(run => run.tag < 6)) {
      throw Error('Profile 4 residual entries must fit in the first chunk.');
    }
    buf.write(value.toString(16).padStart(64, '0'), pos, 32, 'hex');
    buf[pos + 32] = runs.length;
    pos += 33;
    for (const { tag, entries: run } of runs) {
      buf[pos] = tag;
      buf.writeUInt16BE(run.length, pos + 1);
      pos += 3;
      for (const [, row, col] of run) {
        let packed;
        if (tag < 6) {
          const r = rowIndex.get(row);
          const c = colIndex.get(col);
          if (!Number.isInteger(r) || r >= 4096 || !Number.isInteger(c) || c >= 4096) {
            throw Error('Invalid profile 4 dense index.');
          }
          packed = (r << 12) | c;
        } else {
          packed = (row << 8) | col;
        }
        buf.writeUIntBE(packed, pos, 3);
        pos += 3;
      }
    }
  }
  if (pos) chunks.push(buf.subarray(0, pos));
  if (!chunks.length) throw Error('Empty profile 4 matrix.');
  if (chunks.some(chunk => !chunk.length || chunk.length > maxChunk)) throw Error('Invalid profile 4 chunk.');
  let head = zeroHash;
  const stages = chunks.reverse().map(chunk => {
    const hex = bytesToHex(chunk);
    const next = head;
    head = keccak256(concatHex([next, hex]));
    return { next, chunk: hex };
  }).reverse();
  return { head, stages };
}
