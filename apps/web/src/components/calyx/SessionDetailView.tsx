'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Clock3,
  ExternalLink,
  FileText,
  Info,
  Lock,
  RefreshCw,
  Send,
  ShieldCheck,
  Unlock,
  Wallet,
} from 'lucide-react';
import type { Address, Hex } from 'viem';
import { getChain } from '@/lib/chains';
import { getContracts } from '@/lib/contracts';
import { ChainLogo } from '@/components/ChainLogo';
import type { MarketSessionJson } from '@/lib/market';
import {
  cancelSessionOnChain,
  claimSessionOnChain,
  formatToken,
  readClaimable,
  refundSessionOnChain,
  releaseClaimOnChain,
  releaseSessionOnChain,
  resetStaleClaimOnChain,
} from '@/lib/session';
import {
  claimSessionWithShield,
  releaseClaimWithShield,
  shieldRelayConfigured,
  shieldSessionWorkerAddress,
  withdrawClaimableWithShield,
} from '@/lib/shield';
import { useCalyx } from './CalyxProvider';
import { StatusPill } from './CalyxBits';
import {
  STATUS_LABEL,
  STATUS_TONE,
  actionHint,
  expiryLabel,
  isRequester,
  isWorker,
  relativeExpiry,
  roleFor,
  secondaryActions,
  sessionAction,
  shortAddress,
  shortId,
  walletErrorMessage,
} from './utils';

function stepState(index: number, session: MarketSessionJson, expired: boolean) {
  if (index === 0) return 'done';
  if (index === 1) {
    if (session.state === 'open') return expired ? 'done' : 'current';
    return 'done';
  }
  if (session.state === 'settled' || session.state === 'refunded') return 'done';
  if (session.state === 'expired') return 'current';
  return 'pending';
}

