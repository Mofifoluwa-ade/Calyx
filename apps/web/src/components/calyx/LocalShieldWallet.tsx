'use client';

import { useEffect, useState } from 'react';
import { createPublicClient, createWalletClient, encodeFunctionData, http, isAddress, parseAbi, type Address, type Hex } from 'viem';
import { openLocalShieldWallet, parseWorkRequest } from '@/lib/shieldSpend';
import { conditionalDeadlineHash } from '@/lib/conditionalEscrow';
import { submitShieldAction } from '@/lib/shield';
import { localSponsorConfigured } from '@/lib/shieldRelayConfig';
import { openWorkFile, sealWorkFile } from '@usecalyx/shield-sdk/sparkWork';
import { newSparkSecret, restoreSparkSecret, sparkKeys, type SignedRecipient } from '@usecalyx/shield-sdk/sparkKeys';

const transport = http('http://127.0.0.1:8545', { retryCount: 0, fetchOptions: { redirect: 'error', credentials: 'omit' } });
const client = createPublicClient({ transport });
const anvil = createWalletClient({ transport });
const escrowController = (process.env.NEXT_PUBLIC_CALYX_ANVIL_SHIELD ?? '').split(',')[6];
const conditionalActions = ['Fund confidential job', 'Accept confidential job', 'Release confidential job', 'Refund confidential job'] as const;
const operations = ['Approve token', 'Deposit', 'Payment', 'Gift', 'Work Payment', 'Payout', 'Redeem',
  ...conditionalActions,
  'Withdraw', 'Acknowledge', 'Sign schedule', 'Register schedule', 'Submit milestone', 'Consent to arbitrator', 'Appoint arbitrator', 'Issue ruling',
  'Release', 'Refund', 'Insert mature note', 'Exit', 'Migrate v2', 'Work Proof'] as const;
type Operation = typeof operations[number];
function isConditional(operation: Operation): operation is typeof conditionalActions[number] {
  return conditionalActions.some(name => name === operation);
}
type Wallet = Awaited<ReturnType<typeof openLocalShieldWallet>>;
const stringify = (value: unknown) => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? String(v) : v);
function newDeadlineSalt(): Hex {
  while (true) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const salt = `0x${Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')}` as Hex;
    if (BigInt(salt) !== 0n) return salt;
  }
}

