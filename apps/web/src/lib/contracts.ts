import { type Address, type Abi } from 'viem';
import type { SupportedChainId } from './chains';
import { verifiedDeployment } from './deployments';

/**
 * CalyxEscrow minimal ABI for deposit / session / dashboard reads.
 */
export const calyxEscrowAbi = [
  {
    type: 'function',
    name: 'openSession',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'sessionId', type: 'bytes32' },
      { name: 'worker', type: 'address' },
      { name: 'token', type: 'address' },
      { name: 'maxDeposit', type: 'uint256' },
      { name: 'durationSeconds', type: 'uint64' },
      { name: 'taskHash', type: 'bytes32' },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'claimSession',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'sessionId', type: 'bytes32' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'settleSession',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'sessionId', type: 'bytes32' },
      { name: 'totalCumulativeAmount', type: 'uint256' },
      { name: 'signature', type: 'bytes' },
      { name: 'tip20Memo', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'refundExpiredSession',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'sessionId', type: 'bytes32' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'getVoucherHash',
    stateMutability: 'view',
    inputs: [
      { name: 'sessionId', type: 'bytes32' },
      { name: 'cumulativeAmount', type: 'uint256' },
      { name: 'tip20Memo', type: 'bytes' },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'sessions',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'bytes32' }],
    outputs: [
      { name: 'sessionId', type: 'bytes32' },
      { name: 'requester', type: 'address' },
      { name: 'worker', type: 'address' },
      { name: 'token', type: 'address' },
      { name: 'maxDeposit', type: 'uint256' },
      { name: 'claimedAmount', type: 'uint256' },
      { name: 'expiryTimestamp', type: 'uint64' },
      { name: 'state', type: 'uint8' },
      { name: 'taskHash', type: 'bytes32' },
      { name: 'feeBps', type: 'uint16' },
    ],
  },
  {
    type: 'function',
    name: 'getSessionCount',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'sessionIds',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'uint256' }],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'event',
    name: 'SessionWorkerAssigned',
    inputs: [
      { name: 'sessionId', type: 'bytes32', indexed: true },
      { name: 'worker', type: 'address', indexed: true },
    ],
  },
  {
    type: 'event',
    name: 'SessionOpened',
    inputs: [
      { name: 'sessionId', type: 'bytes32', indexed: true },
      { name: 'requester', type: 'address', indexed: true },
      { name: 'worker', type: 'address', indexed: true },
      { name: 'token', type: 'address', indexed: false },
      { name: 'maxDeposit', type: 'uint256', indexed: false },
      { name: 'expiryTimestamp', type: 'uint64', indexed: false },
      { name: 'taskHash', type: 'bytes32', indexed: false },
    ],
  },
] as const satisfies Abi;

export const sessionOpenedEvent = {
  type: 'event',
  name: 'SessionOpened',
  inputs: [
    { name: 'sessionId', type: 'bytes32', indexed: true },
    { name: 'requester', type: 'address', indexed: true },
    { name: 'worker', type: 'address', indexed: true },
    { name: 'token', type: 'address', indexed: false },
    { name: 'maxDeposit', type: 'uint256', indexed: false },
    { name: 'expiryTimestamp', type: 'uint64', indexed: false },
    { name: 'taskHash', type: 'bytes32', indexed: false },
  ],
} as const;

export const sessionWorkerAssignedEvent = {
  type: 'event',
  name: 'SessionWorkerAssigned',
  inputs: [
    { name: 'sessionId', type: 'bytes32', indexed: true },
    { name: 'worker', type: 'address', indexed: true },
  ],
} as const;

/** ERC20 / TIP-20 minimal ABI for approve + transfer */
export const erc20Abi = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'decimals',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint8' }],
  },
] as const satisfies Abi;

export interface ChainContracts {
  escrow: Address | null;
  /** Stablecoin used for session deposits (TIP-20 / ERC20) */
  token: Address | null;
  /** Human label for UI */
  tokenSymbol: string;
  decimals: number;
}

/**
 * Addresses are injected only after a deployment has been verified on the target testnet.
 * Never add local Anvil or mainnet addresses here.
 */
function envAddress(value: string | undefined): Address | null {
  return value && /^0x[a-fA-F0-9]{40}$/.test(value) ? (value as Address) : null;
}

function deployed(chainId: SupportedChainId, key: 'escrow' | 'token'): Address | null {
  return verifiedDeployment(chainId)?.[key] ?? null;
}

export const CONTRACTS: Partial<Record<SupportedChainId, ChainContracts>> = {
  46630: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_RHC_TESTNET_ESCROW) ?? deployed(46630, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_RHC_TESTNET_TOKEN) ?? deployed(46630, 'token'),
    tokenSymbol: 'tUSD',
    decimals: 6,
  },
  42431: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_TEMPO_TESTNET_ESCROW) ?? deployed(42431, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_TEMPO_TESTNET_TOKEN) ?? deployed(42431, 'token'),
    tokenSymbol: 'OUSD',
    decimals: 6,
  },
  91342: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_GIWA_TESTNET_ESCROW) ?? deployed(91342, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_GIWA_TESTNET_TOKEN) ?? deployed(91342, 'token'),
    tokenSymbol: 'tUSD',
    decimals: 6,
  },
  99801: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_ESCROW) ?? deployed(99801, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_TOKEN) ?? deployed(99801, 'token'),
    tokenSymbol: 'tUSD',
    decimals: 6,
  },
};

export function getContracts(chainId: number): ChainContracts | null {
  return CONTRACTS[chainId as SupportedChainId] ?? null;
}
