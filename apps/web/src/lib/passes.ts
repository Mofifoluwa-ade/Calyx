import {
  bytesToHex,
  createWalletClient,
  custom,
  decodeEventLog,
  encodeAbiParameters,
  getAddress,
  isAddress,
  keccak256,
  parseUnits,
  stringToHex,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { transparentNoteCommitment } from '@calyx/shield-sdk/pool';
import { getChain } from './chains';
import { erc20Abi, getContracts } from './contracts';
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
    name: 'createPass',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'kind', type: 'uint8' },
      { name: 'amount', type: 'uint256' },
      { name: 'commitment', type: 'bytes32' },
      { name: 'label', type: 'bytes32' },
      { name: 'recipientHash', type: 'bytes32' },
      { name: 'expiry', type: 'uint64' },
      { name: 'metadataHash', type: 'bytes32' },
    ],
    outputs: [{ name: 'passId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'acceptPass',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'passId', type: 'uint256' },
      { name: 'salt', type: 'bytes32' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'ragequitPass',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'passId', type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'event',
    name: 'PassCreated',
    inputs: [
      { name: 'passId', type: 'uint256', indexed: true },
      { name: 'kind', type: 'uint8', indexed: true },
      { name: 'creator', type: 'address', indexed: true },
      { name: 'recipientHash', type: 'bytes32', indexed: false },
      { name: 'token', type: 'address', indexed: false },
      { name: 'commitment', type: 'bytes32', indexed: false },
      { name: 'leafIndex', type: 'uint256', indexed: false },
      { name: 'amount', type: 'uint256', indexed: false },
      { name: 'expiry', type: 'uint64', indexed: false },
      { name: 'metadataHash', type: 'bytes32', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'PassAccepted',
    inputs: [
      { name: 'passId', type: 'uint256', indexed: true },
      { name: 'acceptedBy', type: 'address', indexed: true },
    ],
  },
  {
    type: 'event',
    name: 'PassCancelled',
    inputs: [
      { name: 'passId', type: 'uint256', indexed: true },
      { name: 'creator', type: 'address', indexed: true },
      { name: 'refundedAmount', type: 'uint256', indexed: false },
    ],
  },
] as const;

export type StoredPassNote = {
  chainId: number;
  passId: string;
  creator: string;
  token: string;
  amount: string;
  ownerKey: Hex;
  blinding: Hex;
  kind: number;
  label: Hex;
  recipientHash: Hex;
  salt: Hex | null;
  expiry: string;
  metadataHash: Hex;
  commitment: Hex;
  createdAt: number;
};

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

const NOTE_STORAGE_KEY = 'calyx.passNotes';

/** Owner key for a Pass note, derived from the Shield spending key. */
export function passNoteOwnerKey(spendingKey: bigint): Hex {
  return keccak256(
    encodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'uint256' }],
      [keccak256(stringToHex('CalyxPassNoteOwner@2')), spendingKey],
    ),
  );
}

export function randomBytes32(): Hex {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes) as Hex;
}

export function passKindBytes32(kind: number): Hex {
  return encodeAbiParameters([{ type: 'uint256' }], [BigInt(kind)]) as Hex;
}

export function passRecipientHash(recipient: Address, salt: Hex): Hex {
  return keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'bytes32' }], [getAddress(recipient), salt]));
}

