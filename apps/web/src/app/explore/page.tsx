import { JOBS } from '@/lib/jobs';
import { JobCard } from '@/components/JobCard';
import Link from 'next/link';

export default function ExplorePage() {
  const openJobs = JOBS.filter((job) => job.status === 'open' || job.status === 'in_progress');

  return (
    <main className="page">
      <header className="page-header"><div><div className="eyebrow">Explore</div><h1>Open work</h1><p className="page-sub">Preview the kinds of work Calyx is designed to coordinate. Live public job discovery is not available yet.</p></div><Link href="/jobs/new" className="btn-primary">Open a testnet session</Link></header>
      <div className="jobs-sample-note" role="note"><strong>Preview listings</strong><span>These example cards are not live offers, are not claimable and are not linked to wallet or escrow activity.</span></div>
      <div className="job-list">{openJobs.map((job) => <JobCard key={job.id} job={job} />)}</div>
      {openJobs.length === 0 && <div className="empty"><p>No example listings are available.</p><Link href="/jobs/new" className="btn-primary">Open a testnet session</Link></div>}
    </main>
  );
}
