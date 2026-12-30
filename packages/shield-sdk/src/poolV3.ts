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
 * Helpers matching contracts/src/privacy/CalyxShieldedPoolV3.sol.
 *
 * innerCommitment = keccak256(abi.encode(
 *   keccak256("CalyxNote@3"), token, amount, ownerKey, blinding, kind,
 *   lock, lockId, 3
 * ))
 * leaf = keccak256(abi.encode(
 *   keccak256("CalyxLeaf@3"), token, amount, innerCommitment
 * ))
 * parent = keccak256(abi.encodePacked(left, right))
 * nullifier = keccak256(abi.encode(
 *   keccak256("CalyxNullifier@3"), leaf, spendingKey, leafIndex
 * ))
 */
export const TRANSPARENT_NOTE_VERSION_V3 = 3;
export const TRANSPARENT_NOTE_DOMAIN_V3 = keccak256(stringToHex('CalyxNote@3')) as Hex;
export const TRANSPARENT_LEAF_DOMAIN_V3 = keccak256(stringToHex('CalyxLeaf@3')) as Hex;
export const TRANSPARENT_NULLIFIER_DOMAIN_V3 = keccak256(stringToHex('CalyxNullifier@3')) as Hex;
export const TRANSPARENT_TREE_DEPTH_V3 = 24;
export const SPEND_PUBLIC_INPUT_COUNT_V3 = 12;
const MAX_AMOUNT = (1n << 128n) - 1n;
const ZERO_BYTES32 = `0x${'00'.repeat(32)}` as Hex;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as Address;

export interface TransparentNoteInputV3 {
  token: Address;
  amount: bigint;
  ownerKey: Hex;
  blinding: Hex;
  kind: Hex;
  /** Optional gating contract; zero address for ordinary notes. */
  lock?: Address;
  /** Optional local id for the gating contract, e.g. a Pass id. Must be zero when the lock is zero. */
  lockId?: Hex;
}

function bytes32(value: Hex | undefined, name: string): Hex {
  const normalized = value ?? ZERO_BYTES32;
  if (!isHex(normalized) || normalized.length !== 66) throw new Error(`${name} must be a 32-byte hex string.`);
  return normalized;
}

function normalizeLock(input: TransparentNoteInputV3): { lock: Address; lockId: Hex } {
  const lock = input.lock ?? ZERO_ADDRESS;
  const lockId = input.lockId ?? ZERO_BYTES32;
  if (!isAddress(lock)) throw new Error('lock must be an address.');
  const normalizedLock = getAddress(lock);
  const normalizedLockId = bytes32(lockId, 'lockId');
  if (normalizedLock === ZERO_ADDRESS && normalizedLockId !== ZERO_BYTES32) {
    throw new Error('lockId must be zero when lock is the zero address.');
  }
  return { lock: normalizedLock, lockId: normalizedLockId };
}

export function transparentNoteCommitmentV3(note: TransparentNoteInputV3): Hex {
  if (!isAddress(note.token)) throw new Error('token must be an address.');
  if (note.amount <= 0n || note.amount > MAX_AMOUNT) throw new Error('amount must be between 1 and 2^128-1.');
  const { lock, lockId } = normalizeLock(note);
  return keccak256(
    encodeAbiParameters(
      [
        { type: 'bytes32' },
        { type: 'address' },
        { type: 'uint256' },
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'address' },
        { type: 'bytes32' },
        { type: 'uint32' },
      ],
      [
        TRANSPARENT_NOTE_DOMAIN_V3,
        getAddress(note.token),
        note.amount,
        bytes32(note.ownerKey, 'ownerKey'),
        bytes32(note.blinding, 'blinding'),
        bytes32(note.kind, 'kind'),
        lock,
        lockId,
        TRANSPARENT_NOTE_VERSION_V3,
      ],
    ),
  ) as Hex;
}

/** Contract-computed outer leaf that binds the public deposit amount. */
export function transparentDepositLeafV3(token: Address, amount: bigint, innerCommitment: Hex): Hex {
  if (!isAddress(token)) throw new Error('token must be an address.');
  if (amount <= 0n || amount > MAX_AMOUNT) throw new Error('amount must be between 1 and 2^128-1.');
  return keccak256(
    encodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'address' }, { type: 'uint256' }, { type: 'bytes32' }],
      [TRANSPARENT_LEAF_DOMAIN_V3, getAddress(token), amount, bytes32(innerCommitment, 'innerCommitment')],
    ),
  ) as Hex;
}

