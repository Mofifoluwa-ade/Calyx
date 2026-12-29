import {
  encodeAbiParameters,
  getAddress,
  isAddress,
  isHex,
  keccak256,
  stringToHex,
  type Address,
  type Hex,
} from 'viem';

/**
 * Helpers matching contracts/src/privacy/CalyxShieldedPool.sol (the
 * transparent-path pool core, noteVersion 2).
 *
 * commitment = keccak256(abi.encode(
 *   keccak256("CalyxNote@2"), token, amount, ownerKey, blinding, kind, 2
 * ))
 * parent = keccak256(abi.encodePacked(left, right))
 */
export const TRANSPARENT_NOTE_VERSION = 2;
export const TRANSPARENT_NOTE_DOMAIN = keccak256(stringToHex('CalyxNote@2')) as Hex;
export const TRANSPARENT_TREE_DEPTH = 24;
export const SPEND_PUBLIC_INPUT_COUNT = 9;
const MAX_AMOUNT = (1n << 128n) - 1n;
const ZERO_BYTES32 = `0x${'00'.repeat(32)}` as Hex;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as Address;

export interface TransparentNoteInput {
  token: Address;
  amount: bigint;
  ownerKey: Hex;
  blinding: Hex;
  kind: Hex;
}

function bytes32(value: Hex, name: string): Hex {
  if (!isHex(value) || value.length !== 66) throw new Error(`${name} must be a 32-byte hex string.`);
  return value;
}

export function transparentNoteCommitment(note: TransparentNoteInput): Hex {
  if (!isAddress(note.token)) throw new Error('token must be an address.');
  if (note.amount <= 0n || note.amount > MAX_AMOUNT) throw new Error('amount must be between 1 and 2^128-1.');
  return keccak256(
    encodeAbiParameters(
      [
        { type: 'bytes32' },
        { type: 'address' },
        { type: 'uint256' },
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'uint32' },
      ],
      [
        TRANSPARENT_NOTE_DOMAIN,
        getAddress(note.token),
        note.amount,
        bytes32(note.ownerKey, 'ownerKey'),
        bytes32(note.blinding, 'blinding'),
        bytes32(note.kind, 'kind'),
        TRANSPARENT_NOTE_VERSION,
      ],
    ),
  ) as Hex;
}

export interface SpendPublicInputs {
  root: Hex;
  nullifier: Hex;
  aspRoot: Hex;
  outputCommitment0?: Hex;
  outputCommitment1?: Hex;
  withdrawAmount?: bigint;
  recipient?: Address;
  fee?: bigint;
  relayer?: Address;
}

function addressInput(address: Address, name: string): Hex {
  if (!isAddress(address) || getAddress(address) === ZERO_ADDRESS) throw new Error(`${name} must be a non-zero address.`);
  return (`0x${getAddress(address).slice(2).toLowerCase().padStart(64, '0')}`) as Hex;
}

/**
 * Builds the 9 public inputs consumed by CalyxShieldedPool.spend:
 * [root, nullifier, aspRoot, outputCommitment0, outputCommitment1,
 *  withdrawAmount, recipient, fee, relayer]
 */
export function encodeSpendPublicInputs(input: SpendPublicInputs): Hex[] {
  const withdrawAmount = input.withdrawAmount ?? 0n;
  const fee = input.fee ?? 0n;
  if (withdrawAmount < 0n || withdrawAmount > MAX_AMOUNT) throw new Error('withdrawAmount is out of range.');
  if (fee < 0n || fee > MAX_AMOUNT) throw new Error('fee is out of range.');
  const recipient = withdrawAmount > 0n ? input.recipient : undefined;
  const relayer = fee > 0n ? input.relayer : undefined;
  if (withdrawAmount > 0n && !recipient) throw new Error('recipient is required when withdrawing.');
  if (fee > 0n && !relayer) throw new Error('relayer is required when a fee is set.');
  if (withdrawAmount === 0n && input.recipient && getAddress(input.recipient) !== ZERO_ADDRESS) {
    throw new Error('recipient must be empty for an in-pool spend.');
  }
  if (fee === 0n && input.relayer && getAddress(input.relayer) !== ZERO_ADDRESS) {
    throw new Error('relayer must be empty when no fee is set.');
  }
  if (withdrawAmount === 0n && fee > 0n) throw new Error('a fee requires a public withdrawal.');
  return [
    bytes32(input.root, 'root'),
    bytes32(input.nullifier, 'nullifier'),
    bytes32(input.aspRoot, 'aspRoot'),
    input.outputCommitment0 ? bytes32(input.outputCommitment0, 'outputCommitment0') : ZERO_BYTES32,
    input.outputCommitment1 ? bytes32(input.outputCommitment1, 'outputCommitment1') : ZERO_BYTES32,
    (`0x${withdrawAmount.toString(16).padStart(64, '0')}`) as Hex,
    recipient ? addressInput(recipient, 'recipient') : ZERO_BYTES32,
    (`0x${fee.toString(16).padStart(64, '0')}`) as Hex,
    relayer ? addressInput(relayer, 'relayer') : ZERO_BYTES32,
  ];
}

/** Hash shaped like the design's nullifier = H(commitment, spendingKey, leafIndex). */
export function transparentNullifier(commitment: Hex, spendingKey: Hex, leafIndex: number): Hex {
  if (!Number.isSafeInteger(leafIndex) || leafIndex < 0) throw new Error('leafIndex must be a non-negative integer.');
  return keccak256(
    encodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'bytes32' }, { type: 'uint256' }],
      [bytes32(commitment, 'commitment'), bytes32(spendingKey, 'spendingKey'), BigInt(leafIndex)],
    ),
  ) as Hex;
}

function hashPair(left: Hex, right: Hex): Hex {
  return keccak256(('0x' + left.slice(2) + right.slice(2)) as Hex) as Hex;
}

/** Sparse Keccak Merkle tree mirror of the pool contract (zero leaf = 0). */
export function createTransparentNoteTree(depth = TRANSPARENT_TREE_DEPTH) {
  const zeros: Hex[] = [`0x${'00'.repeat(32)}` as Hex];
  for (let i = 0; i < depth; i += 1) zeros.push(hashPair(zeros[i], zeros[i]));
  const layers = Array.from({ length: depth + 1 }, () => new Map<number, Hex>());
  let size = 0;
  const node = (level: number, index: number): Hex => layers[level].get(index) ?? zeros[level];
  return {
    depth,
    zeros,
    get size() {
      return size;
    },
    insert(leaf: Hex): number {
      const value = bytes32(leaf, 'leaf');
      const index = size;
      if (index >= 2 ** depth) throw new Error('Tree is full.');
      size += 1;
      layers[0].set(index, value);
      let current = index;
      for (let level = 0; level < depth; level += 1) {
        const parent = current >> 1;
        layers[level + 1].set(parent, hashPair(node(level, parent * 2), node(level, parent * 2 + 1)));
        current = parent;
      }
      return index;
    },
    root(): Hex {
      return node(depth, 0);
    },
    path(index: number): Hex[] {
      const elements: Hex[] = [];
      let current = index;
      for (let level = 0; level < depth; level += 1) {
        elements.push(node(level, current ^ 1));
        current >>= 1;
      }
      return elements;
    },
  };
}
