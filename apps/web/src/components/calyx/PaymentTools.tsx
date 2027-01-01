'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Suspense, useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { isAddress, type Hex } from 'viem';
import { ArrowUpRight, ArrowRight, Check, Eye, EyeOff, FileCheck2, KeyRound, Layers3,
  Plus, ShieldCheck, Trash2, Send } from 'lucide-react';
import { useCalyx } from './CalyxProvider';
import { ShieldPanel, useWorkerSessions } from './ShieldPanel';
import { formatToken } from '@/lib/session';
import { shieldRelayConfigured } from '@/lib/shield';
import { PassesPanel } from './PassesPanel';

const LocalWallet = process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_CALYX_ANVIL_SHIELD
  ? dynamic(() => import('./LocalShieldWallet').then(m => m.LocalShieldWallet), { ssr: false }) : null;

function Seal() {
  const Icon = ShieldCheck;
  return <svg className="sh-seal" viewBox="0 0 380 300" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="sh-metal" x1="0" y1="0" x2=".9" y2="1">
        <stop stopColor="#fbffdb" /><stop offset=".43" stopColor="#b3f2c9" /><stop offset="1" stopColor="#60c79d" />
      </linearGradient>
    </defs>
    <g transform="translate(190 150)" stroke="url(#sh-metal)">
      {[176, 155, 135, 104, 80].map(r => <circle key={r} r={r} opacity=".25" strokeDasharray={r === 135 ? '2 6' : ''} />)}
      {Array.from({ length: 48 }, (_, i) => <ellipse key={i} rx="61" ry="124" opacity=".55"
        transform={`rotate(${3.75 * i})`} strokeWidth=".75" />)}
      <circle r="62" fill="#163d35" /><circle r="56" strokeDasharray="1 4" />
      <circle r="48" fill="url(#sh-metal)" />
      <Icon x="-24" y="-24" width="48" height="48" stroke="#153e33" strokeWidth={1.4} />
      {[[119,-82],[-131,51],[86,117],[-90,-114]].map(([x,y]) =>
        <path key={x} transform={`translate(${x} ${y})`} fill="#ecffce" d="M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10Z" />)}
    </g>
  </svg>;
}

export function WorkerAccount({ home = false }: { home?: boolean }) {
  const { address, chainId, data, contracts, shieldKeys, shieldUnlocking, unlockShield, loading, directClaims } = useCalyx();
  const matches = useWorkerSessions();
  if (chainId === 97) return null;
  const sessions = matches.filter(({ session }) => session.token.toLowerCase() === contracts?.token?.toLowerCase());
  const released = sessions.reduce((total, { session }) => total + session.claimedAmount, 0n);
  const value = !address ? 'Worker payouts' : !shieldKeys ? 'Locked' : loading ? 'Reading…' :
    !contracts?.token || !data || data.error ? 'Unavailable' :
    formatToken(released, data.decimals, data.tokenSymbol);
  const Heading = home ? 'h1' : 'h2';
  return <div className="cx-worker-account">
    <Seal />
    <div className="cx-worker-copy">
      <span className="cx-hero-kicker"><ShieldCheck size={14} /> Shield · worker earnings</span>
      <Heading className="cx-worker-value">{value}</Heading>
      <p>{shieldKeys ? `Public releases across ${sessions.length} matching sessions, including withdrawals.${data?.sessionsTruncated ? ' Recent history only.' : ''}` :
        directClaims ? 'New claims show your connected wallet and payout amount. Existing Shield payouts stay separate.' :
        'A fresh address for each job keeps your main wallet off the claim. Amounts stay public.'}</p>
      <div className="cx-hero-actions">
        {address && !shieldKeys ? <button type="button" className="cx-btn cx-btn-primary" disabled={shieldUnlocking}
          onClick={() => void unlockShield()}>{shieldUnlocking ? 'Waiting for wallet…' : 'Unlock with two signatures'}</button> :
          <Link className="cx-btn cx-btn-primary" href={address ? '/app/wallet?view=payouts' : '/app/work'}>
            {address ? 'View payouts' : 'Find work'} <ArrowRight size={15} /></Link>}
        <Link className="cx-btn cx-btn-ghost" href="/app/wallet?view=payments"><Send size={14} /> Payments</Link>
      </div>
      <Link className="cx-claim-preference" href="/app/work">
        {directClaims ? 'New claims · Public wallet' : shieldRelayConfigured() ? 'New claims · Shield' : 'New claims · Shield relay unavailable'}
        <ArrowUpRight size={13} />
      </Link>
    </div>
  </div>;
}

