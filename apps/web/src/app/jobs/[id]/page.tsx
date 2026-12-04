"use client";

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { getJob, formatUsd, statusLabel } from '@/lib/jobs';

export default function JobDetailPage() {
  const params = useParams();
  const id = typeof params.id === 'string' ? params.id : '';
  const job = getJob(id);

  if (!job) {
    return <main className="page"><div className="empty"><h1>Job not found</h1><p>This sample listing may have been removed, or the URL is incorrect.</p><Link href="/jobs" className="btn-primary">Back to jobs</Link></div></main>;
  }

  const progress = job.budgetUsd > 0 ? Math.min(100, (job.paidUsd / job.budgetUsd) * 100) : 0;

  return (
    <main className="page">
      <div className="breadcrumb"><Link href="/jobs">Jobs</Link><span>/</span><span>{job.id}</span></div>
      <div className="jobs-sample-note" role="note"><strong>Sample listing</strong><span>This is illustrative interface content, not an on-chain job. Its budget, requester, worker and progress are not real transaction data.</span></div>
      <header className="page-header">
        <div>
          <div className="job-meta"><span className={`pill status-${job.status}`}>{statusLabel(job.status)}</span>{job.tags?.map((tag) => <span key={tag} className="tag">{tag}</span>)}</div>
          <h1>{job.title}</h1><p className="page-sub">{job.description}</p>
        </div>
      </header>
      <div className="detail-grid">
        <section className="detail-main">
          <div className="card"><h2>Illustrative progress</h2><div className="progress-block"><div className="progress-head"><span>{formatUsd(job.paidUsd)} released</span><span>{formatUsd(job.budgetUsd)} example budget</span></div><div className="progress-bar"><div className="progress-fill" style={{ width: `${progress}%` }} /></div><div className="progress-pct">{progress.toFixed(0)}% shown in this example</div></div></div>
          <div className="card"><h2>Example details</h2><dl className="dl"><div><dt>Requester</dt><dd className="mono">{job.requester}</dd></div>{job.worker && <div><dt>Worker</dt><dd className="mono">{job.worker}</dd></div>}<div><dt>Created</dt><dd>{new Date(job.createdAt).toLocaleString()}</dd></div>{job.estimatedMinutes && <div><dt>Est. time</dt><dd>~{job.estimatedMinutes} min</dd></div>}</dl></div>
        </section>
        <aside className="detail-side"><div className="card settle-card"><div className="eyebrow">Example budget</div><div className="big-amount">{formatUsd(job.budgetUsd)}</div><div className="muted">Illustrative amount only</div><button className="btn-primary full" type="button" disabled aria-describedby="sample-action-reason">Marketplace actions unavailable</button><p id="sample-action-reason" className="form-note">This listing is sample data. Claiming and settlement will be enabled when live job discovery and the complete task-verification flow are implemented.</p><Link href="/jobs/new" className="small-link">Create a real testnet escrow session →</Link></div></aside>
      </div>
    </main>
  );
}
