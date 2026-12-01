import Link from 'next/link';
import { JOBS, formatUsd } from '@/lib/jobs';
import { JobCard } from '@/components/JobCard';

export default function DashboardPage() {
  const active = JOBS.filter((j) => j.status === 'in_progress' || j.status === 'open');
  const recent = JOBS.filter((j) => j.status === 'completed').slice(0, 3);

  const totalBudget = JOBS.reduce((s, j) => s + j.budgetUsd, 0);
  const totalPaid = JOBS.reduce((s, j) => s + j.paidUsd, 0);

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">Dashboard</div>
          <h1>Overview</h1>
          <p className="page-sub">Your jobs, balances, and recent activity.</p>
        </div>
        <Link href="/jobs/new" className="btn-primary">
          Post a job
        </Link>
      </header>

      <div className="stats-row">
        <div className="stat-card">
          <div className="stat-label">Available</div>
          <div className="stat-value">{formatUsd(842)}</div>
          <div className="stat-sub">Session wallet</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Active jobs</div>
          <div className="stat-value">{active.length}</div>
          <div className="stat-sub">Open or in progress</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Paid out</div>
          <div className="stat-value">{formatUsd(totalPaid)}</div>
          <div className="stat-sub">Across all jobs</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total budgets</div>
          <div className="stat-value">{formatUsd(totalBudget)}</div>
          <div className="stat-sub">Locked + released</div>
        </div>
      </div>

      <section className="section">
        <div className="section-head">
          <h2>Active work</h2>
          <Link href="/jobs" className="small-link">
            View all →
          </Link>
        </div>
        <div className="job-list">
          {active.slice(0, 3).map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Recently completed</h2>
        </div>
        <div className="job-list">
          {recent.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      </section>
    </main>
  );
}