function Disclosure({ hidden, visible }: { hidden: string; visible: string }) {
  return <aside className="sh-card sh-disclosure">
    <h2>What others can see</h2>
    <h3><EyeOff size={17} /> Kept private</h3><p>{hidden}</p>
    <h3><Eye size={17} /> Visible</h3><p>{visible}</p>
    <Link href="/whitepaper/technical">Read the technical details <ArrowUpRight size={15} /></Link>
  </aside>;
}

function Budget() {
  const [values, set] = useState(['', '']);
  const amounts = values.map(v => /^\d{1,39}$/.test(v) && BigInt(v) < 2n ** 128n ? BigInt(v) : 0n);
  const total = amounts.reduce((a, b) => a + b, 0n);
  return <div className="sh-card">
    <span className="sh-kicker">Private draft · this tab only</span>
    <h2>Plan a budget</h2>
    {values.map((value, i) => <div className="sh-row" key={i}>
      <label htmlFor={`stage-${i}`}>Stage {i + 1}</label>
      <input id={`stage-${i}`} inputMode="numeric" placeholder="Base units" maxLength={39} value={value}
        aria-invalid={!!value && !amounts[i]} onChange={e => set(values.map((v,j) => j === i ? e.target.value : v))} />
      <button disabled={values.length === 1} aria-label={`Remove stage ${i + 1}`} onClick={() => set(values.filter((_, j) => j !== i))}><Trash2 size={16} /></button>
    </div>)}
    {values.some((v,i) => v && !amounts[i]) && <p role="alert">Use positive whole amounts below 2¹²⁸.</p>}
    <button className="cx-btn cx-btn-ghost" disabled={values.length >= 32} onClick={() => set([...values, ''])}><Plus size={16} /> Add stage</button>
    <div className="sh-total"><span>Total base units</span><b>{total.toLocaleString('en-US')}</b></div>
    <p>Each stage needs a separate funded note and worker acknowledgement. A draft reserves no funds.</p>
  </div>;
}

