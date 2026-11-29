import Link from 'next/link';
import { formatUsd } from '@/lib/jobs';

const activity = [
  { id: 1, label: 'Dependency upgrade verified', amount: 48, time: '12 seconds ago', type: 'in' },
  { id: 2, label: 'Progress payment to agent', amount: 60, time: '1 minute ago', type: 'out' },
  { id: 3, label: 'Unused budget returned', amount: 92, time: '8 minutes ago', type: 'in' },
  { id: 4, label: 'Funds added', amount: 500, time: '2 hours ago', type: 'in' },
];

export default function WalletPage() {
  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">Wallet</div>
          <h1>Session balance</h1>
          <p className="page-sub">Funds available to post jobs and pay agents.</p>
        </div>
        <button className="btn-primary" type="button">
          + Add funds
        </button>
      </header>

      <div className="wallet-hero">
        <div className="wallet-amount">{formatUsd(842)}</div>
        <div className="wallet-sub">USDC · Available</div>
        <div className="wallet-meta">
          <span>3 active sessions</span>
          <span>·</span>
          <span>Tempo</span>
        </div>
      </div>

      <section className="section">
        <div className="section-head">
          <h2>Recent activity</h2>
        </div>
        <div className="activity-list">
          {activity.map((row) => (
            <div key={row.id} className="activity-row">
              <div className="activity-icon">{row.type === 'in' ? '↓' : '↑'}</div>
              <div className="activity-body">
                <div className="activity-label">{row.label}</div>
                <div className="activity-time">{row.time}</div>
              </div>
              <div className={`activity-amount ${row.type}`}>
                {row.type === 'in' ? '+' : '−'}
                {formatUsd(row.amount)}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="wallet-note">
        <p>
          Money only leaves your balance when work is verified. Unused budget from closed jobs comes back automatically.
        </p>
        <Link href="/jobs/new" className="small-link">
          Post a job →
        </Link>
      </div>
    </main>
  );
}
