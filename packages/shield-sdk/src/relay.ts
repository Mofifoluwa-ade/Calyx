import { bytesToHex, keccak256, type Address, type Hex } from 'viem';
import type { LocalAccount } from 'viem/accounts';

/** Must match CalyxEscrow's EIP-712 domain and *_TYPEHASH strings. */
export function escrowDomain(chainId: number, escrow: Address) {
  return { name: 'CalyxEscrow', version: '1', chainId, verifyingContract: escrow } as const;
}

export const RELAY_TYPES = {
  ClaimAuthorization: [
    { name: 'sessionId', type: 'bytes32' },
    { name: 'generation', type: 'uint32' },
    { name: 'worker', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
  SettleAuthorization: [
    { name: 'sessionId', type: 'bytes32' },
    { name: 'generation', type: 'uint32' },
    { name: 'worker', type: 'address' },
    { name: 'cumulativeAmount', type: 'uint256' },
    { name: 'isFinal', type: 'bool' },
    { name: 'memoHash', type: 'bytes32' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
  ReleaseAuthorization: [
    { name: 'sessionId', type: 'bytes32' },
    { name: 'generation', type: 'uint32' },
    { name: 'worker', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
  WithdrawAuthorization: [
    { name: 'token', type: 'address' },
    { name: 'worker', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
  ],
} as const;

/** Random 256-bit nonce: unordered, so it reveals nothing about activity count. */
export function randomNonce(): bigint {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return BigInt(bytesToHex(bytes));
}

export function defaultDeadline(seconds = 15 * 60): bigint {
  return BigInt(Math.floor(Date.now() / 1000) + seconds);
}

interface Base {
  account: LocalAccount;
  chainId: number;
  escrow: Address;
  nonce?: bigint;
  deadline?: bigint;
}

export type RelayAction =
  | {
      kind: 'claim';
      chainId: number;
      escrow: Address;
      sessionId: Hex;
      worker: Address;
      nonce: bigint;
      deadline: bigint;
      signature: Hex;
    }
  | {
      kind: 'settle';
      chainId: number;
      escrow: Address;
      sessionId: Hex;
      worker: Address;
      cumulativeAmount: bigint;
      isFinal: boolean;
      voucherSignature: Hex;
      memo: Hex;
      nonce: bigint;
      deadline: bigint;
      signature: Hex;
    }
  | {
      kind: 'release';
      chainId: number;
      escrow: Address;
      sessionId: Hex;
      worker: Address;
      nonce: bigint;
      deadline: bigint;
      signature: Hex;
    }
  | {
      kind: 'withdraw';
      chainId: number;
      escrow: Address;
      token: Address;
      worker: Address;
      to: Address;
      nonce: bigint;
      deadline: bigint;
      signature: Hex;
    };

export async function signClaim(options: Base & { sessionId: Hex; generation: number }): Promise<RelayAction> {
  const nonce = options.nonce ?? randomNonce();
  const deadline = options.deadline ?? defaultDeadline();
  const signature = await options.account.signTypedData({
    domain: escrowDomain(options.chainId, options.escrow),
    types: { ClaimAuthorization: RELAY_TYPES.ClaimAuthorization },
    primaryType: 'ClaimAuthorization',
    message: { sessionId: options.sessionId, generation: options.generation, worker: options.account.address, nonce, deadline },
  });
  return { kind: 'claim', chainId: options.chainId, escrow: options.escrow, sessionId: options.sessionId, worker: options.account.address, nonce, deadline, signature };
}

export async function signSettle(
  options: Base & {
    sessionId: Hex;
    generation: number;
    cumulativeAmount: bigint;
    isFinal: boolean;
    voucherSignature: Hex;
    memo?: Hex;
  },
): Promise<RelayAction> {
  const nonce = options.nonce ?? randomNonce();
  const deadline = options.deadline ?? defaultDeadline();
  const memo = options.memo ?? '0x';
  const signature = await options.account.signTypedData({
    domain: escrowDomain(options.chainId, options.escrow),
    types: { SettleAuthorization: RELAY_TYPES.SettleAuthorization },
    primaryType: 'SettleAuthorization',
    message: {
      sessionId: options.sessionId,
      generation: options.generation,
      worker: options.account.address,
      cumulativeAmount: options.cumulativeAmount,
      isFinal: options.isFinal,
      memoHash: keccak256(memo),
      nonce,
      deadline,
    },
  });
  return {
    kind: 'settle',
    chainId: options.chainId,
    escrow: options.escrow,
    sessionId: options.sessionId,
    worker: options.account.address,
    cumulativeAmount: options.cumulativeAmount,
    isFinal: options.isFinal,
    voucherSignature: options.voucherSignature,
    memo,
    nonce,
    deadline,
    signature,
  };
}

export async function signRelease(options: Base & { sessionId: Hex; generation: number }): Promise<RelayAction> {
  const nonce = options.nonce ?? randomNonce();
  const deadline = options.deadline ?? defaultDeadline();
  const signature = await options.account.signTypedData({
    domain: escrowDomain(options.chainId, options.escrow),
    types: { ReleaseAuthorization: RELAY_TYPES.ReleaseAuthorization },
    primaryType: 'ReleaseAuthorization',
    message: { sessionId: options.sessionId, generation: options.generation, worker: options.account.address, nonce, deadline },
  });
  return { kind: 'release', chainId: options.chainId, escrow: options.escrow, sessionId: options.sessionId, worker: options.account.address, nonce, deadline, signature };
}

export async function signWithdraw(options: Base & { token: Address; to: Address }): Promise<RelayAction> {
  const nonce = options.nonce ?? randomNonce();
  const deadline = options.deadline ?? defaultDeadline();
  const signature = await options.account.signTypedData({
    domain: escrowDomain(options.chainId, options.escrow),
    types: { WithdrawAuthorization: RELAY_TYPES.WithdrawAuthorization },
    primaryType: 'WithdrawAuthorization',
    message: { token: options.token, worker: options.account.address, to: options.to, nonce, deadline },
  });
  return { kind: 'withdraw', chainId: options.chainId, escrow: options.escrow, token: options.token, worker: options.account.address, to: options.to, nonce, deadline, signature };
}

/** JSON-safe encoding for sending an action to the relayer. */
export function serializeRelayAction(action: RelayAction): string {
  return JSON.stringify(action, (_key, value) => (typeof value === 'bigint' ? value.toString() : value));
}

export function parseRelayAction(json: string): RelayAction {
  const raw = JSON.parse(json) as Record<string, unknown>;
  const big = (key: string) => {
    const value = raw[key];
    if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new Error(`${key} must be a decimal string.`);
    return BigInt(value);
  };
  const hex = (key: string, bytes?: number) => {
    const value = raw[key];
    if (typeof value !== 'string' || !/^0x[0-9a-fA-F]*$/.test(value) || value.length % 2 !== 0) throw new Error(`${key} must be hex.`);
    if (bytes !== undefined && value.length !== 2 + bytes * 2) throw new Error(`${key} must be ${bytes} bytes.`);
    return value as Hex;
  };
  const address = (key: string) => hex(key, 20) as Address;
  if (typeof raw.chainId !== 'number' || !Number.isInteger(raw.chainId)) throw new Error('chainId must be an integer.');
  const common = { chainId: raw.chainId, escrow: address('escrow'), worker: address('worker'), nonce: big('nonce'), deadline: big('deadline'), signature: hex('signature') };
  switch (raw.kind) {
    case 'claim':
      return { kind: 'claim', ...common, sessionId: hex('sessionId', 32) };
    case 'release':
      return { kind: 'release', ...common, sessionId: hex('sessionId', 32) };
    case 'settle':
      if (typeof raw.isFinal !== 'boolean') throw new Error('isFinal must be a boolean.');
      return {
        kind: 'settle',
        ...common,
        sessionId: hex('sessionId', 32),
        cumulativeAmount: big('cumulativeAmount'),
        isFinal: raw.isFinal,
        voucherSignature: hex('voucherSignature'),
        memo: hex('memo'),
      };
    case 'withdraw':
      return { kind: 'withdraw', ...common, token: address('token'), to: address('to') };
    default:
      throw new Error('Unknown relay action kind.');
  }
}
