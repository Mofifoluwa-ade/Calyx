import { sparkScope, type SparkPool } from './sparkSpend.js';
import { sparkTree } from './sparkWallet.js';
import type { Hex } from 'viem';

export type ScreeningDecision = {
  index: number;
  leaf: bigint;
  status: 'approved' | 'blocked' | 'pending';
};

/** Decisions must come from a designated operator. Bind them to a canonical
 * public snapshot; never request a user's individual membership path. */
export function buildScreeningSnapshot(config: SparkPool, snapshot: {
  blockNumber: bigint; hash: Hex; leaves: readonly bigint[];
}, review: {
  scope: bigint; blockNumber: bigint; hash: Hex; decisions: readonly ScreeningDecision[];
}) {
  if (review.scope !== sparkScope(config) || review.blockNumber !== snapshot.blockNumber ||
      review.hash !== snapshot.hash || !/^0x[0-9a-f]{64}$/i.test(snapshot.hash)) {
    throw Error('Screening review belongs to another snapshot.');
  }
  const approved = Array<boolean>(snapshot.leaves.length).fill(false);
  const seen = new Set<number>();
  for (const { index, leaf, status } of review.decisions) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= approved.length || seen.has(index) ||
        !leaf || snapshot.leaves[index] !== leaf || !['approved', 'blocked', 'pending'].includes(status)) {
      throw Error('Invalid screening decision.');
    }
    seen.add(index);
    approved[index] = status === 'approved';
  }
  const poolRoot = sparkTree(snapshot.leaves).root;
  const aspRoot = sparkTree(snapshot.leaves.map((leaf, i) => approved[i] ? leaf : 0n), 'asp').root;
  return { poolRoot, aspRoot, approved, blockNumber: snapshot.blockNumber, hash: snapshot.hash };
}
