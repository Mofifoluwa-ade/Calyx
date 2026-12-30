import {
  createWalletClient,
  custom,
  keccak256,
  stringToHex,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { getChain } from './chains';
import { getContracts } from './contracts';
import { ensureWalletChain } from './chainSwitch';
import { createShieldReadClient } from './shield';
import { getWalletProvider } from './wallets';

// Pass kind is on-chain metadata only today. Work Payment, Milestone Payout
// and Escrow Budget labels deliberately say "escrow link pending" because
// CalyxPasses does not bind a Pass to a CalyxEscrow session, budget or
// milestone yet.
export const PASS_KINDS = [
  { value: 0, key: 'gift', name: 'Gift Pass', label: 'GIFT · no work required' },
  { value: 1, key: 'payment', name: 'Work Payment Pass', label: 'WORK PAYMENT · escrow link pending' },
  { value: 2, key: 'payout', name: 'Milestone Payout Pass', label: 'WORK PAYOUT · escrow link pending' },
  { value: 3, key: 'budget', name: 'Escrow Budget Pass', label: 'BUDGET · escrow link pending' },
] as const;

export const PASS_STATE = ['Open', 'Accepted', 'Cancelled'] as const;

/** Testnet screening label attached to every Pass deposit until the ASP approves a label. */
export const PASS_LABEL = keccak256(stringToHex('calyx-pass-testnet-v1')) as Hex;

/** Matches the deploy-time verifier slot used by contracts/script/DeployShield.s.sol. */
export const SPEND_CIRCUIT_ID = keccak256(stringToHex('spend')) as Hex;
export const SPEND_CIRCUIT_VERSION = keccak256(stringToHex('1')) as Hex;

export const shieldPoolAbi = [
  {
    type: 'function',
    name: 'token',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'nextLeafIndex',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'ragequitDelay',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint64' }],
  },
  {
    type: 'function',
    name: 'aspRoot',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'approvedLabels',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'bytes32' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'verifiers',
    stateMutability: 'view',
    inputs: [
      { name: '', type: 'bytes32' },
      { name: '', type: 'bytes32' },
    ],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'deposits',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'uint256' }],
    outputs: [
      { name: 'amount', type: 'uint256' },
      { name: 'commitment', type: 'bytes32' },
      { name: 'depositor', type: 'address' },
      { name: 'label', type: 'bytes32' },
      { name: 'depositedAt', type: 'uint64' },
      { name: 'ragequit', type: 'bool' },
    ],
  },
] as const;

export const calyxPassesAbi = [
  {
    type: 'function',
    name: 'pool',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'passCount',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'recipientHashOf',
    stateMutability: 'pure',
    inputs: [
      { name: 'recipient', type: 'address' },
      { name: 'salt', type: 'bytes32' },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'getPass',
    stateMutability: 'view',
    inputs: [{ name: 'passId', type: 'uint256' }],
    outputs: [
      { name: 'kind', type: 'uint8' },
      { name: 'state', type: 'uint8' },
      { name: 'creator', type: 'address' },
      { name: 'recipientHash', type: 'bytes32' },
      { name: 'token', type: 'address' },
      { name: 'commitment', type: 'bytes32' },
      { name: 'leafIndex', type: 'uint256' },
      { name: 'amount', type: 'uint256' },
      { name: 'expiry', type: 'uint64' },
      { name: 'metadataHash', type: 'bytes32' },
      { name: 'acceptedBy', type: 'address' },
      { name: 'createdAt', type: 'uint64' },
    ],
  },
  {
    type: 'function',
    name: 'ragequitPass',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'passId', type: 'uint256' }],
    outputs: [],
  },
] as const;

export type PassView = {
  passId: bigint;
  kind: number;
  state: number;
  creator: Address;
  recipientHash: Hex;
  token: Address;
  commitment: Hex;
  leafIndex: bigint;
  amount: bigint;
  expiry: bigint;
  metadataHash: Hex;
  acceptedBy: Address;
  createdAt: bigint;
  ragequitAt: bigint;
  ragequitAvailable: boolean;
};

export type PassBoard = {
  configured: boolean;
  pool: Address | null;
  passes: Address | null;
  error?: string;
  token: Address | null;
  tokenSymbol: string;
  decimals: number;
  passCount: number;
  nextLeafIndex: number;
  ragequitDelay: bigint;
  labelApproved: boolean;
  spendVerifier: Address | null;
  spendVerifierReady: boolean;
  aspRoot: Hex;
  items: PassView[];
};

async function walletAndRead(chainId: number) {
  const ethereum = getWalletProvider();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');
  const chain = getChain(chainId);
  if (!chain?.testnet) throw new Error('Calyx only supports configured testnets.');
  const contracts = getContracts(chainId);
  if (!contracts?.passes || !contracts?.shieldPool) {
    throw new Error(`Calyx Passes are not configured on ${chain.name} yet.`);
  }
  await ensureWalletChain(chainId, ethereum);
  const walletClient = createWalletClient({ chain, transport: custom(ethereum) }) as WalletClient;
  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error('Wallet returned no account.');
  const publicClient = await createShieldReadClient(chainId);
  return { chain, contracts, walletClient, account, publicClient };
}

