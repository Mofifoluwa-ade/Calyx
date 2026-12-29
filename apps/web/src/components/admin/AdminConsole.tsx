'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  createPublicClient,
  createWalletClient,
  custom,
  formatUnits,
  http,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
} from 'viem';
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  Check,
  Coins,
  Download,
  ExternalLink,
  LayoutDashboard,
  ListChecks,
  Loader2,
  LogOut,
  Percent,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react';
import { CalyxMark } from '@/components/CalyxBrand';
import { ChainLogo } from '@/components/ChainLogo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '@/lib/chains';
import { ensureWalletChain } from '@/lib/chainSwitch';
import {
  TOKEN_META,
  calyxEscrowAbi,
  erc20Abi,
  getContracts,
  verifierRegistryAbi,
} from '@/lib/contracts';
import { verifiedDeployment } from '@/lib/deployments';
import type { ActivityEventType, ActivitySnapshot } from '@/lib/activityTypes';
import type { MarketFeed, MarketStatus } from '@/lib/market';
import {
  connectInstalledWallet,
  getWalletProvider,
} from '@/lib/wallets';
import { STATUS_LABEL, STATUS_TONE, shortAddress, shortId, walletErrorMessage } from '@/components/calyx/utils';

type KnownToken = { address: Address; symbol: string };

type VerifierRow = {
  address: Address;
  capabilityURI: string;
  endpointUrl: string;
  isActive: boolean;
  registeredAt: bigint;
  totalVerificationsExecuted: bigint;
};

type ChainOverview = {
  chainId: number;
  escrowAddress: Address;
  verifierAddress: Address | null;
  owner: Address;
  feeRecipient: Address;
  protocolFeeBps: number;
  sessionCount: bigint;
  escrowBalance: bigint;
  tokenSymbol: string;
  tokenDecimals: number;
  tokens: Array<KnownToken & { supported: boolean; memoSupport: boolean }>;
  verifierCount: number;
  verifiers: VerifierRow[];
};

type AuditStatus = 'pending' | 'confirmed' | 'failed';

type AuditEntry = {
  id: string;
  time: string;
  chainId: number;
  chainName: string;
  action: string;
  detail: string;
  status: AuditStatus;
  from: string;
  txHash?: string;
  error?: string;
};

const AUDIT_KEY = 'calyx.admin.audit';
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

type AdminSection = 'overview' | 'activity' | 'fees' | 'tokens' | 'verifiers' | 'sessions' | 'audit';

const ADMIN_SECTIONS: Array<{ id: AdminSection; label: string; hint: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', hint: 'Network health', icon: LayoutDashboard },
  { id: 'activity', label: 'Live activity', hint: 'Who is on the site', icon: Activity },
  { id: 'fees', label: 'Fees', hint: 'Protocol fee and recipient', icon: Percent },
  { id: 'tokens', label: 'Tokens', hint: 'Allowlist and payment memo', icon: Coins },
  { id: 'verifiers', label: 'Verifiers', hint: 'Verification nodes', icon: BadgeCheck },
  { id: 'sessions', label: 'Sessions', hint: 'Escrow work on this network', icon: ListChecks },
  { id: 'audit', label: 'Audit log', hint: 'Actions from this browser', icon: ScrollText },
];

const SESSION_FILTERS: Array<{ id: 'all' | MarketStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'claimed', label: 'Claimed' },
  { id: 'expired', label: 'Expired' },
  { id: 'settled', label: 'Settled' },
  { id: 'refunded', label: 'Refunded' },
];

function isAddress(value: string): value is Address {
  return ADDRESS_RE.test(value.trim());
}

function shortHash(value: string) {
  return `${value.slice(0, 10)}…${value.slice(-6)}`;
}

function formatAmount(value: bigint, decimals: number) {
  const raw = formatUnits(value, decimals);
  const [whole, fraction = ''] = raw.split('.');
  const trimmed = fraction.replace(/0+$/, '').slice(0, 4).replace(/0+$/, '');
  const grouped = Number(whole).toLocaleString('en-US');
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}

function knownTokensFor(chainId: number): KnownToken[] {
  const meta = TOKEN_META[chainId as keyof typeof TOKEN_META] ?? {};
  const list: KnownToken[] = Object.entries(meta).map(([address, info]) => ({
    address: address as Address,
    symbol: info.symbol,
  }));
  const contracts = getContracts(chainId);
  if (contracts?.token && !list.some((item) => item.address.toLowerCase() === contracts.token!.toLowerCase())) {
    list.unshift({ address: contracts.token, symbol: contracts.tokenSymbol });
  }
  return list;
}

async function fetchChainOverview(chainId: number): Promise<ChainOverview> {
  const chain = getChain(chainId);
  const contracts = getContracts(chainId);
  const deployment = verifiedDeployment(chainId);
  if (!chain?.testnet) throw new Error('Unsupported testnet.');
  if (!contracts?.escrow) throw new Error(`CalyxEscrow is not deployed on ${chain.name}.`);

  const publicClient = createPublicClient({ chain, transport: http() }) as PublicClient;
  const escrow = contracts.escrow;
  const tokens = knownTokensFor(chainId);
  const verifierAddress = deployment?.verifier ?? null;

  const results = await Promise.all([
    publicClient.readContract({ address: escrow, abi: calyxEscrowAbi, functionName: 'owner' }),
    publicClient.readContract({ address: escrow, abi: calyxEscrowAbi, functionName: 'feeRecipient' }),
    publicClient.readContract({ address: escrow, abi: calyxEscrowAbi, functionName: 'protocolFeeBps' }),
    publicClient.readContract({ address: escrow, abi: calyxEscrowAbi, functionName: 'getSessionCount' }),
    contracts.token
      ? publicClient.readContract({
          address: contracts.token,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [escrow],
        })
      : Promise.resolve(0n),
    ...tokens.map((token) =>
      publicClient.readContract({
        address: escrow,
        abi: calyxEscrowAbi,
        functionName: 'supportedTokens',
        args: [token.address],
      }),
    ),
    ...tokens.map((token) =>
      publicClient.readContract({
        address: escrow,
        abi: calyxEscrowAbi,
        functionName: 'tokenMemoSupport',
        args: [token.address],
      }),
    ),
  ]);

  const owner = results[0] as Address;
  const feeRecipient = results[1] as Address;
  const protocolFeeBps = Number(results[2] as number | bigint);
  const sessionCount = results[3] as bigint;
  const escrowBalance = results[4] as bigint;
  const supportFlags = results.slice(5, 5 + tokens.length) as boolean[];
  const memoFlags = results.slice(5 + tokens.length) as boolean[];

  let verifierCount = 0;
  let verifiers: VerifierRow[] = [];
  if (verifierAddress) {
    const countRaw = (await publicClient.readContract({
      address: verifierAddress,
      abi: verifierRegistryAbi,
      functionName: 'getVerifiersCount',
    })) as bigint;
    verifierCount = Number(countRaw);
    const pageSize = Math.min(verifierCount, 50);
    const addresses = await Promise.all(
      Array.from({ length: pageSize }, (_, index) =>
        publicClient.readContract({
          address: verifierAddress,
          abi: verifierRegistryAbi,
          functionName: 'verifierAddresses',
          args: [BigInt(index)],
        }) as Promise<Address>,
      ),
    );
    const details = await Promise.all(
      addresses.map((address) =>
        publicClient.readContract({
          address: verifierAddress,
          abi: verifierRegistryAbi,
          functionName: 'verifiers',
          args: [address],
        }) as Promise<readonly [Address, string, string, boolean, bigint, bigint]>,
      ),
    );
    verifiers = details.map((raw) => ({
      address: raw[0],
      capabilityURI: raw[1],
      endpointUrl: raw[2],
      isActive: raw[3],
      registeredAt: raw[4],
      totalVerificationsExecuted: raw[5],
    }));
  }

  return {
    chainId,
    escrowAddress: escrow,
    verifierAddress,
    owner,
    feeRecipient,
    protocolFeeBps,
    sessionCount,
    escrowBalance,
    tokenSymbol: contracts.tokenSymbol,
    tokenDecimals: contracts.decimals,
    tokens: tokens.map((token, index) => ({ ...token, supported: Boolean(supportFlags[index]), memoSupport: Boolean(memoFlags[index]) })),
    verifierCount,
    verifiers,
  };
}

