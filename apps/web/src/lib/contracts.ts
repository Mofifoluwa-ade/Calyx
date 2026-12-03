import { type Address, type Abi } from 'viem';
import type { SupportedChainId } from './chains';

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
 * Per-chain contract addresses.
 * Testnets only for product use.
 * RH mainnet addresses kept from broadcast for local experiments;
 * Tempo / Giwa / Elysium: deploy then fill in.
 */
export const CONTRACTS: Partial<Record<SupportedChainId, ChainContracts>> = {
  4663: {
    escrow: '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512',
    token: '0x5fbdb2315678afecb367f032d93f642f64180aa3',
    tokenSymbol: 'tUSD',
    decimals: 6,
  },
  46630: {
    escrow: null,
    token: null,
    tokenSymbol: 'tUSD',
    decimals: 6,
  },
  42431: {
    escrow: null,
    token: null,
    tokenSymbol: 'pathUSD',
    decimals: 6,
  },
  91342: {
    escrow: null,
    token: null,
    tokenSymbol: 'USDC',
    decimals: 6,
  },
  99901: {
    escrow: null,
    token: null,
    tokenSymbol: 'USDC',
    decimals: 6,
  },
  99801: {
    escrow: null,
    token: null,
    tokenSymbol: 'USDC',
    decimals: 6,
  },
};

export function getContracts(chainId: number): ChainContracts | null {
  return CONTRACTS[chainId as SupportedChainId] ?? null;
}
