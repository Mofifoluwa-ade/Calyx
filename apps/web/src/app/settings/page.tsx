import Link from 'next/link';

export default function SettingsPage() {
  return (
    <main className="page">
      <header className="page-header">
        <div><div className="eyebrow">Preferences</div><h1>Settings</h1><p className="page-sub">Manage your app preferences and network connection.</p></div>
      </header>
      <section className="settings-card">
        <div><span className="settings-icon" aria-hidden="true">◈</span><div><h2>Network</h2><p>Choose the test network used for dashboard activity.</p></div></div>
        <Link href="/dashboard" className="btn-primary">Manage network</Link>
      </section>
      <section className="settings-card">
        <div><span className="settings-icon" aria-hidden="true">◎</span><div><h2>Wallet</h2><p>Connect and review your wallet activity.</p></div></div>
        <Link href="/wallet" className="btn-primary">Open wallet</Link>
      </section>
    </main>
  );
}