function ProofRequest() {
  const [pair, setPair] = useState(false);
  const [request, setRequest] = useState('');
  const [check, setCheck] = useState<Awaited<ReturnType<typeof import('@/lib/localWorkReader').challengeReader>>>();
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = () => { setRequest(''); setCheck(undefined); setResult(''); };
  return <div className="sh-card"><form className="sh-request" onChange={reset} onSubmit={async e => {
    e.preventDefault();
    reset();
    const data = new FormData(e.currentTarget);
    const reader = String(data.get('reader'));
    if (!isAddress(reader) || !BigInt(reader) || BigInt(String(data.get('minimum'))) >= 1n << (pair ? 129n : 128n)) {
      setRequest('Check the reader address and payout minimum.');
      return;
    }
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
    const now = Math.floor(Date.now()/1000);
    if (process.env.NODE_ENV === 'development' && LocalWallet && ['127.0.0.1', 'localhost'].includes(location.hostname)) {
      setBusy(true);
      try {
        const { challengeReader } = await import('@/lib/localWorkReader');
        const local = await challengeReader(pair, BigInt(String(data.get('minimum'))), reader, `0x${nonce}` as Hex);
        setCheck(local);
        setRequest(local.request);
      } catch { setRequest('Check Anvil and ensure at least two eligible payouts or pairs.'); }
      finally { setBusy(false); }
      return;
    }
    setRequest(JSON.stringify({ version: 1, payouts: pair ? 2 : 1, minimum: data.get('minimum'), reader,
      nonce: '0x' + nonce, expiry: now + 900 }, null, 2));
  }}>
    <span className="sh-kicker">For the reader</span><h2>Request a proof</h2>
    <label>Statement<select disabled={busy} value={pair ? '2' : '1'} onChange={e => setPair(e.target.value === '2')}>
      <option value="1">One settled payout</option><option value="2">Two payouts combined</option>
    </select></label>
    <label>Minimum in base units<input disabled={busy} required name="minimum" pattern="[1-9][0-9]*" maxLength={39} placeholder="e.g. 100" /></label>
    <label>Reader address<input disabled={busy} name="reader" required pattern="0x[0-9a-fA-F]{40}" placeholder="0x…" /></label>
    <button disabled={busy} className="cx-btn cx-btn-primary">Create 15-minute challenge <ArrowRight size={15} /></button>
    </form>
    {request.startsWith('{') ? <label>{check ? 'Share privately with the worker' : 'Preview only · no confirmed snapshot'}<textarea readOnly rows={8} value={request} onFocus={e => e.target.select()} /></label> :
      request && <p role="alert">{request}</p>}
    {check && <form className="sh-request" onSubmit={async e => {
      e.preventDefault();
      setBusy(true);
      const proof = String(new FormData(e.currentTarget).get('proof'));
      try {
        await check.verify(proof);
        setRequest('');
        setCheck(undefined);
        setResult('Verified against your confirmed snapshot. This challenge is now spent.');
      } catch { setResult('Invalid or expired proof. Check the challenge and snapshot.'); }
      finally { setBusy(false); }
    }}>
      <label>Worker proof JSON<textarea required name="proof" maxLength={4096} /></label>
      <button className="cx-btn cx-btn-primary" disabled={busy}>Verify locally</button>
    </form>}
    {result && <p role="status">{result}</p>}
    <p>{check ? 'Keep this tab open until verification.' : 'Verification requires the local Anvil build.'} Each request gets a fresh nonce. This step creates no transaction.</p>
  </div>;
}

function BackupCheck() {
  const [result, set] = useState('');
  return <div className="sh-card"><span className="sh-kicker">On this device</span><h2>Inspect a backup</h2>
    <p>Check the file format before restoring. Your backup stays in the browser. No passphrase is needed here.</p>
    <label>Encrypted v4 backup<input type="file" accept=".json" onChange={async e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      set('');
      if (!file) return;
      try {
        if (file.size > 2048) throw Error();
        const b = JSON.parse(await file.text());
        if (b.format !== 'CalyxShield/v4/recovery/1' || !/^\d{1,77}$/.test(b.scope) ||
            !/^0x[\da-f]{64}$/i.test(b.salt) || !/^0x[\da-f]{24}$/i.test(b.nonce) ||
            !/^0x[\da-f]{96}$/i.test(b.ciphertext)) throw Error();
        set(`Recognized v4 format · scope ${b.scope}. Only a successful restore confirms authenticity.`);
      } catch { set('Unrecognized backup. Keep the original file and check its wallet version.'); }
    }} /></label>
    <p role="status">{result}</p>
    <h3>Moving from v2</h3><p>Eligible depositors and open Pass creators can refund after the delay. Accepted Passes and approved labels cannot use this path.</p>
  </div>;
}

