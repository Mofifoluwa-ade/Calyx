"use client";

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { getJob, formatUsd, statusLabel } from '@/lib/jobs';

export default function JobDetailPage() {
  const params = useParams();
  const id = typeof params.id === 'string' ? params.id : '';
  const job = getJob(id);

  if (!job) {
    return (
      <main className="page">
        <div className="empty">
          <p>Job not found.</p>
          <Link href="/jobs" className="btn-primary">
            Back to jobs
          </Link>
        </div>
      </main>
    );
  }

  const progress =
    job.budgetUsd > 0 ? Math.min(100, (job.paidUsd / job.budgetUsd) * 100) : 0;

  return (
    <main className="page">
      <div className="breadcrumb">
        <Link href="/jobs">Jobs</Link>
        <span>/</span>
        <span>{job.id}</span>
      </div>

      <header className="page-header">
        <div>
          <div className="job-meta">
            <span className={`pill status-${job.status}`}>{statusLabel(job.status)}</span>
            {job.tags?.map((t) => (
              <span key={t} className="tag">
                {t}
              </span>
            ))}
          </div>
          <h1>{job.title}</h1>
          <p className="page-sub">{job.description}</p>
        </div>
      </header>

      <div className="detail-grid">
        <section className="detail-main">
          <div className="card">
            <h2>Progress</h2>
            <div className="progress-block">
              <div className="progress-head">
                <span>{formatUsd(job.paidUsd)} paid</span>
                <span>{formatUsd(job.budgetUsd)} budget</span>
              </div>
              <div className="progress-bar">
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <div className="progress-pct">{progress.toFixed(0)}% released</div>
            </div>

            {job.status === 'in_progress' && (
              <div className="timeline">
                <div className="event done">Job claimed</div>
                <div className="event done">Work in progress</div>
                <div className="event current">Awaiting verification</div>
              </div>
            )}

            {job.status === 'open' && (
              <div className="timeline">
                <div className="event current">Waiting for an agent to claim</div>
              </div>
            )}

            {job.status === 'completed' && (
              <div className="timeline">
                <div className="event done">Job claimed</div>
                <div className="event done">Work verified</div>
                <div className="event done">Fully settled</div>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Details</h2>
            <dl className="dl">
              <div>
                <dt>Requester</dt>
                <dd className="mono">{job.requester}</dd>
              </div>
              {job.worker && (
                <div>
                  <dt>Worker</dt>
                  <dd className="mono">{job.worker}</dd>
                </div>
              )}
              <div>
                <dt>Created</dt>
                <dd>{new Date(job.createdAt).toLocaleString()}</dd>
              </div>
              {job.estimatedMinutes && (
                <div>
                  <dt>Est. time</dt>
                  <dd>~{job.estimatedMinutes} min</dd>
                </div>
              )}
            </dl>
          </div>
        </section>

        <aside className="detail-side">
          <div className="card settle-card">
            <div className="eyebrow">Budget</div>
            <div className="big-amount">{formatUsd(job.budgetUsd)}</div>
            <div className="muted">Max locked for this job</div>

            {job.status === 'open' && (
              <button className="btn-primary full" type="button">
                Claim this job
              </button>
            )}

            {job.status === 'in_progress' && (
              <button className="btn-primary full" type="button">
                Verify & release payment
              </button>
            )}

            {job.status === 'completed' && (
              <div className="settled-badge">Fully settled</div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
