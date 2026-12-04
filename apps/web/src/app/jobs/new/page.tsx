"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { connectWallet, getConnectedAddress, openSessionOnChain } from '../../../lib/session';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '../../../lib/chains';
import { getContracts } from '../../../lib/contracts';

export default function NewJobPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budget, setBudget] = useState('100');
  const [category, setCategory] = useState('code');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number>(DEFAULT_CHAIN.id);
  const [txHash, setTxHash] = useState<string | null>(null);

  useEffect(() => {
    getConnectedAddress().then((a) => setAddress(a));
  }, []);

  const contracts = getContracts(chainId);
  const chain = getChain(chainId);
  const canDeposit = Boolean(contracts?.escrow && contracts?.token && address);

  const handleConnect = async () => {
    setError(null);
    try {
      const a = await connectWallet();
      setAddress(a);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to connect wallet');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    setTxHash(null);

    try {
      if (!address) throw new Error('Connect your wallet before posting a testnet job.');
      if (!contracts?.escrow || !contracts?.token) {
        throw new Error(`Calyx contracts are not deployed on ${chain?.name ?? 'this testnet'} yet. Choose a configured testnet or wait for deployment.`);
      }
      const amount = Number(budget);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid budget greater than zero.');

      const result = await openSessionOnChain(
        { title, description, budgetUsd: amount },
        { chainId }
      );
      setTxHash(result.txHash);
      setTimeout(() => router.push('/jobs'), 1200);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to open session');
      setSubmitting(false);
    }
  };

  return (
    <main className="page narrow">
      <header className="page-header">
        <div>
          <div className="eyebrow">New job</div>
          <h1>Post work</h1>
          <p className="page-sub">
            Describe what you need. Set a budget. Funds stay locked until the work is verified.
          </p>
        </div>
      </header>

      <form className="form-card" onSubmit={handleSubmit}>
        {/* Wallet + chain */}
        <div className="field" style={{ marginBottom: '1rem' }}>
          <span>Wallet & network</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', marginTop: '0.35rem' }}>
            {address ? (
              <span className="font-mono text-sm" style={{ opacity: 0.85 }}>
                {address.slice(0, 6)}…{address.slice(-4)}
              </span>
            ) : (
              <button type="button" className="btn-ghost" onClick={handleConnect}>
                Connect wallet
              </button>
            )}
            <select
              value={chainId}
              onChange={(e) => setChainId(Number(e.target.value))}
              style={{ padding: '0.35rem 0.5rem', borderRadius: 8 }}
            >
              {SUPPORTED_CHAINS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.id})
                </option>
              ))}
            </select>
          </div>
          {!canDeposit && (
            <p className="form-note" style={{ marginTop: '0.5rem' }}>
              {address
                ? `Contracts are not deployed on ${chain?.name ?? 'this testnet'} yet. Testnet posting is unavailable until deployment.`
                : 'Connect a wallet and choose a deployed testnet to open a real escrow session.'}
            </p>
          )}
          {canDeposit && (
            <p className="form-note" style={{ marginTop: '0.5rem' }}>
              Will open a testnet escrow session on {chain?.name} and lock {budget} {contracts?.tokenSymbol}.
            </p>
          )}
        </div>

        <label className="field">
          <span>Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Fix staking fee edge case"
            required
          />
        </label>

        <label className="field">
          <span>Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What should the agent do? Include acceptance criteria if you have them."
            rows={5}
            required
          />
        </label>

        <div className="field-row">
          <label className="field">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="code">Code fix</option>
              <option value="security">Security</option>
              <option value="schema">Schema / validation</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label className="field">
            <span>Max budget ({contracts?.tokenSymbol ?? 'test token'})</span>
            <input
              type="number"
              min="1"
              step="1"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              required
            />
          </label>
        </div>

        <div className="form-note">
          The full test-token budget is reserved when you post. Unused funds return to you if the session expires without settlement. Need test tokens? <Link href="/dashboard">Request them from your dashboard</Link>.
        </div>

        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              borderRadius: 10,
              background: 'rgba(220, 38, 38, 0.08)',
              color: '#b91c1c',
              fontSize: '0.875rem',
              marginBottom: '0.75rem',
            }}
          >
            {error}
          </div>
        )}

        {txHash && (
          <div
            style={{
              padding: '0.75rem 1rem',
              borderRadius: 10,
              background: 'rgba(5, 150, 105, 0.08)',
              color: '#047857',
              fontSize: '0.875rem',
              marginBottom: '0.75rem',
              fontFamily: 'ui-monospace, monospace',
            }}
          >
            Session opened · tx {txHash.slice(0, 10)}…{txHash.slice(-8)}
          </div>
        )}

        <div className="form-actions">
          <Link href="/jobs" className="btn-ghost">
            Cancel
          </Link>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting
              ? canDeposit
                ? 'Locking budget…'
                : 'Posting…'
              : canDeposit
                ? 'Post job & lock budget'
                : 'Post job (demo)'}
          </button>
        </div>
      </form>
    </main>
  );
}
