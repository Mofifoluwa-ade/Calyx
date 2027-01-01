'use client';

import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { MAX_BACKUP_BYTES, type PassVault } from '@/lib/passVault';

export function PassBackup({ vault, count, refresh }: { vault: PassVault; count: number; refresh: () => void }) {
  const [mode, setMode] = useState<'backup' | 'restore' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const password = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);

  async function submit() {
    if (busy || !mode) return;
    const phrase = password.current?.value ?? '';
    if (mode === 'backup' && (phrase.trim().length < 12 || phrase !== confirmation.current?.value)) {
      setMessage('Enter matching passphrases with at least 12 characters.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (mode === 'backup') {
        const contents = await vault.backup(phrase);
        if (!password.current) return;
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `calyx-passes-${Date.now()}.json`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
        setMessage('Download requested. Keep the passphrase separate and check that the file was saved.');
      } else {
        const selected = file.current?.files?.[0];
        if (!selected || selected.size > MAX_BACKUP_BYTES) {
          setMessage('Select a Calyx Pass backup up to 4 MiB.');
          return;
        }
        const added = await vault.restore(await selected.text(), phrase);
        refresh();
        setMessage(`${added} Pass record${added === 1 ? '' : 's'} restored. Existing duplicates were skipped.`);
      }
      setMode(null);
    } catch {
      setMessage(mode === 'backup' ? 'Could not export this vault. Check browser storage.' :
        'Restore failed. Check the file, passphrase, original wallet, selected network and available storage.');
    } finally {
      if (password.current) password.current.value = '';
      if (confirmation.current) confirmation.current.value = '';
      setBusy(false);
    }
  }

  return (
    <div style={{ margin: '12px 0' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="cx-btn cx-btn-ghost cx-btn-sm" disabled={busy || !count} type="button"
          onClick={() => { setMode('backup'); setMessage(''); }}>
          <Download size={16} /> Back up {count} Pass record{count === 1 ? '' : 's'}
        </button>
        <button className="cx-btn cx-btn-ghost cx-btn-sm" type="button" disabled={busy}
          onClick={() => { setMode('restore'); setMessage(''); }}>
          <Upload size={16} /> Restore backup
        </button>
      </div>
      {mode && (
        <form className="cx-stack" key={mode} style={{ marginTop: 12 }} onSubmit={e => { e.preventDefault(); void submit(); }}>
          <p style={{ fontSize: 15, color: 'var(--cx-muted)' }}>
            Backups include drafts and closed Passes for this wallet and network. Restore requires the same Shield keys.
            There is no recovery service for lost passphrases.
            {mode === 'restore' && ' Restore can replace damaged records with matching notes from this backup.'}
          </p>
          {mode === 'restore' && <label>Encrypted backup <input required ref={file} type="file" accept=".json,application/json" /></label>}
          <label>Backup passphrase
            <input className="cx-input" type="password" required ref={password} disabled={busy}
              autoComplete={mode === 'backup' ? 'new-password' : 'current-password'} placeholder="Enter your backup passphrase" />
          </label>
          {mode === 'backup' && <label>Confirm passphrase
            <input className="cx-input" required type="password" ref={confirmation} autoComplete="new-password"
              disabled={busy} placeholder="At least 12 characters" />
          </label>}
          <div>
            <button className="cx-btn cx-btn-primary cx-btn-sm" type="submit" disabled={busy}>
              {busy ? 'Working locally…' : mode === 'backup' ? 'Download encrypted file' : 'Decrypt and merge'}
            </button>
            <button type="button" className="cx-btn cx-btn-ghost cx-btn-sm" disabled={busy} onClick={() => setMode(null)}>Cancel</button>
          </div>
        </form>
      )}
      {message && <p role="status" style={{ fontSize: 15, marginTop: 8 }}>{message}</p>}
    </div>
  );
}
