import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseUnits,
  keccak256,
  encodePacked,
  toHex,
  type Address,
  type Hex,
  type WalletClient,
  type PublicClient,
} from 'viem';
import { calyxEscrowAbi, erc20Abi, getContracts, sessionOpenedEvent, sessionWorkerAssignedEvent } from './contracts';
import { getChain, DEFAULT_CHAIN } from './chains';
import { getWalletProvider, setActiveProvider } from './wallets';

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
};

export type OnChainSession = {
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

function taskHashFromContent(title: string, description: string): Hex {
  return keccak256(encodePacked(['string', 'string'], [title, description]));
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
  const publicClient = createPublicClient({
    chain,
    transport: http(),
  }) as PublicClient;

  try {
      const bal = await publicClient.readContract({
        address: tokenAddress,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [address],
      });
      base.tokenBalance = bal as bigint;

    // Read historical activity in bounded ranges to avoid a single oversized RPC log query.
    const latestBlock = await publicClient.getBlockNumber();
    const readLogsInChunks = async <T,>(read: (fromBlock: bigint, toBlock: bigint) => Promise<T[]>) => {
      const collected: T[] = [];
      const chunkSize = 20_000n;
      for (let fromBlock = 0n; fromBlock <= latestBlock; fromBlock += chunkSize) {
        const toBlock = fromBlock + chunkSize - 1n > latestBlock ? latestBlock : fromBlock + chunkSize - 1n;
        const page = await read(fromBlock, toBlock);
        collected.push(...page);
      }
      return collected;
    };
    const [openedByRequester, openedByWorker, workerAssignments] = await Promise.all([
      readLogsInChunks((fromBlock, toBlock) => publicClient.getLogs({
        address: escrowAddress, event: sessionOpenedEvent, args: { requester: address }, fromBlock, toBlock,
      })),
      readLogsInChunks((fromBlock, toBlock) => publicClient.getLogs({
        address: escrowAddress, event: sessionOpenedEvent, args: { worker: address }, fromBlock, toBlock,
      })),
      readLogsInChunks((fromBlock, toBlock) => publicClient.getLogs({
        address: escrowAddress, event: sessionWorkerAssignedEvent, args: { worker: address }, fromBlock, toBlock,
      })),
    ]);

    const accountLogs = [...openedByRequester, ...openedByWorker, ...workerAssignments]
      .sort((a, b) => {
        const blockOrder = (b.blockNumber ?? 0n) - (a.blockNumber ?? 0n);
        if (blockOrder !== 0n) return blockOrder > 0n ? 1 : -1;
        return Number((b.logIndex ?? 0) - (a.logIndex ?? 0));
      }) as unknown as Array<{ args: { sessionId?: Hex }; transactionHash?: Hex }>;
    const transactionBySession = new Map<Hex, Hex>();
    for (const log of accountLogs) {
      const sessionId = log.args.sessionId;
      if (sessionId && log.transactionHash && !transactionBySession.has(sessionId)) {
        transactionBySession.set(sessionId, log.transactionHash);
      }
    }
    const sessionIds = [...new Set(accountLogs.map((log) => log.args.sessionId).filter((id): id is Hex => Boolean(id)))];

    const sessions: OnChainSession[] = [];
    // Bound concurrent contract reads so large wallets do not overwhelm public RPC endpoints.
    for (let offset = 0; offset < sessionIds.length; offset += 20) {
      const batch = sessionIds.slice(offset, offset + 20);
      const page = await Promise.all(batch.map(async (sessionId) => {
        const raw = (await publicClient.readContract({
          address: escrowAddress,
          abi: calyxEscrowAbi,
          functionName: 'sessions',
          args: [sessionId],
        })) as readonly [Hex, Address, Address, Address, bigint, bigint, bigint, number, Hex, number];

        return {
          sessionId: raw[0],
          requester: raw[1],
          worker: raw[2],
          token: raw[3],
          maxDeposit: raw[4],
          claimedAmount: raw[5],
          expiryTimestamp: raw[6],
          state: Number(raw[7]),
          taskHash: raw[8],
          feeBps: Number(raw[9]),
          transactionHash: transactionBySession.get(sessionId),
        } satisfies OnChainSession;
      }));
      sessions.push(...page);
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

  const currentHex = await ethereum.request({ method: 'eth_chainId' });
  const current = Number.parseInt(String(currentHex), 16);
  if (current !== chainId) {
    try {
      await ethereum.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: `0x${chainId.toString(16)}` }],
      });
    } catch (switchErr: any) {
      if (switchErr?.code === 4902) {
        await ethereum.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: `0x${chainId.toString(16)}`,
              chainName: chain.name,
              nativeCurrency: chain.nativeCurrency,
              rpcUrls: chain.rpcUrls.default.http,
              blockExplorerUrls: chain.blockExplorers
                ? [chain.blockExplorers.default.url]
                : undefined,
            },
          ],
        });
        await ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: `0x${chainId.toString(16)}` }],
        });
      } else {
        throw switchErr;
      }
    }
  }

  const walletChainHex = await ethereum.request({ method: 'eth_chainId' });
  if (Number.parseInt(String(walletChainHex), 16) !== chainId) throw new Error('Wallet is not connected to the selected testnet.');

  const publicClient = createPublicClient({ chain, transport: http() }) as PublicClient;
  const walletClient = createWalletClient({ chain, transport: custom(ethereum) }) as WalletClient;
  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error('Wallet returned no account');

  if (!Number.isFinite(params.budgetUsd) || params.budgetUsd <= 0) throw new Error('Budget must be greater than zero.');
  const amount = parseUnits(params.budgetUsd.toFixed(contracts.decimals), contracts.decimals);
  const sessionId = randomSessionId();
  const worker = (params.worker ?? '0x0000000000000000000000000000000000000000') as Address;
  const duration = BigInt(params.durationSeconds ?? 7 * 24 * 60 * 60);
  const taskHash = taskHashFromContent(params.title, params.description);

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

  return { sessionId, txHash, chainId };
}

