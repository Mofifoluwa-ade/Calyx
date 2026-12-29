'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Check, Copy, Gift, KeyRound, Lock, Milestone, RefreshCw, Send } from 'lucide-react';
import { isAddress, type Address, type Hex } from 'viem';
import { formatToken } from '@/lib/session';
import {
  PASS_KINDS,
  PASS_STATE,
  acceptPassOnChain,
  createPassOnChain,
  ragequitPassOnChain,
  readPassBoard,
  readStoredPassNotes,
  type PassBoard,
  type PassView,
} from '@/lib/passes';
import { useCalyx } from './CalyxProvider';
import { shortAddress, walletErrorMessage } from './utils';

const PREVIEW = [
  {
    key: 'gift',
    name: 'Gift Pass',
    label: 'GIFT · no work required',
    description: 'A value-backed pool deposit labelled as a gift with no work attached. No Spend verifier or Pass redemption function exists yet, so redemption is not live; the creator can ragequit after the delay while the label is unapproved.',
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
 * the selected testnet, creates value-backed Passes from unlocked Shield keys,
 * and exposes acceptance and creator ragequit. The deployed CalyxPasses has no
 * redemption function and no transparent Spend verifier is registered, so an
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
  const [kind, setKind] = useState(0);
  const [amount, setAmount] = useState('');
  const [recipient, setRecipient] = useState('');
  const [expiryMinutes, setExpiryMinutes] = useState('');
  const [salts, setSalts] = useState<Record<string, string>>({});
  const [handoff, setHandoff] = useState('');
  const [copied, setCopied] = useState(false);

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
    setHandoff('');
    setLocalError(null);
    void load();
  }, [load]);

  useEffect(() => {
    const read = () => {
      const params = new URLSearchParams(window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash);
      const pass = params.get('pass');
      const salt = params.get('salt');
      if (pass && salt && /^0x[0-9a-fA-F]{64}$/.test(salt)) {
        setSalts((previous) => ({ ...previous, [pass]: salt }));
      }
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  const storedCommitments = useMemo(() => {
    void board;
    void chainId;
    return new Set(readStoredPassNotes().filter((note) => note.chainId === chainId).map((note) => note.commitment.toLowerCase()));
  }, [board, chainId, handoff]);

  const create = async () => {
    setLocalError(null);
    if (!address) {
      setLocalError('Connect a wallet before creating a Pass.');
      return;
    }
    if (recipient.trim() && !isAddress(recipient.trim())) {
      setLocalError('Recipient must be a valid EVM address, or leave it empty for an Open Pass.');
      return;
    }
    const keys = shieldKeys ?? (await unlockShield());
    if (!keys) return;
    const minutes = expiryMinutes.trim() ? Number(expiryMinutes) : null;
    if (minutes !== null && (!Number.isFinite(minutes) || minutes <= 0)) {
      setLocalError('Expiry minutes must be a positive number.');
      return;
    }
    setBusy('create');
    try {
      const result = await createPassOnChain({
        chainId,
        spendingKey: keys.spendingKey,
        kind,
        amount: amount.trim(),
        recipient: recipient.trim() ? (recipient.trim() as Address) : null,
        expirySeconds: minutes === null ? null : Math.ceil(minutes * 60),
      });
      if (result.salt) {
        setHandoff(`${window.location.origin}/app/wallet?chain=${chainId}#pass=${result.passId}&salt=${result.salt}`);
      } else {
        setHandoff('');
      }
      setNotice(`Created Pass #${result.passId.toString()}. The note preimage is saved in this browser.`);
      setAmount('');
      setRecipient('');
      setExpiryMinutes('');
      await Promise.all([load(), refreshAll()]);
    } catch (error) {
      setLocalError(walletErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const accept = async (item: PassView) => {
    setLocalError(null);
    if (!address) {
      setLocalError('Connect a wallet before accepting a Pass.');
      return;
    }
    if (!board?.spendVerifierReady) {
      setLocalError('Accepting is paused: no transparent Spend verifier is registered and CalyxPasses has no redemption function yet, so an accepted Pass would be locked in the current contract. An unaccepted Pass can still ragequit after the pool ragequit delay while its label is unapproved.');
      return;
    }
    if (item.expiry !== 0n && BigInt(Math.floor(Date.now() / 1000)) > item.expiry) {
      setLocalError('This Pass has expired and can no longer be accepted. The creator can ragequit it.');
      return;
    }
    const rawSalt = salts[item.passId.toString()]?.trim();
    let salt: Hex | null = null;
    if (item.recipientHash !== ZERO_HASH) {
      if (!rawSalt || !/^0x[0-9a-fA-F]{64}$/.test(rawSalt)) {
        setLocalError('This Pass is bound to a recipient. Enter the 32-byte salt from the Pass handoff.');
        return;
      }
      salt = rawSalt as Hex;
    }
    setBusy(`accept:${item.passId}`);
    try {
      await acceptPassOnChain({ chainId, passId: item.passId, salt });
      setNotice(`Accepted Pass #${item.passId.toString()}. Redemption waits for the transparent Spend verifier.`);
      await Promise.all([load(), refreshAll()]);
    } catch (error) {
      setLocalError(walletErrorMessage(error));
    } finally {
      setBusy(null);
    }
  };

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

  const copyHandoff = async () => {
    if (!handoff) return;
    try {
      await navigator.clipboard.writeText(handoff);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setLocalError('Clipboard access was blocked. Copy the handoff from the address bar.');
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
                    <Icon size={14} />
                  </span>
                  <div>
                    <strong style={{ display: 'block', fontSize: 12 }}>{pass.name}</strong>
                    <span className="cx-eyebrow" style={{ display: 'block', margin: 0, fontSize: 9 }}>{pass.label}</span>
                  </div>
                </div>
                <p style={{ margin: 0, color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.55 }}>
                  {pass.description}
                </p>
              </div>
            );
          })}
        </div>
        <p style={{ margin: '12px 0 0', color: 'var(--cx-faint)', fontSize: 10, lineHeight: 1.5 }}>
          Planned actions use Send Pass, Open Pass, Accept Pass and Redeem Gift Pass. A link is only transport;
          the interface always shows the Pass type and action.
        </p>
      </section>
    );
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  const recent = board?.items ?? [];

  return (
    <section className="cx-card cx-panel" style={{ marginTop: 18 }}>
      <div className="cx-panel-head">
        <div>
          <p className="cx-eyebrow">Calyx Passes · testnet</p>
          <h2>Gift and work passes on the shielded pool</h2>
          <p>
            A Pass is a value-backed pool deposit with an explicit Pass kind. Creating one moves the test
            token into the pool and saves the note preimage in this browser.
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
            {board ? `${board.passCount} Passes · ${board.nextLeafIndex} note leaves` : '—'}
          </span>
        </div>
        <div className="cx-kv">
          <span className="cx-kv-label">Spend verifier</span>
          <span className="cx-kv-value">
            {board?.spendVerifierReady
              ? `Registered (${board.spendVerifier ? shortAddress(board.spendVerifier) : 'active'})`
              : 'Not registered yet'}
          </span>
        </div>
      </div>

      {!board?.spendVerifierReady && (
        <div className="cx-alert" role="note" style={{ marginBottom: 12 }}>
          <p>
            <AlertTriangle size={13} /> No transparent Spend verifier is registered and CalyxPasses has no
            redemption function yet. An Accepted Pass would be locked in the current contract, so acceptance is
            disabled. An unaccepted Open Pass can be ragequit by its creator after the pool ragequit delay while
            its label is not approved.
          </p>
        </div>
      )}

      {localError && (
        <div className="cx-alert" role="alert" style={{ marginBottom: 12 }}>
          <p>{localError}</p>
        </div>
      )}
      {board?.error && (
        <div className="cx-alert" role="alert" style={{ marginBottom: 12 }}>
          <p>{board.error}</p>
        </div>
      )}

      <div className="cx-divider" style={{ marginBottom: 14 }} />
      <p className="cx-eyebrow">Create a Pass</p>
      <p style={{ margin: '6px 0 10px', color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.55 }}>
        Pass kind, amount, creator, recipient hash and ragequit are public on-chain. The note preimage and
        future spend stay off-chain. Write down the note: if this browser storage is cleared before the
        pool spend path is available, recovery is only the creator ragequit while the Pass is unaccepted and
        its label is unapproved.
      </p>

      {!address ? (
        <div className="cx-note">
          <span className="cx-note-mark">i</span>
          <span>Connect a wallet, then unlock Shield keys to create a Pass note.</span>
        </div>
      ) : (
        <>
          {!shieldKeys && (
            <button
              type="button"
              className="cx-btn cx-btn-primary cx-btn-sm"
              style={{ marginBottom: 10 }}
              onClick={() => void unlockShield()}
              disabled={shieldUnlocking}
            >
              <KeyRound size={13} /> {shieldUnlocking ? 'Waiting for the wallet…' : 'Unlock Shield keys to create notes'}
            </button>
          )}
          <div className="cx-grid-2" style={{ gap: 10 }}>
            <label style={{ display: 'block', color: 'var(--cx-muted)', fontSize: 10, fontWeight: 700 }}>
              Pass kind
              <select
                value={kind}
                onChange={(event) => setKind(Number(event.target.value))}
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
              >
                {PASS_KINDS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.name} · {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'block', color: 'var(--cx-muted)', fontSize: 10, fontWeight: 700 }}>
              Amount ({board?.tokenSymbol ?? contracts?.tokenSymbol ?? 'tUSD'})
              <input
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="10"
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
            <label style={{ display: 'block', color: 'var(--cx-muted)', fontSize: 10, fontWeight: 700 }}>
              Recipient (optional, binds the Pass)
              <input
                type="text"
                value={recipient}
                onChange={(event) => setRecipient(event.target.value)}
                placeholder="0x… or empty for an Open Pass"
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
            <label style={{ display: 'block', color: 'var(--cx-muted)', fontSize: 10, fontWeight: 700 }}>
              Expiry minutes (optional)
              <input
                type="text"
                inputMode="numeric"
                value={expiryMinutes}
                onChange={(event) => setExpiryMinutes(event.target.value)}
                placeholder="No expiry"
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
          </div>
          <button
            type="button"
            className="cx-btn cx-btn-primary cx-btn-sm"
            style={{ marginTop: 10 }}
            onClick={() => void create()}
            disabled={busy !== null || !amount.trim()}
          >
            {busy === 'create' ? 'Creating Pass…' : `Create ${passName(kind)}`}
          </button>
          {handoff && (
            <div style={{ marginTop: 10 }}>
              <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" onClick={() => void copyHandoff()}>
                {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Handoff copied' : 'Copy recipient-bound Pass handoff'}
              </button>
              <p style={{ margin: '6px 0 0', color: 'var(--cx-faint)', fontSize: 10, lineHeight: 1.45 }}>
                The recipient hash is on-chain; the salt is only in this URL fragment and is not sent to Calyx
                servers. A link is transport only: the recipient should check the Pass type and action before
                accepting.
              </p>
            </div>
          )}
        </>
      )}

      <div className="cx-divider" style={{ margin: '16px 0 14px' }} />
      <p className="cx-eyebrow">Recent Passes on this testnet</p>
      {loading && !board ? (
        <p style={{ margin: '8px 0 0', color: 'var(--cx-muted)', fontSize: 11 }}>Reading Passes…</p>
      ) : recent.length === 0 ? (
        <p style={{ margin: '8px 0 0', color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.55 }}>
          No Passes have been created on this testnet pool yet.
        </p>
      ) : (
        <div className="cx-activity" style={{ marginTop: 8 }}>
          {recent.map((item) => {
            const isCreator = Boolean(address && address.toLowerCase() === item.creator.toLowerCase());
            const expired = item.expiry !== 0n && now > item.expiry;
            const hasNote = storedCommitments.has(item.commitment.toLowerCase());
            const saltValue = salts[item.passId.toString()] ?? '';
            const ragequitIn = item.ragequitAt > now ? item.ragequitAt - now : 0n;
            const acceptDisabled =
              busy !== null ||
              item.state !== 0 ||
              expired ||
              !board?.spendVerifierReady ||
              (item.recipientHash !== ZERO_HASH && !/^0x[0-9a-fA-F]{64}$/.test(saltValue.trim()));
            return (
              <div
                key={item.passId.toString()}
                className="cx-card"
                style={{ padding: 12, background: 'var(--cx-bg)', border: '1px solid var(--cx-line)', marginBottom: 8 }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
                  <div>
                    <strong style={{ fontSize: 12 }}>{passName(item.kind)} #{item.passId.toString()}</strong>
                    <span className="cx-eyebrow" style={{ display: 'block', margin: '2px 0 0', fontSize: 9 }}>
                      {passLabel(item.kind)}
                    </span>
                  </div>
                  <span className="cx-tag">{PASS_STATE[item.state] ?? item.state}</span>
                </div>
                <div style={{ marginTop: 8, color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.6 }}>
                  <div>
                    Amount: <strong>{board ? formatToken(item.amount, board.decimals, board.tokenSymbol) : item.amount.toString()}</strong>
                    {' · '}Creator {shortAddress(item.creator)}
                    {isCreator ? ' (you)' : ''}
                  </div>
                  <div>
                    {item.recipientHash === ZERO_HASH ? 'Open Pass: any accepter' : 'Recipient-bound Pass'}
                    {' · '}Leaf #{item.leafIndex.toString()}
                    {' · '}Expires {expiryLabel(item.expiry)}
                    {hasNote ? ' · Note saved locally' : ''}
                  </div>
                  {item.state === 0 && !isCreator && item.recipientHash !== ZERO_HASH && (
                    <label style={{ display: 'block', marginTop: 6, fontSize: 10, fontWeight: 700 }}>
                      Recipient salt (from handoff)
                      <input
                        type="text"
                        value={saltValue}
                        onChange={(event) =>
                          setSalts((previous) => ({ ...previous, [item.passId.toString()]: event.target.value }))
                        }
                        placeholder="0x… 32-byte salt"
                        spellCheck={false}
                        className="cx-mono"
                        style={{
                          display: 'block',
                          width: '100%',
                          marginTop: 4,
                          padding: '7px 9px',
                          borderRadius: 9,
                          border: '1px solid var(--cx-line)',
                          background: 'var(--cx-card)',
                          color: 'var(--cx-ink)',
                          fontSize: 10,
                        }}
                      />
                    </label>
                  )}
                </div>
                {item.state === 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                    <button
                      type="button"
                      className="cx-btn cx-btn-primary cx-btn-sm"
                      onClick={() => void accept(item)}
                      disabled={acceptDisabled}
                      title={
                        !board?.spendVerifierReady
                          ? 'Acceptance is disabled: no Spend verifier or Pass redemption function exists yet.'
                          : expired
                            ? 'This Pass has expired.'
                            : item.recipientHash !== ZERO_HASH && !/^0x[0-9a-fA-F]{64}$/.test(saltValue.trim())
                              ? 'Enter the recipient salt from the handoff first.'
                              : 'Accept this unaccepted Pass.'
                      }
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

      <p style={{ margin: '12px 0 0', color: 'var(--cx-faint)', fontSize: 10, lineHeight: 1.5 }}>
        Actions use the names Send Pass, Open Pass, Accept Pass and Redeem Gift Pass. Public exits from the pool
        would reveal the recipient and amount; in-pool transfers are not live yet because no Spend verifier is
        registered. Pass kinds are labels, not escrow links. A handoff link is transport only: always check the
        Pass type and action before accepting.
      </p>
    </section>
  );
}
