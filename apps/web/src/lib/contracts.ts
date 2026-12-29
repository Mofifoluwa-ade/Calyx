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
      { name: 'isFinal', type: 'bool' },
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
    name: 'cancelSession',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'sessionId', type: 'bytes32' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'releaseClaim',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'sessionId', type: 'bytes32' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'resetStaleClaim',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'sessionId', type: 'bytes32' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'withdrawClaimable',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'token', type: 'address' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'withdrawClaimableTo',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'to', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'claimable',
    stateMutability: 'view',
    inputs: [
      { name: '', type: 'address' },
      { name: '', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'CLAIM_TIMEOUT',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint64' }],
  },
  {
    type: 'function',
    name: 'SETTLEMENT_GRACE',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint64' }],
  },
  {
    type: 'function',
    name: 'getVoucherHash',
    stateMutability: 'view',
    inputs: [
      { name: 'sessionId', type: 'bytes32' },
      { name: 'generation', type: 'uint32' },
      { name: 'worker', type: 'address' },
      { name: 'cumulativeAmount', type: 'uint256' },
      { name: 'isFinal', type: 'bool' },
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
      { name: 'feeRecipient', type: 'address' },
      { name: 'generation', type: 'uint32' },
      { name: 'claimedAt', type: 'uint64' },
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
    type: 'function',
    name: 'owner',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'feeRecipient',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'protocolFeeBps',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint16' }],
  },
  {
    type: 'function',
    name: 'supportedTokens',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'tokenMemoSupport',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'setSupportedToken',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'supported', type: 'bool' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'setSupportedToken',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'supported', type: 'bool' },
      { name: 'memoSupport', type: 'bool' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'setFeeRecipient',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_newRecipient', type: 'address' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'setProtocolFeeBps',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_newFeeBps', type: 'uint16' }],
    outputs: [],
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
    name: 'SessionClaimReleased',
    inputs: [
      { name: 'sessionId', type: 'bytes32', indexed: true },
      { name: 'worker', type: 'address', indexed: true },
    ],
  },
  {
    type: 'event',
    name: 'SessionCancelled',
    inputs: [
      { name: 'sessionId', type: 'bytes32', indexed: true },
      { name: 'requester', type: 'address', indexed: true },
      { name: 'refundedAmount', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'ClaimableCredited',
    inputs: [
      { name: 'token', type: 'address', indexed: true },
      { name: 'account', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'ClaimableWithdrawn',
    inputs: [
      { name: 'token', type: 'address', indexed: true },
      { name: 'account', type: 'address', indexed: true },
      { name: 'to', type: 'address', indexed: true },
      { name: 'amount', type: 'uint256', indexed: false },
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
    name: 'symbol',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'string' }],
  },
  {
    type: 'function',
    name: 'name',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'string' }],
  },
  {
    type: 'function',
    name: 'decimals',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint8' }],
  },
] as const satisfies Abi;

/** VerifierRegistry minimal ABI for admin reads and status changes. */
export const verifierRegistryAbi = [
  {
    type: 'function',
    name: 'owner',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'getVerifiersCount',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'verifierAddresses',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'uint256' }],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'verifiers',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [
      { name: 'verifierAddress', type: 'address' },
      { name: 'capabilityURI', type: 'string' },
      { name: 'endpointUrl', type: 'string' },
      { name: 'isActive', type: 'bool' },
      { name: 'registeredAt', type: 'uint256' },
      { name: 'totalVerificationsExecuted', type: 'uint256' },
    ],
  },
  {
    type: 'function',
    name: 'setVerifierStatus',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'verifierAddr', type: 'address' },
      { name: 'isActive', type: 'bool' },
    ],
    outputs: [],
  },
] as const satisfies Abi;

