import {
  createWalletClient,
  custom,
  parseUnits,
  keccak256,
  encodeAbiParameters,
  toHex,
  type Address,
  type Hex,
  type WalletClient,
  type PublicClient,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { deriveSessionWorkerKey } from '@usecalyx/shield-sdk/sessionKeys';
import { calyxEscrowAbi, erc20Abi, getContracts } from './contracts';
import { getChain, DEFAULT_CHAIN } from './chains';
import { getWalletProvider, setActiveProvider } from './wallets';
import { ensureWalletChain } from './chainSwitch';
import { trackActivity } from './activityClient';
import { createShieldReadClient, shieldRelayConfigured } from './shield';
import type { SettlementVoucher } from './settlementVoucher';

export { connectInstalledWallet, disconnectWallet, getWalletProvider, subscribeActiveWallet } from './wallets';

export type OpenSessionParams = {
  title: string;
  description: string;
  budgetUsd: number;
  worker?: Address;
  durationSeconds?: number;
};

export type OpenSessionResult = {
  sessionId: Hex;
  txHash: Hex;
  chainId: number;
  /** Random salt kept in the local session note for off-chain title/description matching. */
  taskSalt: Hex;
};

/** Escrow credit a worker can withdraw, and tokens already sent to its address. */
export type WorkerFunds = { credit: bigint; held: bigint };

export type OnChainSession = {
  shieldWorker?: boolean;
  /** Shield sessions only. null when the balances could not be read. */
  workerFunds?: WorkerFunds | null;
  sessionId: Hex;
  requester: Address;
  worker: Address;
  token: Address;
  maxDeposit: bigint;
  claimedAmount: bigint;
  expiryTimestamp: bigint;
  state: number; // 0 NONE, 1 OPEN, 2 SETTLED, 3 REFUNDED
  taskHash: Hex;
  feeBps: number;
  generation: number;
  transactionHash?: Hex;
};

export type DashboardData = {
  chainId: number;
  chainName: string;
  address: Address | null;
  tokenBalance: bigint | null;
  tokenSymbol: string;
  decimals: number;
  contractsReady: boolean;
  sessions: OnChainSession[];
  sessionsTruncated: boolean;
  error?: string;
};

const STATE_LABEL: Record<number, string> = {
  0: 'None',
  1: 'Open',
  2: 'Settled',
  3: 'Refunded',
};

export function sessionStateLabel(state: number): string {
  return STATE_LABEL[state] ?? `State ${state}`;
}

export function formatToken(amount: bigint, decimals: number, symbol = ''): string {
  const unit = 10n ** BigInt(decimals);
  const absolute = amount < 0n ? -amount : amount;
  const whole = absolute / unit;
  const fraction = (absolute % unit).toString().padStart(decimals, '0');
  let cents = BigInt((fraction + '00').slice(0, 2));
  if (decimals > 2 && Number(fraction[2] ?? '0') >= 5) cents += 1n;
  const roundedWhole = whole + cents / 100n;
  cents %= 100n;
  const formatted = `${amount < 0n ? '-' : ''}${roundedWhole.toLocaleString()}.${cents.toString().padStart(2, '0')}`;
  return symbol ? `${formatted} ${symbol}` : formatted;
}

export function taskHashFromContent(title: string, description: string, salt: Hex): Hex {
  if (!/^0x[0-9a-fA-F]{64}$/.test(salt)) throw new Error('Task salt must be 32 bytes.');
  return keccak256(encodeAbiParameters(
    [{ type: 'string' }, { type: 'string' }, { type: 'bytes32' }],
    [title, description, salt],
  ));
}

function randomSessionId(): Hex {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return toHex(bytes);
}

export type InjectedWalletProvider = {
  request(args: { method: string; params?: unknown[] }): Promise<any>;
  on?: (event: string, handler: (...args: any[]) => void) => void;
  removeListener?: (event: string, handler: (...args: any[]) => void) => void;
  chainId?: string;
  isMetaMask?: boolean;
};

export async function connectWallet(provider = getWalletProvider()): Promise<Address> {
  const ethereum = provider;
  if (!ethereum) throw new Error('No injected wallet found');
  setActiveProvider(ethereum);
  const accounts: string[] = await ethereum.request({ method: 'eth_requestAccounts' });
  if (!accounts[0]) throw new Error('No account');
  return accounts[0] as Address;
}

export async function getConnectedAddress(provider = getWalletProvider()): Promise<Address | null> {
  const ethereum = provider;
  if (!ethereum) return null;
  try {
    const accounts: string[] = await ethereum.request({ method: 'eth_accounts' });
    return (accounts[0] as Address) ?? null;
  } catch {
    return null;
  }
}

/**
 * Load real dashboard state from the selected testnet.
 * No mock jobs. Empty sessions when contracts are missing or wallet is disconnected.
 */
export async function loadDashboardData(opts?: {
  chainId?: number;
  address?: Address | null;
  /** When Shield keys are unlocked, include sessions claimed by derived worker addresses. */
  shieldSessionSeed?: Hex;
}): Promise<DashboardData> {
  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const chain = getChain(chainId);
  const contracts = getContracts(chainId);

  const base: DashboardData = {
    chainId,
    chainName: chain?.name ?? `Chain ${chainId}`,
    address: opts?.address ?? null,
    tokenBalance: null,
    tokenSymbol: contracts?.tokenSymbol ?? 'USD',
    decimals: contracts?.decimals ?? 6,
    contractsReady: Boolean(contracts?.escrow && contracts?.token),
    sessions: [],
    sessionsTruncated: false,
  };

  let address = opts?.address ?? null;
  if (!address) address = await getConnectedAddress();
  base.address = address;

  if (!chain || !chain.testnet) {
    return { ...base, error: `Calyx only supports configured testnets. Unsupported chain ${chainId}` };
  }

  if (!contracts?.escrow || !contracts?.token) {
    return {
      ...base,
      error: `Contracts not deployed on ${chain.name} yet. Deploy the testnet contracts and configure the NEXT_PUBLIC_CALYX_* addresses from .env.example.`,
    };
  }

  if (!address) return base;

  const escrowAddress = contracts.escrow;
  const tokenAddress = contracts.token;
  let publicClient: PublicClient;
  try {
    publicClient = await createShieldReadClient(chainId);
  } catch (e: any) {
    return { ...base, error: e?.message || 'Could not load the Shield read transport.' };
  }

  try {
      const bal = await publicClient.readContract({
        address: tokenAddress,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [address],
      });
      base.tokenBalance = bal as bigint;

    // Read sessions directly from contract storage. Scanning logs from block 0 in
    // RPC-sized chunks can mean thousands of requests on chains with high block
    // heights, which left the dashboard skeleton loading indefinitely.
    const countRaw = (await publicClient.readContract({
      address: escrowAddress,
      abi: calyxEscrowAbi,
      functionName: 'getSessionCount',
    })) as bigint;
    const total = Number(countRaw);
    const maxToRead = 500;
    const startIndex = total > maxToRead ? total - maxToRead : 0;
    base.sessionsTruncated = total > maxToRead;

    const indexes = Array.from({ length: total - startIndex }, (_, offset) => total - 1 - offset);
    const sessionIds: Hex[] = [];
    for (let offset = 0; offset < indexes.length; offset += 50) {
      const batch = indexes.slice(offset, offset + 50);
      const ids = await Promise.all(batch.map((index) =>
        publicClient.readContract({
          address: escrowAddress,
          abi: calyxEscrowAbi,
          functionName: 'sessionIds',
          args: [BigInt(index)],
        }) as Promise<Hex>,
      ));
      sessionIds.push(...ids);
    }

    const sessions: OnChainSession[] = [];
    const paidWorkers: { token: Address; worker: Address }[] = [];
    // Bound concurrent contract reads so large wallets do not overwhelm public RPC endpoints.
    for (let offset = 0; offset < sessionIds.length; offset += 20) {
      const batch = sessionIds.slice(offset, offset + 20);
      const page = await Promise.all(batch.map(async (sessionId) => {
        const raw = (await publicClient.readContract({
          address: escrowAddress,
          abi: calyxEscrowAbi,
          functionName: 'sessions',
          args: [sessionId],
        })) as readonly [Hex, Address, Address, Address, bigint, bigint, bigint, number, Hex, number, Address, number, bigint];
        const requester = raw[1];
        const worker = raw[2];
        const requesterMatches = requester.toLowerCase() === address!.toLowerCase();
        const workerMatches = worker.toLowerCase() === address!.toLowerCase();
        if (raw[5] > 0n) paidWorkers.push({ token: raw[3], worker });
        let shieldWorker = false;
        if (!workerMatches && chainId !== 97 && opts?.shieldSessionSeed && !/^0x0{40}$/i.test(worker)) {
          try {
            const derived = privateKeyToAccount(
              deriveSessionWorkerKey({
                sessionSeed: opts.shieldSessionSeed,
                chainId,
                escrow: escrowAddress,
                sessionId: raw[0],
              }),
            ).address;
            shieldWorker = worker.toLowerCase() === derived.toLowerCase();
          } catch {
            shieldWorker = false;
          }
        }
        if (!requesterMatches && !workerMatches && !shieldWorker) {
          return null;
        }
        return {
          sessionId: raw[0],
          shieldWorker,
          requester,
          worker,
          token: raw[3],
          maxDeposit: raw[4],
          claimedAmount: raw[5],
          expiryTimestamp: raw[6],
          state: Number(raw[7]),
          taskHash: raw[8],
          feeBps: Number(raw[9]),
          generation: Number(raw[11]),
        } satisfies OnChainSession;
      }));
      for (const item of page) if (item) sessions.push(item);
    }
    // Ask about every paid worker in the loaded history, not only the derived
    // ones. Otherwise this burst would tell the gateway and RPC provider which
    // session addresses belong to one person.
    if (opts?.shieldSessionSeed && chainId !== 97 && shieldRelayConfigured()) {
      const funds = await readWorkerFunds(chainId, paidWorkers);
      for (const session of sessions) {
        if (!session.shieldWorker) continue;
        session.workerFunds = session.claimedAmount === 0n
          ? { credit: 0n, held: 0n }
          : funds.get(workerFundsKey(session.token, session.worker)) ?? null;
      }
    }
    base.sessions = sessions;

  } catch (e: any) {
    base.error = e?.shortMessage || e?.message || 'Failed to read chain state';
  }

  return base;
}

export async function openSessionOnChain(
  params: OpenSessionParams,
  opts?: { chainId?: number }
): Promise<OpenSessionResult> {
  const ethereum = getWalletProvider();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');

  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const chain = getChain(chainId);
  if (!chain || !chain.testnet) throw new Error(`Calyx only supports configured testnets. Unsupported chain: ${chainId}`);

  const contracts = getContracts(chainId);
  if (!contracts?.escrow || !contracts?.token) {
    throw new Error(
      `Contracts not deployed on ${chain.name} yet. Deploy the testnet contracts and configure the NEXT_PUBLIC_CALYX_* addresses from .env.example.`
    );
  }

  await ensureWalletChain(chainId, ethereum);

  const publicClient = await createShieldReadClient(chainId);
  const walletClient = createWalletClient({ chain, transport: custom(ethereum) }) as WalletClient;
  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error('Wallet returned no account');

  if (!Number.isFinite(params.budgetUsd) || params.budgetUsd <= 0) throw new Error('Budget must be greater than zero.');
  const amount = parseUnits(params.budgetUsd.toFixed(contracts.decimals), contracts.decimals);
  const sessionId = randomSessionId();
  const worker = (params.worker ?? '0x0000000000000000000000000000000000000000') as Address;
  const duration = BigInt(params.durationSeconds ?? 7 * 24 * 60 * 60);
  const taskSalt = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const taskHash = taskHashFromContent(params.title, params.description, taskSalt);

  const allowance = await publicClient.readContract({
    address: contracts.token,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [account, contracts.escrow],
  });

  if ((allowance as bigint) < amount) {
    const approveHash = await walletClient.writeContract({
      address: contracts.token,
      abi: erc20Abi,
      functionName: 'approve',
      args: [contracts.escrow, amount],
      account,
      chain,
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });
  }

  const txHash = await walletClient.writeContract({
    address: contracts.escrow,
    abi: calyxEscrowAbi,
    functionName: 'openSession',
    args: [sessionId, worker, contracts.token, amount, duration, taskHash],
    account,
    chain,
  });

  await publicClient.waitForTransactionReceipt({ hash: txHash });
  trackActivity('session_opened', { wallet: account, chainId, ref: sessionId });

  return { sessionId, txHash, chainId, taskSalt };
}

export async function claimSessionOnChain(sessionId: Hex, opts?: { chainId?: number }): Promise<Hex> {
  const ethereum = getWalletProvider();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');

  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const chain = getChain(chainId);
  if (!chain?.testnet) throw new Error('Calyx only supports configured testnets.');
  const contracts = getContracts(chainId);
  if (!contracts?.escrow) throw new Error(`CalyxEscrow is not deployed on ${chain.name} yet.`);

  await ensureWalletChain(chainId, ethereum);

  const walletClient = createWalletClient({ chain, transport: custom(ethereum) }) as WalletClient;
  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error('Wallet returned no account.');
  const hash = await walletClient.writeContract({
    address: contracts.escrow,
    abi: calyxEscrowAbi,
    functionName: 'claimSession',
    args: [sessionId],
    account,
    chain,
  });
  const publicClient = await createShieldReadClient(chainId);
  await publicClient.waitForTransactionReceipt({ hash });
  trackActivity('session_claimed', { wallet: account, chainId, ref: sessionId });
  return hash;
}

async function walletOnChain(chainId: number) {
  const ethereum = getWalletProvider();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');
  const chain = getChain(chainId);
  if (!chain?.testnet) throw new Error('Calyx only supports configured testnets.');
  const contracts = getContracts(chainId);
  if (!contracts?.escrow) throw new Error(`CalyxEscrow is not deployed on ${chain.name} yet.`);
  await ensureWalletChain(chainId, ethereum);
  const walletClient = createWalletClient({ chain, transport: custom(ethereum) }) as WalletClient;
  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error('Wallet returned no account.');
  const publicClient = await createShieldReadClient(chainId);
  return { chain, contracts, walletClient, account, publicClient };
}

type RawSession = readonly [Hex, Address, Address, Address, bigint, bigint, bigint, number, Hex, number, Address, number, bigint];

async function readRawSession(sessionId: Hex, chainId: number) {
  const contracts = getContracts(chainId);
  if (!contracts?.escrow) throw new Error('CalyxEscrow is not configured on this testnet.');
  const publicClient = await createShieldReadClient(chainId);
  return (await publicClient.readContract({
    address: contracts.escrow,
    abi: calyxEscrowAbi,
    functionName: 'sessions',
    args: [sessionId],
  })) as RawSession;
}

/**
 * Requester signs an EIP-712 voucher off-chain for the assigned worker. No
 * transaction is sent; the returned voucher can be handed to the worker, who
 * submits settleSessionBySig (usually through the Shield relayer).
 */
export async function signSettlementVoucher(
  sessionId: Hex,
  opts?: { chainId?: number; cumulativeAmount?: bigint; isFinal?: boolean; memo?: Hex },
): Promise<SettlementVoucher> {
  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const { contracts, walletClient, account } = await walletOnChain(chainId);
  const raw = await readRawSession(sessionId, chainId);
  if (raw[2].toLowerCase() === '0x0000000000000000000000000000000000000000') {
    throw new Error('A worker must claim this session before a voucher can be signed.');
  }
  const amount = opts?.cumulativeAmount ?? raw[4];
  const isFinal = opts?.isFinal ?? true;
  const memo = opts?.memo ?? toHex('CALYX_RELEASE');
  if (amount <= raw[5]) throw new Error('Voucher amount must exceed what was already settled.');
  if (amount > raw[4]) throw new Error('Voucher amount exceeds the locked budget.');
  const signature = await walletClient.signTypedData({
    account,
    domain: { name: 'CalyxEscrow', version: '1', chainId, verifyingContract: contracts.escrow! },
    types: {
      Voucher: [
        { name: 'sessionId', type: 'bytes32' },
        { name: 'generation', type: 'uint32' },
        { name: 'worker', type: 'address' },
        { name: 'cumulativeAmount', type: 'uint256' },
        { name: 'isFinal', type: 'bool' },
        { name: 'memoHash', type: 'bytes32' },
      ],
    },
    primaryType: 'Voucher',
    message: {
      sessionId,
      generation: raw[11],
      worker: raw[2],
      cumulativeAmount: amount,
      isFinal,
      memoHash: keccak256(memo),
    },
  });
  trackActivity('voucher_signed', { wallet: account, chainId, ref: sessionId });
  return {
    version: 1,
    chainId,
    escrow: contracts.escrow!,
    sessionId,
    generation: raw[11],
    worker: raw[2],
    cumulativeAmount: amount.toString(),
    isFinal,
    memo,
    signature,
  };
}

/** Requester signs a full-budget final voucher for the assigned worker. */
export async function signFullSettlementVoucher(
  sessionId: Hex,
  opts?: { chainId?: number },
): Promise<SettlementVoucher> {
  return signSettlementVoucher(sessionId, { ...opts, isFinal: true, memo: toHex('CALYX_RELEASE') });
}

/** Worker cashes a requester voucher directly from its own connected wallet. */
export async function settleSessionWithVoucherOnChain(
  voucher: SettlementVoucher,
  opts?: { chainId?: number },
): Promise<Hex> {
  const chainId = opts?.chainId ?? voucher.chainId;
  if (chainId !== voucher.chainId) throw new Error('Voucher is for a different chain.');
  const { chain, contracts, walletClient, account, publicClient } = await walletOnChain(chainId);
  if (!contracts.escrow || contracts.escrow.toLowerCase() !== voucher.escrow.toLowerCase()) {
    throw new Error('Voucher is for a different escrow.');
  }
  const hash = await walletClient.writeContract({
    address: contracts.escrow,
    abi: calyxEscrowAbi,
    functionName: 'settleSession',
    args: [
      voucher.sessionId,
      BigInt(voucher.cumulativeAmount),
      voucher.isFinal,
      voucher.signature,
      voucher.memo,
    ],
    account,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  trackActivity('session_settled', { wallet: account, chainId, ref: voucher.sessionId });
  return hash;
}

/**
 * A direct settlement transfers to the worker's address. A Shield worker is a
 * fresh address with no gas, so the payout would be stranded there. It never
 * sends a transaction, while a public worker sent at least its claim.
 */
export async function workerCanReceiveDirectly(chainId: number, worker: Address): Promise<boolean> {
  if (chainId === 97) return true;
  const publicClient = await createShieldReadClient(chainId);
  return (await publicClient.getTransactionCount({ address: worker })) > 0;
}

/** Requester signs a voucher for the full locked budget and settles the session directly. */
export async function releaseSessionOnChain(sessionId: Hex, opts?: { chainId?: number }): Promise<Hex> {
  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const worker = (await readRawSession(sessionId, chainId))[2];
  if (!(await workerCanReceiveDirectly(chainId, worker))) {
    throw new Error('This worker address has never sent a transaction, so a direct payout could be stranded there. Send the worker a settlement voucher instead.');
  }
  const voucher = await signFullSettlementVoucher(sessionId, { chainId });
  return settleSessionWithVoucherOnChain(voucher, { chainId });
}

export async function refundSessionOnChain(sessionId: Hex, opts?: { chainId?: number }): Promise<Hex> {
  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const { chain, contracts, walletClient, account, publicClient } = await walletOnChain(chainId);
  const hash = await walletClient.writeContract({
    address: contracts.escrow!,
    abi: calyxEscrowAbi,
    functionName: 'refundExpiredSession',
    args: [sessionId],
    account,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  trackActivity('session_refunded', { wallet: account, chainId, ref: sessionId });
  return hash;
}

async function sessionCallOnChain(
  functionName: 'cancelSession' | 'releaseClaim' | 'resetStaleClaim',
  sessionId: Hex,
  opts?: { chainId?: number },
): Promise<Hex> {
  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const { chain, contracts, walletClient, account, publicClient } = await walletOnChain(chainId);
  const hash = await walletClient.writeContract({
    address: contracts.escrow!,
    abi: calyxEscrowAbi,
    functionName,
    args: [sessionId],
    account,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

/** Requester cancels before claim, or once a claim is stale with no settlement. Refunds the budget. */
export async function cancelSessionOnChain(sessionId: Hex, opts?: { chainId?: number }): Promise<Hex> {
  return sessionCallOnChain('cancelSession', sessionId, opts);
}

/** Worker gives up the claim before any settlement. */
export async function releaseClaimOnChain(sessionId: Hex, opts?: { chainId?: number }): Promise<Hex> {
  return sessionCallOnChain('releaseClaim', sessionId, opts);
}

/** Requester resets a claim that produced no settlement within the claim timeout. */
export async function resetStaleClaimOnChain(sessionId: Hex, opts?: { chainId?: number }): Promise<Hex> {
  return sessionCallOnChain('resetStaleClaim', sessionId, opts);
}

/** Pull-payment fallback balance owed to an account for a token. */
export async function readClaimable(
  token: Address,
  account: Address,
  opts?: { chainId?: number },
): Promise<bigint> {
  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const chain = getChain(chainId);
  if (!chain?.testnet) throw new Error('Calyx only supports configured testnets.');
  const contracts = getContracts(chainId);
  if (!contracts?.escrow) throw new Error(`CalyxEscrow is not deployed on ${chain.name} yet.`);
  const publicClient = await createShieldReadClient(chainId);
  return (await publicClient.readContract({
    address: contracts.escrow,
    abi: calyxEscrowAbi,
    functionName: 'claimable',
    args: [token, account],
  })) as bigint;
}

export function workerFundsKey(token: Address, worker: Address): string {
  return `${token}:${worker}`.toLowerCase();
}

/** Reads escrow credit and token balance for each worker. Failed reads map to null. */
export async function readWorkerFunds(
  chainId: number,
  workers: readonly { token: Address; worker: Address }[],
): Promise<Map<string, WorkerFunds | null>> {
  const escrow = getContracts(chainId)?.escrow;
  if (!escrow) throw new Error('CalyxEscrow is not configured on this testnet.');
  const unique = [...new Map(workers.map((item) => [workerFundsKey(item.token, item.worker), item])).entries()];
  const out = new Map<string, WorkerFunds | null>();
  if (!unique.length) return out;
  const publicClient = await createShieldReadClient(chainId);
  for (let offset = 0; offset < unique.length; offset += 50) {
    await Promise.all(unique.slice(offset, offset + 50).map(async ([key, { token, worker }]) => {
      try {
        const [credit, held] = await Promise.all([
          publicClient.readContract({ address: escrow, abi: calyxEscrowAbi, functionName: 'claimable', args: [token, worker] }),
          publicClient.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [worker] }),
        ]);
        out.set(key, { credit: credit as bigint, held: held as bigint });
      } catch {
        out.set(key, null);
      }
    }));
  }
  return out;
}

/** Withdraw the pull-payment fallback balance for a token to the connected wallet. */
export async function withdrawClaimableOnChain(token: Address, opts?: { chainId?: number }): Promise<Hex> {
  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const { chain, contracts, walletClient, account, publicClient } = await walletOnChain(chainId);
  const hash = await walletClient.writeContract({
    address: contracts.escrow!,
    abi: calyxEscrowAbi,
    functionName: 'withdrawClaimable',
    args: [token],
    account,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}


/** Fund test tokens: Tempo uses its official faucet, other testnets mint the MockTIP20 token. */
export async function requestTestTokensOnChain(opts?: { chainId?: number }): Promise<string> {
  const ethereum = getWalletProvider();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');

  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const chain = getChain(chainId);
  if (!chain?.testnet) throw new Error('Calyx test-token faucet is testnet-only.');
  const contracts = getContracts(chainId);
  if (!contracts?.token) throw new Error(`Test token is not configured on ${chain.name} yet.`);
  if (chainId === 46630) {
    throw new Error('Robinhood uses testnet USDG from the Paxos faucet. Open https://faucet.paxos.com/?network=robinhood to claim it.');
  }
  if (chainId === 99801) {
    throw new Error('Elysium uses bridged testnet USDC. Claim test USDC on HyperEVM testnet and bridge it to Elysium.');
  }
  const tokenAddress = contracts.token;

  await ensureWalletChain(chainId, ethereum);

  // BSC testnet uses Tidepool's test USDC, whose faucet() drips 100 test USDC.
  if (chainId === 97) {
    const walletClient = createWalletClient({ chain, transport: custom(ethereum) }) as WalletClient;
    const [account] = await walletClient.requestAddresses();
    if (!account) throw new Error('Wallet returned no account.');
    const usdcFaucetAbi = [{
      type: 'function',
      name: 'faucet',
      stateMutability: 'nonpayable',
      inputs: [],
      outputs: [],
    }] as const;
    const hash = await walletClient.writeContract({
      address: tokenAddress,
      abi: usdcFaucetAbi,
      functionName: 'faucet',
      account,
      chain,
    });
    const publicClient = await createShieldReadClient(chainId);
    await publicClient.waitForTransactionReceipt({ hash });
    trackActivity('faucet_requested', { wallet: account, chainId });
    return hash;
  }

  const walletClient = createWalletClient({ chain, transport: custom(ethereum) }) as WalletClient;
  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error('Wallet returned no account.');

  // Tempo has no mock token: use the official faucet, which also funds gas tokens.
  if (chainId === 42431) {
    const response = await fetch('/api/faucet', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address: account, chainId }),
    });
    const result = (await response.json()) as { ok?: boolean; error?: string; txHashes?: string[] };
    if (!response.ok || !result.ok) {
      throw new Error(result.error || 'The Tempo faucet request failed.');
    }
    const hashes = (result.txHashes ?? []) as Hex[];
    if (hashes.length > 0) {
      const publicClient = await createShieldReadClient(chainId);
      await Promise.all(hashes.map((hash) => publicClient.waitForTransactionReceipt({ hash })));
    }
    trackActivity('faucet_requested', { wallet: account, chainId });
    return hashes[0] ?? '';
  }

  const faucetAbi = [{
    type: 'function',
    name: '_mint',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }],
    outputs: [],
  }] as const;
  const amount = parseUnits('1000', contracts.decimals);
  const hash = await walletClient.writeContract({
    address: tokenAddress,
    abi: faucetAbi,
    functionName: '_mint',
    args: [account, amount],
    account,
    chain,
  });
  const publicClient = await createShieldReadClient(chainId);
  await publicClient.waitForTransactionReceipt({ hash });
  trackActivity('faucet_requested', { wallet: account, chainId });
  return hash;
}
