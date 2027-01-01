/**
 * Local, cleartext reference for the proposed v4 relation. Never send a
 * witness to an RPC or relayer. This is neither a prover nor a verifier.
 */
import { isAddress, type Address, type Hex } from 'viem';
import { assertField, type F } from './sparkField.js';
import { poseidon8 } from './sparkPoseidon.js';
import { decodeSparkInputs } from './sparkStatement.js';

export const SPARK_DEPTH = 24;
const MAX_AMOUNT = (1n << 128n) - 1n;
const TAG = {
  scope: 401n, owner: 402n, note: 403n, leaf: 404n, node: 405n,
  asp: 406n, mature: 407n, nullifier: 408n,
} as const;

export interface SparkPool {
  chainId: number;
  pool: Address;
  token: Address;
}

export interface SparkNote {
  amount: bigint;
  ownerKey: F;
  blinding: F;
  kind: F;
  lock?: Address;
  lockId?: F;
}

/** Public wrapper terms. Only slot 0 may create a lock. */
export interface SparkFunding {
  lock: Address;
  lockId: F;
  amount: bigint;
  kind: F;
}

export interface SparkWitness {
  input: SparkNote;
  spendingKey: F;
  index: number;
  siblings: readonly F[];
  /** Absent only for a mature withdrawal. */
  aspSiblings?: readonly F[];
  outputs: readonly [SparkNote | null, SparkNote | null];
}

function address(value: Address): bigint {
  if (!isAddress(value)) throw new Error('Expected a Spark address.');
  return BigInt(value);
}

function nonzero(value: F): F {
  assertField(value);
  if (!value) throw new Error('Expected a nonzero Spark field element.');
  return value;
}

function indexWord(index: number): F {
  if (!Number.isInteger(index) || index < 0 || index >= 2 ** SPARK_DEPTH) throw new Error('Invalid leaf index.');
  return BigInt(index);
}

export function sparkScope(config: SparkPool): F {
  if (!Number.isSafeInteger(config.chainId) || config.chainId <= 0) throw new Error('Invalid chain ID.');
  return poseidon8([TAG.scope, BigInt(config.chainId), nonzero(address(config.pool)), nonzero(address(config.token))]);
}

export function sparkOwner(scope: F, spendingKey: F): F {
  return nonzero(poseidon8([TAG.owner, scope, nonzero(spendingKey)]));
}

/** Public deposit data. The pool supplies the actual lock and ID. */
export function sparkLeaf(scope: F, amount: bigint, commitment: F, lock = 0n, lockId = 0n): F {
  if (amount <= 0n || amount > MAX_AMOUNT) throw new Error('Invalid note amount.');
  if (lock >= 1n << 160n || (lock === 0n) !== (lockId === 0n)) throw new Error('Invalid note lock.');
  return nonzero(poseidon8([TAG.leaf, scope, amount, nonzero(commitment), lock, lockId]));
}

export function sparkNote(scope: F, note: SparkNote) {
  const lock = note.lock === undefined ? 0n : address(note.lock);
  const lockId = note.lockId ?? 0n;
  const commitment = poseidon8([
    TAG.note, scope, note.amount, nonzero(note.ownerKey), nonzero(note.blinding), note.kind, lock, lockId,
  ]);
  const leaf = sparkLeaf(scope, note.amount, commitment, lock, lockId);
  return { commitment, leaf, lock, lockId };
}

export function sparkNullifier(scope: F, leaf: F, index: number, spendingKey: F): F {
  return nonzero(poseidon8([TAG.nullifier, scope, nonzero(leaf), indexWord(index), nonzero(spendingKey)]));
}

export function sparkParent(level: number, left: F, right: F): F {
  if (!Number.isInteger(level) || level < 0 || level >= SPARK_DEPTH) throw new Error('Invalid tree level.');
  return poseidon8([TAG.node, BigInt(level), left, right]);
}

/** Sparse ASP and mature trees use the original pool position, including gaps. */
export function sparkRoot(tree: 'pool' | 'asp' | 'mature', leaf: F, index: number, siblings: readonly F[]): F {
  const position = indexWord(index);
  if (siblings.length !== SPARK_DEPTH) throw new Error('Expected 24 siblings.');
  let node = nonzero(leaf);
  if (tree !== 'pool') node = poseidon8([TAG[tree], position, node]);
  for (let level = 0; level < SPARK_DEPTH; level++) {
    const sibling = siblings[level];
    node = (index >> level) & 1 ? sparkParent(level, sibling, node) : sparkParent(level, node, sibling);
  }
  return nonzero(node);
}

/** Checks a private witness against independently supplied public words.
 * Root approval, expiry, caller, refund and spent state belong to the pool. */
export function checkSparkWitness(config: SparkPool, words: readonly Hex[], witness: SparkWitness, funding?: SparkFunding): void {
  const [root, nullifier, aspRoot, out0, out1, withdraw, recipient, fee, relayer, lock, lockId, publicIndex] =
    decodeSparkInputs(words);
  const { input, spendingKey, index, siblings, aspSiblings, outputs } = witness;
  if (outputs.length !== 2 || (out0 !== 0n && out0 === out1)) throw new Error('Invalid output slots.');
  if (funding && (!out0 || lock || withdraw || !aspRoot || !address(funding.lock) || !funding.lockId)) {
    throw new Error('Invalid lock funding.');
  }
  if ((withdraw === 0n) !== (recipient === 0n) || (fee === 0n) !== (relayer === 0n) || (!withdraw && fee)) {
    throw new Error('Invalid withdrawal or fee routing.');
  }
  const scope = sparkScope(config);
  if (sparkOwner(scope, spendingKey) !== input.ownerKey) throw new Error('Wrong note owner.');
  const opening = sparkNote(scope, input);
  if (opening.lock !== lock || opening.lockId !== lockId || publicIndex !== (lock ? indexWord(index) : 0n)) {
    throw new Error('Wrong note lock or index.');
  }
  if (sparkNullifier(scope, opening.leaf, index, spendingKey) !== nullifier) throw new Error('Wrong nullifier.');
  if (aspRoot === 0n) {
    if (aspSiblings !== undefined || !withdraw) throw new Error('Expected a mature withdrawal.');
  } else if (!aspSiblings || sparkRoot('asp', opening.leaf, index, aspSiblings) !== aspRoot) {
    throw new Error('Wrong ASP membership.');
  }
  if (sparkRoot(aspRoot ? 'pool' : 'mature', opening.leaf, index, siblings) !== root) {
    throw new Error('Wrong pool membership.');
  }
  let total = withdraw + fee;
  for (let i = 0; i < 2; i++) {
    const output = outputs[i];
    const expected = i === 0 ? out0 : out1;
    if (output === null) {
      if (expected !== 0n) throw new Error('Missing output note.');
      continue;
    }
    if (output.kind < 0n || output.kind > 2n) throw new Error('Unsupported output kind.');
    const { leaf, lock: outputLock, lockId: outputId } = sparkNote(scope, output);
    if (i === 0 && funding) {
      if (outputLock !== address(funding.lock) || outputId !== funding.lockId ||
          output.kind !== funding.kind || output.amount !== funding.amount) throw new Error('Wrong lock funding terms.');
    } else if (outputLock) throw new Error('Expected an unlocked output.');
    if (leaf !== expected) throw new Error('Expected a matching output.');
    total += output.amount;
  }
  if (total !== input.amount) throw new Error('Spend does not conserve value.');
}
