import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseUnits,
  formatUnits,
  keccak256,
  encodePacked,
  toHex,
  type Address,
  type Hex,
  type WalletClient,
  type PublicClient,
} from 'viem';
import { calyxEscrowAbi, erc20Abi, getContracts } from './contracts';
import { getChain, DEFAULT_CHAIN } from './chains';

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

export function formatToken(amount: bigint, decimals: number, symbol?: string): string {
  const n = Number(formatUnits(amount, decimals));
  const formatted = n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return symbol ? `${formatted} ${symbol}` : `$${formatted}`;
}

function taskHashFromContent(title: string, description: string): Hex {
  return keccak256(encodePacked(['string', 'string'], [title, description]));
}

function randomSessionId(): Hex {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return toHex(bytes);
}

function getEthereum(): any | null {
  if (typeof window === 'undefined') return null;
  const ethereum = (window as any).ethereum ?? null;
  if (!ethereum) return null;
  const providers = Array.isArray(ethereum.providers) ? ethereum.providers : [];
  return providers.find((provider: any) => provider.isMetaMask) ?? providers[0] ?? ethereum;
}

export async function connectWallet(): Promise<Address> {
  const ethereum = getEthereum();
  if (!ethereum) throw new Error('No injected wallet found');
  const accounts: string[] = await ethereum.request({ method: 'eth_requestAccounts' });
  if (!accounts[0]) throw new Error('No account');
  return accounts[0] as Address;
}

export async function getConnectedAddress(): Promise<Address | null> {
  const ethereum = getEthereum();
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

  if (!chain) {
    return { ...base, error: `Unsupported chain ${chainId}` };
  }

  if (!contracts?.escrow || !contracts?.token) {
    return {
      ...base,
      error: `Contracts not deployed on ${chain.name} yet. Deploy CalyxEscrow and set addresses in lib/contracts.ts.`,
    };
  }

  if (!address) return base;

  const publicClient = createPublicClient({
    chain,
    transport: http(),
  }) as PublicClient;

  try {
      const bal = await publicClient.readContract({
        address: contracts.token,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [address],
      });
      base.tokenBalance = bal as bigint;

    // Pull sessions (cap for testnet safety)
    const count = (await publicClient.readContract({
      address: contracts.escrow,
      abi: calyxEscrowAbi,
      functionName: 'getSessionCount',
    })) as bigint;

    const max = count > 40n ? 40 : Number(count);
    base.sessionsTruncated = count > 40n;
    const sessions: OnChainSession[] = [];

    for (let i = 0; i < max; i++) {
      const sessionIndex = count - BigInt(i) - 1n;
      const sid = (await publicClient.readContract({
        address: contracts.escrow,
        abi: calyxEscrowAbi,
        functionName: 'sessionIds',
        args: [sessionIndex],
      })) as Hex;

      const raw = (await publicClient.readContract({
        address: contracts.escrow,
        abi: calyxEscrowAbi,
        functionName: 'sessions',
        args: [sid],
      })) as readonly [
        Hex,
        Address,
        Address,
        Address,
        bigint,
        bigint,
        bigint,
        number,
        Hex,
      ];

      const session: OnChainSession = {
        sessionId: raw[0],
        requester: raw[1],
        worker: raw[2],
        token: raw[3],
        maxDeposit: raw[4],
        claimedAmount: raw[5],
        expiryTimestamp: raw[6],
        state: Number(raw[7]),
        taskHash: raw[8],
      };

      const wallet = address.toLowerCase();
      if (session.requester.toLowerCase() !== wallet && session.worker.toLowerCase() !== wallet) continue;

      sessions.push(session);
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
  const ethereum = getEthereum();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');

  const chainId = opts?.chainId ?? DEFAULT_CHAIN.id;
  const chain = getChain(chainId);
  if (!chain) throw new Error(`Unsupported chain: ${chainId}`);

  const contracts = getContracts(chainId);
  if (!contracts?.escrow || !contracts?.token) {
    throw new Error(
      `Contracts not deployed on ${chain.name} yet. Deploy CalyxEscrow + a stablecoin, then set addresses in lib/contracts.ts.`
    );
  }

  const publicClient = createPublicClient({
    chain,
    transport: http(),
  }) as PublicClient;

  const walletClient = createWalletClient({
    chain,
    transport: custom(ethereum),
  }) as WalletClient;

  const [account] = await walletClient.requestAddresses();
  if (!account) throw new Error('Wallet returned no account');

  const current = await publicClient.getChainId();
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
      } else {
        throw switchErr;
      }
    }
  }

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