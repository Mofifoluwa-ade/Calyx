import type { Address, Chain, Hex } from 'viem';

export const BSC_TESTNET_CHAIN_ID = 97;
export const DEFAULT_BSC_TESTNET_RPC = 'https://bsc-testnet-rpc.publicnode.com';
export const DEFAULT_API_BASE = 'https://calyx-pay.vercel.app';
export const MULTICALL3_ADDRESS: Address = '0xcA11bde05977b3631167028862bE2a173976CA11';
export const BURN_ADDRESS: Address = '0x000000000000000000000000000000000000dEaD';
export const ZERO_ADDRESS: Address = '0x0000000000000000000000000000000000000000';
export const MAX_BPS = 10_000n;

export const ECHO_URLS = [
  'https://api.ipify.org',
  'https://icanhazip.com',
  'https://checkip.amazonaws.com',
] as const;

export const DEFAULT_NYM_SETUP_OPTIONS = {
  connectTimeoutMs: 30_000,
  iprAttemptTimeoutMs: 20_000,
  iprMaxAttempts: 4,
  // The Nym quickstart uses this option for request/response fetch clients.
  // Set CALYX_NYM_COVER_TRAFFIC=1 to keep optional cover/Poisson decoys on.
  disableCoverTraffic: process.env.CALYX_NYM_COVER_TRAFFIC !== '1',
  disablePoissonTraffic: process.env.CALYX_NYM_COVER_TRAFFIC !== '1',
} as const;

export const bscTestnet: Chain = {
  id: BSC_TESTNET_CHAIN_ID,
  name: 'BNB Smart Chain Testnet',
  nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 },
  rpcUrls: { default: { http: [DEFAULT_BSC_TESTNET_RPC] } },
  blockExplorers: { default: { name: 'BscScan Testnet', url: 'https://testnet.bscscan.com' } },
  testnet: true,
};

export const TESTNET_CHAINS: Record<number, Chain> = {
  97: bscTestnet,
  42431: {
    id: 42431,
    name: 'Tempo Moderato',
    nativeCurrency: { name: 'USD', symbol: 'USD', decimals: 18 },
    rpcUrls: { default: { http: ['https://rpc.moderato.tempo.xyz'] } },
    blockExplorers: { default: { name: 'Tempo Explorer', url: 'https://explore.testnet.tempo.xyz' } },
    testnet: true,
  },
  46630: {
    id: 46630,
    name: 'Robinhood Chain Testnet',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: ['https://rpc.testnet.chain.robinhood.com'] } },
    blockExplorers: { default: { name: 'Robinhood Explorer', url: 'https://explorer.testnet.chain.robinhood.com' } },
    testnet: true,
  },
  91342: {
    id: 91342,
    name: 'Giwa Sepolia',
    nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    rpcUrls: { default: { http: ['https://sepolia-rpc.giwa.io'] } },
    blockExplorers: { default: { name: 'Giwa Explorer', url: 'https://sepolia-explorer.giwa.io' } },
    testnet: true,
  },
  99801: {
    id: 99801,
    name: 'Elysium Testnet',
    nativeCurrency: { name: 'HYPE', symbol: 'HYPE', decimals: 18 },
    rpcUrls: { default: { http: ['https://testnet-rpc.elysium.kinetiq.xyz'] } },
    blockExplorers: { default: { name: 'Elysium Explorer', url: 'https://elysium.kinetiq.xyz/testnet-explorer' } },
    testnet: true,
  },
};

/** Minimal CalyxEscrow ABI used by the agent worker. */
export const calyxEscrowAbi = [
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
    name: 'claimSession',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'sessionId', type: 'bytes32' }],
    outputs: [],
  },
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
      { name: 'isFinal', type: 'bool' },
      { name: 'signature', type: 'bytes' },
      { name: 'tip20Memo', type: 'bytes' },
    ],
    outputs: [],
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
] as const;

export const tokenAbi = [
  {
    type: 'function',
    name: '_mint',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [],
  },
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
] as const;

export const voucherTypes = {
  Voucher: [
    { name: 'sessionId', type: 'bytes32' },
    { name: 'generation', type: 'uint32' },
    { name: 'worker', type: 'address' },
    { name: 'cumulativeAmount', type: 'uint256' },
    { name: 'isFinal', type: 'bool' },
    { name: 'memoHash', type: 'bytes32' },
  ],
} as const;

export const voucherMemo: Hex = '0x43414c59585f52454c45415345'; // "CALYX_RELEASE"
