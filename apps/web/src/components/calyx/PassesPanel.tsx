'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Gift, KeyRound, Lock, Milestone, RefreshCw, Send } from 'lucide-react';
import type { Address, Hex } from 'viem';
import { formatToken } from '@/lib/session';
import {
  PASS_KINDS,
  PASS_STATE,
  ragequitPassOnChain,
  readPassBoard,
  type PassBoard,
  type PassView,
} from '@/lib/passes';
import { openPassVault, type PassVault, type StoredPassNote } from '@/lib/passVault';
import { PassBackup } from './PassBackup';
import { useCalyx } from './CalyxProvider';
import { shortAddress, walletErrorMessage } from './utils';

const PREVIEW = [
  {
    key: 'gift',
    name: 'Gift Pass',
    label: 'GIFT · no work required',
    description: 'A value-backed pool deposit labelled as a gift with no work attached. This deployed pool has no registered Spend verifier. The creator can request a refund after the delay while the label is unapproved.',
    icon: Gift,
  },
  {
    key: 'payment',
    name: 'Work Payment Pass',
    label: 'WORK PAYMENT · escrow link pending',
    description: 'A work-payment label on a value-backed pool deposit. It is not linked to CalyxEscrow yet; creating one does not reserve a session budget.',
    icon: Send,
  },
  {
    key: 'payout',
    name: 'Milestone Payout Pass',
    label: 'WORK PAYOUT · escrow link pending',
    description: 'A payout label on a value-backed pool deposit. It is not linked to a milestone or escrow session yet.',
    icon: Milestone,
  },
  {
    key: 'budget',
    name: 'Escrow Budget Pass',
    label: 'BUDGET · escrow link pending',
    description: 'A budget label on a value-backed pool deposit. It is not reserved in CalyxEscrow yet, and acceptance is paused until a Spend verifier and Pass redemption path exist.',
    icon: Lock,
  },
] as const;

const ZERO_HASH = `0x${'00'.repeat(32)}` as Hex;

function expiryLabel(expiry: bigint): string {
  if (expiry === 0n) return 'No expiry';
  return new Date(Number(expiry) * 1000).toLocaleString();
}

function passName(kind: number) {
  return PASS_KINDS[kind]?.name ?? `Pass #${kind}`;
}

function passLabel(kind: number) {
  return PASS_KINDS[kind]?.label ?? 'PASS';
}

/**
 * Calyx Passes panel. Reads the deployed CalyxShieldedPool and CalyxPasses on
 * the selected testnet. Only the creator refund path is enabled. V2 has no
 * redemption function and no Spend verifier is registered, so an
 * accepted Pass would be locked permanently; acceptance is disabled and the
 * UI says why.
 */