// Local Anvil signs public transactions. V4 never consumes a v1 wallet signature.
const actions = {
  payments: ['Payment', 'Approve token', 'Deposit', 'Gift', 'Redeem', 'Withdraw', 'Refund'],
  escrow: [...(escrowController ? conditionalActions : []), 'Work Payment', 'Payout', 'Acknowledge', 'Sign schedule', 'Register schedule', 'Consent to arbitrator', 'Appoint arbitrator', 'Submit milestone', 'Issue ruling', 'Release', 'Redeem', 'Refund'],
  proofs: ['Work Proof'],
  recovery: ['Migrate v2', 'Insert mature note', 'Exit'],
} as const satisfies Record<string, readonly Operation[]>;
export function LocalShieldWallet({ section }: { section: keyof typeof actions }) {
  const [generated, setGenerated] = useState<Hex>();
  const [card, setCard] = useState<SignedRecipient>();
  const [session, setSession] = useState<{
    wallet: Wallet; sender: Address; token: Address; pool: Address; controller: AbortController;
  }>();
  const [controller, setController] = useState<AbortController>();
  const [status, setStatus] = useState('');
  const [salt, setSalt] = useState('');
  const [busy, setBusy] = useState(false);
  const [operation, select] = useState<Operation>(actions[section][0]);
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
  const schedule = operation === 'Sign schedule' || operation === 'Register schedule';
  const sponsorable = ['Payment', 'Redeem', 'Withdraw', 'Exit'].includes(operation);
  const addressField = operation === 'Withdraw' || operation === 'Exit';
  const conditional = isConditional(operation);
  const opening = operation === 'Fund confidential job';
  const needsReview = opening || transfer || ack || operation === 'Redeem' || operation === 'Withdraw';
  const choices = current && needsReview
    ? current.wallet.notes.filter(note => ack ? note.locked && note.kind !== 0n :
      operation === 'Redeem' ? note.locked : !note.locked)
    : current && (operation === 'Exit' || operation === 'Insert mature note')
      ? current.wallet.exitCandidates.filter(note => note.inserted === (operation === 'Exit'))
      : undefined;
  async function run(form: FormData, scan: boolean) {
    if (!controller || busy) return;
    const { signal } = controller;
    const field = (key: string) => String(form.get(key) ?? '').trim();
    setBusy(true);
    setStatus(scan ? 'Reading confirmed events…' : 'Preparing transaction locally…');
    try {
      if (await client.getChainId() !== 31337) throw Error();
      const accounts = await anvil.getAddresses();
      const [sender] = accounts;
      let payer = sender;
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
      let detail = '';
      let jobId = '';
      if (conditional) {
        const worker = accounts[2];
        if (!worker || !isAddress(escrowController)) throw Error();
        const terms = { worker, requester: sender, amount, deadline: BigInt(field('deadline')), salt: field('salt') as Hex };
        const deadlineHash = conditionalDeadlineHash(terms.deadline, terms.salt);
        const action = operation === 'Accept confidential job' ? 'accept' :
          operation === 'Release confidential job' ? 'release' :
          operation === 'Refund confidential job' ? 'refund' : null;
        if (opening) {
          const raw = JSON.parse(field('recipient'));
          const signer = field('signer');
          if (!isAddress(signer)) throw Error();
          setStatus('Proving payout and refund locally…');
          const funded = await wallet.fundConditional(escrowController, index, {
            scope: BigInt(raw.scope), ownerKey: BigInt(raw.ownerKey), id: BigInt(raw.id), signer: raw.signer,
            signature: raw.signature, viewingKey: raw.viewingKey, amount: BigInt(raw.amount), blinding: BigInt(raw.blinding),
            ciphertext: raw.ciphertext, authorization: raw.authorization,
          }, signer, terms);
          tx = { to: funded.to, data: funded.data };
          jobId = funded.id;
          detail = `Recipient signer: ${signer}. Share deadline ${terms.deadline} and salt ${terms.salt} privately. `;
        } else {
          if (!action) throw Error();
          if (action === 'accept') payer = worker;
          jobId = field('job');
          tx = await wallet.conditional(escrowController, jobId as Hex, action, terms);
        }
        detail += `Job ${jobId}. Public requester ${sender}, worker ${worker}. Hidden deadline commitment ${deadlineHash}. `;
        if (action === 'accept') detail += 'Deadline verified privately against that commitment; acceptance does not reveal it. ';
        else if (action === 'release' || action === 'refund') detail += `Reveals deadline ${terms.deadline} and salt ${terms.salt} with this settlement. `;
      } else if (operation === 'Work Proof') {
        const second = field('second') ? Number(field('second')) : undefined;
        let request;
        try {
          request = parseWorkRequest(field('request'), wallet.workBlock, second !== undefined);
          if (second === index) throw Error();
        } catch {
          setStatus('Check the reader’s JSON, confirmed block and number of distinct payouts selected.');
          return;
        }
        const { minimum, challenge } = request;
        if (!window.confirm(`Prove ${second === undefined ? 'one payout' : 'two payouts combined'} reached ${minimum} base units for ${challenge.reader}? The proof can be forwarded.`)) {
          setStatus('Cancelled.');
          return;
        }
        setStatus('Generating Work Proof locally…');
        const proof = await wallet.proveWork(index, minimum, challenge, second);
        setStatus(stringify(proof));
        return;
      } else if (operation === 'Migrate v2') {
        const [, , , legacy, passes, adapter] = (process.env.NEXT_PUBLIC_CALYX_ANVIL_SHIELD ?? '').split(',');
        if (!isAddress(legacy) || !isAddress(passes) || !isAddress(adapter)) throw Error();
        const step = await wallet.migrate({ legacy, passes, adapter, account: sender, index: BigInt(field('index')),
          passId: field('pass') ? BigInt(field('pass')) : undefined });
        if (step.step === 'complete') { setStatus('Migration already confirmed.'); return; }
        if (step.step === 'wait') { setStatus(`Refund available at chain timestamp ${step.ready}.`); return; }
        detail = `${step.step} for deposit #${index}, ${step.amount} units. Publicly linked via ${adapter}. `;
        tx = step;
      } else if (schedule) {
        const requester = operation === 'Sign schedule' ? field('requester') : sender;
        if (!isAddress(requester)) throw Error();
        const result = await wallet.schedule(requester, field('commitment') as Hex,
          field('indices').split(',').map(Number), operation === 'Register schedule' ? JSON.parse(field('signatures')) : undefined);
        if (result.signed) {
          if (window.confirm(`Sign terms ${field('commitment')} with ${requester}?\n${stringify(result.schedule)}`)) {
            setStatus(`Share these schedule signatures privately: ${stringify(result.signed)}`);
          } else setStatus('Cancelled.');
          return;
        }
        tx = result;
      } else if (operation === 'Consent to arbitrator' || operation === 'Appoint arbitrator') {
        const judge = field('judge');
        if (!isAddress(judge) || !BigInt(judge) || judge.toLowerCase() === sender.toLowerCase()) throw Error();
        detail = `Allow ${judge} to decide stage #${index} after submission. `;
        if (operation === 'Consent to arbitrator') {
          if (!window.confirm(detail)) { setStatus('Cancelled.'); return; }
          setStatus(`Share this consent with the requester: ${await wallet.consent(index, judge)}`);
          return;
        }
        tx = wallet.appoint(index, judge, field('signature') as Hex);
      } else if (operation === 'Issue ruling') {
        const workerWins = field('award') === 'worker';
        const { judge, ...ruling } = await wallet.rule(index, workerWins, field('decision') as Hex);
        const account = accounts.find(a => a.toLowerCase() === judge.toLowerCase());
        if (!account) throw Error();
        payer = account;
        tx = ruling;
        detail = `Final decision for stage #${index}: ${workerWins ? 'release to worker' : 'refund requester at expiry'}. `;
      } else if (operation === 'Submit milestone') {
        tx = await wallet.submit(index, field('commitment') as Hex);
        detail = `Submit ${field('commitment')} for #${index} once. `;
      } else if (operation === 'Approve token') {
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
      const sponsored = form.has('sponsor');
      if (sponsored && (!sponsorable || tx.to.toLowerCase() !== pool.toLowerCase() || !localSponsorConfigured())) throw Error();
      if (amount) detail += `Amount: ${amount} base units. `;
      if (transfer) detail += `Recipient signer: ${field('signer')}. `;
      if (addressField) detail += `Public recipient: ${field('recipient')}. `;
      if (funding) detail += `Public deadline: ${field('deadline')}. Refund address: ${sender}. `;
      if (sponsored) detail += 'Zero token fee. The local gateway sees the transaction. ';
      if (!window.confirm(`${detail}${operation} on local chain 31337 ${sponsored ? 'through the OHTTP sponsor' : `from ${payer}`} to ${tx.to}?`)) {
        setStatus('Cancelled.');
        return;
      }
      if (await client.getChainId() !== 31337) throw Error();
      if (needsReview) await wallet.checkReview();
      signal.throwIfAborted();
      setSession(undefined);
      const hash = sponsored
        ? (await submitShieldAction({ kind: 'shield-v4', chainId: 31337, pool, data: tx.data })).txHash
        : await anvil.request({ method: 'eth_sendTransaction', params: [{ ...tx, from: payer, gas: '0x1000000' }] });
      if (sponsored) {
        const confirmed = await client.getTransaction({ hash });
        if (confirmed.to?.toLowerCase() !== pool.toLowerCase() || confirmed.input.toLowerCase() !== tx.data.toLowerCase()) throw Error();
      }
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw Error();
      if (!signal.aborted) setStatus(`Confirmed ${hash}.${jobId ? ` Job ID: ${jobId}.` : ''} Rescan before continuing.`);
    } catch (error) {
      if (!signal.aborted) setStatus(error instanceof Error && error.message === 'Review changed or expired. Rescan before proving.'
        ? 'Review changed or expired. Ask for the latest reviewer bitmap and rescan.'
        : 'Could not complete the action. Check Anvil, reviewer bitmap, note eligibility and terms. Rescan before retrying.');
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return <section className="sh-local">
    <h3>Local Shield · Anvil 31337</h3>
    <p>Disposable tokens only. Amounts use base units. The first unlocked Anvil account normally pays gas.
      Funding and withdrawals are public. Released work cannot be refunded.</p>
    {escrowController && section === 'escrow' && <div className="sh-info">
      <span><strong>Confidential amount and hidden deadline · single job experiment</strong><br />
        The payout and refund are encrypted notes. Addresses and outcome stay public. The deadline stays behind a commitment while open and is revealed at release or refund.
        Deposits and withdrawals can reveal the amount. Save the job ID, deadline salt and your recovery secret separately.</span>
    </div>}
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
      <label><input type="checkbox" name="exit" defaultChecked={section === 'proofs' || section === 'recovery'} /> Scan without reviewer (no ordinary spending)</label>
      <button className="cx-btn" disabled={busy}>Rescan</button>
    </form>
    <p role="status" style={{ overflowWrap: 'anywhere' }}>{status}</p>
    {current && <>
      {section === 'proofs' && <div>
        <h3>Your settled payouts</h3>
        {current.wallet.mySettlements.length === 0 && <p>No settled payouts found for this recovery secret.</p>}
        {current.wallet.mySettlements.map(s => <p key={s.index}>Note #{s.index} · {String(s.amount)} base units</p>)}
      </div>}
      {current.wallet.review ? <div>
        <h3>Reviewer snapshot</h3>
        <p>{current.wallet.approvedCount} of {current.wallet.review.size} reviewed leaves approved · Minimum {current.wallet.review.minimum}</p>
        <p>Valid until {String(current.wallet.review.until)} on the Anvil clock. Rescan if the review changes.</p>
        {current.wallet.approvedCount < current.wallet.review.minimum &&
          <p role="alert">Too few approved leaves for ordinary spending.</p>}
      </div> : <p>Recovery scan · ordinary spending is disabled. No reviewer decisions were loaded.</p>}
      <h3>Confirmed balances · base units at scan</h3>
      <p>Eligible for payments {String(current.wallet.available)} · Approved and locked {String(current.wallet.locked)} ·
        {' '}{current.wallet.review ? 'Awaiting approval' : 'Approval unknown'} {String(current.wallet.awaitingApproval)} · Pending {String(current.wallet.pending)}</p>
      {current.wallet.belowFloor > 0n && <p>Approved but below the privacy minimum: {String(current.wallet.belowFloor)}</p>}
      <button className="cx-btn" disabled={busy} onClick={() => { setSession(undefined); setCard(undefined); setStatus(''); }}>Lock local wallet</button>
      {section === 'recovery' && <form autoComplete="off" onSubmit={async event => {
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
      </form>}
      {(section === 'payments' || section === 'escrow') && <form onSubmit={event => {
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
      </form>}
      {card && <><label>Signed recipient JSON <textarea readOnly value={stringify(card)} /></label>
        <p>Share privately with one sender. A payment request reveals the amount and note opening.
          Confirm this signer separately: {card.signer}</p></>}
      {section === 'recovery' && current.wallet.exitCandidates.map(n => <p key={n.index}>#{n.index} · {String(n.amount)} · {n.inserted ? 'Inserted' : 'Needs insertion'}{n.locked && ' · Release required'}</p>)}
      {section === 'escrow' && <details>
        <summary>Encrypt or check a milestone file</summary>
        <p>Keep the key separately from the file. Share both privately. Only the encrypted file hash belongs on-chain.
          A wallet backup cannot restore file keys.</p>
        <form autoComplete="off" onSubmit={async event => {
          event.preventDefault();
          if (busy) return;
          const data = new FormData(event.currentTarget);
          event.currentTarget.reset();
          setBusy(true);
          setStatus('');
          try {
            const file = data.get('work');
            if (!(file instanceof File) || !file.size || file.size > 16 * 1024 * 1024) throw Error();
            const config = { chainId: 31337, pool: current.pool, token: current.token };
            const bytes = new Uint8Array(await file.arrayBuffer());
            current.controller.signal.throwIfAborted();
            const key = String(data.get('key')) as Hex;
            const hash = String(data.get('hash')) as Hex;
            if (!!key !== !!hash || (!key && bytes.length + 28 > 16 * 1024 * 1024)) throw Error();
            const sealed = key ? undefined : sealWorkFile(config, bytes);
            const output = sealed?.file ?? openWorkFile(config, bytes, key, hash);
            const url = URL.createObjectURL(new Blob([new Uint8Array(output)], { type: 'application/octet-stream' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = sealed ? 'work.calyx' : 'verified-work.bin';
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            setStatus(sealed ? `Encrypted file hash: ${sealed.commitment} · Private file key: ${sealed.key}` :
              'File hash and encryption verified. Check the contents before release.');
          } catch { setStatus('Check the file size, encryption key, hash and pool.'); }
          finally { setBusy(false); }
        }}>
          <label>File (up to 16 MiB including encryption overhead) <input type="file" name="work" required /></label>
          <p>Leave both fields blank to encrypt. To decrypt, enter both.</p>
          <label>File key <input name="key" type="password" pattern="0x[0-9a-fA-F]{64}" /></label>
          <label>Expected encrypted file hash <input name="hash" pattern="0x[0-9a-fA-F]{64}" /></label>
          <button className="cx-btn" disabled={busy}>Process file locally</button>
        </form>
      </details>}
      <form onSubmit={event => { event.preventDefault(); void run(new FormData(event.currentTarget), false); }}>
        <fieldset disabled={busy} style={{ display: 'grid', gap: 10 }}>
          <select aria-label="Local action" value={operation} onChange={event => select(event.target.value as Operation)}>
            {actions[section].map(op => <option key={op}>{op}</option>)}
          </select>
          {conditional && <>
            <p>Single job · Anvil only. The amount stays inside the notes. The first and third Anvil accounts act as requester and worker.
              Addresses, timing and outcome are public. The deadline stays hidden while open and is revealed at release or refund. No milestones or arbitration.</p>
            <p>Use separate recovery secrets. Share the deadline and salt privately; the worker checks the on-chain commitment before accepting.
              Release before expiry pays the worker. After expiry, only an unreleased job can be refunded.</p>
            {!opening && <label>Job ID<input required name="job" pattern="0x[0-9a-fA-F]{64}" /></label>}
            <label>Agreed deadline (Unix seconds)<input required name="deadline" pattern="[1-9][0-9]*" /></label>
            <label>Deadline salt (32-byte hex, share privately)<input required name="salt" pattern="0x[0-9a-fA-F]{64}" value={salt} onChange={event => setSalt(event.target.value)} /></label>
            <button type="button" className="cx-btn" onClick={() => setSalt(newDeadlineSalt())}>Generate deadline salt</button>
          </>}
          {choices ? <label>Source note · base units
            <select key={operation} required name="index" defaultValue="">
              <option value="" disabled>{choices.length ? 'Choose one note' : 'No matching notes in this scan'}</option>
              {choices.map(note => <option key={note.index} value={note.index}>
                #{note.index} · {String(note.amount)} · {note.locked ? 'kind' in note ?
                  ['Gift', 'Work Payment', 'Payout'][Number(note.kind)] : 'Work · release required' : 'Unlocked'}
              </option>)}
            </select>
            <small>{opening || transfer || operation === 'Withdraw' ? 'One note must cover the amount.' :
              'Release, deadline and maturity rules still apply.'}</small>
          </label> : !conditional && !schedule && !['Approve token', 'Deposit', 'Work Proof'].includes(operation) && <label>{operation === 'Migrate v2' ? 'Legacy deposit' : 'Note'} index <input required name="index" pattern="[0-9]+" /></label>}
          {operation === 'Migrate v2' && <>
            <p>Refund, approve and redeposit in separate public transactions. Rescan after each step. Accepted Passes and approved labels cannot migrate.</p>
            <label>Legacy Pass ID (blank for direct deposits) <input name="pass" pattern="[0-9]+" /></label>
          </>}
          {operation === 'Work Proof' && <>
            <p>Use the original settled work note index. Agree on snapshot {current.wallet.workBlock} with the reader.
              At least two payouts or two different pairs must qualify. A small set or repeated requests can identify your payment. The proof can be forwarded.</p>
            <label>Reader challenge JSON<textarea required name="request" maxLength={2048} rows={5} /></label>
            {['index', 'second'].map((name, i) => <label key={name}>{i ? 'Second payout' : 'Settled payout'}
              <select name={name} required={!i} defaultValue="">
                <option value="">{i ? 'None · one payout only' : 'Choose a payout'}</option>
                {current.wallet.mySettlements.map(s => <option key={s.index} value={s.index}>#{s.index} · {String(s.amount)} base units</option>)}
              </select>
            </label>)}
          </>}
          {schedule && <>
            <p>Use acknowledged Work Payments or Payouts. The ordered indices and total budget become public.</p>
            <label>Ordered note indices <input required name="indices" pattern="[0-9]+(,[0-9]+)*" placeholder="4,6" /></label>
            {operation === 'Sign schedule' ? <label>Requester <input required name="requester" /></label> :
              <label>Worker signatures (JSON array) <textarea required name="signatures" /></label>}
          </>}
          {(schedule || operation === 'Submit milestone') && <label>Encrypted {schedule ? 'agreement' : 'deliverable'} hash
            <input required name="commitment" pattern="0x[0-9a-fA-F]{64}" /></label>}
          {(operation === 'Consent to arbitrator' || operation === 'Appoint arbitrator') && <>
            <p>Optional before submission. Both parties must agree. The arbitrator can release the payout or reserve a refund until expiry. This appointment cannot be changed.</p>
            <label>Arbitrator address on Anvil <input required name="judge" pattern="0x[0-9a-fA-F]{40}" /></label>
            {operation === 'Appoint arbitrator' && <label>Worker consent signature <input required name="signature" pattern="0x[0-9a-fA-F]{130}" /></label>}
          </>}
          {operation === 'Issue ruling' && <>
            <p>Anvil simulates the appointed arbitrator with its unlocked account. Rulings are final.</p>
            <label>Encrypted ruling hash <input required name="decision" pattern="0x[0-9a-fA-F]{64}" /></label>
            <label>Decision <select name="award" required defaultValue=""><option disabled value="">Choose outcome</option>
              <option value="worker">Release to worker</option><option value="refund">Refund requester at expiry</option></select></label>
          </>}
          {(conditional || transfer || ack || ['Approve token', 'Deposit', 'Withdraw'].includes(operation)) && <label>Amount <input required name="amount" pattern="[1-9][0-9]*" /></label>}
          {(opening || transfer || addressField) && <label>{addressField ? 'Public address' : opening ? 'Signed payment request JSON' : 'Shield recipient JSON'} <textarea key={operation} required name="recipient" /></label>}
          {(opening || transfer) && <label>Signer confirmed separately with recipient <input required name="signer" /></label>}
          {ack && <>
            <p>Enter the agreed terms. Acknowledging confirms you recovered the locked note. Release is still required.</p>
            <label>Requester <input required name="requester" /></label>
            <select aria-label="Expected work kind" name="kind"><option value="1">Work Payment</option><option value="2">Payout</option></select>
          </>}
          {(funding || ack) && <>
            <label>Pass ID <input required name="id" pattern="[1-9][0-9]*" /></label>
            <label>Deadline (Unix seconds) <input required name="deadline" pattern="[1-9][0-9]*" /></label>
          </>}
          {sponsorable && <label><input type="checkbox" name="sponsor" disabled={!localSponsorConfigured()} />
            Sponsor gas through OHTTP {localSponsorConfigured() ? '(no direct fallback)' : '(local relay unavailable)'}</label>}
          <button className="cx-btn cx-btn-primary" disabled={choices?.length === 0 || (needsReview && !current.wallet.meetsFloor)}>Prepare {operation}</button>
        </fieldset>
      </form>
    </>}
  </section>;
}
