"use client";

import Link from 'next/link';
import { Job, formatUsd, statusLabel } from '@/lib/jobs';

export function JobCard({ job }: { job: Job }) {
  return (
    <Link href={`/jobs/${job.id}`} className="job-card">
      <div className="job-card-main">
        <div className="job-meta">
          <span className={`pill status-${job.status}`}>{statusLabel(job.status)}</span>
          {job.tags?.slice(0, 2).map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </div>
        <h3>{job.title}</h3>
        <p className="job-desc">{job.description}</p>
        <div className="job-foot">
          <span className="muted">Requester {job.requester}</span>
          {job.worker && <span className="muted">· Worker {job.worker}</span>}
        </div>
      </div>
      <div className="job-card-side">
        <div className="budget">{formatUsd(job.budgetUsd)}</div>
        <div className="budget-label">Budget</div>
        {job.paidUsd > 0 && job.status !== 'completed' && (
          <div className="paid">{formatUsd(job.paidUsd)} paid</div>
        )}
      </div>
    </Link>
  );
}