export function PassesPanel() {
  const {
    address,
    chainId,
    contracts,
    shieldKeys,
    shieldUnlocking,
    unlockShield,
    refreshAll,
    setNotice,
  } = useCalyx();
  const [board, setBoard] = useState<PassBoard | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [vault, setVault] = useState<PassVault | null>(null);
  const [records, setRecords] = useState<StoredPassNote[]>([]);
  const [vaultError, setVaultError] = useState(false);
  const [revision, refreshVault] = useState(0);
  const configured = Boolean(contracts?.shieldPool && contracts?.passes);

  const load = useCallback(async () => {
    if (!configured) {
      setBoard(null);
      return;
    }
    setLoading(true);
    try {
      setBoard(await readPassBoard(chainId));
    } catch (error) {
      setLocalError(walletErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [chainId, configured]);

  useEffect(() => {
    setBoard(null);
    setLocalError(null);
    void load();
  }, [load]);

  useEffect(() => {
    let closed = false;
    setVaultError(false);
    if (!shieldKeys || !address || !contracts?.token || !contracts.shieldPool || !contracts.passes) {
      setVault(null);
      setRecords([]);
      return;
    }
    const scope = { chainId, creator: address as Address, token: contracts.token, pool: contracts.shieldPool, passes: contracts.passes };
    const key = shieldKeys.spendingKey;
    async function open() {
      const unlocked = await openPassVault(scope, key, window.localStorage);
      if (closed) return;
      setVault(unlocked);
      await unlocked.migrate();
      const notes = await unlocked.list();
      if (!closed) setRecords(notes);
    }
    void open().catch(() => {
      if (!closed) { setRecords([]); setVaultError(true); }
    });
    const changed = (event: StorageEvent) => {
      if (event.key === null || event.key === 'calyx.passNotes' || event.key.startsWith('calyx.passVault.')) {
        refreshVault(x => x + 1);
      }
    };
    window.addEventListener('storage', changed);
    return () => { closed = true; window.removeEventListener('storage', changed); };
  }, [address, chainId, contracts?.token, contracts?.shieldPool, contracts?.passes, shieldKeys, revision]);

  const ragequit = async (item: PassView) => {
    setLocalError(null);
    setBusy(`ragequit:${item.passId}`);
    try {
      await ragequitPassOnChain({ chainId, passId: item.passId });
      setNotice(`Ragequit Pass #${item.passId.toString()} and returned the deposit to the creator.`);
      await Promise.all([load(), refreshAll()]);
    } catch (error) {
      setLocalError(walletErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  if (!configured) {
    return (
      <section className="cx-card cx-panel" style={{ marginTop: 18 }}>
        <div className="cx-panel-head">
          <div>
            <p className="cx-eyebrow">Calyx Passes</p>
            <h2>Gift and work passes for the shielded pool</h2>
            <p>
              Calyx Passes are not deployed on this network yet. Sessions above still run on the public
              CalyxEscrow and reveal their amounts and addresses.
            </p>
          </div>
          <Link href="/whitepaper" className="cx-btn cx-btn-ghost cx-btn-sm" style={{ flexShrink: 0 }}>
            Read design
          </Link>
        </div>
        <div className="cx-grid-2" style={{ gap: 12 }}>
          {PREVIEW.map((pass) => {
            const Icon = pass.icon;
            return (
              <div
                key={pass.key}
                className="cx-card"
                style={{ padding: 14, background: 'var(--cx-bg)', border: '1px solid var(--cx-line)' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span className="cx-setting-icon" style={{ width: 28, height: 28, margin: 0 }}>
                    <Icon size={16} />
                  </span>
                  <div>
                    <strong style={{ display: 'block', fontSize: 15 }}>{pass.name}</strong>
                    <span className="cx-eyebrow" style={{ display: 'block', margin: 0, fontSize: 13 }}>{pass.label}</span>
                  </div>
                </div>
                <p style={{ margin: 0, color: 'var(--cx-muted)', fontSize: 14, lineHeight: 1.55 }}>
                  {pass.description}
                </p>
              </div>
            );
          })}
        </div>
        <p style={{ margin: '12px 0 0', color: 'var(--cx-faint)', fontSize: 14, lineHeight: 1.5 }}>
          Planned actions use Send Pass, Open Pass, Accept Pass and Redeem Gift Pass. A link is only transport;
          the interface always shows the Pass type and action.
        </p>
      </section>
    );
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  const recent = board?.items ?? [];
  const saved = new Map((shieldKeys && vault ? records : []).map(note => [note.commitment, note]));
  const openAmount = recent.reduce((total, item) => {
    const note = saved.get(item.commitment);
    if (!note || item.state !== 0 || item.creator.toLowerCase() !== address?.toLowerCase() ||
        item.token.toLowerCase() !== contracts?.token?.toLowerCase() || item.amount.toString() !== note.amount ||
        (note.passId !== null && item.passId.toString() !== note.passId)) return total;
    return total + item.amount;
  }, 0n);

  return (
    <section className="cx-card cx-panel" style={{ marginTop: 18 }}>
      <div className="cx-panel-head">
        <div>
          <p className="cx-eyebrow">Calyx Passes · testnet</p>
          <h2>Gift and work passes on the shielded pool</h2>
          <p>
            Review public Gift and Work Payment deposits. Back up your encrypted notes or recover an eligible open deposit.
          </p>
        </div>
        <button
          type="button"
          className="cx-btn cx-btn-ghost cx-btn-sm"
          onClick={() => void load()}
          disabled={loading}
          style={{ flexShrink: 0 }}
        >
          <RefreshCw size={13} className={loading ? 'cx-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="cx-stack" style={{ marginBottom: 12 }}>
        <div className="cx-kv-grid">
          <div className="cx-kv">
            <span className="cx-kv-label">Shielded pool</span>
            <span className="cx-kv-value cx-mono">{board?.pool ? shortAddress(board.pool) : '—'}</span>
          </div>
          <div className="cx-kv">
            <span className="cx-kv-label">CalyxPasses</span>
            <span className="cx-kv-value cx-mono">{board?.passes ? shortAddress(board.passes) : '—'}</span>
          </div>
          <div className="cx-kv">
            <span className="cx-kv-label">Deposits / leaves</span>
            <span className="cx-kv-value">
              {board && !board.error
                ? `${board.passCount} ${board.passCount === 1 ? 'Pass' : 'Passes'} · ${board.nextLeafIndex} note ${board.nextLeafIndex === 1 ? 'leaf' : 'leaves'}`
                : '—'}
            </span>
          </div>
          <div className="cx-kv">
            <span className="cx-kv-label">Spend verifier</span>
            <span className="cx-kv-value">
              {!board || board.error ? '—' : board.spendVerifierReady
                ? `Registered (${board.spendVerifier ? shortAddress(board.spendVerifier) : 'active'})`
                : 'Not registered yet'}
            </span>
          </div>
        </div>

        <div className="cx-stack" style={{ marginBottom: 12 }}>
          <div className="cx-kv">
            <span className="cx-kv-label">Spendable shielded balance</span>
            <span className="cx-kv-value">Unavailable on v2</span>
          </div>
          <div className="cx-kv">
            <span className="cx-kv-label">Your open deposits · latest 20 Passes</span>
            <span className="cx-kv-value">{shieldKeys && vault && !vaultError && board && !board.error && !loading
              ? formatToken(openAmount, board.decimals, board.tokenSymbol) : '—'}</span>
          </div>
        </div>
        <p style={{ fontSize: 15, color: 'var(--cx-muted)' }}>
          Only open deposits matching your unlocked notes appear here. Deposits are public.
          Unlock Shield on each network to encrypt older notes for this wallet.
        </p>
        {address && !shieldKeys && (
          <button type="button" className="cx-btn cx-btn-primary" style={{ justifySelf: 'start' }}
            onClick={() => void unlockShield()} disabled={shieldUnlocking}>
            <KeyRound size={16} /> {shieldUnlocking ? 'Waiting for the wallet…' : 'Unlock Shield to manage Pass notes'}
          </button>
        )}
        {vaultError && <p role="alert">Could not open or migrate every note. Keep your browser data. Check the wallet and storage settings, or restore a matching encrypted backup.</p>}
        {shieldKeys && vault && <PassBackup vault={vault} count={records.length} refresh={() => refreshVault(x => x + 1)} />}
      </div>
      <div className="cx-alert" role="note" style={{ marginBottom: 12 }}>
        <p>
          <AlertTriangle size={16} /> Funding and acceptance are disabled. The deployed v2 contract
          cannot redeem accepted Passes, and the newer proof format cannot spend v2 notes.
          A creator can ragequit an open Pass after the delay while
          the deposit label remains unapproved. Restoring a backup does not unlock funds.
        </p>
      </div>

      {localError && (
        <div className="cx-alert" role="alert" style={{ marginBottom: 12 }}>
          <p>{localError}</p>
        </div>
      )}
      {board?.error && (
        <div className="cx-alert" role="alert" style={{ marginBottom: 12 }}>
          <p>Couldn’t read Pass history. Check your network and refresh.</p>
        </div>
      )}

      <div className="cx-divider" style={{ margin: '16px 0 14px' }} />
      <p className="cx-eyebrow">Recent Passes on this testnet</p>
      {loading && !board ? (
        <p style={{ margin: '8px 0 0', color: 'var(--cx-muted)', fontSize: 14 }}>Reading Passes…</p>
      ) : recent.length === 0 ? (
        <p style={{ margin: '8px 0 0', color: 'var(--cx-muted)', fontSize: 14, lineHeight: 1.55 }}>
          {board?.error ? 'Pass history unavailable.' : 'No Passes have been created on this testnet pool yet.'}
        </p>
      ) : (
        <div className="cx-activity" style={{ marginTop: 8 }}>
          {recent.map((item) => {
            const isCreator = Boolean(address && address.toLowerCase() === item.creator.toLowerCase());
            const localNote = isCreator ? saved.get(item.commitment) : undefined;
            const ragequitIn = item.ragequitAt > now ? item.ragequitAt - now : 0n;
            return (
              <div
                key={item.passId.toString()}
                className="cx-card"
                style={{ padding: 12, background: 'var(--cx-bg)', border: '1px solid var(--cx-line)', marginBottom: 8 }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
                  <div>
                    <strong style={{ fontSize: 15 }}>{passName(item.kind)} #{item.passId.toString()}</strong>
                    <span className="cx-eyebrow" style={{ display: 'block', margin: '2px 0 0', fontSize: 13 }}>
                      {passLabel(item.kind)}
                    </span>
                  </div>
                  <span className="cx-tag">{PASS_STATE[item.state] ?? item.state}</span>
                </div>
                <div style={{ marginTop: 8, color: 'var(--cx-muted)', fontSize: 14, lineHeight: 1.6 }}>
                  <div>
                    Amount: <strong>{board ? formatToken(item.amount, board.decimals, board.tokenSymbol) : item.amount.toString()}</strong>
                    {' · '}Creator {shortAddress(item.creator)}
                    {isCreator ? ' (you)' : ''}
                  </div>
                  <div>
                    {item.recipientHash === ZERO_HASH ? 'Open Pass: any accepter' : 'Recipient-bound Pass'}
                    {' · '}Leaf #{item.leafIndex.toString()}
                    {' · '}Expires {expiryLabel(item.expiry)}
                    {localNote ? ' · Encrypted note saved' : ''}
                  </div>
                </div>
                {item.state === 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    <button
                      type="button"
                      className="cx-btn cx-btn-primary cx-btn-sm"
                      disabled
                      title="Acceptance is paused because this Pass contract has no redemption function."
                    >
                      Accept Pass
                    </button>
                    {isCreator && (
                      <button
                        type="button"
                        className="cx-btn cx-btn-ghost cx-btn-sm"
                        onClick={() => void ragequit(item)}
                        disabled={busy !== null || Boolean(board?.labelApproved) || ragequitIn > 0n}
                        title={
                          board?.labelApproved
                            ? 'The Pass label is approved, so ragequit is no longer available.'
                            : ragequitIn > 0n
                              ? `Ragequit unlocks after the pool ragequit delay (${Math.ceil(Number(ragequitIn) / 60)} min left).`
                              : 'Return this unaccepted Pass deposit to the creator.'
                        }
                      >
                        {busy === `ragequit:${item.passId}` ? 'Ragequitting…' : 'Ragequit Pass'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}


    </section>
  );
}
