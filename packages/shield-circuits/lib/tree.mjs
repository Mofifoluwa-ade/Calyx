import { buildPoseidon } from 'circomlibjs';

export const TREE_DEPTH = 24;
export const ZERO_LEAF = 0n;

let poseidonPromise;
export async function poseidon() {
  poseidonPromise ??= buildPoseidon();
  const p = await poseidonPromise;
  return (inputs) => p.F.toObject(p(inputs.map((value) => BigInt(value))));
}

/** Sparse Poseidon Merkle tree mirror, matching circuits/merkle.circom. */
export async function createTree(depth = TREE_DEPTH) {
  const hash = await poseidon();
  const zeros = [ZERO_LEAF];
  for (let i = 0; i < depth; i += 1) zeros.push(hash([zeros[i], zeros[i]]));
  const layers = Array.from({ length: depth + 1 }, () => new Map());
  let size = 0;

  const node = (level, index) => layers[level].get(index) ?? zeros[level];

  return {
    depth,
    zeros,
    get size() {
      return size;
    },
    insert(leaf) {
      const index = size;
      if (index >= 2 ** depth) throw new Error('Tree is full.');
      size += 1;
      layers[0].set(index, BigInt(leaf));
      let current = index;
      for (let level = 0; level < depth; level += 1) {
        const parent = current >> 1;
        const left = node(level, parent * 2);
        const right = node(level, parent * 2 + 1);
        layers[level + 1].set(parent, hash([left, right]));
        current = parent;
      }
      return index;
    },
    root() {
      return node(depth, 0);
    },
    path(index) {
      const pathElements = [];
      let current = index;
      for (let level = 0; level < depth; level += 1) {
        pathElements.push(node(level, current ^ 1));
        current >>= 1;
      }
      return pathElements;
    },
  };
}
