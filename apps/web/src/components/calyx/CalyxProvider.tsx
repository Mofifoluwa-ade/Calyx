'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createWalletClient, custom, type Address } from 'viem';
import {
  SHIELD_KEY_TYPED_DATA,
  deriveShieldKeys,
  type ShieldKeys,
} from '@usecalyx/shield-sdk/keys';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';
import { getContracts } from '@/lib/contracts';
import { ensureWalletChain } from '@/lib/chainSwitch';
import { trackActivity } from '@/lib/activityClient';
import { listMarketSessions, type MarketFeed } from '@/lib/market';
import {
  connectInstalledWallet,
  disconnectWallet,
  getConnectedAddress,
  getWalletProvider,
  loadDashboardData,
  requestTestTokensOnChain,
  subscribeActiveWallet,
  type DashboardData,
} from '@/lib/session';
import { readSessionNotes, type SessionNote } from '@/lib/sessionNotes';
import { walletErrorMessage } from './utils';

type CalyxContextValue = {
  chainId: number;
  chain: ReturnType<typeof getChain>;
  contracts: ReturnType<typeof getContracts>;
  walletChainId: number | null;
  needsNetworkSwitch: boolean;
  data: DashboardData | null;
  address: string | null;
  feed: MarketFeed | null;
  loading: boolean;
  feedLoading: boolean;
  connecting: boolean;
  switching: boolean;
  faucetLoading: boolean;
  actionError: string | null;
  notice: string | null;
  notes: Record<string, SessionNote>;
  shieldKeys: ShieldKeys | null;
  directClaims: boolean;
  setDirectClaims: (value: boolean) => void;
  shieldUnlocking: boolean;
  unlockShield: () => Promise<ShieldKeys | null>;
  lockShield: () => void;
  setChainId: (chainId: number) => void;
  setActionError: (message: string | null) => void;
  setNotice: (message: string | null) => void;
  refresh: (address?: string | null) => Promise<void>;
  refreshAll: () => Promise<void>;
  connect: () => Promise<void>;
  disconnect: () => void;
  selectNetwork: (chainId: number) => Promise<void>;
  switchNetwork: (targetChainId?: number) => Promise<void>;
  requestFaucet: () => Promise<void>;
  reloadNotes: () => void;
};

const CalyxContext = createContext<CalyxContextValue | null>(null);

