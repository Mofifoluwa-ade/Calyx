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
import { calyxEscrowAbi, erc20Abi, getContracts } from './contracts';
import { getChain, DEFAULT_CHAIN, type SupportedChainId } from './chains';

export type OpenSessionParams = {
  title: string;
  description: string;
  budgetUsd: number;
  /** Optional preferred worker; zero address = open to any */
  worker?: Address;
  durationSeconds?: number;
};

export type OpenSessionResult = {
  sessionId: Hex;
  txHash: Hex;
  chainId: number;
};

function taskHashFromContent(title: string, description: string): Hex {
  return keccak256(encodePacked(['string', 'string'], [title, description]));
}

function randomSessionId(): Hex {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return toHex(bytes);
}

/**
 * Opens a real MPP session: approve token (if needed) then openSession.
 * Throws if wallet missing, chain unsupported, or contracts not deployed.
 */
export async function openSessionOnChain(
  params: OpenSessionParams,
  opts?: { chainId?: number }
): Promise<OpenSessionResult> {
  if (typeof window === 'undefined' || !(window as any).ethereum) {
    throw new Error('No wallet detected. Connect a wallet first.');
  }

  const ethereum = (window as any).ethereum;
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

  // Ensure correct network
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
  const duration = BigInt(params.durationSeconds ?? 7 * 24 * 60 * 60); // 7d default
  const taskHash = taskHashFromContent(params.title, params.description);

  // Approve if allowance insufficient
  const allowance = await publicClient.readContract({
    address: contracts.token,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [account, contracts.escrow],
  });

  if (allowance < amount) {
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

export async function connectWallet(): Promise<Address> {
  if (typeof window === 'undefined' || !(window as any).ethereum) {
    throw new Error('No injected wallet found');
  }
  const ethereum = (window as any).ethereum;
  const accounts: string[] = await ethereum.request({ method: 'eth_requestAccounts' });
  if (!accounts[0]) throw new Error('No account');
  return accounts[0] as Address;
}

export async function getConnectedAddress(): Promise<Address | null> {
  if (typeof window === 'undefined' || !(window as any).ethereum) return null;
  try {
    const accounts: string[] = await (window as any).ethereum.request({
      method: 'eth_accounts',
    });
    return (accounts[0] as Address) ?? null;
  } catch {
    return null;
  }
}
