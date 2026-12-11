"use client";

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { connectInstalledWallet, getConnectedAddress, openSessionOnChain, subscribeActiveWallet } from '../../../lib/session';
import { saveSessionNote } from '../../../lib/sessionNotes';
import { DEFAULT_CHAIN, SUPPORTED_CHAINS, getChain } from '../../../lib/chains';
import { getContracts } from '../../../lib/contracts';

export default function NewJobPage() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budget, setBudget] = useState('100');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number>(DEFAULT_CHAIN.id);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [opened, setOpened] = useState<{ sessionId: string; title: string } | null>(null);

  useEffect(() => {
    let active = true;
    const read = () => { void getConnectedAddress().then((account) => { if (active) setAddress(account); }); };
    read();
    const unsubscribe = subscribeActiveWallet(read);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const contracts = getContracts(chainId);
  const chain = getChain(chainId);
  const canDeposit = Boolean(contracts?.escrow && contracts?.token && address);

  const handleConnect = async () => {
    setError(null);
    try { setAddress(await connectInstalledWallet()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Wallet connection failed.'); }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    setTxHash(null);
    try {
      if (!address) throw new Error('Connect your wallet before opening a testnet escrow session.');
      if (!contracts?.escrow || !contracts?.token) throw new Error(`Calyx contracts are not deployed on ${chain?.name ?? 'this network'} yet.`);
      const amount = Number(budget);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid budget greater than zero.');
      const result = await openSessionOnChain({ title: title.trim(), description: description.trim(), budgetUsd: amount }, { chainId });
      saveSessionNote({ sessionId: result.sessionId, chainId, title: title.trim(), description: description.trim() });
      setTxHash(result.txHash);
      setOpened({ sessionId: result.sessionId, title: title.trim() });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not open the escrow session.');
      setSubmitting(false);
    }
  };

  return (
    <main className="page narrow">
      <header className="page-header"><div><div className="eyebrow">New session · Testnet</div><h1>Reserve a work budget</h1><p className="page-sub">This locks the budget in escrow. The session then shows on the jobs board for this testnet.</p></div></header>
      <div className="jobs-sample-note" role="note"><strong>Testnet only</strong><span>Only configured testnet contracts can receive funds. Mainnet is not available.</span></div>
      <form className="form-card" onSubmit={handleSubmit}>
        <div className="field"><span>Wallet & network</span><div className="field-row"><div>{address ? <span className="mono">{address.slice(0, 6)}…{address.slice(-4)}</span> : <button type="button" className="btn-ghost" onClick={() => void handleConnect()}>Connect wallet</button>}</div><label className="field"><span className="sr-only">Testnet</span><select value={chainId} onChange={(event) => setChainId(Number(event.target.value))}>{SUPPORTED_CHAINS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
          {!canDeposit && <p className="form-note">{address ? `Contracts are not configured on ${chain?.name}. You cannot submit until deployment is available.` : 'Connect a wallet and choose a configured testnet to continue.'}</p>}
          {canDeposit && <p className="form-note">This will reserve {budget} {contracts?.tokenSymbol} on {chain?.name}.</p>}
        </div>
        <label className="field"><span>Session title</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Review a contract change" minLength={3} maxLength={100} required /></label>
        <label className="field"><span>Work description</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the work and how you will judge whether it is complete." rows={5} minLength={10} maxLength={4000} required /></label>
        <label className="field"><span>Maximum budget ({contracts?.tokenSymbol ?? 'test token'})</span><input type="number" min="0.000001" step="any" inputMode="decimal" value={budget} onChange={(event) => setBudget(event.target.value)} required /></label>
        <div className="form-note">The selected test token is reserved when the session opens. Unused funds can be refunded after expiry. Need test tokens? <Link href="/dashboard">Request them from your dashboard</Link>.</div>
        {error && <div className="settings-error" role="alert">{error}</div>}
        {opened ? (
          <div className="settings-note" role="status">
            <strong>{opened.title} is locked.</strong>
            <p>Session <span className="mono">{opened.sessionId}</span></p>
            {txHash && <p>Transaction <span className="mono">{txHash}</span></p>}
            <div className="form-actions">
              <button type="button" className="btn-ghost" onClick={() => void navigator.clipboard.writeText(opened.sessionId)}>Copy session id</button>
              <Link href={`/jobs/${opened.sessionId}?chain=${chainId}`} className="btn-primary">View the job</Link>
            </div>
          </div>
        ) : (
          <div className="form-actions"><Link href="/jobs" className="btn-ghost">Cancel</Link><button type="submit" className="btn-primary" disabled={submitting || !canDeposit}>{submitting ? 'Opening escrow…' : 'Open testnet escrow'}</button></div>
        )}
      </form>
    </main>
  );
}
