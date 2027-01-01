'use client';

import { useEffect, useState } from 'react';
import { createPublicClient, createWalletClient, encodeFunctionData, http, isAddress, parseAbi, type Address, type Hex } from 'viem';
import { openLocalShieldWallet } from '@/lib/shieldSpend';
import { newSparkSecret, restoreSparkSecret, sparkKeys, type SignedRecipient } from '@usecalyx/shield-sdk/sparkKeys';

const transport = http('http://127.0.0.1:8545', { retryCount: 0, fetchOptions: { redirect: 'error', credentials: 'omit' } });
const client = createPublicClient({ transport });
const anvil = createWalletClient({ transport });
const operations = ['Approve token', 'Deposit', 'Payment', 'Gift', 'Work Payment', 'Payout', 'Redeem',
  'Withdraw', 'Acknowledge', 'Release', 'Refund', 'Insert mature note', 'Exit'] as const;
type Operation = typeof operations[number];
type Wallet = Awaited<ReturnType<typeof openLocalShieldWallet>>;
const stringify = (value: unknown) => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v);

// Local Anvil signs public transactions. V4 never consumes a v1 wallet signature.
export function LocalShieldWallet() {
  const [generated, setGenerated] = useState<Hex>();
  const [card, setCard] = useState<SignedRecipient>();
  const [session, setSession] = useState<{
    wallet: Wallet; sender: Address; token: Address; pool: Address; controller: AbortController;
  }>();
  const [controller, setController] = useState<AbortController>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [operation, select] = useState<Operation>('Deposit');
  useEffect(() => {
    const next = new AbortController();
    setController(next);
    setSession(undefined);
    setBusy(false);
    setStatus('');
    return () => next.abort();
  }, []);
  if (!controller || controller.signal.aborted || typeof window === 'undefined' ||
      !['127.0.0.1', 'localhost'].includes(window.location.hostname)) return null;
  const current = session?.controller === controller ? session : undefined;
  const transfer = ['Payment', 'Gift', 'Work Payment', 'Payout'].includes(operation);
  const funding = transfer && operation !== 'Payment';
  const ack = operation === 'Acknowledge';
  const addressField = operation === 'Withdraw' || operation === 'Exit';
  async function run(form: FormData, scan: boolean) {
    if (!controller || busy) return;
    const { signal } = controller;
    const field = (key: string) => String(form.get(key) ?? '').trim();
    setBusy(true);
    setStatus(scan ? 'Reading confirmed events…' : 'Preparing transaction locally…');
    try {
      if (await client.getChainId() !== 31337) throw Error();
      const [sender] = await anvil.getAddresses();
      if (!sender) throw Error();
      if (scan) {
        setSession(undefined);
        setCard(undefined);
        const [pool, token, block] = (process.env.NEXT_PUBLIC_CALYX_ANVIL_SHIELD ?? '').split(',');
        if (!isAddress(pool) || !isAddress(token) || !/^\d+$/.test(block)) throw Error();
        const bitmap = field('bitmap');
        if (!/^[01]*$/.test(bitmap)) throw Error();
        const config = { chainId: 31337, pool, token };
        const backup = form.get('backup');
        let secret = field('recovery') as Hex;
        if (backup instanceof File && backup.name) {
          if (secret || backup.size > 2048) throw Error();
          secret = await restoreSparkSecret(config, await backup.text(), String(form.get('password') ?? ''));
          signal.throwIfAborted();
        }
        if (generated && generated !== secret) throw Error();
        const wallet = await openLocalShieldWallet(client, config, BigInt(block),
          sparkKeys(config, secret), form.has('exit') ? 'exit-only' : [...bitmap].map(bit => bit === '1'), signal,
          { minApproved: Number(field('minApproved')) });
        signal.throwIfAborted();
        setGenerated(undefined);
        setSession({ wallet, sender, token, pool, controller });
        setStatus('Confirmed snapshot loaded.');
        return;
      }
      if (!current || current.sender !== sender) throw Error();
      const { wallet, pool, token } = current;
      const amount = BigInt(field('amount'));
      const index = Number(field('index'));
      let tx: { to: Address; data: Hex };
      if (operation === 'Approve token') {
        tx = { to: token, data: encodeFunctionData({ abi: parseAbi(['function approve(address,uint256)']),
          functionName: 'approve', args: [pool, amount] }) };
      } else if (operation === 'Deposit') tx = wallet.deposit(amount);
      else if (operation === 'Release' || operation === 'Refund') {
        tx = wallet.manage(index, operation === 'Release' ? 'release' : 'refund');
      } else if (operation === 'Insert mature note') tx = wallet.insertMature(index);
      else if (operation === 'Acknowledge') {
        const requester = field('requester');
        if (!isAddress(requester)) throw Error();
        tx = await wallet.prepare(index, { type: 'acknowledge', requester, amount, kind: BigInt(field('kind')),
          deadline: BigInt(field('deadline')), id: BigInt(field('id')) });
      }
      else if (operation === 'Redeem') tx = await wallet.prepare(index, { type: 'redeem' });
      else if (operation === 'Withdraw' || operation === 'Exit') {
        const recipient = field('recipient');
        if (!isAddress(recipient)) throw Error();
        tx = await wallet.prepare(index, operation === 'Exit' ? { type: 'exit', recipient } :
          { type: 'withdraw', amount, recipient });
      } else {
        const raw = JSON.parse(field('recipient'));
        const signer = field('signer');
        if (!isAddress(signer)) throw Error();
        const recipient = { scope: BigInt(raw.scope), ownerKey: BigInt(raw.ownerKey), viewingKey: raw.viewingKey,
          id: BigInt(raw.id), signature: raw.signature, signer: raw.signer };
        tx = await wallet.prepare(index, operation === 'Payment' ? { type: 'payment', amount, signer,
          recipient: { ...recipient, amount: BigInt(raw.amount), blinding: BigInt(raw.blinding),
            ciphertext: raw.ciphertext, authorization: raw.authorization } } :
          { type: operation, amount, recipient, signer, id: BigInt(field('id')), deadline: BigInt(field('deadline')), refund: sender });
      }
      signal.throwIfAborted();
      if (!window.confirm(`${operation} on local chain 31337 from ${sender} to ${tx.to}?`)) {
        setStatus('Cancelled.');
        return;
      }
      if (await client.getChainId() !== 31337) throw Error();
      signal.throwIfAborted();
      setSession(undefined);
      const hash = await anvil.request({ method: 'eth_sendTransaction', params: [{ ...tx, from: sender, gas: '0x1000000' }] });
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw Error();
      if (!signal.aborted) setStatus(`Confirmed ${hash}. Rescan before continuing.`);
    } catch {
      if (!signal.aborted) setStatus('Could not complete the action. Check Anvil, reviewer bitmap, note eligibility and terms. Rescan before retrying.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return <section className="cx-panel">
    <h3>Local Shield · Anvil 31337</h3>
    <p>Disposable tokens only. Amounts use base units. The first unlocked Anvil account pays gas and receives refunds.
      Funding and withdrawals are public. Released work cannot be refunded.</p>
    <p>Use a fresh random v4 secret for this deployment. Save it privately before depositing.
      Unlocking the legacy wallet cannot recover these notes.</p>
    <button className="cx-btn" disabled={busy || !!generated || !!current} onClick={() => setGenerated(newSparkSecret())}>Generate local recovery secret</button>
    {generated && <textarea aria-label="Save privately" readOnly value={generated} />}
    <form autoComplete="off" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      (event.currentTarget.elements.namedItem('recovery') as HTMLInputElement).value = '';
      (event.currentTarget.elements.namedItem('password') as HTMLInputElement).value = '';
      (event.currentTarget.elements.namedItem('backup') as HTMLInputElement).value = '';
      void run(form, true);
    }}>
      <label>V4 recovery secret <input type="password" name="recovery" autoComplete="off" pattern="0x[0-9a-fA-F]{64}" /></label>
      <details><summary>Or restore an encrypted v4 backup</summary>
        <label>Backup file <input type="file" name="backup" accept=".json" /></label>
        <label>Backup passphrase <input name="password" type="password" autoComplete="off" /></label>
      </details>
      <label>Reviewer bitmap <input name="bitmap" pattern="[01]*" placeholder="One bit per leaf" /></label>
      <label>Minimum approved leaves for spending <input name="minApproved" type="number" min="2" defaultValue="2" required /></label>
      <p>Approved leaves can belong to the same person. This count cannot guarantee anonymity.</p>
      <label><input type="checkbox" name="exit" /> Recovery without reviewer</label>
      <button className="cx-btn" disabled={busy}>Rescan</button>
    </form>
    <p role="status" style={{ overflowWrap: 'anywhere' }}>{status}</p>
    {current && <>
      <p>Approved set {current.wallet.approvedCount} · Available {String(current.wallet.available)} · Locked {String(current.wallet.locked)} · Awaiting review {String(current.wallet.awaitingApproval)}</p>
      <button className="cx-btn" disabled={busy} onClick={() => { setSession(undefined); setCard(undefined); }}>Lock local wallet</button>
      <form autoComplete="off" onSubmit={async event => {
        event.preventDefault();
        if (busy) return;
        const form = new FormData(event.currentTarget);
        event.currentTarget.reset();
        const password = String(form.get('password'));
        if (password !== form.get('confirm')) { setStatus('Backup passphrases differ.'); return; }
        setBusy(true);
        try {
          const file = await current.wallet.backup(password);
          const url = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
          const link = document.createElement('a');
          link.href = url;
          link.download = 'calyx-shield-v4-backup.json';
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setStatus('Keep the backup and passphrase separately. Test restoring before depositing.');
        } catch { setStatus('Backup failed. Use at least 12 non-padding characters.'); }
        finally { setBusy(false); }
      }}>
        <label>New backup passphrase <input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
        <label>Confirm passphrase <input name="confirm" type="password" autoComplete="new-password" required /></label>
        <button className="cx-btn" disabled={busy}>Download encrypted backup</button>
      </form>
      <form onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const id = BigInt(String(form.get('id')));
        setCard(undefined);
        setBusy(true);
        const request = form.get('amount') ? current.wallet.paymentRequest(id, BigInt(String(form.get('amount')))) :
          current.wallet.signedRecipient(id);
        void request.then(setCard).catch(() => setStatus('Check amount and use a positive ID below 2^92.'))
          .finally(() => setBusy(false));
      }}>
        <label>Fresh recipient ID <input required name="id" pattern="[1-9][0-9]*" /></label>
        <label>Payment amount (leave blank for Passes) <input name="amount" pattern="[1-9][0-9]*" /></label>
        <button className="cx-btn" disabled={busy}>Sign recipient details</button>
      </form>
      {card && <><label>Signed recipient JSON <textarea readOnly value={stringify(card)} /></label>
        <p>Share privately with one sender. A payment request reveals the amount and note opening.
          Confirm this signer separately: {card.signer}</p></>}
      {current.wallet.notes.map(n => <p key={n.index}>#{n.index} · {String(n.amount)} · {n.locked ? ['Gift', 'Work Payment', 'Payout'][Number(n.kind)] : 'Available'}</p>)}
      {current.wallet.exitCandidates.map(n => <p key={n.index}>#{n.index} · {String(n.amount)} · {n.inserted ? 'Inserted' : 'Needs insertion'}{n.locked && ' · Release required'}</p>)}
      <form onSubmit={event => { event.preventDefault(); void run(new FormData(event.currentTarget), false); }}>
        <fieldset disabled={busy} style={{ display: 'grid', gap: 10 }}>
          <select aria-label="Local action" value={operation} onChange={event => select(event.target.value as Operation)}>
            {operations.map(op => <option key={op}>{op}</option>)}
          </select>
          {!['Approve token', 'Deposit'].includes(operation) && <label>Note index <input required name="index" pattern="[0-9]+" /></label>}
          {(transfer || ack || ['Approve token', 'Deposit', 'Withdraw'].includes(operation)) && <label>Amount <input required name="amount" pattern="[1-9][0-9]*" /></label>}
          {(transfer || addressField) && <label>{addressField ? 'Public address' : 'Shield recipient JSON'} <textarea key={operation} required name="recipient" /></label>}
          {transfer && <label>Signer confirmed separately with recipient <input required name="signer" /></label>}
          {ack && <>
            <p>Enter the agreed terms. Acknowledging confirms you recovered the locked note. Release is still required.</p>
            <label>Requester <input required name="requester" /></label>
            <select aria-label="Expected work kind" name="kind"><option value="1">Work Payment</option><option value="2">Payout</option></select>
          </>}
          {(funding || ack) && <>
            <label>Pass ID <input required name="id" pattern="[1-9][0-9]*" /></label>
            <label>Deadline (Unix seconds) <input required name="deadline" pattern="[1-9][0-9]*" /></label>
          </>}
          <button className="cx-btn cx-btn-primary">Prepare {operation}</button>
        </fieldset>
      </form>
    </>}
  </section>;
}