export function readStoredPassNotes(): StoredPassNote[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(NOTE_STORAGE_KEY) ?? '[]') as StoredPassNote[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredPassNotes(notes: StoredPassNote[]) {
  window.localStorage.setItem(NOTE_STORAGE_KEY, JSON.stringify(notes.slice(0, 120)));
}

export function saveStoredPassNote(note: StoredPassNote) {
  if (typeof window === 'undefined') return;
  const next = [
    note,
    ...readStoredPassNotes().filter(
      (item) => !(item.chainId === note.chainId && item.commitment.toLowerCase() === note.commitment.toLowerCase()),
    ),
  ];
  try {
    writeStoredPassNotes(next);
  } catch {
    // Storage can be blocked in private mode; the Pass still exists on-chain.
  }
}

export function removeStoredPassNote(chainId: number, commitment: string) {
  if (typeof window === 'undefined') return;
  try {
    writeStoredPassNotes(
      readStoredPassNotes().filter(
        (item) => !(item.chainId === chainId && item.commitment.toLowerCase() === commitment.toLowerCase()),
      ),
    );
  } catch {
    // Ignore storage failures.
  }
}

export function findStoredPassNote(chainId: number, commitment: string): StoredPassNote | null {
  return (
    readStoredPassNotes().find(
      (item) => item.chainId === chainId && item.commitment.toLowerCase() === commitment.toLowerCase(),
    ) ?? null
  );
}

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

export async function createPassOnChain(options: {
  chainId: number;
  spendingKey: bigint;
  kind: number;
  amount: string;
  recipient?: Address | null;
  expirySeconds?: number | null;
  metadataText?: string | null;
}): Promise<{ passId: bigint; txHash: Hex; commitment: Hex; salt: Hex | null; note: StoredPassNote }> {
  if (!Number.isInteger(options.kind) || options.kind < 0 || options.kind > 3) throw new Error('Choose a Pass kind.');
  const decimals = getContracts(options.chainId)?.decimals ?? 6;
  const amount = parseUnits(options.amount, decimals);
  if (amount <= 0n) throw new Error('Amount must be greater than zero.');
  if (options.recipient && !isAddress(options.recipient)) throw new Error('Recipient must be a valid address.');
  const { chain, contracts, walletClient, account, publicClient } = await walletAndRead(options.chainId);
  if (!contracts.passes || !contracts.shieldPool || !contracts.token) {
    throw new Error(`Calyx Passes are not configured on ${chain.name} yet.`);
  }

  const ownerKey = passNoteOwnerKey(options.spendingKey);
  const blinding = randomBytes32();
  const commitment = transparentNoteCommitment({
    token: contracts.token,
    amount,
    ownerKey,
    blinding,
    kind: passKindBytes32(options.kind),
  });
  const salt = options.recipient ? randomBytes32() : null;
  const recipientHash = options.recipient && salt ? passRecipientHash(options.recipient, salt) : (`0x${'00'.repeat(32)}` as Hex);
  const expiry = options.expirySeconds && options.expirySeconds > 0
    ? BigInt(Math.floor(Date.now() / 1000) + Math.floor(options.expirySeconds))
    : 0n;
  const metadataHash = keccak256(stringToHex(options.metadataText?.trim() || `calyx-pass:${options.kind}:${Date.now()}`));

  const allowance = (await publicClient.readContract({
    address: contracts.token,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [account, contracts.passes],
  })) as bigint;
  if (allowance < amount) {
    const approveHash = await walletClient.writeContract({
      address: contracts.token,
      abi: erc20Abi,
      functionName: 'approve',
      args: [contracts.passes, amount],
      account,
      chain,
    });
    await waitFor(publicClient, approveHash);
  }

  const txHash = await walletClient.writeContract({
    address: contracts.passes,
    abi: calyxPassesAbi,
    functionName: 'createPass',
    args: [options.kind, amount, commitment, PASS_LABEL, recipientHash, expiry, metadataHash],
    account,
    chain,
  });
  const receipt = await waitFor(publicClient, txHash);

  let passId: bigint | null = null;
  let leafIndex: bigint | null = null;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== contracts.passes.toLowerCase()) continue;
    try {
      const decoded = decodeEventLog({
        abi: calyxPassesAbi,
        eventName: 'PassCreated',
        data: log.data,
        topics: log.topics,
      });
      const args = decoded.args as { passId: bigint; leafIndex: bigint };
      passId = args.passId;
      leafIndex = args.leafIndex;
      break;
    } catch {
      // Not our event.
    }
  }
  if (passId === null) throw new Error('Pass creation confirmed but the PassCreated event was not found.');
  if (leafIndex === null) throw new Error('Pass creation confirmed but the leaf index was not found.');

  const note: StoredPassNote = {
    chainId: options.chainId,
    passId: passId.toString(),
    creator: account,
    token: contracts.token,
    amount: amount.toString(),
    ownerKey,
    blinding,
    kind: options.kind,
    label: PASS_LABEL,
    recipientHash,
    salt,
    expiry: expiry.toString(),
    metadataHash,
    commitment,
    createdAt: Date.now(),
  };
  saveStoredPassNote(note);
  return { passId, txHash, commitment, salt, note };
}

export async function acceptPassOnChain(options: {
  chainId: number;
  passId: bigint;
  salt?: Hex | null;
}): Promise<Hex> {
  const { chain, contracts, walletClient, account, publicClient } = await walletAndRead(options.chainId);
  if (!contracts.passes) throw new Error('Calyx Passes are not configured on this testnet.');
  const salt = options.salt && /^0x[0-9a-fA-F]{64}$/.test(options.salt) ? options.salt : (`0x${'00'.repeat(32)}` as Hex);
  const hash = await walletClient.writeContract({
    address: contracts.passes,
    abi: calyxPassesAbi,
    functionName: 'acceptPass',
    args: [options.passId, salt],
    account,
    chain,
  });
  await waitFor(publicClient, hash);
  return hash;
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
  const note = findStoredPassNote(options.chainId, (await readPassCommitment(publicClient, contracts.passes, options.passId)) ?? '');
  if (note) removeStoredPassNote(options.chainId, note.commitment);
  return hash;
}

async function readPassCommitment(publicClient: PublicClient, passes: Address, passId: bigint): Promise<Hex | null> {
  try {
    const p = (await publicClient.readContract({
      address: passes,
      abi: calyxPassesAbi,
      functionName: 'getPass',
      args: [passId],
    })) as unknown as readonly [number, number, Address, Hex, Address, Hex, bigint, bigint, bigint, Hex, Address, bigint];
    return p[5];
  } catch {
    return null;
  }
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
    const [poolToken, nextLeafIndex, ragequitDelay, aspRoot, labelApproved, spendVerifier, passCount] = await Promise.all([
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
    ]);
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
    const zero = `0x${'00'.repeat(40)}`;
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
