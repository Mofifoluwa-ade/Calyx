'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, KeyRound, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { isAddress, type Address } from 'viem';
import { formatToken, readClaimable, type OnChainSession } from '@/lib/session';
import { getTokenMeta } from '@/lib/contracts';
import {
  shieldMetaAddressUri,
  shieldRelayConfigured,
  shieldSessionWorkerAddress,
  withdrawClaimableWithShield,
} from '@/lib/shield';
import { useCalyx } from './CalyxProvider';
import { shortAddress, shortId, walletErrorMessage } from './utils';

type WorkerSession = {
  session: OnChainSession;
  worker: Address;
};

export function useWorkerSessions() {
  const { shieldKeys, contracts, chainId, data } = useCalyx();
  return useMemo<WorkerSession[]>(() => {
    if (chainId === 97 || !shieldKeys || !contracts?.escrow) return [];
    const out: WorkerSession[] = [];
    for (const session of data?.sessions ?? []) {
      const worker = shieldSessionWorkerAddress(shieldKeys, {
        chainId, escrow: contracts.escrow, sessionId: session.sessionId,
      });
      if (worker && session.worker.toLowerCase() === worker.toLowerCase()) out.push({ session, worker });
    }
    return out;
  }, [chainId, contracts?.escrow, data?.sessions, shieldKeys]);
}

/**
 * Calyx Shield wallet panel: unlock signature-derived keys for this tab,
 * show the stealth meta-address, and withdraw claimable balances earned by
 * derived per-session worker addresses through the OHTTP relay.
 */