async function waitFor(passClient: PublicClient, hash: Hex) {
  const receipt = await passClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('The Pass transaction reverted.');
  return receipt;
}

export async function ragequitPassOnChain(options: { chainId: number; passId: bigint }): Promise<Hex> {
  const { chain, contracts, walletClient, account, publicClient } = await walletAndRead(options.chainId);
  if (!contracts.passes) throw new Error('Calyx Passes are not configured on this testnet.');
  const hash = await walletClient.writeContract({
    address: contracts.passes,
    abi: calyxPassesAbi,
    functionName: 'ragequitPass',
    args: [options.passId],
    account,
    chain,
  });
  await waitFor(publicClient, hash);
  return hash;
}

export async function readPassBoard(chainId: number, limit = 20): Promise<PassBoard> {
  const contracts = getContracts(chainId);
  const empty: PassBoard = {
    configured: Boolean(contracts?.shieldPool && contracts?.passes),
    pool: contracts?.shieldPool ?? null,
    passes: contracts?.passes ?? null,
    token: contracts?.token ?? null,
    tokenSymbol: contracts?.tokenSymbol ?? 'tUSD',
    decimals: contracts?.decimals ?? 6,
    passCount: 0,
    nextLeafIndex: 0,
    ragequitDelay: 0n,
    labelApproved: false,
    spendVerifier: null,
    spendVerifierReady: false,
    aspRoot: `0x${'00'.repeat(32)}` as Hex,
    items: [],
  };
  if (!empty.pool || !empty.passes || !contracts?.token) return empty;

  let publicClient: PublicClient;
  try {
    publicClient = await createShieldReadClient(chainId);
  } catch (error) {
    return { ...empty, error: error instanceof Error ? error.message : 'Could not load the Shield read transport.' };
  }

  try {
    const [poolToken, nextLeafIndex, ragequitDelay, aspRoot, labelApproved, spendVerifier, passCount, passPool] = await Promise.all([
      publicClient.readContract({ address: empty.pool, abi: shieldPoolAbi, functionName: 'token' }) as Promise<Address>,
      publicClient.readContract({ address: empty.pool, abi: shieldPoolAbi, functionName: 'nextLeafIndex' }) as Promise<bigint>,
      publicClient.readContract({ address: empty.pool, abi: shieldPoolAbi, functionName: 'ragequitDelay' }) as Promise<bigint>,
      publicClient.readContract({ address: empty.pool, abi: shieldPoolAbi, functionName: 'aspRoot' }) as Promise<Hex>,
      publicClient.readContract({ address: empty.pool, abi: shieldPoolAbi, functionName: 'approvedLabels', args: [PASS_LABEL] }) as Promise<boolean>,
      publicClient.readContract({
        address: empty.pool,
        abi: shieldPoolAbi,
        functionName: 'verifiers',
        args: [SPEND_CIRCUIT_ID, SPEND_CIRCUIT_VERSION],
      }) as Promise<Address>,
      publicClient.readContract({ address: empty.passes, abi: calyxPassesAbi, functionName: 'passCount' }) as Promise<bigint>,
      publicClient.readContract({ address: empty.passes, abi: calyxPassesAbi, functionName: 'pool' }) as Promise<Address>,
    ]);
    if (poolToken.toLowerCase() !== contracts.token.toLowerCase() || passPool.toLowerCase() !== empty.pool.toLowerCase()) {
      throw new Error('Pass contract, pool or token does not match the selected deployment.');
    }
    const count = Number(passCount);
    const take = Math.min(count, limit);
    const ids = Array.from({ length: take }, (_, index) => BigInt(count - 1 - index));
    const rawPasses = await Promise.all(
      ids.map((id) =>
        publicClient.readContract({ address: empty.passes!, abi: calyxPassesAbi, functionName: 'getPass', args: [id] }) as Promise<
          readonly [number, number, Address, Hex, Address, Hex, bigint, bigint, bigint, Hex, Address, bigint]
        >,
      ),
    );
    const items: PassView[] = rawPasses.map((p, index) => {
      const createdAt = BigInt(p[11]);
      const ragequitAt = createdAt + ragequitDelay;
      const state = Number(p[1]);
      return {
        passId: ids[index],
        kind: Number(p[0]),
        state,
        creator: p[2],
        recipientHash: p[3],
        token: p[4],
        commitment: p[5],
        leafIndex: p[6],
        amount: p[7],
        expiry: BigInt(p[8]),
        metadataHash: p[9],
        acceptedBy: p[10],
        createdAt,
        ragequitAt: ragequitAt,
        ragequitAvailable:
          state === 0 && !labelApproved && BigInt(Math.floor(Date.now() / 1000)) >= ragequitAt,
      };
    });
    const zero = `0x${'00'.repeat(20)}`;
    return {
      ...empty,
      token: poolToken,
      nextLeafIndex: Number(nextLeafIndex),
      ragequitDelay,
      aspRoot,
      labelApproved,
      spendVerifier: spendVerifier.toLowerCase() === zero ? null : spendVerifier,
      spendVerifierReady: spendVerifier.toLowerCase() !== zero,
      passCount: count,
      items,
    };
  } catch (error) {
    return { ...empty, error: error instanceof Error ? error.message : 'Could not read Calyx Passes from this testnet.' };
  }
}
