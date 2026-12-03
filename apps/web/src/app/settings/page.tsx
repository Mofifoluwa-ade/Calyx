import { SettingsView } from '@/components/SettingsView';

export default function SettingsPage() {
  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">Preferences</div>
          <h1>Settings</h1>
          <p className="page-sub">Manage your connected wallet and the testnet used by Calyx.</p>
        </div>
      </header>
      <SettingsView />
    </main>
  );
}