function explorerAddress(chain: Chain | undefined, address: string) {
  const base = chain?.blockExplorers?.default.url;
  return base ? `${base.replace(/\/$/, '')}/address/${address}` : null;
}

function explorerTx(chain: Chain | undefined, hash: string) {
  const base = chain?.blockExplorers?.default.url;
  return base ? `${base.replace(/\/$/, '')}/tx/${hash}` : null;
}

const ACTIVITY_LABELS: Record<ActivityEventType, string> = {
  pageview: 'Visited page',
  heartbeat: 'Online',
  wallet_connected: 'Connected wallet',
  wallet_disconnected: 'Disconnected wallet',
  network_switched: 'Switched network',
  session_opened: 'Opened session',
  session_claimed: 'Claimed session',
  session_settled: 'Settled session',
  session_refunded: 'Refunded session',
  faucet_requested: 'Requested test tokens',
};

function timeAgo(timestamp: number) {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function AddressLink({ chain, address }: { chain: Chain | undefined; address: string }) {
  const url = explorerAddress(chain, address);
  return (
    <span className="adm-addr">
      <code title={address}>{shortAddress(address)}</code>
      {url && (
        <a href={url} target="_blank" rel="noreferrer" aria-label="Open address in explorer">
          <ExternalLink size={12} />
        </a>
      )}
    </span>
  );
}

export function AdminConsole() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [authedAddress, setAuthedAddress] = useState<Address | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [walletAddress, setWalletAddress] = useState<Address | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [signing, setSigning] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number>(DEFAULT_CHAIN.id);
  const [overview, setOverview] = useState<ChainOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [feed, setFeed] = useState<MarketFeed | null>(null);
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedVersion, setFeedVersion] = useState(0);
  const [siteActivity, setSiteActivity] = useState<ActivitySnapshot | null>(null);
  const [siteActivityLoading, setSiteActivityLoading] = useState(false);
  const [siteActivityError, setSiteActivityError] = useState<string | null>(null);
  const [siteActivityVersion, setSiteActivityVersion] = useState(0);
  const [feeBpsInput, setFeeBpsInput] = useState('');
  const [feeRecipientInput, setFeeRecipientInput] = useState('');
  const [customTokenInput, setCustomTokenInput] = useState('');
  const [customTokenMemo, setCustomTokenMemo] = useState(false);
  const [tokenMemoDraft, setTokenMemoDraft] = useState<Record<string, boolean>>({});
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [section, setSection] = useState<AdminSection>('overview');
  const [sessionFilter, setSessionFilter] = useState<'all' | MarketStatus>('all');
  const overviewRequest = useRef(0);

  const chain = getChain(chainId);
  const contracts = getContracts(chainId);

  const pushAudit = useCallback((entry: AuditEntry) => {
    setAudit((previous) => {
      const next = [entry, ...previous].slice(0, 60);
      try {
        localStorage.setItem(AUDIT_KEY, JSON.stringify(next));
      } catch {
        // Storage may be unavailable in private mode; the in-memory log still works.
      }
      return next;
    });
  }, []);

  const updateAudit = useCallback((id: string, patch: Partial<AuditEntry>) => {
    setAudit((previous) => {
      const next = previous.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry));
      try {
        localStorage.setItem(AUDIT_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage failures.
      }
      return next;
    });
  }, []);

  const loadOverview = useCallback(async (targetChainId: number) => {
    const request = ++overviewRequest.current;
    setOverviewLoading(true);
    setOverviewError(null);
    setOverview((previous) => (previous && previous.chainId !== targetChainId ? null : previous));
    try {
      const next = await fetchChainOverview(targetChainId);
      if (request !== overviewRequest.current) return;
      setOverview(next);
      setFeeBpsInput(String(next.protocolFeeBps));
      setFeeRecipientInput(next.feeRecipient);
      setTokenMemoDraft(Object.fromEntries(next.tokens.map((token) => [token.address.toLowerCase(), token.memoSupport])));
    } catch (error) {
      if (request !== overviewRequest.current) return;
      setOverviewError(walletErrorMessage(error));
    } finally {
      if (request === overviewRequest.current) setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/session')
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as {
          authenticated?: boolean;
          address?: Address;
          expiresAt?: number;
          error?: string;
        };
        if (cancelled) return;
        if (response.ok && result.authenticated && result.address) {
          setAuthedAddress(result.address);
          setSessionExpiresAt(result.expiresAt ?? null);
        } else if (response.status === 503 && result.error) {
          setAuthError(result.error);
        }
      })
      .catch(() => {
        // A network error just leaves the console signed out.
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(AUDIT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as AuditEntry[];
      if (Array.isArray(parsed)) setAudit(parsed.slice(0, 60));
    } catch {
      // Ignore malformed local audit data.
    }
  }, []);

  useEffect(() => {
    if (!authedAddress) return;
    void loadOverview(chainId);
  }, [authedAddress, chainId, loadOverview]);

  useEffect(() => {
    if (!authedAddress) return;
    let cancelled = false;
    setFeedLoading(true);
    setFeedError(null);
    fetch(`/api/sessions?chainId=${chainId}`)
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as MarketFeed & { error?: string };
        if (!response.ok) throw new Error(result.error || 'Could not read sessions.');
        return result;
      })
      .then((result) => {
        if (!cancelled) setFeed(result);
      })
      .catch((error) => {
        if (!cancelled) setFeedError(walletErrorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setFeedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authedAddress, chainId, feedVersion]);

  useEffect(() => {
    if (!authedAddress) return;
    let cancelled = false;
    const load = async () => {
      setSiteActivityLoading(true);
      try {
        const response = await fetch('/api/activity', { cache: 'no-store' });
        const result = (await response.json().catch(() => ({}))) as ActivitySnapshot & { error?: string };
        if (!response.ok) throw new Error(result.error || 'Could not read site activity.');
        if (!cancelled) {
          setSiteActivity(result);
          setSiteActivityError(null);
        }
      } catch (error) {
        if (!cancelled) setSiteActivityError(walletErrorMessage(error));
      } finally {
        if (!cancelled) setSiteActivityLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [authedAddress, siteActivityVersion]);

  useEffect(() => {
    if (!sessionExpiresAt) return;
    const remaining = sessionExpiresAt - Date.now();
    if (remaining <= 0) {
      setAuthedAddress(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setAuthedAddress(null);
      setSessionExpiresAt(null);
      setOverview(null);
      setFeed(null);
      setSiteActivity(null);
      setAuthError('Your admin session expired. Sign in again to continue.');
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [sessionExpiresAt]);

  const connectWallet = useCallback(async () => {
    setAuthError(null);
    setConnecting(true);
    try {
      const address = await connectInstalledWallet();
      setWalletAddress(address);
    } catch (error) {
      setAuthError(walletErrorMessage(error));
    } finally {
      setConnecting(false);
    }
  }, []);

  const signIn = useCallback(async () => {
    if (!walletAddress) return;
    setAuthError(null);
    setSigning(true);
    try {
      const nonceResponse = await fetch('/api/admin/nonce', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: walletAddress }),
      });
      const nonceResult = (await nonceResponse.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!nonceResponse.ok || !nonceResult.message) {
        throw new Error(nonceResult.error || 'Could not start admin sign-in.');
      }

      const provider = getWalletProvider();
      if (!provider) throw new Error('No wallet detected. Reconnect your wallet and try again.');
      const walletClient = createWalletClient({ transport: custom(provider) });
      const signature = await walletClient.signMessage({
        account: walletAddress,
        message: nonceResult.message,
      });

      const verifyResponse = await fetch('/api/admin/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address: walletAddress, signature }),
      });
      const verifyResult = (await verifyResponse.json().catch(() => ({}))) as {
        ok?: boolean;
        address?: Address;
        expiresAt?: number;
        error?: string;
      };
      if (!verifyResponse.ok || !verifyResult.ok || !verifyResult.address) {
        throw new Error(verifyResult.error || 'Could not verify the admin signature.');
      }
      setAuthedAddress(verifyResult.address);
      setSessionExpiresAt(verifyResult.expiresAt ?? null);
      setAuthError(null);
      setNotice('Signed in to the admin console.');
    } catch (error) {
      setAuthError(walletErrorMessage(error));
    } finally {
      setSigning(false);
    }
  }, [walletAddress]);

  const signOut = useCallback(async () => {
    try {
      await fetch('/api/admin/session', { method: 'DELETE' });
    } catch {
      // Clearing local state still locks the UI if the network request fails.
    }
    setAuthedAddress(null);
    setSessionExpiresAt(null);
    setOverview(null);
    setFeed(null);
    setSiteActivity(null);
    setTxError(null);
    setNotice(null);
    setAuthError(null);
  }, []);

  const refresh = useCallback(() => {
    void loadOverview(chainId);
    setFeedVersion((value) => value + 1);
    setSiteActivityVersion((value) => value + 1);
  }, [chainId, loadOverview]);

  const sendAdminTx = useCallback(async (spec: {
    key: string;
    label: string;
    detail: string;
    address: Address;
    abi: typeof calyxEscrowAbi | typeof verifierRegistryAbi;
    functionName: string;
    args: readonly unknown[];
  }) => {
    setTxError(null);
    setNotice(null);
    if (!authedAddress) {
      setTxError('Sign in before sending admin transactions.');
      return;
    }
    if (!walletAddress) {
      setTxError('Connect the owner wallet to send admin transactions.');
      return;
    }
    if (walletAddress.toLowerCase() !== authedAddress.toLowerCase()) {
      setTxError('The connected wallet does not match the signed-in admin address.');
      return;
    }
    if (!chain) {
      setTxError('Unsupported network.');
      return;
    }
    if (!overview || overview.chainId !== chainId) {
      setTxError('Wait for the network details to finish loading.');
      return;
    }
    if (overview.owner.toLowerCase() !== walletAddress.toLowerCase()) {
      setTxError(`Only the contract owner (${shortAddress(overview.owner)}) can run this action.`);
      return;
    }
    const provider = getWalletProvider();
    if (!provider) {
      setTxError('No wallet provider found. Reconnect your wallet and try again.');
      return;
    }

    setPendingAction(spec.key);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    pushAudit({
      id,
      time: new Date().toISOString(),
      chainId,
      chainName: chain.name,
      action: spec.label,
      detail: spec.detail,
      status: 'pending',
      from: walletAddress,
    });

    try {
      await ensureWalletChain(chainId, provider);
      const walletClient = createWalletClient({ chain, transport: custom(provider) });
      const publicClient = createPublicClient({ chain, transport: http() });
      const hash = (await walletClient.writeContract({
        address: spec.address,
        abi: spec.abi as never,
        functionName: spec.functionName,
        args: spec.args,
        account: walletAddress,
        chain,
      } as never)) as Hex;
      updateAudit(id, { txHash: hash });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error('The transaction reverted on-chain.');
      updateAudit(id, { status: 'confirmed' });
      setNotice(`${spec.label} confirmed · ${shortHash(hash)}`);
      await loadOverview(chainId);
    } catch (error) {
      const message = walletErrorMessage(error);
      updateAudit(id, { status: 'failed', error: message });
      setTxError(message);
    } finally {
      setPendingAction(null);
    }
  }, [authedAddress, chain, chainId, loadOverview, overview, pushAudit, updateAudit, walletAddress]);

  const canWrite = Boolean(
    authedAddress
      && walletAddress
      && overview
      && overview.chainId === chainId
      && walletAddress.toLowerCase() === authedAddress.toLowerCase()
      && walletAddress.toLowerCase() === overview.owner.toLowerCase(),
  );
  const busy = pendingAction !== null;

  const exportCsv = useCallback(() => {
    if (!feed?.sessions.length) return;
    const rows = [
      ['sessionId', 'tokenSymbol', 'budget', 'released', 'state', 'requester', 'worker', 'expiryTimestamp'],
      ...feed.sessions.map((session) => [
        session.sessionId,
        session.tokenSymbol,
        session.budget,
        session.released,
        session.state,
        session.requester,
        session.worker ?? '',
        session.expiryTimestamp,
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `calyx-${chainId}-sessions.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [chainId, feed]);

  const clearAudit = useCallback(() => {
    setAudit([]);
    try {
      localStorage.removeItem(AUDIT_KEY);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const knownTokenRows = overview?.tokens ?? [];
  const dailyActivity = siteActivity?.daily ?? [];
  const todayActivityKey = dailyActivity[dailyActivity.length - 1]?.date;
  const maxDailyVisitors = Math.max(1, ...dailyActivity.map((day) => day.visitors));
  const maxDailyPageviews = Math.max(1, ...dailyActivity.map((day) => day.pageviews));
  const maxDailyWallets = Math.max(1, ...dailyActivity.map((day) => day.walletConnections));
  const maxDailyActions = Math.max(1, ...dailyActivity.map((day) => day.sessionActions));
  const explorer = chain?.blockExplorers?.default.url;
  const sessions = feed?.sessions ?? [];
  const visibleSessions = sessionFilter === 'all' ? sessions : sessions.filter((session) => session.state === sessionFilter);
  const openSessions = sessions.filter((session) => session.state === 'open' || session.state === 'claimed').length;
  const parsedFeeBps = Number(feeBpsInput);
  const feePreview = Number.isInteger(parsedFeeBps) ? `${(parsedFeeBps / 100).toFixed(2)}%` : '—';
  const currentSection = ADMIN_SECTIONS.find((item) => item.id === section) ?? ADMIN_SECTIONS[0];

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [section]);

  if (checkingSession) {
    return (
      <div className="adm-root adm-gate-root">
        <div className="adm-loading" role="status">
          <Loader2 size={20} className="adm-spin" />
          <span>Checking admin session…</span>
        </div>
      </div>
    );
  }

  if (!authedAddress) {
    return (
      <div className="adm-root adm-gate-root">
        <header className="adm-gate-header">
          <div className="adm-brand">
            <CalyxMark size={34} tone="mint" />
            <span className="adm-brand-word">
              <strong>calyx</strong>
              <span>admin</span>
            </span>
          </div>
          <ThemeToggle />
        </header>
        <main className="adm-gate">
          <section className="adm-gate-card">
            <p className="adm-kicker">Restricted console</p>
            <h1>Sign in to <em>admin</em></h1>
            <p className="adm-lede">
              This owner console manages live testnet escrow deployments. Connect the contract owner wallet,
              then sign a free one-time message. No gas is spent and this page never holds a private key.
            </p>

            {authError && (
              <div className="adm-alert" role="alert">
                <AlertTriangle size={15} />
                <p>{authError}</p>
              </div>
            )}

            <ol className="adm-gate-steps">
              <li className={walletAddress ? 'done' : 'current'}>
                <span className="adm-step-num">{walletAddress ? <Check size={14} /> : '1'}</span>
                <div>
                  <strong>Connect the owner wallet</strong>
                  <p>
                    {walletAddress
                      ? <>Connected as <code>{shortAddress(walletAddress)}</code>.</>
                      : 'Use the verified contract owner wallet for these deployments.'}
                  </p>
                  {!walletAddress && (
                    <button
                      type="button"
                      className="adm-btn adm-btn-primary"
                      onClick={() => void connectWallet()}
                      disabled={connecting}
                    >
                      {connecting ? <Loader2 size={14} className="adm-spin" /> : <Wallet size={14} />}
                      {connecting ? 'Connecting…' : 'Connect wallet'}
                    </button>
                  )}
                </div>
              </li>
              <li className={walletAddress ? 'current' : ''}>
                <span className="adm-step-num">2</span>
                <div>
                  <strong>Sign the one-time message</strong>
                  <p>The server checks the signature and starts an 8-hour session. Privileged writes still require the owner wallet on-chain.</p>
                  <button
                    type="button"
                    className="adm-btn adm-btn-primary"
                    onClick={() => void signIn()}
                    disabled={!walletAddress || signing}
                  >
                    {signing ? <Loader2 size={14} className="adm-spin" /> : <ShieldCheck size={14} />}
                    {signing ? 'Waiting for signature…' : 'Sign in as admin'}
                  </button>
                </div>
              </li>
            </ol>

            <p className="adm-fine">
              Only the verified contract owner wallet (<code>0x0ECD…ce4e</code>) is authorized. Every privileged
              action is also enforced on-chain. Reads of public network data become available after sign-in.
            </p>
          </section>
        </main>
      </div>
    );
  }

  const walletMatchesAdmin = Boolean(walletAddress && walletAddress.toLowerCase() === authedAddress.toLowerCase());
  const walletIsOwner = Boolean(walletAddress && overview && walletAddress.toLowerCase() === overview.owner.toLowerCase());

  return (
    <div className="adm-root">
      <a className="adm-skip" href="#adm-main">Skip to content</a>
      <aside className="adm-rail" aria-label="Admin sections">
        <Link href="/app" className="adm-brand" aria-label="Back to Calyx app">
          <CalyxMark size={34} tone="mint" />
          <span className="adm-brand-word">
            <strong>calyx</strong>
            <span>admin</span>
          </span>
        </Link>
        <p className="adm-rail-kicker">Owner console</p>
        <nav className="adm-nav">
          {ADMIN_SECTIONS.map((item) => {
            const Icon = item.icon;
            const active = item.id === section;
            return (
              <button
                key={item.id}
                type="button"
                className={active ? 'adm-nav-btn active' : 'adm-nav-btn'}
                aria-current={active ? 'page' : undefined}
                onClick={() => setSection(item.id)}
              >
                <Icon size={16} />
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.hint}</small>
                </span>
              </button>
            );
          })}
        </nav>
        <div className="adm-rail-foot">
          <Link href="/app" className="adm-rail-link">Open app</Link>
          <span>Testnet only</span>
        </div>
      </aside>

      <div className="adm-shell">
        <header className="adm-header">
          <Link href="/app" className="adm-brand adm-mobile-brand" aria-label="Back to Calyx app">
            <CalyxMark size={32} tone="mint" />
            <span className="adm-brand-word">
              <strong>calyx</strong>
              <span>admin</span>
            </span>
          </Link>
          <div className="adm-header-copy">
            <p className="adm-kicker">{currentSection.hint}</p>
            <h1>{currentSection.label === 'Overview' ? <>Network <em>overview</em></> : currentSection.label}</h1>
          </div>
          <div className="adm-header-right">
            <ThemeToggle />
            <button type="button" className="adm-btn adm-btn-soft adm-btn-sm" onClick={refresh} disabled={overviewLoading || feedLoading}>
              <RefreshCw size={14} className={overviewLoading || feedLoading ? 'adm-spin' : ''} />
              Refresh
            </button>
            {walletAddress ? (
              <span className={walletMatchesAdmin ? 'adm-wallet-pill ok' : 'adm-wallet-pill warn'} title={walletAddress}>
                <span className="adm-dot" />
                {shortAddress(walletAddress)}
              </span>
            ) : (
              <button
                type="button"
                className="adm-btn adm-btn-soft adm-btn-sm"
                onClick={() => void connectWallet()}
                disabled={connecting}
              >
                {connecting ? <Loader2 size={13} className="adm-spin" /> : <Wallet size={13} />}
                {connecting ? 'Connecting…' : 'Connect owner wallet'}
              </button>
            )}
            <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => void signOut()}>
              <LogOut size={13} /> Sign out
            </button>
          </div>
        </header>

        <div className="adm-mobile-nav" role="navigation" aria-label="Admin sections">
          {ADMIN_SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={item.id === section ? 'adm-chip active' : 'adm-chip'}
              aria-current={item.id === section ? 'page' : undefined}
              onClick={() => setSection(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <main id="adm-main" className="adm-main">
          <div className="adm-toolbar">
            {section !== 'activity' && section !== 'audit' ? (
            <div>
              <p className="adm-kicker">Network</p>
              <div className="adm-networks" role="group" aria-label="Admin network">
                {SUPPORTED_CHAINS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={item.id === chainId ? 'adm-network active' : 'adm-network'}
                    aria-pressed={item.id === chainId}
                    onClick={() => {
                      setChainId(item.id);
                      setTxError(null);
                      setNotice(null);
                      setCustomTokenInput('');
                      setCustomTokenMemo(false);
                      setSessionFilter('all');
                    }}
                  >
                    <ChainLogo chainId={item.id} size={16} />
                    <span>{item.name}</span>
                    <small>{item.id}</small>
                  </button>
                ))}
              </div>
            </div>
            ) : (
              <p className="adm-scope-note">
                {section === 'activity'
                  ? 'Live activity covers the whole public site, not a single testnet.'
                  : 'The audit log is stored in this browser and can include actions from any network.'}
              </p>
            )}
            <div className="adm-session-meta">
              <span>Signed in as <code>{shortAddress(authedAddress)}</code></span>
              {sessionExpiresAt && <span>Session expires {new Date(sessionExpiresAt).toLocaleTimeString()}</span>}
            </div>
          </div>

          {authError && (
            <div className="adm-alert" role="alert">
              <AlertTriangle size={15} />
              <p>{authError}</p>
              <button type="button" onClick={() => setAuthError(null)}>Dismiss</button>
            </div>
          )}
          {txError && (
            <div className="adm-alert" role="alert">
              <AlertTriangle size={15} />
              <p>{txError}</p>
              <button type="button" onClick={() => setTxError(null)}>Dismiss</button>
            </div>
          )}
          {notice && (
            <div className="adm-success" role="status">
              <Check size={15} />
              <p>{notice}</p>
              <button type="button" onClick={() => setNotice(null)}>Dismiss</button>
            </div>
          )}

          {!walletMatchesAdmin && (
            <div className="adm-banner">
              <ShieldCheck size={15} />
              <p>
                {walletAddress
                  ? <>The connected wallet <code>{shortAddress(walletAddress)}</code> does not match the signed-in admin. Connect the admin wallet to send transactions.</>
                  : <>Connect the contract owner wallet to send admin transactions. You can still read this network now.</>}
              </p>
              {!walletAddress && (
                <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" onClick={() => void connectWallet()} disabled={connecting}>
                  <Wallet size={13} /> Connect
                </button>
              )}
            </div>
          )}

          {walletMatchesAdmin && overview && !walletIsOwner && (
            <div className="adm-banner">
              <AlertTriangle size={15} />
              <p>
                Connected wallet <code>{shortAddress(walletAddress!)}</code> is not the contract owner on {chain?.name}
                {' '}(<code>{shortAddress(overview.owner)}</code>). Only the owner can write to this deployment.
              </p>
            </div>
          )}

          {section === 'overview' && (
            <>
              {overviewError && (
                <div className="adm-alert" role="alert">
                  <AlertTriangle size={15} />
                  <p>{overviewError}</p>
                  <button type="button" onClick={() => void loadOverview(chainId)}>Try again</button>
                </div>
              )}

              {overviewLoading && !overview ? (
                <div className="adm-loading-card" role="status">
                  <Loader2 size={18} className="adm-spin" />
                  <span>Reading {chain?.name ?? 'network'} contracts…</span>
                </div>
              ) : overview ? (
                <>
                  <section className="adm-kpis" aria-label="Key numbers">
                    <article className="adm-kpi">
                      <span>Held in escrow</span>
                      <strong>{formatAmount(overview.escrowBalance, overview.tokenDecimals)}</strong>
                      <small>{overview.tokenSymbol} locked for open work</small>
                    </article>
                    <article className="adm-kpi">
                      <span>Active sessions</span>
                      <strong>{feedLoading && !feed ? '—' : openSessions}</strong>
                      <small>{overview.sessionCount.toString()} sessions recorded on this network</small>
                    </article>
                    <article className="adm-kpi">
                      <span>Protocol fee</span>
                      <strong>{(overview.protocolFeeBps / 100).toFixed(2)}%</strong>
                      <small>{overview.protocolFeeBps} basis points of each settlement</small>
                    </article>
                    <article className="adm-kpi">
                      <span>Online now</span>
                      <strong>{siteActivity ? siteActivity.stats.online : '—'}</strong>
                      <small>Visitors in the last 75 seconds</small>
                    </article>
                  </section>

                  <div className="adm-grid-2">
                    <section className="adm-card">
                      <div className="adm-card-head">
                        <div>
                          <p className="adm-kicker">Deployment</p>
                          <h2>{chain?.name}</h2>
                          <p>Public contract details for the selected testnet.</p>
                        </div>
                      </div>
                      <dl className="adm-dl">
                        <div>
                          <dt>Chain ID</dt>
                          <dd><code>{chain?.id}</code> · {contracts?.tokenSymbol ?? '—'}</dd>
                        </div>
                        <div>
                          <dt>Contract owner</dt>
                          <dd>
                            <AddressLink chain={chain} address={overview.owner} />
                            <small>{walletIsOwner ? 'This wallet can write' : 'Owner wallet required for writes'}</small>
                          </dd>
                        </div>
                        <div>
                          <dt>Escrow contract</dt>
                          <dd>
                            <AddressLink chain={chain} address={overview.escrowAddress} />
                            {explorer && (
                              <a className="adm-inline-link" href={`${explorer.replace(/\/$/, '')}/address/${overview.escrowAddress}`} target="_blank" rel="noreferrer">
                                Open explorer <ExternalLink size={11} />
                              </a>
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>Fee recipient</dt>
                          <dd><AddressLink chain={chain} address={overview.feeRecipient} /></dd>
                        </div>
                        <div>
                          <dt>Verifiers</dt>
                          <dd>{overview.verifierCount} registered</dd>
                        </div>
                      </dl>
                    </section>

                    <section className="adm-card">
                      <div className="adm-card-head">
                        <div>
                          <p className="adm-kicker">Common tasks</p>
                          <h2>What do you need to <em>do?</em></h2>
                          <p>Jump straight to the action. Writes stay disabled until the owner wallet is connected.</p>
                        </div>
                      </div>
                      <div className="adm-quick">
                        <button type="button" onClick={() => setSection('fees')}>
                          <Percent size={16} />
                          <span>
                            <strong>Update the protocol fee</strong>
                            <small>Currently {(overview.protocolFeeBps / 100).toFixed(2)}%</small>
                          </span>
                        </button>
                        <button type="button" onClick={() => setSection('tokens')}>
                          <Coins size={16} />
                          <span>
                            <strong>Manage allowed tokens</strong>
                            <small>{overview.tokens.filter((token) => token.supported).length} allowlisted</small>
                          </span>
                        </button>
                        <button type="button" onClick={() => setSection('verifiers')}>
                          <BadgeCheck size={16} />
                          <span>
                            <strong>Review verifiers</strong>
                            <small>{overview.verifiers.filter((item) => item.isActive).length} active</small>
                          </span>
                        </button>
                        <button type="button" onClick={() => setSection('sessions')}>
                          <ListChecks size={16} />
                          <span>
                            <strong>Inspect sessions</strong>
                            <small>{sessions.length} in the live feed</small>
                          </span>
                        </button>
                      </div>
                    </section>
                  </div>
                </>
              ) : null}

              <section className="adm-card">
                <div className="adm-card-head">
                  <div>
                    <p className="adm-kicker">Latest work</p>
                    <h2>Recent sessions</h2>
                    <p>A short list from {chain?.name ?? 'this network'}. Open the Sessions section for the full table and CSV export.</p>
                  </div>
                  <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => setSection('sessions')}>
                    View all
                  </button>
                </div>
                {feedError && <div className="adm-alert" role="alert"><AlertTriangle size={15} /><p>{feedError}</p></div>}
                {feedLoading && !feed ? (
                  <div className="adm-loading-card" role="status">
                    <Loader2 size={18} className="adm-spin" />
                    <span>Reading sessions…</span>
                  </div>
                ) : sessions.length === 0 ? (
                  <p className="adm-empty">No sessions on {chain?.name} yet. New work will appear here after a requester reserves a budget.</p>
                ) : (
                  <ul className="adm-session-list">
                    {sessions.slice(0, 4).map((session) => (
                      <li key={session.sessionId}>
                        <div>
                          <Link className="adm-inline-link" href={`/app/work/${session.sessionId}`}>
                            <code>{shortId(session.sessionId)}</code>
                          </Link>
                          <small>{session.budget} {session.tokenSymbol} reserved · {session.released} released</small>
                        </div>
                        <span className={`adm-state ${STATUS_TONE[session.state]}`}>{STATUS_LABEL[session.state]}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          {section === 'activity' && (
            <section className="adm-card adm-live-card" aria-label="Live site activity">
              <div className="adm-card-head">
                <div>
                  <p className="adm-kicker">Public site</p>
                  <h2>
                    Live activity
                    <span className="adm-live-pill"><span className="adm-live-dot" /> Live</span>
                  </h2>
                  <p>
                    Privacy-minimal presence across the public site and app. Visitor ids rotate daily, wallet addresses are not collected,
                    and browsers that send Do Not Track or Global Privacy Control are not counted. Admin pages are excluded.
                    {siteActivity ? ` Updated ${new Date(siteActivity.generatedAt).toLocaleTimeString()} · refreshes every 15s.` : ' Loading…'}
                  </p>
                </div>
                <button
                  type="button"
                  className="adm-btn adm-btn-ghost adm-btn-sm"
                  onClick={() => setSiteActivityVersion((value) => value + 1)}
                  disabled={siteActivityLoading}
                >
                  <RefreshCw size={13} className={siteActivityLoading ? 'adm-spin' : ''} /> Refresh
                </button>
              </div>

              {siteActivityError && (
                <div className="adm-alert" role="alert">
                  <AlertTriangle size={15} />
                  <p>{siteActivityError}</p>
                </div>
              )}

              {siteActivityLoading && !siteActivity ? (
                <div className="adm-loading-card" role="status">
                  <Loader2 size={18} className="adm-spin" />
                  <span>Reading live site activity…</span>
                </div>
              ) : siteActivity ? (
                <>
                  <div className="adm-live-stats">
                    <article>
                      <span>Online now</span>
                      <strong>{siteActivity.stats.online}</strong>
                      <small>Last 75 seconds</small>
                    </article>
                    <article>
                      <span>Wallets online</span>
                      <strong>{siteActivity.stats.onlineWallets}</strong>
                      <small>Connected · on site now</small>
                    </article>
                    <article>
                      <span>Visitors · 24h</span>
                      <strong>{siteActivity.stats.uniqueVisitors24h}</strong>
                      <small>Unique browsers</small>
                    </article>
                    <article>
                      <span>Pageviews · today</span>
                      <strong>{siteActivity.stats.pageviewsToday}</strong>
                      <small>UTC day · all routes</small>
                    </article>
                    <article>
                      <span>Wallet connects · today</span>
                      <strong>{siteActivity.stats.walletConnectionsToday}</strong>
                      <small>Connect actions</small>
                    </article>
                    <article>
                      <span>Session actions · today</span>
                      <strong>{siteActivity.stats.sessionActionsToday}</strong>
                      <small>Open · claim · settle · refund</small>
                    </article>
                  </div>

                  <div className="adm-live-grid">
                    <div>
                      <h3 className="adm-subtitle">On the site now <span>{siteActivity.online}</span></h3>
                      {siteActivity.visitors.length === 0 ? (
                        <p className="adm-empty">
                          No visitors are on the site right now. Open the public site in another tab to see live presence.
                        </p>
                      ) : (
                        <ul className="adm-visitors">
                          {siteActivity.visitors.map((visitor) => (
                            <li key={visitor.id}>
                              <span className="adm-presence-dot" aria-hidden="true" />
                              <div>
                                <strong><code>{visitor.path}</code></strong>
                                <small>
                                  Visitor {visitor.id.slice(0, 8)}
                                  {visitor.walletConnected ? ' · wallet connected' : ''}
                                  {visitor.chainId ? ` · ${getChain(visitor.chainId)?.name ?? `chain ${visitor.chainId}`}` : ''}
                                </small>
                              </div>
                              <span className="adm-ago">{timeAgo(visitor.lastSeen)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <h3 className="adm-subtitle">Recent activity <span>{siteActivity.events.length}</span></h3>
                      {siteActivity.events.length === 0 ? (
                        <p className="adm-empty">No activity recorded yet on this server instance.</p>
                      ) : (
                        <ul className="adm-activity-feed">
                          {siteActivity.events.map((event) => (
                            <li key={event.id}>
                              <span className={`adm-event-dot ${event.type}`} aria-hidden="true" />
                              <div className="adm-event-body">
                                <div>
                                  <strong>{ACTIVITY_LABELS[event.type] ?? event.type}</strong>
                                  <code className="adm-event-path">{event.path}</code>
                                </div>
                                <small>
                                  {timeAgo(event.timestamp)}
                                  {event.chainId ? <> · {getChain(event.chainId)?.name ?? `chain ${event.chainId}`}</> : ''}
                                  {event.ref ? <> · <code>{shortId(event.ref)}</code></> : ''}
                                  {event.label ? <> · {event.label}</> : ''}
                                </small>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  <div className="adm-daily">
                    <h3 className="adm-subtitle">Daily comparison <span>last 7 days · UTC</span></h3>
                    {dailyActivity.length === 0 ? (
                      <p className="adm-empty">No daily history is available yet.</p>
                    ) : (
                      <div className="adm-table-wrap">
                        <table className="adm-table adm-daily-table">
                          <thead>
                            <tr>
                              <th>Day</th>
                              <th>Visitors</th>
                              <th>Pageviews</th>
                              <th>Wallet connects</th>
                              <th>Session actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {[...dailyActivity].reverse().map((day) => {
                              const isToday = day.date === todayActivityKey;
                              const label = isToday
                                ? 'Today'
                                : new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, {
                                    weekday: 'short',
                                    month: 'short',
                                    day: 'numeric',
                                    timeZone: 'UTC',
                                  });
                              return (
                                <tr key={day.date} className={isToday ? 'adm-day-today' : undefined}>
                                  <td>
                                    <strong>{label}</strong>
                                    <small>{day.date}</small>
                                  </td>
                                  <td>
                                    <div className="adm-day-metric">
                                      <strong>{day.visitors}</strong>
                                      <span className="adm-day-track"><i style={{ width: `${Math.round((day.visitors / maxDailyVisitors) * 100)}%` }} /></span>
                                    </div>
                                  </td>
                                  <td>
                                    <div className="adm-day-metric">
                                      <strong>{day.pageviews}</strong>
                                      <span className="adm-day-track"><i style={{ width: `${Math.round((day.pageviews / maxDailyPageviews) * 100)}%` }} /></span>
                                    </div>
                                  </td>
                                  <td>
                                    <div className="adm-day-metric">
                                      <strong>{day.walletConnections}</strong>
                                      <span className="adm-day-track"><i style={{ width: `${Math.round((day.walletConnections / maxDailyWallets) * 100)}%` }} /></span>
                                    </div>
                                  </td>
                                  <td>
                                    <div className="adm-day-metric">
                                      <strong>{day.sessionActions}</strong>
                                      <span className="adm-day-track"><i style={{ width: `${Math.round((day.sessionActions / maxDailyActions) * 100)}%` }} /></span>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <p className="adm-live-note">
                    <strong>{siteActivity.storage.label}.</strong>{' '}
                    {siteActivity.storage.persistent
                      ? 'Visitor counts and daily history persist across restarts so you can compare days.'
                      : 'Connect Vercel KV or Upstash Redis (KV_REST_API_URL + KV_REST_API_TOKEN or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) on Vercel to persist visitors and daily history across cold starts.'}{' '}
                    Presence uses a random browser id and excludes admin pages. Wallet and on-chain session history stays on-chain.
                  </p>
                </>
              ) : (
                <p className="adm-empty">Live activity is unavailable right now. Refresh to try again.</p>
              )}
            </section>
          )}

          {section === 'fees' && (
            <>
              {overviewError && (
                <div className="adm-alert" role="alert">
                  <AlertTriangle size={15} />
                  <p>{overviewError}</p>
                  <button type="button" onClick={() => void loadOverview(chainId)}>Try again</button>
                </div>
              )}
              {overviewLoading && !overview ? (
                <div className="adm-loading-card" role="status">
                  <Loader2 size={18} className="adm-spin" />
                  <span>Reading {chain?.name ?? 'network'} contracts…</span>
                </div>
              ) : overview ? (
                <section className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <p className="adm-kicker">Protocol economics</p>
                      <h2>Fees on <em>{chain?.name}</em></h2>
                      <p>The fee is taken from the newly settled amount. Existing sessions keep the fee snapshotted when they opened. Maximum is 10%.</p>
                    </div>
                  </div>
                  <div className="adm-kpis adm-kpis-compact">
                    <article className="adm-kpi">
                      <span>Current fee</span>
                      <strong>{(overview.protocolFeeBps / 100).toFixed(2)}%</strong>
                      <small>{overview.protocolFeeBps} basis points</small>
                    </article>
                    <article className="adm-kpi">
                      <span>Fee recipient</span>
                      <strong className="adm-kpi-addr"><AddressLink chain={chain} address={overview.feeRecipient} /></strong>
                      <small>Receives the protocol fee</small>
                    </article>
                  </div>
                  <form
                    className="adm-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const parsed = Number(feeBpsInput);
                      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1000) {
                        setTxError('Protocol fee must be a whole number between 0 and 1000 bps (0–10%).');
                        return;
                      }
                      void sendAdminTx({
                        key: 'fee-bps',
                        label: 'Update protocol fee',
                        detail: `${parsed} bps`,
                        address: overview.escrowAddress,
                        abi: calyxEscrowAbi,
                        functionName: 'setProtocolFeeBps',
                        args: [parsed],
                      });
                    }}
                  >
                    <label className="adm-field">
                      <span>New protocol fee</span>
                      <div className="adm-field-row">
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          step={1}
                          value={feeBpsInput}
                          onChange={(event) => setFeeBpsInput(event.target.value)}
                          disabled={!canWrite || busy}
                          aria-describedby="adm-fee-help"
                        />
                        <button
                          type="submit"
                          className="adm-btn adm-btn-primary"
                          disabled={!canWrite || busy || feeBpsInput.trim() === String(overview.protocolFeeBps)}
                        >
                          {pendingAction === 'fee-bps' ? <Loader2 size={14} className="adm-spin" /> : null}
                          Update fee
                        </button>
                      </div>
                      <small id="adm-fee-help">Enter basis points. 150 = 1.50%. Preview: {feePreview}. Current: {overview.protocolFeeBps} ({(overview.protocolFeeBps / 100).toFixed(2)}%).</small>
                    </label>
                  </form>
                  <form
                    className="adm-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!isAddress(feeRecipientInput)) {
                        setTxError('Enter a valid fee recipient address.');
                        return;
                      }
                      void sendAdminTx({
                        key: 'fee-recipient',
                        label: 'Update fee recipient',
                        detail: feeRecipientInput.trim(),
                        address: overview.escrowAddress,
                        abi: calyxEscrowAbi,
                        functionName: 'setFeeRecipient',
                        args: [feeRecipientInput.trim()],
                      });
                    }}
                  >
                    <label className="adm-field">
                      <span>Fee recipient address</span>
                      <div className="adm-field-row">
                        <input
                          type="text"
                          value={feeRecipientInput}
                          onChange={(event) => setFeeRecipientInput(event.target.value)}
                          placeholder="0x…"
                          spellCheck={false}
                          disabled={!canWrite || busy}
                        />
                        <button
                          type="submit"
                          className="adm-btn adm-btn-primary"
                          disabled={!canWrite || busy || !isAddress(feeRecipientInput) || feeRecipientInput.trim().toLowerCase() === overview.feeRecipient.toLowerCase()}
                        >
                          {pendingAction === 'fee-recipient' ? <Loader2 size={14} className="adm-spin" /> : null}
                          Update recipient
                        </button>
                      </div>
                      <small>Current: <code>{overview.feeRecipient}</code></small>
                    </label>
                  </form>
                </section>
              ) : (
                <p className="adm-empty">Fee settings will appear after the network details load.</p>
              )}
            </>
          )}

          {section === 'tokens' && (
            <>
              {overviewError && (
                <div className="adm-alert" role="alert">
                  <AlertTriangle size={15} />
                  <p>{overviewError}</p>
                  <button type="button" onClick={() => void loadOverview(chainId)}>Try again</button>
                </div>
              )}
              {overviewLoading && !overview ? (
                <div className="adm-loading-card" role="status">
                  <Loader2 size={18} className="adm-spin" />
                  <span>Reading {chain?.name ?? 'network'} contracts…</span>
                </div>
              ) : overview ? (
                <section className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <p className="adm-kicker">Session currency</p>
                      <h2>Token allowlist</h2>
                      <p>Only allowlisted tokens can open sessions. Changes apply to new sessions immediately and do not rewrite sessions that already exist.</p>
                    </div>
                    <span className="adm-count">{overview.tokens.filter((token) => token.supported).length}/{overview.tokens.length} allowed</span>
                  </div>
                  {knownTokenRows.length === 0 ? (
                    <p className="adm-empty">No known tokens are configured for {chain?.name}. You can still allowlist a custom token address below.</p>
                  ) : (
                    <div className="adm-table-wrap">
                      <table className="adm-table adm-token-table">
                        <thead>
                          <tr>
                            <th>Token</th>
                            <th>Address</th>
                            <th>Status</th>
                            <th>Payment memo</th>
                            <th aria-label="Actions" />
                          </tr>
                        </thead>
                        <tbody>
                          {knownTokenRows.map((token) => {
                            const tokenKey = token.address.toLowerCase();
                            const memoDraft = tokenMemoDraft[tokenKey] ?? token.memoSupport;
                            const changingMemo = token.supported && memoDraft !== token.memoSupport;
                            const key = changingMemo
                              ? `token-memo-${token.address}-${memoDraft}`
                              : `token-${token.address}-${!token.supported}`;
                            const allowMemo = memoDraft;
                            return (
                              <tr key={token.address}>
                                <td><strong>{token.symbol}</strong></td>
                                <td><code title={token.address}>{shortAddress(token.address)}</code></td>
                                <td>
                                  <span className={token.supported ? 'adm-status on' : 'adm-status off'}>
                                    {token.supported ? 'Allowlisted' : 'Not allowlisted'}
                                  </span>
                                </td>
                                <td>
                                  <label className="adm-inline-check" title="Use TIP-20 transferWithMemo for this token">
                                    <input
                                      type="checkbox"
                                      checked={memoDraft}
                                      disabled={!canWrite || busy}
                                      onChange={(event) => setTokenMemoDraft((previous) => ({
                                        ...previous,
                                        [tokenKey]: event.target.checked,
                                      }))}
                                    />
                                    <span>{memoDraft ? 'Memo on' : 'Plain transfer'}</span>
                                  </label>
                                </td>
                                <td className="adm-table-actions">
                                  <button
                                    type="button"
                                    className={token.supported && !changingMemo ? 'adm-btn adm-btn-ghost adm-btn-sm' : 'adm-btn adm-btn-primary adm-btn-sm'}
                                    disabled={!canWrite || busy}
                                    onClick={() => void sendAdminTx({
                                      key,
                                      label: !token.supported
                                        ? 'Allowlist token'
                                        : changingMemo
                                          ? 'Update token memo setting'
                                          : 'Revoke token',
                                      detail: `${token.symbol} (${token.address}) · ${token.supported && !changingMemo ? 'revoke' : allowMemo ? 'TIP-20 memo' : 'plain transfer'}`,
                                      address: overview.escrowAddress,
                                      abi: calyxEscrowAbi,
                                      functionName: 'setSupportedToken',
                                      args: token.supported && !changingMemo
                                        ? [token.address, false, false]
                                        : [token.address, true, allowMemo],
                                    })}
                                  >
                                    {pendingAction === key ? <Loader2 size={13} className="adm-spin" /> : null}
                                    {!token.supported ? 'Allowlist' : changingMemo ? 'Save memo' : 'Revoke'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <form
                    className="adm-form adm-custom-token"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (!isAddress(customTokenInput)) {
                        setTxError('Enter a valid token contract address.');
                        return;
                      }
                      const address = customTokenInput.trim() as Address;
                      void sendAdminTx({
                        key: `custom-token-${address}-true-${customTokenMemo}`,
                        label: 'Allowlist custom token',
                        detail: `${address} · ${customTokenMemo ? 'TIP-20 memo' : 'plain transfer'}`,
                        address: overview.escrowAddress,
                        abi: calyxEscrowAbi,
                        functionName: 'setSupportedToken',
                        args: [address, true, customTokenMemo],
                      });
                    }}
                  >
                    <label className="adm-field">
                      <span>Add or revoke a custom token</span>
                      <div className="adm-field-row">
                        <input
                          type="text"
                          value={customTokenInput}
                          onChange={(event) => setCustomTokenInput(event.target.value)}
                          placeholder="0x token contract address"
                          spellCheck={false}
                          disabled={!canWrite || busy}
                        />
                        <button
                          type="submit"
                          className="adm-btn adm-btn-primary"
                          disabled={!canWrite || busy || !isAddress(customTokenInput)}
                        >
                          {pendingAction === `custom-token-${customTokenInput.trim()}-true-${customTokenMemo}` ? <Loader2 size={14} className="adm-spin" /> : null}
                          Allowlist
                        </button>
                        <button
                          type="button"
                          className="adm-btn adm-btn-ghost"
                          disabled={!canWrite || busy || !isAddress(customTokenInput)}
                          onClick={() => {
                            const address = customTokenInput.trim() as Address;
                            void sendAdminTx({
                              key: `custom-token-${address}-false`,
                              label: 'Revoke custom token',
                              detail: address,
                              address: overview.escrowAddress,
                              abi: calyxEscrowAbi,
                              functionName: 'setSupportedToken',
                              args: [address, false, false],
                            });
                          }}
                        >
                          {pendingAction === `custom-token-${customTokenInput.trim()}-false` ? <Loader2 size={14} className="adm-spin" /> : null}
                          Revoke
                        </button>
                      </div>
                      <label className="adm-inline-check adm-custom-memo">
                        <input
                          type="checkbox"
                          checked={customTokenMemo}
                          disabled={!canWrite || busy}
                          onChange={(event) => setCustomTokenMemo(event.target.checked)}
                        />
                        <span>This token supports payment memos (TIP-20 transferWithMemo)</span>
                      </label>
                      <small>Use the token contract address on {chain?.name}. Memo-enabled tokens get one transferWithMemo attempt with no plain-transfer retry. Revoking does not affect sessions that already exist.</small>
                    </label>
                  </form>
                </section>
              ) : (
                <p className="adm-empty">Token settings will appear after the network details load.</p>
              )}
            </>
          )}

          {section === 'verifiers' && (
            <>
              {overviewError && (
                <div className="adm-alert" role="alert">
                  <AlertTriangle size={15} />
                  <p>{overviewError}</p>
                  <button type="button" onClick={() => void loadOverview(chainId)}>Try again</button>
                </div>
              )}
              {overviewLoading && !overview ? (
                <div className="adm-loading-card" role="status">
                  <Loader2 size={18} className="adm-spin" />
                  <span>Reading {chain?.name ?? 'network'} contracts…</span>
                </div>
              ) : overview ? (
                <section className="adm-card">
                  <div className="adm-card-head">
                    <div>
                      <p className="adm-kicker">Verification nodes</p>
                      <h2>Verifiers</h2>
                      <p>
                        Registered verification nodes. Toggle whether each node is active.
                        {overview.verifierAddress ? ' New verifiers self-register on-chain and start paused.' : ' No registry is configured on this network.'}
                      </p>
                    </div>
                    <span className="adm-count">{overview.verifierCount}</span>
                  </div>
                  {!overview.verifierAddress ? (
                    <p className="adm-empty">No VerifierRegistry address is configured for {chain?.name}.</p>
                  ) : overview.verifiers.length === 0 ? (
                    <p className="adm-empty">No verifiers registered yet. Nodes appear here after they register on-chain.</p>
                  ) : (
                    <ul className="adm-verifiers">
                      {overview.verifiers.map((verifier) => {
                        const key = `verifier-${verifier.address}-${!verifier.isActive}`;
                        return (
                          <li key={verifier.address}>
                            <div className="adm-verifier-copy">
                              <div>
                                <code title={verifier.address}>{shortAddress(verifier.address)}</code>
                                <span className={verifier.isActive ? 'adm-status on' : 'adm-status off'}>
                                  {verifier.isActive ? 'Active' : 'Paused'}
                                </span>
                              </div>
                              <p>{verifier.capabilityURI || 'No capability URI'}</p>
                              <small>
                                {verifier.endpointUrl || 'No endpoint'} · {verifier.totalVerificationsExecuted.toString()} verifications
                              </small>
                            </div>
                            <button
                              type="button"
                              className={verifier.isActive ? 'adm-btn adm-btn-ghost adm-btn-sm' : 'adm-btn adm-btn-primary adm-btn-sm'}
                              disabled={!canWrite || busy}
                              onClick={() => void sendAdminTx({
                                key,
                                label: verifier.isActive ? 'Deactivate verifier' : 'Activate verifier',
                                detail: verifier.address,
                                address: overview.verifierAddress!,
                                abi: verifierRegistryAbi,
                                functionName: 'setVerifierStatus',
                                args: [verifier.address, !verifier.isActive],
                              })}
                            >
                              {pendingAction === key ? <Loader2 size={13} className="adm-spin" /> : null}
                              {verifier.isActive ? 'Pause' : 'Activate'}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              ) : (
                <p className="adm-empty">Verifier details will appear after the network details load.</p>
              )}
            </>
          )}

          {section === 'sessions' && (
            <section className="adm-card">
              <div className="adm-card-head">
                <div>
                  <p className="adm-kicker">Escrow work</p>
                  <h2>Sessions on {chain?.name ?? 'this network'}</h2>
                  <p>Live escrow sessions from the public feed. Open a session to inspect it in the app.</p>
                </div>
                <div className="adm-card-actions">
                  <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={exportCsv} disabled={!feed?.sessions.length}>
                    <Download size={13} /> Export CSV
                  </button>
                  <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => setFeedVersion((value) => value + 1)} disabled={feedLoading}>
                    <RefreshCw size={13} className={feedLoading ? 'adm-spin' : ''} /> Refresh
                  </button>
                </div>
              </div>
              <div className="adm-filters" role="group" aria-label="Filter sessions by status">
                {SESSION_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={sessionFilter === item.id ? 'adm-chip active' : 'adm-chip'}
                    aria-pressed={sessionFilter === item.id}
                    onClick={() => setSessionFilter(item.id)}
                  >
                    {item.label}
                    {item.id !== 'all' && feed ? ` ${sessions.filter((session) => session.state === item.id).length}` : ''}
                  </button>
                ))}
              </div>
              {feedError && <div className="adm-alert" role="alert"><AlertTriangle size={15} /><p>{feedError}</p></div>}
              {feedLoading && !feed && (
                <div className="adm-loading-card" role="status">
                  <Loader2 size={18} className="adm-spin" />
                  <span>Reading sessions…</span>
                </div>
              )}
              {feed && sessions.length === 0 ? (
                <p className="adm-empty">No sessions on {chain?.name} yet. They appear here after a requester reserves a budget.</p>
              ) : feed && visibleSessions.length === 0 ? (
                <p className="adm-empty">No {sessionFilter} sessions on {chain?.name}. Choose another status or switch networks.</p>
              ) : feed && visibleSessions.length > 0 ? (
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Session</th>
                        <th>Requester</th>
                        <th>Worker</th>
                        <th>Budget</th>
                        <th>Released</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSessions.map((session) => (
                        <tr key={session.sessionId}>
                          <td>
                            <Link className="adm-inline-link" href={`/app/work/${session.sessionId}`}>
                              <code>{shortId(session.sessionId)}</code> <ExternalLink size={11} />
                            </Link>
                          </td>
                          <td><code title={session.requester}>{shortAddress(session.requester)}</code></td>
                          <td>
                            {session.worker
                              ? <code title={session.worker}>{shortAddress(session.worker)}</code>
                              : <span className="adm-muted">Unclaimed</span>}
                          </td>
                          <td className="adm-num">{session.budget} {session.tokenSymbol}</td>
                          <td className="adm-num">{session.released} {session.tokenSymbol}</td>
                          <td>
                            <span className={`adm-state ${STATUS_TONE[session.state]}`}>{STATUS_LABEL[session.state]}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          )}

          {section === 'audit' && (
            <section className="adm-card">
              <div className="adm-card-head">
                <div>
                  <p className="adm-kicker">This browser</p>
                  <h2>Admin audit log</h2>
                  <p>A local trail of admin transactions sent from this browser. It is a helper, not an on-chain record. Confirmed transactions can be checked on the explorer.</p>
                </div>
                <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={clearAudit} disabled={audit.length === 0}>
                  <Trash2 size={13} /> Clear
                </button>
              </div>
              {audit.length === 0 ? (
                <p className="adm-empty">No admin actions sent from this browser yet. Fee, token, and verifier writes will show up here.</p>
              ) : (
                <ul className="adm-audit">
                  {audit.map((entry) => {
                    const entryChain = getChain(entry.chainId);
                    const txUrl = entry.txHash ? explorerTx(entryChain, entry.txHash) : null;
                    return (
                      <li key={entry.id}>
                        <div className="adm-audit-top">
                          <strong>{entry.action}</strong>
                          <span className={`adm-audit-status ${entry.status}`}>{entry.status}</span>
                        </div>
                        <p>{entry.detail}</p>
                        <small>
                          {new Date(entry.time).toLocaleString()} · {entry.chainName}
                          {entry.txHash && (
                            <>
                              {' '}· {txUrl ? (
                                <a className="adm-inline-link" href={txUrl} target="_blank" rel="noreferrer">
                                  <code>{shortHash(entry.txHash)}</code> <ExternalLink size={10} />
                                </a>
                              ) : <code>{shortHash(entry.txHash)}</code>}
                            </>
                          )}
                        </small>
                        {entry.error && <p className="adm-audit-error">{entry.error}</p>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
