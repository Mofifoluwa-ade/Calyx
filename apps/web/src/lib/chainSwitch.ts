import type { Chain } from 'viem';
import { getChain } from './chains';
import { getWalletProvider, type WalletProvider } from './wallets';

type WalletErrorLike = {
  code?: number;
  message?: string;
  shortMessage?: string;
  data?: unknown;
  error?: unknown;
  cause?: unknown;
};

function errorChain(error: unknown, depth = 0): WalletErrorLike | null {
  if (!error || typeof error !== 'object' || depth > 5) return null;
  const value = error as WalletErrorLike;
  if (typeof value.code === 'number' || typeof value.message === 'string' || typeof value.shortMessage === 'string') {
    return value;
  }
  return (
    errorChain(value.data, depth + 1) ??
    errorChain(value.error, depth + 1) ??
    errorChain(value.cause, depth + 1)
  );
}

function errorCodes(error: unknown, depth = 0): number[] {
  if (!error || typeof error !== 'object' || depth > 5) return [];
  const value = error as WalletErrorLike;
  const codes: number[] = [];
  if (typeof value.code === 'number') codes.push(value.code);
  for (const nested of [value.data, value.error, value.cause]) {
    codes.push(...errorCodes(nested, depth + 1));
  }
  return codes;
}

export function isWalletRejection(error: unknown): boolean {
  if (errorCodes(error).includes(4001)) return true;
  const message = walletRawMessage(error);
  return /user rejected|user denied|rejected the request|denied transaction|request was cancelled/i.test(message);
}

export function isChainMissingError(error: unknown): boolean {
  if (errorCodes(error).includes(4902)) return true;
  const message = walletRawMessage(error);
  return /unrecognized chain|unknown chain|try adding the chain|wallet_addEthereumChain|chain.*not.*(added|found|configured)/i.test(message);
}

export function walletRawMessage(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  const value = error as WalletErrorLike;
  const direct = value.shortMessage || value.message;
  if (direct) return direct;
  if (value.data) {
    const nested = walletRawMessage(value.data);
    if (nested) return nested;
  }
  if (value.error) {
    const nested = walletRawMessage(value.error);
    if (nested) return nested;
  }
  if (value.cause) return walletRawMessage(value.cause);
  return '';
}

export function addChainParams(chain: Chain) {
  const params: {
    chainId: string;
    chainName: string;
    nativeCurrency: Chain['nativeCurrency'];
    rpcUrls: readonly string[];
    blockExplorerUrls?: string[];
  } = {
    chainId: `0x${chain.id.toString(16)}`,
    chainName: chain.name,
    nativeCurrency: chain.nativeCurrency,
    rpcUrls: chain.rpcUrls.default.http,
  };
  if (chain.blockExplorers?.default.url) {
    params.blockExplorerUrls = [chain.blockExplorers.default.url];
  }
  return params;
}

export function manualAddHint(chain: Chain) {
  const explorer = chain.blockExplorers?.default.url;
  return [
    `Add ${chain.name} in your wallet manually if it does not prompt:`,
    `Chain ID ${chain.id}, RPC ${chain.rpcUrls.default.http[0]},`,
    `currency ${chain.nativeCurrency.symbol} (${chain.nativeCurrency.decimals} decimals)`,
    explorer ? `and explorer ${explorer}.` : '.',
  ].join(' ');
}

async function readProviderChainId(provider: WalletProvider): Promise<number | null> {
  try {
    const value = await provider.request({ method: 'eth_chainId' });
    const parsed = Number.parseInt(String(value), 16);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Make sure the connected wallet is on `targetChainId`, prompting the wallet to
 * add the testnet first when it is missing. Throws on user rejection.
 */
export async function ensureWalletChain(
  targetChainId: number,
  provider?: WalletProvider | null,
): Promise<void> {
  const chain = getChain(targetChainId);
  if (!chain?.testnet) throw new Error('Calyx only supports its configured testnets.');
  const ethereum = provider ?? getWalletProvider();
  if (!ethereum) throw new Error('No wallet detected. Connect a wallet first.');

  const chainIdHex = `0x${chain.id.toString(16)}`;
  if ((await readProviderChainId(ethereum)) === chain.id) return;

  try {
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: chainIdHex }],
    });
  } catch (switchError) {
    if (isWalletRejection(switchError) || errorCodes(switchError).includes(-32002)) throw switchError;

    let addError: unknown = null;
    try {
      await ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [addChainParams(chain)],
      });
    } catch (error) {
      addError = error;
      if (isWalletRejection(error)) throw error;
    }

    // Some wallets switch automatically after adding; others need a second switch.
    if ((await readProviderChainId(ethereum)) !== chain.id) {
      try {
        await ethereum.request({
          method: 'wallet_switchEthereumChain',
          params: [{ chainId: chainIdHex }],
        });
      } catch (retryError) {
        if (isWalletRejection(retryError)) throw retryError;
        // If the chain was already known, the original switch error is more useful.
        if (!addError && isChainMissingError(switchError)) {
          throw new Error(`${walletRawMessage(switchError) || `${chain.name} is not in your wallet.`} ${manualAddHint(chain)}`);
        }
        if (addError && !isWalletRejection(addError)) {
          throw new Error(`${walletRawMessage(addError) || `Could not add ${chain.name}.`} ${manualAddHint(chain)}`);
        }
        if (isChainMissingError(retryError)) {
          throw new Error(`${walletRawMessage(retryError)} ${manualAddHint(chain)}`);
        }
        throw retryError;
      }
    }
  }

  const active = await readProviderChainId(ethereum);
  if (active !== chain.id) {
    throw new Error(`Wallet is still on chain ${active ?? 'unknown'}. Switch it to ${chain.name} (${chain.id}) to continue.`);
  }
}
