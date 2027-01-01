'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Clock3,
  Coins,
  FileText,
  Lock,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { getChain } from '@/lib/chains';
import { ChainLogo } from '@/components/ChainLogo';
import { openSessionOnChain } from '@/lib/session';
import { saveSessionNote } from '@/lib/sessionNotes';
import { useCalyx } from './CalyxProvider';
import { PaymentTools } from './PaymentTools';
import { CopyButton } from './CalyxBits';
import { shortId, walletErrorMessage } from './utils';

const DURATIONS = [
  { value: 1, label: '1 day' },
  { value: 3, label: '3 days' },
  { value: 7, label: '7 days' },
  { value: 14, label: '14 days' },
  { value: 30, label: '30 days' },
];

type Step = 1 | 2 | 3 | 4;

export function NewSessionView() {
  const {
    address,
    connect,
    connecting,
    chain,
    chainId,
    contracts,
    needsNetworkSwitch,
    switchNetwork,
    switching,
    reloadNotes,
    refreshAll,
    setActionError,
  } = useCalyx();

  const [step, setStep] = useState<Step>(1);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budget, setBudget] = useState('100');
  const [durationDays, setDurationDays] = useState(7);
  const [worker, setWorker] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ sessionId: string; txHash: string; title: string } | null>(null);

  const symbol = contracts?.tokenSymbol ?? 'tUSD';
  const decimalBudget = Number(budget);
  const canDeposit = Boolean(address && contracts?.escrow && contracts?.token);
  const titleValid = title.trim().length >= 3;
  const descriptionValid = description.trim().length >= 10;
  const budgetValid = Number.isFinite(decimalBudget) && decimalBudget > 0;
  const workerValid = worker.trim() === '' || /^0x[a-fA-F0-9]{40}$/.test(worker.trim());

  const durationLabel = useMemo(
    () => DURATIONS.find((item) => item.value === durationDays)?.label ?? `${durationDays} days`,
    [durationDays],
  );

  const goNext = () => {
    setError(null);
    if (step === 1) {
      if (!titleValid) return setError('Give the session a title of at least 3 characters.');
      if (!descriptionValid) return setError('Describe the work in at least 10 characters.');
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!budgetValid) return setError('Enter a budget greater than zero.');
      if (!workerValid) return setError('The worker address must be a 0x-prefixed 20-byte address, or left blank.');
      if (!address) return setError('Connect a wallet before reviewing the escrow.');
      if (!contracts?.escrow || !contracts?.token) {
        return setError(`Calyx contracts are not configured on ${chain?.name ?? 'this testnet'} yet.`);
      }
      setStep(3);
    }
  };

  const submit = async () => {
    setError(null);
    setActionError(null);
    setSubmitting(true);
    try {
      if (!address) throw new Error('Connect your wallet before opening a testnet escrow session.');
      if (!contracts?.escrow || !contracts?.token) {
        throw new Error(`Calyx contracts are not deployed on ${chain?.name ?? 'this network'} yet.`);
      }
      if (!budgetValid) throw new Error('Enter a valid budget greater than zero.');

      const outcome = await openSessionOnChain({
        title: title.trim(),
        description: description.trim(),
        budgetUsd: decimalBudget,
        worker: worker.trim() ? (worker.trim() as `0x${string}`) : undefined,
        durationSeconds: durationDays * 24 * 60 * 60,
      }, { chainId });

      saveSessionNote({
        sessionId: outcome.sessionId,
        chainId,
        title: title.trim(),
        description: description.trim(),
        taskSalt: outcome.taskSalt,
      });
      reloadNotes();
      await refreshAll();
      setResult({ sessionId: outcome.sessionId, txHash: outcome.txHash, title: title.trim() });
      setStep(4);
    } catch (cause) {
      setError(walletErrorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  if (step === 4 && result) {
    const explorer = getChain(chainId)?.blockExplorers?.default.url;
    return (
      <main className="cx-page">
        <div className="cx-success-ticket">
          <span className="cx-empty-mark" style={{ background: 'var(--cx-mint-soft)', color: 'var(--cx-green)' }}>
            <CircleCheck size={20} />
          </span>
          <h2>{result.title} is locked.</h2>
          <p>
            The budget is reserved in escrow on {getChain(chainId)?.name ?? 'this testnet'}. A worker can now claim the session.
          </p>

          <div className="cx-review" style={{ background: 'white', marginBottom: 14 }}>
            <div className="cx-review-row">
              <span>Session id</span>
              <strong className="cx-mono" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {shortId(result.sessionId)} <CopyButton value={result.sessionId} label="Copy session id" />
              </strong>
            </div>
            <div className="cx-review-row">
              <span>Transaction</span>
              <strong className="cx-mono" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {shortId(result.txHash)} <CopyButton value={result.txHash} label="Copy transaction hash" />
              </strong>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Link href={`/app/work/${result.sessionId}?chain=${chainId}`} className="cx-btn cx-btn-primary">
              View the session <ArrowRight size={14} />
            </Link>
            <Link href="/app/work" className="cx-btn cx-btn-ghost">Back to work board</Link>
            {explorer && (
              <a className="cx-btn cx-btn-ghost" href={`${explorer.replace(/\/$/, '')}/tx/${result.txHash}`} target="_blank" rel="noreferrer">
                Explorer
              </a>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="cx-page">
      <header className="cx-page-head">
        <div className="cx-page-head-copy">
          <p className="cx-eyebrow">New session · <span className="cx-chain-inline"><ChainLogo chainId={chainId} size={13} /> {chain?.name ?? 'Testnet'}</span></p>
          <h1 className="cx-title">Plan a <em>work payment.</em></h1>
          <p className="cx-lead">
            Your written brief stays in this browser. The requester, worker address, task hash, budget and deadline are public.
          </p>
        </div>
        <div className="cx-head-actions">
          <Link href="/app/work" className="cx-btn cx-btn-ghost">
            <ArrowLeft size={14} /> Cancel
          </Link>
        </div>
      </header>

      <PaymentTools label="Public escrow" sections={['milestones']} busy={submitting}>
      <div className="cx-split">
        <section className="cx-card cx-wizard">
          <div className="cx-wizard-steps" aria-label="New session steps">
            {[
              { id: 1, label: 'Brief' },
              { id: 2, label: 'Terms' },
              { id: 3, label: 'Review' },
            ].map((item) => (
              <div
                key={item.id}
                className={`cx-wizard-step ${step === item.id ? 'active' : step > item.id ? 'done' : ''}`}
                aria-current={step === item.id ? 'step' : undefined}
              >
                <i>{step > item.id ? <Check size={10} /> : String(item.id).padStart(2, '0')}</i>
                <span>{item.label}</span>
              </div>
            ))}
          </div>

          {error && (
            <div className="cx-alert" role="alert">
              <p>{error}</p>
              <button type="button" onClick={() => setError(null)}>Dismiss</button>
            </div>
          )}

          {step === 1 && (
            <>
              <h2 className="cx-step-title">What needs doing?</h2>
              <p className="cx-step-sub">Write it for a worker who has only this page. A clear brief makes settlement easier to judge.</p>
              <div className="cx-form">
                <label className="cx-field">
                  <span>Session title</span>
                  <input
                    className="cx-input"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="e.g. Review a contract change"
                    maxLength={100}
                    autoFocus
                  />
                  <small>{title.trim().length}/100 · kept locally, not written on-chain</small>
                </label>
                <label className="cx-field">
                  <span>Work description</span>
                  <textarea
                    className="cx-textarea"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Describe the work, the expected output, and how completion will be judged."
                    maxLength={4000}
                  />
                  <small>{description.trim().length}/4000</small>
                </label>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <h2 className="cx-step-title">Set the budget and window.</h2>
              <p className="cx-step-sub">The budget is reserved when the session opens. Unused funds can be refunded after expiry.</p>
              <div className="cx-form">
                <label className="cx-field">
                  <span>Maximum budget</span>
                  <div className="cx-amount-input">
                    <input
                      className="cx-input"
                      type="number"
                      min="0.000001"
                      step="any"
                      inputMode="decimal"
                      value={budget}
                      onChange={(event) => setBudget(event.target.value)}
                    />
                    <span>{symbol}</span>
                  </div>
                </label>

                <div className="cx-form-grid">
                  <label className="cx-field">
                    <span>Settlement window</span>
                    <select value={durationDays} onChange={(event) => setDurationDays(Number(event.target.value))}>
                      {DURATIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select>
                  </label>
                  <label className="cx-field">
                    <span>Worker (optional)</span>
                    <input
                      className="cx-input"
                      value={worker}
                      onChange={(event) => setWorker(event.target.value)}
                      placeholder="0x… or leave blank"
                    />
                    <small>Any address you enter is public. Leave blank to let anyone claim{chainId !== 97 && ', including a worker using Shield'}.</small>
                  </label>
                </div>

                {!address && (
                  <div className="cx-note" style={{ alignItems: 'center' }}>
                    <span className="cx-note-mark"><Wallet size={11} /></span>
                    <span style={{ flex: 1 }}>Connect a wallet to open this escrow.</span>
                    <button type="button" className="cx-btn cx-btn-primary cx-btn-sm" onClick={() => void connect()} disabled={connecting}>
                      {connecting ? 'Connecting…' : 'Connect'}
                    </button>
                  </div>
                )}

                {address && (!contracts?.escrow || !contracts?.token) && (
                  <div className="cx-alert">
                    <p>Contracts are not configured on {chain?.name ?? 'this testnet'}. This build cannot open an escrow here.</p>
                  </div>
                )}

                {needsNetworkSwitch && (
                  <button type="button" className="cx-btn cx-btn-ghost" onClick={() => void switchNetwork(chainId)} disabled={switching}>
                    {switching ? 'Switching…' : `Add or switch to ${chain?.name ?? 'this testnet'}`}
                  </button>
                )}
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h2 className="cx-step-title">Review before you lock it.</h2>
              <p className="cx-step-sub">Your wallet will approve the token if needed, then open a public escrow. Shield worker keys do not hide this payment.</p>
              <div className="cx-review">
                <div className="cx-review-row"><span>Title</span><strong>{title.trim()}</strong></div>
                <div className="cx-review-row"><span>Brief</span><strong>{description.trim()}</strong></div>
                <div className="cx-review-row"><span>Budget</span><strong>{budget} {symbol}</strong></div>
                <div className="cx-review-row"><span>Window</span><strong>{durationLabel}</strong></div>
                <div className="cx-review-row"><span>Worker</span><strong className="cx-mono">{worker.trim() || 'Open to any wallet'}</strong></div>
                <div className="cx-review-row"><span>Network</span><strong className="cx-chain-inline"><ChainLogo chainId={chainId} size={14} /> {chain?.name ?? 'Testnet'} · {chainId}</strong></div>
                <div className="cx-review-row"><span>Requester</span><strong className="cx-mono">{address ?? 'Not connected'}</strong></div>
              </div>

              {!canDeposit && (
                <div className="cx-alert" style={{ marginTop: 14 }}>
                  <p>This session cannot open until a wallet is connected and the escrow contracts are configured.</p>
                </div>
              )}
            </>
          )}

          <div className="cx-wizard-actions">
            <div>
              {step > 1 && (
                <button type="button" className="cx-btn cx-btn-ghost" onClick={() => { setError(null); setStep((step - 1) as Step); }}>
                  <ArrowLeft size={13} /> Back
                </button>
              )}
            </div>
            <div>
              {step < 3 ? (
                <button type="button" className="cx-btn cx-btn-primary" onClick={goNext}>
                  Continue <ArrowRight size={14} />
                </button>
              ) : (
                <button type="button" className="cx-btn cx-btn-primary" onClick={() => void submit()} disabled={submitting || !canDeposit}>
                  {submitting ? 'Opening escrow…' : <><Lock size={14} /> Open public escrow</>}
                </button>
              )}
            </div>
          </div>
        </section>

        <aside className="cx-card cx-preview">
          <div className="cx-preview-label">
            <span>Session preview</span>
            <span>Draft</span>
          </div>
          <div className="cx-preview-ticket">
            <div className="cx-preview-top">
              <span>Calyx · escrow</span>
              <span>{symbol}</span>
            </div>
            <h2 className="cx-preview-title">{title.trim() || 'Untitled session'}</h2>
            <p className="cx-preview-desc">
              {description.trim() || 'The brief you write here stays in this browser. The chain stores a task hash.'}
            </p>
            <div className="cx-preview-amount">
              {budget || '0'}
              <small>{symbol}</small>
            </div>
            <div className="cx-preview-meta">
              <span>{durationLabel}</span>
              <span className="cx-chain-inline"><ChainLogo chainId={chainId} size={12} /> {chain?.name ?? 'Testnet'}</span>
            </div>
          </div>

          <div className="cx-preview-facts">
            <div className="cx-preview-fact">
              <ShieldCheck size={13} />
              <span>The budget is locked, not paid. The requester settles when the work lands.</span>
            </div>
            <div className="cx-preview-fact">
              <Clock3 size={13} />
              <span>After expiry, the locked budget can be refunded to the requester.</span>
            </div>
            <div className="cx-preview-fact">
              <Coins size={13} />
              <span>Need test tokens? Open the wallet page and use the faucet.</span>
            </div>
            <div className="cx-preview-fact">
              <FileText size={13} />
              <span>Mainnet is not available. This app only opens testnet sessions.</span>
            </div>
          </div>
        </aside>
      </div>
      </PaymentTools>
    </main>
  );
}