async function readWalletChainId(): Promise<number | null> {
  const provider = getWalletProvider();
  if (!provider) return null;
  try {
    const value = await provider.request({ method: 'eth_chainId' });
    const parsed = Number.parseInt(String(value), 16);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function CalyxProvider({ children }: { children: ReactNode }) {
  const [chainId, setChainIdState] = useState<number>(DEFAULT_CHAIN.id);
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [feed, setFeed] = useState<MarketFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedLoading, setFeedLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [walletStamp, setWalletStamp] = useState(0);
  const [notes, setNotes] = useState<Record<string, SessionNote>>({});
  const [shield, setShield] = useState<{ address: string; chainId: number; walletStamp: number; keys: ShieldKeys } | null>(null);
  const [shieldUnlocking, setShieldUnlocking] = useState(false);
  const [directClaims, setDirectClaims] = useState(false);
  const unlockRequest = useRef(0);
  const dashboardRequest = useRef(0);
  const feedRequest = useRef(0);

  const chain = getChain(chainId);
  const contracts = getContracts(chainId);
  const shieldKeys =
    shield && walletAddress && shield.address === walletAddress.toLowerCase() &&
    shield.chainId === chainId && shield.walletStamp === walletStamp ? shield.keys : null;
  const shieldSessionSeed = shieldKeys?.sessionSeed;

  const reloadNotes = useCallback(() => {
    const map: Record<string, SessionNote> = {};
    for (const note of readSessionNotes()) map[note.sessionId.toLowerCase()] = note;
    setNotes(map);
  }, []);

  const refresh = useCallback(async (addressOverride?: string | null) => {
    const request = ++dashboardRequest.current;
    setLoading(true);
    try {
      const next = await loadDashboardData({
        chainId,
        address: addressOverride ? (addressOverride as `0x${string}`) : undefined,
        shieldSessionSeed,
      });
      if (request === dashboardRequest.current) setData(next);
    } catch (error) {
      if (request === dashboardRequest.current) {
        setData((previous) =>
          previous && previous.chainId === chainId
            ? { ...previous, error: walletErrorMessage(error) }
            : null,
        );
      }
    } finally {
      if (request === dashboardRequest.current) setLoading(false);
    }
  }, [chainId, shieldSessionSeed]);

  const loadFeed = useCallback(async () => {
    const request = ++feedRequest.current;
    setFeedLoading(true);
    try {
      const next = await listMarketSessions(chainId);
      if (request === feedRequest.current) setFeed(next);
    } catch {
      if (request === feedRequest.current) setFeed(null);
    } finally {
      if (request === feedRequest.current) setFeedLoading(false);
    }
  }, [chainId]);

  const refreshAll = useCallback(async () => {
    await Promise.all([refresh(), loadFeed()]);
  }, [refresh, loadFeed]);

  const setChainId = useCallback((nextChainId: number) => {
    if (!getChain(nextChainId)) return;
    setChainIdState(nextChainId);
    setData((previous) => (previous && previous.chainId === nextChainId ? previous : null));
    setFeed((previous) => (previous && previous.chainId === nextChainId ? previous : null));
  }, []);

  useEffect(() => {
    reloadNotes();
  }, [reloadNotes]);

  useEffect(() => {
    ++unlockRequest.current;
    setShieldUnlocking(false);
    setShield(null);
    setDirectClaims(false);
  }, [walletAddress, walletStamp, chainId]);

  useEffect(() => {
    let active = true;
    void getConnectedAddress().then((account) => {
      if (active) setWalletAddress(account);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    void refresh();
    void loadFeed();
  }, [refresh, loadFeed]);

  useEffect(() => subscribeActiveWallet(() => setWalletStamp((value) => value + 1)), []);

  useEffect(() => {
    if (walletStamp === 0) return;
    void readWalletChainId().then((nextChainId) => {
      setWalletChainId(nextChainId);
      if (nextChainId && getChain(nextChainId) && nextChainId !== chainId) {
        setChainId(nextChainId);
      } else {
        void refresh();
      }
    });
  }, [walletStamp, chainId, refresh, setChainId]);

  useEffect(() => {
    void readWalletChainId().then(setWalletChainId);
  }, []);

  useEffect(() => {
    const provider = getWalletProvider();
    if (!provider?.on) return;

    const onAccountsChanged = (accounts: string[]) => {
      setWalletAddress(accounts[0] ?? null);
      void refresh(accounts[0] ?? null);
      void loadFeed();
    };
    const onChainChanged = (hexChainId: string) => {
      const nextChainId = Number.parseInt(String(hexChainId), 16);
      setWalletChainId(Number.isFinite(nextChainId) ? nextChainId : null);
      if (Number.isFinite(nextChainId) && getChain(nextChainId)) setChainId(nextChainId);
    };

    provider.on('accountsChanged', onAccountsChanged);
    provider.on('chainChanged', onChainChanged);
    return () => {
      provider.removeListener?.('accountsChanged', onAccountsChanged);
      provider.removeListener?.('chainChanged', onChainChanged);
    };
  }, [refresh, loadFeed, setChainId, walletStamp]);

  const connect = useCallback(async () => {
    setActionError(null);
    setNotice(null);
    setConnecting(true);
    try {
      const account = await connectInstalledWallet();
      setWalletAddress(account);
      const nextWalletChainId = await readWalletChainId();
      setWalletChainId(nextWalletChainId);
      trackActivity('wallet_connected', {
        wallet: account,
        chainId: nextWalletChainId && getChain(nextWalletChainId) ? nextWalletChainId : chainId,
      });
      if (nextWalletChainId && getChain(nextWalletChainId)) {
        setChainId(nextWalletChainId);
        await refresh(account);
      } else if (nextWalletChainId) {
        // Wallet is on a network Calyx does not support; prompt to switch or add the selected testnet.
        const provider = getWalletProvider();
        const target = getChain(chainId) ?? getChain(DEFAULT_CHAIN.id);
        if (target) {
          try {
            await ensureWalletChain(target.id, provider);
            setWalletChainId(await readWalletChainId());
            setChainId(target.id);
            setNotice(`Wallet switched to ${target.name}.`);
          } catch (switchError) {
            setActionError(walletErrorMessage(switchError));
          }
        }
        await refresh(account);
      } else {
        await refresh(account);
      }
    } catch (error) {
      setActionError(walletErrorMessage(error));
    } finally {
      setConnecting(false);
    }
  }, [chainId, refresh, setChainId]);

  const disconnect = useCallback(() => {
    if (walletAddress) trackActivity('wallet_disconnected', { wallet: walletAddress, chainId });
    disconnectWallet();
    setWalletAddress(null);
    setWalletChainId(null);
    setActionError(null);
    setNotice(null);
    setData((previous) => previous
      ? { ...previous, address: null, tokenBalance: null, sessions: [] }
      : previous);
  }, [chainId, walletAddress]);

  const switchNetwork = useCallback(async (targetChainId?: number) => {
    const targetId = targetChainId ?? chainId;
    const target = getChain(targetId);
    const provider = getWalletProvider();
    if (!provider) {
      setActionError('Connect a wallet before switching networks.');
      return;
    }
    if (!target?.testnet) {
      setActionError('Calyx only supports its configured testnets.');
      return;
    }

    setActionError(null);
    setSwitching(true);
    try {
      await ensureWalletChain(targetId, provider);
      const activeChainId = await readWalletChainId();
      setWalletChainId(activeChainId);
      if (activeChainId === targetId) {
        setChainId(targetId);
        setNotice(`Wallet is on ${target.name}.`);
        trackActivity('network_switched', { wallet: walletAddress, chainId: targetId, label: target.name });
      }
    } catch (error) {
      setWalletChainId(await readWalletChainId());
      setActionError(walletErrorMessage(error));
    } finally {
      setSwitching(false);
    }
  }, [chainId, setChainId, walletAddress]);

  /** Change the network the app reads, and take the wallet with it when connected. */
  const selectNetwork = useCallback(async (nextChainId: number) => {
    if (!getChain(nextChainId)) return;
    setChainId(nextChainId);
    if (walletAddress) await switchNetwork(nextChainId);
  }, [setChainId, switchNetwork, walletAddress]);

  const requestFaucet = useCallback(async () => {
    setActionError(null);
    setNotice(null);
    if (chainId === 46630) {
      const url = 'https://faucet.paxos.com/?network=robinhood';
      const opened = window.open(url, '_blank', 'noopener,noreferrer');
      setNotice(
        opened
          ? 'Opened the Paxos USDG faucet. Claim testnet USDG to this wallet, then refresh.'
          : `Open ${url} to claim testnet USDG, then refresh.`,
      );
      return;
    }
    if (chainId === 99801) {
      const url = 'https://faucet.circle.com/';
      const opened = window.open(url, '_blank', 'noopener,noreferrer');
      setNotice(
        opened
          ? 'Opened Circle\u2019s testnet faucet. Claim test USDC on HyperEVM testnet, bridge it to Elysium, then refresh.'
          : 'Elysium USDC is bridged from HyperEVM testnet. Claim test USDC at https://faucet.circle.com/, bridge it to Elysium, then refresh.',
      );
      return;
    }
    setFaucetLoading(true);
    try {
      await requestTestTokensOnChain({ chainId });
      await refreshAll();
      setNotice(
        chainId === 42431
          ? 'Tempo test stablecoins (OUSD and gas tokens) requested from the faucet.'
          : chainId === 97
            ? 'Tidepool testnet USDC faucet requested 100 test USDC.'
            : `1,000 ${contracts?.tokenSymbol ?? 'test tokens'} requested from the testnet faucet.`,
      );
    } catch (error) {
      setActionError(walletErrorMessage(error));
    } finally {
      setFaucetLoading(false);
    }
  }, [chainId, contracts?.tokenSymbol, refreshAll]);

  const unlockShield = useCallback(async (): Promise<ShieldKeys | null> => {
    if (chainId === 97) return null;
    if (!walletAddress) {
      setActionError('Connect a wallet before unlocking Shield keys.');
      return null;
    }
    if (shieldKeys) return shieldKeys;
    const provider = getWalletProvider();
    if (!provider) {
      setActionError('No wallet detected. Connect a wallet first.');
      return null;
    }
    setActionError(null);
    setNotice(null);
    const request = ++unlockRequest.current;
    setShieldUnlocking(true);
    try {
      const walletClient = createWalletClient({ transport: custom(provider) });
      const sign = () => walletClient.signTypedData({
        account: walletAddress as Address,
        domain: { ...SHIELD_KEY_TYPED_DATA.domain },
        types: { ...SHIELD_KEY_TYPED_DATA.types },
        primaryType: SHIELD_KEY_TYPED_DATA.primaryType,
        message: { ...SHIELD_KEY_TYPED_DATA.message },
      });
      // A nondeterministic signer would silently create a new encryption
      // key on every unlock. Never persist even a trial signature.
      const keys = deriveShieldKeys(await sign());
      if (request !== unlockRequest.current) return null;
      const repeated = deriveShieldKeys(await sign());
      if (request !== unlockRequest.current) return null;
      if (keys.spendingKey !== repeated.spendingKey) {
        setActionError('The wallet produced different Shield keys for the same message. Use a deterministic signer.');
        return null;
      }
      setShield({ address: walletAddress.toLowerCase(), chainId, walletStamp, keys });
      setNotice('Calyx Shield keys unlocked for this tab.');
      return keys;
    } catch (error) {
      if (request === unlockRequest.current) setActionError(walletErrorMessage(error));
      return null;
    } finally {
      if (request === unlockRequest.current) setShieldUnlocking(false);
    }
  }, [walletAddress, chainId, walletStamp, shieldKeys]);

  const lockShield = useCallback(() => {
    ++unlockRequest.current;
    setShieldUnlocking(false);
    setShield(null);
    setNotice('Shield keys locked. They were only held in this tab.');
  }, []);

  const address = walletAddress;
  const needsNetworkSwitch = Boolean(walletAddress && walletChainId && walletChainId !== chainId);

  const value = useMemo<CalyxContextValue>(() => ({
    chainId,
    chain,
    contracts,
    walletChainId,
    needsNetworkSwitch,
    data: data?.chainId === chainId && data.address?.toLowerCase() === address?.toLowerCase()
      ? shieldKeys ? data : { ...data, sessions: data.sessions.filter(s => !s.shieldWorker) }
      : null,
    address,
    feed,
    loading,
    feedLoading,
    connecting,
    switching,
    faucetLoading,
    actionError,
    notice,
    notes,
    directClaims,
    setDirectClaims,
    shieldKeys,
    shieldUnlocking,
    unlockShield,
    lockShield,
    setChainId,
    setActionError,
    setNotice,
    refresh,
    refreshAll,
    connect,
    disconnect,
    selectNetwork,
    switchNetwork,
    requestFaucet,
    reloadNotes,
  }), [
    chainId, chain, contracts, walletChainId, needsNetworkSwitch, data, address, feed,
    loading, feedLoading, connecting, switching, faucetLoading, actionError, notice, notes,
    directClaims, shieldKeys, shieldUnlocking, unlockShield, lockShield,
    setChainId, refresh, refreshAll, connect, disconnect, selectNetwork, switchNetwork, requestFaucet, reloadNotes,
  ]);

  return <CalyxContext.Provider value={value}>{children}</CalyxContext.Provider>;
}

export function useCalyx() {
  const context = useContext(CalyxContext);
  if (!context) throw new Error('useCalyx must be used inside CalyxProvider');
  return context;
}

export { SUPPORTED_CHAINS, getConnectedAddress };
