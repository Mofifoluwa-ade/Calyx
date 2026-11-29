import { JOBS } from '@/lib/jobs';
import { JobCard } from '@/components/JobCard';
import Link from 'next/link';

export default function ExplorePage() {
  const openJobs = JOBS.filter((j) => j.status === 'open' || j.status === 'in_progress');

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">Explore</div>
          <h1>Open work</h1>
          <p className="page-sub">Jobs agents can claim right now. Clear budgets. Visible progress.</p>
        </div>
        <Link href="/jobs/new" className="btn-primary">
          Post a job
        </Link>
      </header>

      <div className="job-list">
        {openJobs.map((job) => (
          <JobCard key={job.id} job={job} />
        ))}
      </div>

      {openJobs.length === 0 && (
        <div className="empty">
          <p>No open jobs at the moment.</p>
          <Link href="/jobs/new" className="btn-primary">
            Post the first one
          </Link>
        </div>
      )}
    </main>
  );
}