export async function claimSessionOnChain(sessionId: Hex, opts?: { chainId?: number }): Promise<Hex> {
  const ethereum = getWalletProvider();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');

  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const chain = getChain(chainId);
  if (!chain?.testnet) throw new Error('Calyx only supports configured testnets.');
  const contracts = getContracts(chainId);
  if (!contracts?.escrow) throw new Error(`CalyxEscrow is not deployed on ${chain.name} yet.`);

  const currentHex = await ethereum.request({ method: 'eth_chainId' });
  if (Number.parseInt(String(currentHex), 16) !== chainId) {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: `0x${chainId.toString(16)}` }],
    });
  }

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
  const publicClient = createPublicClient({ chain, transport: http() }) as PublicClient;
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}

async function walletOnChain(chainId: number) {
  const ethereum = getWalletProvider();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');
  const chain = getChain(chainId);
  if (!chain?.testnet) throw new Error('Calyx only supports configured testnets.');
  const contracts = getContracts(chainId);
  if (!contracts?.escrow) throw new Error(`CalyxEscrow is not deployed on ${chain.name} yet.`);
  const currentHex = await ethereum.request({ method: 'eth_chainId' });
  if (Number.parseInt(String(currentHex), 16) !== chainId) {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: `0x${chainId.toString(16)}` }],
    });
  }
  const walletClient = createWalletClient({ chain, transport: custom(ethereum) }) as WalletClient;
  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error('Wallet returned no account.');
  const publicClient = createPublicClient({ chain, transport: http() }) as PublicClient;
  return { chain, contracts, walletClient, account, publicClient };
}

/** Requester signs a voucher for the full locked budget and settles the session. */
export async function releaseSessionOnChain(sessionId: Hex, opts?: { chainId?: number }): Promise<Hex> {
  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const { chain, contracts, walletClient, account, publicClient } = await walletOnChain(chainId);
  const raw = (await publicClient.readContract({
    address: contracts.escrow!,
    abi: calyxEscrowAbi,
    functionName: 'sessions',
    args: [sessionId],
  })) as readonly [Hex, Address, Address, Address, bigint, bigint, bigint, number, Hex, number];
  const amount = raw[4];
  const memo = toHex('CALYX_RELEASE');
  const inner = keccak256(encodePacked(
    ['bytes32', 'uint256', 'bytes32', 'address', 'uint256'],
    [sessionId, amount, keccak256(memo), contracts.escrow!, BigInt(chainId)],
  ));
  const signature = await walletClient.signMessage({ account, message: { raw: inner } });
  const hash = await walletClient.writeContract({
    address: contracts.escrow!,
    abi: calyxEscrowAbi,
    functionName: 'settleSession',
    args: [sessionId, amount, signature, memo],
    account,
    chain,
  });
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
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

  const currentHex = await ethereum.request({ method: 'eth_chainId' });
  if (Number.parseInt(String(currentHex), 16) !== chainId) {
    const params = [{ chainId: `0x${chainId.toString(16)}` }];
    try {
      await ethereum.request({ method: 'wallet_switchEthereumChain', params });
    } catch (cause) {
      if ((cause as { code?: number })?.code !== 4902) throw cause;
      await ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: `0x${chainId.toString(16)}`,
          chainName: chain.name,
          nativeCurrency: chain.nativeCurrency,
          rpcUrls: chain.rpcUrls.default.http,
          blockExplorerUrls: chain.blockExplorers ? [chain.blockExplorers.default.url] : undefined,
        }],
      });
      await ethereum.request({ method: 'wallet_switchEthereumChain', params });
    }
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
      const publicClient = createPublicClient({ chain, transport: http() }) as PublicClient;
      await Promise.all(hashes.map((hash) => publicClient.waitForTransactionReceipt({ hash })));
    }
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
  const publicClient = createPublicClient({ chain, transport: http() }) as PublicClient;
  await publicClient.waitForTransactionReceipt({ hash });
  return hash;
}