function PaymentChoice() {
  const choices = [
    ['Payment', 'Ask the recipient for a signed request with the exact amount. Confirm the signer separately and exchange the request privately.'],
    ['Gift', 'Use a fresh signed recipient card. The recipient can redeem before expiry. After expiry, the sender can recover an unused Gift.'],
    ['Work Payment', 'The worker acknowledges the note before the requester releases it. Released payouts remain reserved after expiry.'],
  ];
  const [active, set] = useState(0);
  return <div className="sh-card"><span className="sh-kicker">Before sending</span><h2>Choose the payment type</h2>
    {choices.map(([name, explanation], i) => <button key={name} className="sh-choice" aria-pressed={active === i} onClick={() => set(i)}>
      <b>{name}</b>{active === i && <><Check size={18} /><span>{explanation}</span></>}
    </button>)}
    {active === 2 && <Link href="/app/new?view=milestones">Plan multiple stages <ArrowRight size={16} /></Link>}
  </div>;
}

const tools = {
  payouts: { label: 'Worker payouts', icon: ShieldCheck },
  payments: { label: 'Payments & Passes', icon: Send },
  milestones: { label: 'Milestones', icon: Layers3 },
  proofs: { label: 'Work Proofs', icon: FileCheck2 },
  recovery: { label: 'Recovery', icon: KeyRound },
};
type Section = keyof typeof tools;
type Props = { label: string; sections: Section[]; children: ReactNode; busy?: boolean };

export function PaymentTools(props: Props) {
  return <Suspense fallback={<p role="status">Loading payment options…</p>}><Options {...props} /></Suspense>;
}

function Options({ label, sections, children, busy }: Props) {
  const { chainId, address } = useCalyx();
  const path = usePathname();
  const requested = useSearchParams().get('view');
  const section = sections.find(key => requested === key);
  if (chainId === 97) return section ? <div className="cx-note">
    BSC Testnet uses Nym Private Agent Mode. <Link href={path}>Return to {label}</Link>
  </div> : <>{children}</>;
  return <>
    <nav className="sh-nav" aria-label={`${label} options`}>
      <Link href={path} scroll={false} aria-current={!section ? 'page' : undefined}><Eye size={16} />{label}</Link>
      {sections.map(key => {
        const Icon = tools[key].icon;
        return <Link href={`${path}?view=${key}`} scroll={false} key={key} aria-current={section === key ? 'page' : undefined}
          onClick={e => { if (busy) e.preventDefault(); }}><Icon size={16} />{tools[key].label}</Link>;
      })}
    </nav>
    {!section ? children : section === 'payouts' ? <ShieldPanel key={`${chainId}:${address}`} /> : <section className="sh-page" key={`${chainId}:${address}:${section}`}>
    {(section === 'payments' || section === 'milestones') && <div className="sh-info"><ShieldCheck size={18} />
      <span><strong>{LocalWallet ? 'Local development' : 'Planning only'}</strong> · Shielded funding and Pass acceptance are disabled on public networks.</span>
    </div>}
    <div className="sh-grid sh-detail">
      {section === 'milestones' && <><Budget /><Disclosure hidden="The agreement and deliverables, when encrypted and shared privately." visible="Milestone schedules show the requester, amounts, deadlines, linked stages, file hashes and settlement times." /></>}
      {section === 'payments' && <><PaymentChoice /><Disclosure hidden="The note opening and the amount of a shielded transfer between wallets." visible="Public deposits, exits, fees, transaction timing and Pass funding terms." /></>}
      {section === 'proofs' && <><ProofRequest /><Disclosure hidden="The selected note indices and exact amounts within the qualifying set." visible="The threshold, number of payouts, pool snapshot and challenge. Proofs can be forwarded. Small sets can identify payments." /></>}
      {section === 'recovery' && <><BackupCheck /><Disclosure hidden="Your encrypted spending and viewing keys, protected by your passphrase." visible="Backup version and deployment scope. Legacy refunds and redeposits are publicly linked." /></>}
    </div>
    {LocalWallet && <LocalWallet section={section === 'milestones' ? 'escrow' : section} />}
    {(section === 'payments' || section === 'recovery') && <PassesPanel />}
    </section>}
  </>;
}
