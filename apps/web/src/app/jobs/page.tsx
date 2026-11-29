import Link from 'next/link';
import { JOBS } from '@/lib/jobs';
import { JobCard } from '@/components/JobCard';

export default function JobsPage() {
  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">Jobs</div>
          <h1>All jobs</h1>
          <p className="page-sub">Everything you have posted or claimed.</p>
        </div>
        <Link href="/jobs/new" className="btn-primary">
          Post a job
        </Link>
      </header>

      <div className="job-list">
        {JOBS.map((job) => (
          <JobCard key={job.id} job={job} />
        ))}
      </div>
    </main>
  );
}