export interface ChainContracts {
  escrow: Address | null;
  /** Stablecoin used for session deposits (TIP-20 / ERC20) */
  token: Address | null;
  /** CalyxShieldedPool (Phase 2, noteVersion 2). */
  shieldPool: Address | null;
  /** CalyxPasses bound to shieldPool. */
  passes: Address | null;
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

function deployed(chainId: SupportedChainId, key: 'escrow' | 'token' | 'shieldPool' | 'passes'): Address | null {
  return verifiedDeployment(chainId)?.[key] ?? null;
}

export const CONTRACTS: Partial<Record<SupportedChainId, ChainContracts>> = {
  46630: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_RHC_TESTNET_ESCROW) ?? deployed(46630, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_RHC_TESTNET_TOKEN) ?? deployed(46630, 'token'),
    shieldPool: envAddress(process.env.NEXT_PUBLIC_CALYX_RHC_TESTNET_SHIELD_POOL) ?? deployed(46630, 'shieldPool'),
    passes: envAddress(process.env.NEXT_PUBLIC_CALYX_RHC_TESTNET_PASSES) ?? deployed(46630, 'passes'),
    tokenSymbol: 'USDG',
    decimals: 6,
  },
  42431: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_TEMPO_TESTNET_ESCROW) ?? deployed(42431, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_TEMPO_TESTNET_TOKEN) ?? deployed(42431, 'token'),
    shieldPool: envAddress(process.env.NEXT_PUBLIC_CALYX_TEMPO_TESTNET_SHIELD_POOL) ?? deployed(42431, 'shieldPool'),
    passes: envAddress(process.env.NEXT_PUBLIC_CALYX_TEMPO_TESTNET_PASSES) ?? deployed(42431, 'passes'),
    tokenSymbol: 'OUSD',
    decimals: 6,
  },
  91342: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_GIWA_TESTNET_ESCROW) ?? deployed(91342, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_GIWA_TESTNET_TOKEN) ?? deployed(91342, 'token'),
    shieldPool: envAddress(process.env.NEXT_PUBLIC_CALYX_GIWA_TESTNET_SHIELD_POOL) ?? deployed(91342, 'shieldPool'),
    passes: envAddress(process.env.NEXT_PUBLIC_CALYX_GIWA_TESTNET_PASSES) ?? deployed(91342, 'passes'),
    tokenSymbol: 'tUSD',
    decimals: 6,
  },
  99801: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_ESCROW) ?? deployed(99801, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_TOKEN) ?? deployed(99801, 'token'),
    shieldPool: envAddress(process.env.NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_SHIELD_POOL) ?? deployed(99801, 'shieldPool'),
    passes: envAddress(process.env.NEXT_PUBLIC_CALYX_ELYSIUM_TESTNET_PASSES) ?? deployed(99801, 'passes'),
    tokenSymbol: 'USDC',
    decimals: 6,
  },
  97: {
    escrow: envAddress(process.env.NEXT_PUBLIC_CALYX_BSC_TESTNET_ESCROW) ?? deployed(97, 'escrow'),
    token: envAddress(process.env.NEXT_PUBLIC_CALYX_BSC_TESTNET_TOKEN) ?? deployed(97, 'token'),
    shieldPool: null,
    passes: null,
    tokenSymbol: 'USDC',
    decimals: 6,
  },
};

export function getContracts(chainId: number): ChainContracts | null {
  return CONTRACTS[chainId as SupportedChainId] ?? null;
}

export type TokenMeta = { symbol: string; decimals: number };

/** Tokens that can appear in on-chain sessions, including legacy test tokens. */
export const TOKEN_META: Partial<Record<SupportedChainId, Record<string, TokenMeta>>> = {
  42431: {
    '0x20c0000000000000000000006a37da5c996874be': { symbol: 'OUSD', decimals: 6 },
  },
  46630: {
    '0x7e955252e15c84f5768b83c41a71f9eba181802f': { symbol: 'USDG', decimals: 6 },
    '0xe3bc488ae206a02ccf2892148ecaf915ff505ef7': { symbol: 'tUSD', decimals: 6 },
  },
  91342: {
    '0xe3bc488ae206a02ccf2892148ecaf915ff505ef7': { symbol: 'tUSD', decimals: 6 },
  },
  99801: {
    '0x4e9103fe69309afddc3b8da7db05fba1567112a2': { symbol: 'tUSD', decimals: 6 },
    '0x7d29d8047b905000459c0e80c34a26ceedcb47b2': { symbol: 'USDC', decimals: 6 },
  },
  97: {
    '0x38d81431b9f76d9699af7517040d5221d9dea252': { symbol: 'USDC', decimals: 6 },
    // Historical tokens from earlier BSC testnet runs; revoked on the current escrow.
    '0xec1c60d64a06896df296438c12edd14e974fde47': { symbol: 'USDC', decimals: 6 },
    '0x4e9103fe69309afddc3b8da7db05fba1567112a2': { symbol: 'tUSD', decimals: 6 },
  },
};

export function getTokenMeta(chainId: number, token?: string | null): TokenMeta | null {
  if (!token) return null;
  return TOKEN_META[chainId as SupportedChainId]?.[token.toLowerCase()] ?? null;
}
