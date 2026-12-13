import type { Address } from 'viem';

export type WalletProvider = {
  request(args: { method: string; params?: unknown[] }): Promise<any>;
  on?: (event: string, handler: (...args: any[]) => void) => void;
  removeListener?: (event: string, handler: (...args: any[]) => void) => void;
  chainId?: string;
};

export type DiscoveredWallet = {
  id: string;
  name: string;
  rdns: string;
  icon?: string;
  provider: WalletProvider;
};

type FlaggedProvider = WalletProvider & {
  isMetaMask?: boolean;
  isRabby?: boolean;
  isBraveWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isPhantom?: boolean;
  isTrust?: boolean;
  isTrustWallet?: boolean;
  isOkxWallet?: boolean;
  isOKExWallet?: boolean;
  isZerion?: boolean;
  isRainbow?: boolean;
  isTokenPocket?: boolean;
  isBitKeep?: boolean;
  isSafePal?: boolean;
  providers?: FlaggedProvider[];
};

type WalletWindow = Window & {
  ethereum?: FlaggedProvider;
  phantom?: { ethereum?: FlaggedProvider };
  coinbaseWalletExtension?: FlaggedProvider;
  rabby?: FlaggedProvider;
  okxwallet?: FlaggedProvider;
  trustwallet?: FlaggedProvider;
};

const STORAGE_KEY = 'calyx.wallet.rdns';
const announced = new Map<string, DiscoveredWallet>();
const listeners = new Set<() => void>();
let listening = false;
let active: WalletProvider | null = null;
let activeRdns: string | null = null;

type Picker = (wallets: DiscoveredWallet[]) => Promise<DiscoveredWallet | null>;
let picker: Picker | null = null;

function notify() {
  listeners.forEach((listener) => listener());
}

export function subscribeActiveWallet(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function remember(rdns: string | null) {
  try {
    if (rdns) sessionStorage.setItem(STORAGE_KEY, rdns);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private mode can block storage. The choice still lasts for this page.
  }
}

function rememberedRdns() {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setActiveProvider(provider: WalletProvider, rdns?: string | null) {
  active = provider;
  activeRdns = rdns ?? activeRdns;
  if (rdns) remember(rdns);
  notify();
}

function label(provider: FlaggedProvider) {
  if (provider.isRabby) return { name: 'Rabby', rdns: 'io.rabby' };
  if (provider.isBraveWallet) return { name: 'Brave Wallet', rdns: 'com.brave.wallet' };
  if (provider.isCoinbaseWallet) return { name: 'Coinbase Wallet', rdns: 'com.coinbase.wallet' };
  if (provider.isPhantom) return { name: 'Phantom', rdns: 'app.phantom' };
  if (provider.isOkxWallet || provider.isOKExWallet) return { name: 'OKX Wallet', rdns: 'com.okex.wallet' };
  if (provider.isTrust || provider.isTrustWallet) return { name: 'Trust Wallet', rdns: 'com.trustwallet.app' };
  if (provider.isZerion) return { name: 'Zerion', rdns: 'io.zerion.wallet' };
  if (provider.isRainbow) return { name: 'Rainbow', rdns: 'me.rainbow' };
  if (provider.isTokenPocket) return { name: 'TokenPocket', rdns: 'com.tokenpocket' };
  if (provider.isBitKeep) return { name: 'Bitget Wallet', rdns: 'com.bitget.web3' };
  if (provider.isSafePal) return { name: 'SafePal', rdns: 'com.safepal' };
  if (provider.isMetaMask) return { name: 'MetaMask', rdns: 'io.metamask' };
  return { name: 'Browser wallet', rdns: 'injected' };
}

function legacyWallets(): DiscoveredWallet[] {
  if (typeof window === 'undefined') return [];
  const root = window as WalletWindow;
  const pool: FlaggedProvider[] = [];
  const ethereum = root.ethereum;
  if (ethereum?.providers?.length) pool.push(...ethereum.providers);
  else if (ethereum) pool.push(ethereum);
  for (const extra of [root.phantom?.ethereum, root.coinbaseWalletExtension, root.rabby, root.okxwallet, root.trustwallet]) {
    if (extra && !pool.includes(extra)) pool.push(extra);
  }

  const seen = new Set<string>();
  return pool.map((provider, index) => {
    const named = label(provider);
    const rdns = seen.has(named.rdns) ? `${named.rdns}.${index}` : named.rdns;
    seen.add(named.rdns);
    return { id: rdns, name: named.name, rdns, provider };
  });
}

function knownWallets() {
  if (announced.size > 0) return [...announced.values()].sort((a, b) => a.name.localeCompare(b.name));
  return legacyWallets();
}

function listenForAnnouncements() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('eip6963:announceProvider', (event) => {
    const detail = (event as CustomEvent<{ info?: { uuid?: string; name?: string; icon?: string; rdns?: string }; provider?: WalletProvider }>).detail;
    if (!detail?.info?.uuid || !detail.info.name || !detail.provider) return;
    const icon = detail.info.icon?.startsWith('data:image/') ? detail.info.icon : undefined;
    const wallet: DiscoveredWallet = {
      id: detail.info.uuid,
      name: detail.info.name,
      rdns: detail.info.rdns || detail.info.uuid,
      icon,
      provider: detail.provider,
    };
    announced.set(wallet.id, wallet);
    const saved = rememberedRdns();
    if (!active && saved && saved === wallet.rdns) setActiveProvider(wallet.provider, wallet.rdns);
    else notify();
  });
}

export function discoverWallets(): Promise<DiscoveredWallet[]> {
  listenForAnnouncements();
  if (typeof window === 'undefined') return Promise.resolve([]);
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  return new Promise((resolve) => {
    window.setTimeout(() => {
      const wallets = knownWallets();
      notify();
      resolve(wallets);
    }, announced.size > 0 ? 60 : 280);
  });
}

export function getWalletProvider(): WalletProvider | null {
  if (active) return active;
  const wallets = knownWallets();
  if (wallets.length === 1) return wallets[0].provider;
  const saved = rememberedRdns();
  return wallets.find((wallet) => wallet.rdns === saved)?.provider ?? null;
}

export function registerWalletPicker(next: Picker) {
  picker = next;
  return () => {
    if (picker === next) picker = null;
  };
}

export async function connectInstalledWallet(): Promise<Address> {
  const wallets = await discoverWallets();
  if (!picker) throw new Error('No injected wallet found');
  const chosen = await picker(wallets);
  if (!chosen) {
    const error = new Error('The request was cancelled in your wallet. Try again when you are ready.') as Error & { code?: number };
    error.code = 4001;
    throw error;
  }
  setActiveProvider(chosen.provider, chosen.rdns);
  const accounts = await chosen.provider.request({ method: 'eth_requestAccounts' }) as string[];
  if (!accounts?.[0]) throw new Error('No account');
  return accounts[0] as Address;
}

export function activeWalletRdns() {
  return activeRdns;
}

/** Forget the in-memory wallet choice. The user can reconnect at any time. */
export function disconnectWallet() {
  active = null;
  activeRdns = null;
  remember(null);
  notify();
}