export interface SpendPublicInputsV3 {
  root: Hex;
  nullifier: Hex;
  aspRoot: Hex;
  outputLeaf0?: Hex;
  outputLeaf1?: Hex;
  withdrawAmount?: bigint;
  recipient?: Address;
  fee?: bigint;
  relayer?: Address;
  lock?: Address;
  lockId?: Hex;
  /** Deposit leaf index of the locked note. Must be zero for ordinary notes. */
  depositLeafIndex?: number;
}

function addressInput(address: Address, name: string): Hex {
  if (!isAddress(address) || getAddress(address) === ZERO_ADDRESS) throw new Error(`${name} must be a non-zero address.`);
  return (`0x${getAddress(address).slice(2).toLowerCase().padStart(64, '0')}`) as Hex;
}

/**
 * Builds the 12 public inputs consumed by CalyxShieldedPoolV3.spend and
 * ragequitWithProof:
 * [root, nullifier, aspRoot, outputLeaf0, outputLeaf1,
 *  withdrawAmount, recipient, fee, relayer, lock, lockId, depositLeafIndex]
 */
export function encodeSpendPublicInputsV3(input: SpendPublicInputsV3): Hex[] {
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

  const lock = input.lock ?? ZERO_ADDRESS;
  if (!isAddress(lock)) throw new Error('lock must be an address.');
  const normalizedLock = getAddress(lock);
  const lockId = bytes32(input.lockId, 'lockId');
  const depositLeafIndex = input.depositLeafIndex ?? 0;
  if (!Number.isSafeInteger(depositLeafIndex) || depositLeafIndex < 0) {
    throw new Error('depositLeafIndex must be a non-negative integer.');
  }
  if (normalizedLock === ZERO_ADDRESS) {
    if (lockId !== ZERO_BYTES32) throw new Error('lockId must be zero when lock is the zero address.');
    if (depositLeafIndex !== 0) throw new Error('depositLeafIndex must be zero when lock is the zero address.');
  } else {
    if (lockId === ZERO_BYTES32) throw new Error('lockId is required when lock is set.');
    if (depositLeafIndex === 0 && input.depositLeafIndex === undefined) {
      throw new Error('depositLeafIndex is required when lock is set.');
    }
  }

  return [
    bytes32(input.root, 'root'),
    bytes32(input.nullifier, 'nullifier'),
    bytes32(input.aspRoot, 'aspRoot'),
    input.outputLeaf0 ? bytes32(input.outputLeaf0, 'outputLeaf0') : ZERO_BYTES32,
    input.outputLeaf1 ? bytes32(input.outputLeaf1, 'outputLeaf1') : ZERO_BYTES32,
    (`0x${withdrawAmount.toString(16).padStart(64, '0')}`) as Hex,
    recipient ? addressInput(recipient, 'recipient') : ZERO_BYTES32,
    (`0x${fee.toString(16).padStart(64, '0')}`) as Hex,
    relayer ? addressInput(relayer, 'relayer') : ZERO_BYTES32,
    normalizedLock === ZERO_ADDRESS ? ZERO_BYTES32 : addressInput(normalizedLock, 'lock'),
    lockId,
    (`0x${depositLeafIndex.toString(16).padStart(64, '0')}`) as Hex,
  ];
}

export function transparentNullifierV3(leaf: Hex, spendingKey: Hex, leafIndex: number): Hex {
  if (!Number.isSafeInteger(leafIndex) || leafIndex < 0) throw new Error('leafIndex must be a non-negative integer.');
  return keccak256(
    encodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'bytes32' }, { type: 'bytes32' }, { type: 'uint256' }],
      [
        TRANSPARENT_NULLIFIER_DOMAIN_V3,
        bytes32(leaf, 'leaf'),
        bytes32(spendingKey, 'spendingKey'),
        BigInt(leafIndex),
      ],
    ),
  ) as Hex;
}

export { createTransparentNoteTree } from './pool.js';
