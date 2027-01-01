/** Local v4 wallet. Feed only canonical, confirmed events from one pinned
 * chain/pool/token. Rebuild from a new snapshot on a reorg. */
import { type Hex } from 'viem';
import { encryptNote, randomFieldElement, tryDecryptNote, viewingPublicKey } from './notes.js';
import { fieldToHex, assertField } from './sparkField.js';
import { poseidon8 } from './sparkPoseidon.js';
import {
  SPARK_DEPTH, sparkNote, sparkNullifier, sparkOwner, sparkParent, sparkScope,
  type SparkFunding, type SparkNote, type SparkPool,
} from './sparkSpend.js';

export interface SparkWalletKeys {
  spendingKey: bigint;
  noteViewingKey: Hex;
}
export interface SparkDelivery {
  version: 4;
  leaf: bigint;
  ciphertext: Hex;
}

// All three domains use the same empty subtree convention. Computing these
// hashes again on every rescan dominates the cost for small wallets.
const emptyRoots = [0n];
function emptyAt(level: number) {
  while (emptyRoots.length <= level) {
    const i = emptyRoots.length - 1;
    emptyRoots.push(sparkParent(i, emptyRoots[i], emptyRoots[i]));
  }
  return emptyRoots[level];
}

export function sparkRecipient(config: SparkPool, keys: SparkWalletKeys) {
  const scope = sparkScope(config);
  return { scope, ownerKey: sparkOwner(scope, keys.spendingKey), viewingKey: viewingPublicKey(keys.noteViewingKey) };
}

export function prepareSparkOutput(config: SparkPool, recipient: ReturnType<typeof sparkRecipient>, amount: bigint, funding?: SparkFunding) {
  const scope = sparkScope(config);
  if (recipient.scope !== scope) throw new Error('Recipient belongs to another pool.');
  if (funding && (!BigInt(funding.lock) || funding.amount !== amount)) throw new Error('Wrong funding terms.');
  const note = { ...funding, amount, ownerKey: recipient.ownerKey, blinding: randomFieldElement(), kind: funding?.kind ?? 0n };
  const { commitment, leaf } = sparkNote(scope, note);
  const ciphertext = encryptNote({ ...note, token: BigInt(config.token) }, recipient.viewingKey);
  return { note, commitment, delivery: { version: 4, leaf, ciphertext } satisfies SparkDelivery };
}

/** Pool and eligibility snapshots share original positions. A missing ASP
 * entry is an empty leaf, so rejecting an input never shifts another index. */
export function sparkTree(leaves: readonly bigint[], tree: 'pool' | 'asp' | 'mature' = 'pool') {
  if (leaves.length > 2 ** SPARK_DEPTH) throw new Error('Tree capacity exceeded.');
  const layers = [Array.from(leaves, (leaf, i) => {
    assertField(leaf);
    if (tree === 'pool' && !leaf) throw new Error('Missing pool leaf.');
    if (tree === 'pool' || !leaf) return leaf;
    return poseidon8([tree === 'asp' ? 406n : 407n, BigInt(i), leaf]);
  })];
  for (let level = 0; level < SPARK_DEPTH; level++) {
    const row = layers[level];
    const zero = emptyAt(level);
    layers.push(Array.from({ length: Math.ceil(row.length / 2) }, (_, i) =>
      sparkParent(level, row[2 * i], row[2 * i + 1] ?? zero)));
  }
  return {
    root: layers[SPARK_DEPTH][0] ?? emptyAt(SPARK_DEPTH),
    path(index: number, emptySlot = false) {
      if (!Number.isInteger(index) || index < 0 || index >= layers[0].length ||
          (emptySlot ? tree !== 'mature' || !!layers[0][index] : !layers[0][index])) {
        throw new Error('Leaf absent from snapshot.');
      }
      return Array.from({ length: SPARK_DEPTH }, (_, level) => layers[level][(index >> level) ^ 1] ?? emptyAt(level));
    },
  };
}

export function scanSparkWallet(config: SparkPool, keys: SparkWalletKeys, snapshot: {
  deliveries: readonly SparkDelivery[];
  root: bigint;
  spent: ReadonlySet<bigint>;
  pending?: ReadonlySet<bigint>;
  approved: readonly boolean[];
  aspRoot: bigint;
  /** From the pool's confirmed lock registry, never from the sender. */
  locks?: ReadonlyMap<number, SparkFunding & { consumed: boolean }>;
}) {
  const scope = sparkScope(config);
  const owner = sparkOwner(scope, keys.spendingKey);
  const leaves = snapshot.deliveries.map(d => d.leaf);
  const pool = sparkTree(leaves);
  const asp = sparkTree(leaves.map((leaf, i) => snapshot.approved[i] ? leaf : 0n), 'asp');
  if (pool.root !== snapshot.root || asp.root !== snapshot.aspRoot || snapshot.approved.length !== leaves.length) {
    throw new Error('Inconsistent wallet snapshot.');
  }
  let available = 0n, pending = 0n, awaitingApproval = 0n, locked = 0n;
  const notes: { input: SparkNote; index: number; nullifier: Hex; siblings: bigint[]; aspSiblings: bigint[] }[] = [];
  const lockedNotes: typeof notes = [];
  // Candidates only. Maturity and release must be checked against pool state.
  const exitCandidates: { input: SparkNote; index: number; nullifier: Hex }[] = [];
  for (const [index, delivery] of snapshot.deliveries.entries()) {
    if (delivery.version !== 4 || !/^0x[0-9a-fA-F]{442}$/.test(delivery.ciphertext)) continue;
    const plain = tryDecryptNote(delivery.ciphertext, keys.noteViewingKey);
    if (!plain || plain.token !== BigInt(config.token) || plain.ownerKey !== owner) continue;
    const terms = snapshot.locks?.get(index);
    if (terms && (terms.consumed || plain.amount !== terms.amount || plain.kind !== terms.kind)) continue;
    const note: SparkNote = terms ? { ...plain, lock: terms.lock, lockId: terms.lockId } : plain;
    try {
      if (sparkNote(scope, note).leaf !== delivery.leaf) continue;
    } catch {
      continue; // A malformed public announcement cannot break scanning.
    }
    const nullifier = sparkNullifier(scope, delivery.leaf, index, keys.spendingKey);
    if (snapshot.spent.has(nullifier)) continue;
    if (snapshot.pending?.has(nullifier)) { pending += note.amount; continue; }
    if (!terms || terms.kind !== 0n) exitCandidates.push({ input: note, index, nullifier: fieldToHex(nullifier) });
    if (!snapshot.approved[index]) { awaitingApproval += note.amount; continue; }
    const entry = { input: note, index, nullifier: fieldToHex(nullifier), siblings: pool.path(index), aspSiblings: asp.path(index) };
    if (terms) {
      locked += note.amount;
      lockedNotes.push(entry);
    } else {
      available += note.amount;
      notes.push(entry);
    }
  }
  return { available, pending, awaitingApproval, locked, notes, lockedNotes, exitCandidates };
}