export function ShieldPanel({ compact = false }: { compact?: boolean }) {
  const {
    address,
    chainId,
    contracts,
    shieldKeys,
    shieldUnlocking,
    unlockShield,
    lockShield,
    data,
    refreshAll,
    setNotice,
  } = useCalyx();
  const [copied, setCopied] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [recipient, setRecipient] = useState('');
  const [balances, setBalances] = useState<Record<string, bigint | null>>({});
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const relayConfigured = shieldRelayConfigured();
  const metaUri = useMemo(
    () => (shieldKeys ? shieldMetaAddressUri(shieldKeys) : null),
    [shieldKeys],
  );

  useEffect(() => {
    setRecipient('');
  }, [address, chainId, shieldKeys]);

  const workerSessions = useWorkerSessions();

  useEffect(() => {
    let active = true;
    if (compact || !relayConfigured || !shieldKeys || workerSessions.length === 0) {
      setBalances({});
      return () => {
        active = false;
      };
    }
    void (async () => {
      const entries = await Promise.all(
        workerSessions.map(async ({ session, worker }) => {
          try {
            const amount = await readClaimable(session.token, worker, { chainId });
            return [session.sessionId, amount] as const;
          } catch {
            return [session.sessionId, null] as const;
          }
        }),
      );
      if (active) setBalances(Object.fromEntries(entries));
    })();
    return () => {
      active = false;
    };
  }, [chainId, shieldKeys, workerSessions, compact, relayConfigured]);

  const copyMeta = async () => {
    if (!metaUri) return;
    try {
      await navigator.clipboard.writeText(metaUri);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setLocalError('Clipboard access was blocked. Select and copy the meta-address manually.');
    }
  };

  const refreshBalances = async () => {
    setRefreshing(true);
    setLocalError(null);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const withdraw = async (item: WorkerSession) => {
    if (!shieldKeys || !contracts?.escrow || !contracts?.token) return;
    const to = recipient.trim() as Address;
    if (!to || !isAddress(to) || !BigInt(to)) {
      setLocalError('Enter a valid recipient address. Use a fresh address you do not reuse for better exit privacy.');
      return;
    }
    if (!relayConfigured) {
      setLocalError('Shield relay is not configured on this build.');
      return;
    }
    setLocalError(null);
    if (!window.confirm(`Withdraw from ${item.worker} to ${to}? The amount and both addresses will be public.`)) return;
    setWithdrawingId(item.session.sessionId);
    try {
      const result = await withdrawClaimableWithShield({
        keys: shieldKeys,
        chainId,
        escrow: contracts.escrow,
        token: item.session.token,
        sessionId: item.session.sessionId,
        to,
      });
      setNotice(`Shield withdrawal confirmed (${shortId(result.txHash)}).`);
      await refreshAll();
    } catch (error) {
      setLocalError(walletErrorMessage(error));
    } finally {
      setWithdrawingId(null);
    }
  };

  return (
    <section className="cx-card cx-panel">
      <div className="cx-panel-head">
        <div>
          <p className="cx-eyebrow">Calyx Shield</p>
          <h2>{compact ? 'Worker keys' : 'Worker payouts'}</h2>
          <p>
            Shield uses a different worker address for each session. Escrow amounts and withdrawals are public.
            Unlocking checks two signatures and finds your worker addresses in this tab.
          </p>
        </div>
        <span className="cx-tag" style={{ flexShrink: 0 }}>
          {shieldKeys ? (relayConfigured ? 'Relay ready' : 'Relay off') : 'Locked'}
        </span>
      </div>

      {localError && (
        <div className="cx-alert" role="alert" style={{ marginBottom: 12 }}>
          <p>{localError}</p>
        </div>
      )}

      {!address ? (
        <div className="cx-note">
          <span className="cx-note-mark">i</span>
          <span>Connect a wallet, then unlock Shield keys to derive your stealth meta-address and session workers.</span>
        </div>
      ) : !shieldKeys ? (
        <>
          <p style={{ margin: '0 0 12px', color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.6 }}>
            Check both prompts for “Derive my Calyx Shield private keys”. Signatures stay in this tab.
            Only sign on the trusted Calyx app. Never share either signature.
          </p>
          <button
            type="button"
            className="cx-btn cx-btn-primary"
            onClick={() => void unlockShield()}
            disabled={shieldUnlocking}
          >
            <KeyRound size={14} /> {shieldUnlocking ? 'Waiting for the wallet…' : 'Unlock Shield keys'}
          </button>
        </>
      ) : (
        <>
          <div className="cx-stack" style={{ marginBottom: 14 }}>
            <div className="cx-kv">
              <span className="cx-kv-label">Shield meta-address</span>
              <span className="cx-kv-value cx-mono" style={{ wordBreak: 'break-all', fontSize: 10, lineHeight: 1.5 }}>
                {metaUri}
              </span>
            </div>
            <div className="cx-kv">
              <span className="cx-kv-label">Relay transport</span>
              <span className="cx-kv-value">
                {relayConfigured
                  ? 'OHTTP relay + gateway configured. Worker actions are signed locally and submitted by the relayer.'
                  : 'Relay unavailable. You can see past releases, but cannot check remaining worker credit or withdraw here.'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={() => void copyMeta()}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy meta-address'}
            </button>
            <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={lockShield}>
              <Lock size={13} /> Lock Shield keys
            </button>
            {!compact && (
              <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={() => void refreshBalances()} disabled={refreshing}>
                <RefreshCw size={13} className={refreshing ? 'cx-spin' : ''} /> Refresh
              </button>
            )}
          </div>

          {!compact && (
            <div style={{ marginTop: 18 }}>
              <div className="cx-divider" style={{ marginBottom: 14 }} />
              <p className="cx-eyebrow">Shield worker sessions</p>
              {workerSessions.length === 0 ? (
                <p style={{ margin: '6px 0 0', color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.55 }}>
                  {!data || data.error ? 'Worker history unavailable. Refresh to retry.' :
                    'No matching workers in the loaded history. After a Shield claim, check here for payouts.'}
                </p>
              ) : (
                <>
                  <label style={{ display: 'block', marginBottom: 10, color: 'var(--cx-muted)', fontSize: 10, fontWeight: 700 }}>
                    Public withdrawal address · using your connected wallet links it to this worker
                    <input
                      type="text"
                      value={recipient}
                      onChange={(event) => setRecipient(event.target.value)}
                      placeholder="Enter a fresh 0x address"
                      spellCheck={false}
                      className="cx-mono"
                      style={{
                        display: 'block',
                        width: '100%',
                        marginTop: 5,
                        padding: '8px 10px',
                        borderRadius: 10,
                        border: '1px solid var(--cx-line)',
                        background: 'var(--cx-bg)',
                        color: 'var(--cx-ink)',
                        fontSize: 11,
                      }}
                    />
                  </label>
                  <div className="cx-activity">
                    {workerSessions.map(({ session, worker }) => {
                      const amount = balances[session.sessionId];
                      const meta = getTokenMeta(chainId, session.token);
                      const decimals = meta?.decimals ?? data?.decimals ?? contracts?.decimals ?? 6;
                      const symbol = meta?.symbol ?? data?.tokenSymbol ?? contracts?.tokenSymbol ?? '';
                      return (
                        <div key={session.sessionId} className="cx-activity-row" style={{ cursor: 'default' }}>
                          <span className="cx-activity-icon" aria-hidden="true">
                            <ShieldCheck size={15} />
                          </span>
                          <span className="cx-activity-main">
                            <span className="cx-activity-label">
                              <Link href={`/app/work/${session.sessionId}?chain=${chainId}`} style={{ textDecoration: 'underline' }}>
                                {shortId(session.sessionId)}
                              </Link>
                            </span>
                            <span className="cx-activity-sub">
                              <span>Worker {shortAddress(worker)}</span>
                              <span>·</span>
                              <span>{amount == null ? (!relayConfigured || amount === null ? 'Balance unavailable' : 'Reading…') : amount > 0n ? `${formatToken(amount, decimals, symbol)} claimable` : 'Nothing claimable yet'}</span>
                            </span>
                          </span>
                          <button
                            type="button"
                            className="cx-btn cx-btn-primary cx-btn-sm"
                            disabled={!amount || withdrawingId !== null || !relayConfigured}
                            onClick={() => void withdraw({ session, worker })}
                            title={
                              !relayConfigured
                                ? 'Shield relay is not configured on this build.'
                                : amount === 0n
                                  ? 'The requester settles the session before this credit exists.'
                                  : 'Withdraw this Shield worker credit through the relayer.'
                            }
                          >
                            {withdrawingId === session.sessionId ? 'Withdrawing…' : 'Withdraw'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <p style={{ margin: '10px 0 0', color: 'var(--cx-faint)', fontSize: 10, lineHeight: 1.5 }}>
                    Withdrawals are public token transfers to the recipient you choose. Prefer a fresh address
                    you do not reuse with the rest of your activity.
                  </p>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