export function SessionDetailView() {
  const params = useParams();
  const search = useSearchParams();
  const {
    chainId: appChainId,
    feed,
    notes,
    address,
    connect,
    connecting,
    refreshAll,
    setActionError,
    setNotice,
    needsNetworkSwitch,
    switchNetwork,
    switching,
    walletChainId,
    shieldKeys,
    shieldUnlocking,
    unlockShield,
  } = useCalyx();

  const id = typeof params.id === 'string' ? params.id : '';
  const queryChainId = Number(search.get('chain'));
  const chainId = getChain(queryChainId) ? queryChainId : appChainId;
  const chain = getChain(chainId);

  const [session, setSession] = useState<MarketSessionJson | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shieldClaimable, setShieldClaimable] = useState<bigint | null>(null);
  const escrow = getContracts(chainId)?.escrow ?? null;
  const relayConfigured = shieldRelayConfigured();

  const load = useCallback(async () => {
    if (!/^0x[0-9a-fA-F]{64}$/.test(id)) {
      setMissing(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setReadError(null);
    try {
      const response = await fetch(`/api/sessions?chainId=${chainId}&sessionId=${id}`);
      const body = (await response.json()) as { session?: MarketSessionJson | null; error?: string };
      setSession(body.session ?? null);
      setMissing(!body.session);
      if (body.error) setReadError(body.error);
    } catch {
      setReadError('Could not read this session from the testnet.');
    } finally {
      setLoading(false);
    }
  }, [id, chainId]);

  useEffect(() => {
    void load();
  }, [load]);

  const feedSession = feed?.sessions.find((item) => item.sessionId.toLowerCase() === id.toLowerCase());
  const active = session ?? feedSession ?? null;
  const note = notes[id.toLowerCase()];
  const expired = active ? active.state === 'expired' || new Date(active.expiry).getTime() <= Date.now() : false;

  const explorer = active ? getChain(chainId)?.blockExplorers?.default.url : undefined;
  const shieldWorkerAddress = useMemo(
    () =>
      shieldSessionWorkerAddress(shieldKeys, {
        chainId,
        escrow,
        sessionId: active?.sessionId,
      }),
    [active?.sessionId, chainId, escrow, shieldKeys],
  );
  const isShieldWorker = Boolean(
    active?.worker &&
      shieldWorkerAddress &&
      active.worker.toLowerCase() === shieldWorkerAddress.toLowerCase(),
  );
  const isDirectWorker = active ? isWorker(active, address) : false;

  useEffect(() => {
    let live = true;
    if (!active || !isShieldWorker || !shieldWorkerAddress) {
      setShieldClaimable(null);
      return () => {
        live = false;
      };
    }
    void readClaimable(active.token as Address, shieldWorkerAddress, { chainId })
      .then((amount) => {
        if (live) setShieldClaimable(amount);
      })
      .catch(() => {
        if (live) setShieldClaimable(null);
      });
    return () => {
      live = false;
    };
  }, [active, chainId, isShieldWorker, active?.releasedRaw, shieldWorkerAddress]);

  const steps = useMemo(() => {
    if (!active) return [];
    return [
      {
        title: 'Budget locked',
        detail: 'The requester opened the session and reserved the budget.',
        time: null,
      },
      {
        title: active.worker ? 'Worker claimed' : expired ? 'Expired without a release' : 'Waiting for a worker',
        detail: active.worker
          ? `${shortAddress(active.worker)} is assigned. The budget stays locked.`
          : expired
            ? 'The window closed before settlement. The requester can refund.'
            : 'An unassigned session can be claimed by any wallet.',
        time: null,
      },
      {
        title: active.state === 'settled'
          ? 'Budget released'
          : active.state === 'refunded'
            ? 'Budget refunded'
            : active.state === 'expired'
              ? 'Refund available'
              : 'Waiting for settlement',
        detail: active.state === 'settled'
          ? `${active.released} ${active.tokenSymbol} was settled to the worker.`
          : active.state === 'refunded'
            ? 'The locked budget returned to the requester.'
            : active.state === 'expired'
              ? 'The requester can call refundExpiredSession to recover the budget.'
              : 'The requester signs a voucher to release the budget.',
        time: null,
      },
    ];
  }, [active, expired]);

  const act = async (
    kind:
      | 'claim'
      | 'release'
      | 'refund'
      | 'cancel'
      | 'reset'
      | 'releaseClaim'
      | 'shieldClaim'
      | 'shieldReleaseClaim'
      | 'shieldWithdraw',
  ) => {
    if (!active) return;
    setPending(true);
    setActionError(null);
    setNotice(null);
    try {
      if (kind === 'claim') await claimSessionOnChain(active.sessionId as Hex, { chainId });
      if (kind === 'release') await releaseSessionOnChain(active.sessionId as Hex, { chainId });
      if (kind === 'refund') await refundSessionOnChain(active.sessionId as Hex, { chainId });
      if (kind === 'cancel') await cancelSessionOnChain(active.sessionId as Hex, { chainId });
      if (kind === 'reset') await resetStaleClaimOnChain(active.sessionId as Hex, { chainId });
      if (kind === 'releaseClaim') await releaseClaimOnChain(active.sessionId as Hex, { chainId });
      if (kind === 'shieldClaim') {
        const keys = shieldKeys ?? (await unlockShield());
        if (!keys) return;
        if (!escrow) throw new Error('CalyxEscrow is not configured on this testnet.');
        await claimSessionWithShield({
          keys,
          chainId,
          escrow,
          sessionId: active.sessionId as Hex,
        });
      }
      if (kind === 'shieldReleaseClaim') {
        if (!shieldKeys) throw new Error('Unlock Shield keys first.');
        if (!escrow) throw new Error('CalyxEscrow is not configured on this testnet.');
        await releaseClaimWithShield({
          keys: shieldKeys,
          chainId,
          escrow,
          sessionId: active.sessionId as Hex,
        });
      }
      if (kind === 'shieldWithdraw') {
        if (!shieldKeys) throw new Error('Unlock Shield keys first.');
        if (!escrow) throw new Error('CalyxEscrow is not configured on this testnet.');
        if (!address) throw new Error('Connect a wallet to choose a withdrawal recipient.');
        await withdrawClaimableWithShield({
          keys: shieldKeys,
          chainId,
          escrow,
          token: active.token as Address,
          sessionId: active.sessionId as Hex,
          to: address as Address,
        });
      }
      setNotice(
        kind === 'shieldClaim'
          ? 'Session claimed by your Shield worker. The budget stays locked until the requester settles.'
          : kind === 'shieldWithdraw'
            ? 'Shield claimable withdrawn to your connected wallet. Use a fresh address next time for better exit privacy.'
            : kind === 'shieldReleaseClaim'
              ? 'Shield claim released. The session is open to another worker.'
              : kind === 'claim'
                ? 'Session claimed. You are now the worker on this session.'
                : kind === 'release'
                  ? 'Budget released to the worker.'
                  : kind === 'cancel'
                    ? 'Session cancelled. The budget returned to the requester.'
                    : kind === 'reset'
                      ? 'Stale claim reset. The session can be claimed again.'
                      : kind === 'releaseClaim'
                        ? 'Claim released. The session is open to another worker.'
                        : 'Budget refunded to the requester.',
      );
      await Promise.all([load(), refreshAll()]);
    } catch (error) {
      setActionError(walletErrorMessage(error));
    } finally {
      setPending(false);
    }
  };

  if (missing && !loading) {
    return (
      <main className="cx-page">
        <div className="cx-empty">
          <span className="cx-empty-mark"><FileText size={19} /></span>
          <h3>No session here</h3>
          <p>This id is not an escrow session on {chain?.name ?? 'the selected testnet'}.</p>
          <Link href="/app/work" className="cx-btn cx-btn-primary">Back to work</Link>
        </div>
      </main>
    );
  }

  if (!active) {
    return (
      <main className="cx-page">
        <div className="cx-skeleton" aria-label="Loading session"><i /><i /><i /></div>
        {readError && <div className="cx-alert" style={{ marginTop: 14 }}><p>{readError}</p></div>}
      </main>
    );
  }

  const role = roleFor(active, address);
  const action = sessionAction(active, address);
  const remedies = secondaryActions(active, address);
  if (
    isShieldWorker &&
    address &&
    BigInt(active.releasedRaw) === 0n &&
    (active.state === 'claimed' || active.state === 'open') &&
    !remedies.some((remedy) => remedy.kind === 'releaseClaim')
  ) {
    remedies.push({
      kind: 'releaseClaim',
      label: 'Release Shield claim',
      note: 'Gives up the claim from your Shield worker before any settlement. The session opens to another worker.',
    });
  }
  const roleLabel = isRequester(active, address)
    ? 'You opened this'
    : isDirectWorker
      ? 'You are the worker'
      : isShieldWorker
        ? 'You are the Shield worker'
        : 'Observer';
  const isClaimAction = action?.kind === 'claim';
  const isShieldWorkerWaiting = isShieldWorker && active.state === 'claimed' && !(shieldClaimable && shieldClaimable > 0n);
  const isShieldClaimableLoading = isShieldWorker && active.state === 'settled' && shieldClaimable === null;
  const actionNote = isShieldWorker
    ? active.state === 'settled'
      ? isShieldClaimableLoading
        ? 'Reading the Shield worker credit from the escrow.'
        : shieldClaimable && shieldClaimable > 0n
          ? 'The requester settled this session. Withdraw the worker credit from your Shield wallet to a fresh address.'
          : 'The requester settled this session, but this Shield worker has no credit left to withdraw.'
      : 'Your derived Shield worker holds this claim. The requester settles the budget; then withdraw it from your Shield wallet.'
    : action?.note ?? actionHint(active, address);

  return (
    <main className="cx-page">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
        <Link href="/app/work" className="cx-btn cx-btn-quiet cx-btn-sm" style={{ paddingLeft: 0 }}>
          <ArrowLeft size={14} /> Work board
        </Link>
        <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={13} className={loading ? 'cx-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="cx-detail-grid">
        <div className="cx-detail-main">
          <section className="cx-sheet">
            <div className="cx-sheet-head">
              <div className="cx-sheet-kicker">
                <StatusPill status={active.state} />
                <span className="cx-tag">{active.tokenSymbol}</span>
                {address && <span className="cx-role-badge" style={{ marginBottom: 0 }}>{roleLabel}</span>}
              </div>
              <h1 className="cx-sheet-title">
                {note?.title || `Session ${shortId(active.sessionId)}`}
              </h1>
              <p className="cx-sheet-brief">
                {note?.description
                  || 'The written brief is not stored on-chain. This page shows the escrow session and its task hash.'}
              </p>
              <div className="cx-sheet-amountline">
                <div className="cx-sheet-amount">
                  {active.budget}
                  <small>{active.tokenSymbol} locked</small>
                </div>
                <div className="cx-sheet-expiry">
                  {active.state === 'settled' || active.state === 'refunded' ? 'Closed' : relativeExpiry(active)}
                  <strong>{expiryLabel(active)}</strong>
                </div>
              </div>
            </div>

            <div className="cx-sheet-body">
              <div className="cx-kv">
                <span className="cx-kv-label">Requester</span>
                <span className="cx-kv-value cx-mono" title={active.requester}>{shortAddress(active.requester)}</span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Worker</span>
                <span className="cx-kv-value cx-mono" title={active.worker ?? undefined}>
                  {active.worker ? `${shortAddress(active.worker)}${isShieldWorker ? ' · Shield worker' : ''}` : 'Unassigned'}
                </span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Session id</span>
                <span className="cx-kv-value cx-mono" title={active.sessionId}>{shortId(active.sessionId)}</span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Task hash</span>
                <span className="cx-kv-value cx-mono" title={active.taskHash}>{shortId(active.taskHash)}</span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Released</span>
                <span className="cx-kv-value cx-mono">
                  {active.released} {active.tokenSymbol}
                </span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Token contract</span>
                <span className="cx-kv-value cx-mono" title={active.token}>{shortAddress(active.token)}</span>
              </div>
            </div>
          </section>

          <section className="cx-card cx-lifecycle">
            <h2>Lifecycle</h2>
            <div className="cx-steps">
              {steps.map((step, index) => {
                const state = stepState(index, active, expired);
                return (
                  <div key={step.title} className={`cx-step ${state}`}>
                    <span className="cx-step-dot" aria-hidden="true">
                      {state === 'done' ? <Check size={11} /> : String(index + 1).padStart(2, '0')}
                    </span>
                    <div className="cx-step-copy">
                      <strong>{step.title}</strong>
                      <span>{step.detail}</span>
                      {step.time && <time>{step.time}</time>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {note && (
            <section className="cx-note">
              <span className="cx-note-mark">i</span>
              <span>
                <strong>Your local brief.</strong> The title and description above are stored in this browser only. The chain holds the task hash, so another device will show the session id until the brief is shared.
              </span>
            </section>
          )}
        </div>

        <aside className="cx-detail-side">
          <section className="cx-card cx-action-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <span className={`cx-pill ${STATUS_TONE[active.state]}`}>{STATUS_LABEL[active.state]}</span>
              <span className="cx-tag">{shortId(active.sessionId)}</span>
            </div>

            <div className="cx-action-amount">
              <span>{active.state === 'settled' ? 'Released' : 'Locked budget'}</span>
              <strong>{active.state === 'settled' ? active.released : active.budget} {active.tokenSymbol}</strong>
            </div>

            {!address ? (
              <button type="button" className="cx-btn cx-btn-primary cx-btn-block" onClick={() => void connect()} disabled={connecting}>
                <Wallet size={14} /> {connecting ? 'Connecting…' : 'Connect wallet'}
              </button>
            ) : (
              <>
                {isClaimAction ? (
                  relayConfigured ? (
                    <>
                      <button
                        type="button"
                        className="cx-btn cx-btn-primary cx-btn-block"
                        onClick={() => void act('shieldClaim')}
                        disabled={pending || shieldUnlocking}
                      >
                        <ShieldCheck size={14} />{' '}
                        {pending
                          ? 'Submitting through Shield…'
                          : shieldUnlocking
                            ? 'Waiting for the wallet…'
                            : shieldKeys
                              ? 'Claim with Shield'
                              : 'Unlock Shield and claim'}
                      </button>
                      <button
                        type="button"
                        className="cx-btn cx-btn-ghost cx-btn-block"
                        style={{ marginTop: 8 }}
                        onClick={() => void act('claim')}
                        disabled={pending}
                        title="Claim directly with the connected wallet instead of a derived Shield worker address."
                      >
                        <Unlock size={14} /> Claim from wallet directly
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="cx-btn cx-btn-primary cx-btn-block"
                      onClick={() => void act('claim')}
                      disabled={pending}
                    >
                      <Unlock size={14} /> {pending ? 'Waiting for the wallet…' : action?.label}
                    </button>
                  )
                ) : action ? (
                  <button
                    type="button"
                    className="cx-btn cx-btn-primary cx-btn-block"
                    onClick={() => void act(action.kind)}
                    disabled={pending}
                  >
                    {action.kind === 'release' && <Send size={14} />}
                    {action.kind === 'refund' && <Lock size={14} />}
                    {pending ? 'Waiting for the wallet…' : action.label}
                  </button>
                ) : isShieldWorker && active.state === 'settled' && shieldClaimable && shieldClaimable > 0n ? (
                  <button
                    type="button"
                    className="cx-btn cx-btn-primary cx-btn-block"
                    onClick={() => void act('shieldWithdraw')}
                    disabled={pending || !relayConfigured}
                    title={relayConfigured ? 'Withdraw to the connected wallet through the Shield relayer.' : 'Shield relay is not configured on this build.'}
                  >
                    <Send size={14} />{' '}
                    {pending
                      ? 'Submitting through Shield…'
                      : relayConfigured
                        ? `Withdraw ${formatToken(shieldClaimable, active.decimals, active.tokenSymbol)} with Shield`
                        : 'Shield relay not configured'}
                  </button>
                ) : (
                  <button type="button" className="cx-btn cx-btn-ghost cx-btn-block" disabled>
                    <ShieldCheck size={14} />{' '}
                    {isShieldClaimableLoading
                      ? 'Reading Shield claimable…'
                      : isShieldWorkerWaiting
                        ? 'Shield worker · waiting on the requester'
                        : isShieldWorker && active.state === 'settled'
                          ? 'Shield worker · nothing to withdraw'
                          : role === 'worker' && active.state === 'claimed'
                            ? 'Waiting on the requester'
                            : 'No action for this wallet'}
                  </button>
                )}

                {remedies.map((remedy) => {
                  const shieldRemedy = remedy.kind === 'releaseClaim' && isShieldWorker && relayConfigured;
                  const remedyKind = remedy.kind === 'releaseClaim' && isShieldWorker ? 'shieldReleaseClaim' : remedy.kind;
                  return (
                    <button
                      key={remedy.kind}
                      type="button"
                      className="cx-btn cx-btn-ghost cx-btn-block"
                      style={{ marginTop: 8 }}
                      onClick={() => void act(remedyKind)}
                      disabled={pending || (remedy.kind === 'releaseClaim' && isShieldWorker && !relayConfigured)}
                      title={
                        remedy.kind === 'releaseClaim' && isShieldWorker && !relayConfigured
                          ? 'Shield relay is not configured on this build, so this derived worker cannot submit the release.'
                          : remedy.note
                      }
                    >
                      {pending ? 'Waiting…' : shieldRemedy ? 'Release Shield claim' : remedy.label}
                    </button>
                  );
                })}

                {needsNetworkSwitch && (
                  <button
                    type="button"
                    className="cx-btn cx-btn-ghost cx-btn-block"
                    style={{ marginTop: 8 }}
                    onClick={() => void switchNetwork(chainId)}
                    disabled={switching}
                  >
                    {switching ? 'Switching…' : `Add or switch to ${chain?.name ?? 'testnet'}`}
                  </button>
                )}
              </>
            )}

            <p className="cx-action-note" style={{ marginTop: 12, marginBottom: 0 }}>
              {actionNote}
            </p>
          </section>

          <section className="cx-card cx-panel" style={{ padding: 20 }}>
            <p className="cx-eyebrow">Settlement</p>
            <h2 style={{ margin: '0 0 6px', fontSize: 14, letterSpacing: '-0.03em' }}>
              Requester-authorized
            </h2>
            <p style={{ margin: '0 0 12px', color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.55 }}>
              Settling signs a final EIP-712 voucher for the locked budget with the memo <span className="cx-mono">CALYX_RELEASE</span>. The escrow does not check a verifier attestation.
            </p>
            <div className="cx-stack">
              <div className="cx-kv">
                <span className="cx-kv-label">Network</span>
                <span className="cx-kv-value cx-chain-inline"><ChainLogo chainId={chainId} size={14} /> {chain?.name ?? `Chain ${chainId}`} · {chainId}</span>
              </div>
              <div className="cx-kv">
                <span className="cx-kv-label">Wallet</span>
                <span className="cx-kv-value cx-mono">
                  {address ? shortAddress(address) : 'Not connected'}
                  {walletChainId && walletChainId !== chainId ? ' · different network' : ''}
                </span>
              </div>
            </div>
            {explorer && (
              <a
                className="cx-btn cx-btn-ghost cx-btn-block"
                style={{ marginTop: 12 }}
                href={explorer}
                target="_blank"
                rel="noreferrer"
              >
                Open explorer <ExternalLink size={13} />
              </a>
            )}
          </section>

          <section className="cx-note">
            <span className="cx-note-mark"><Info size={11} /></span>
            <span>
              Claiming only assigns a worker. It does not move funds. The budget is released only when the requester settles, and can be refunded after expiry.
            </span>
          </section>

          <div className="cx-card cx-panel" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--cx-muted)', fontSize: 10, fontWeight: 700 }}>
              <Clock3 size={13} /> Session reads are live from {chain?.name ?? 'the testnet'}.
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
