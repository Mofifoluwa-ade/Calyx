'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { JOBS, statusLabel, type JobStatus } from '@/lib/jobs';
import { JobCard } from '@/components/JobCard';

type Filter = 'all' | JobStatus;

export default function JobsPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const jobs = useMemo(() => JOBS.filter((job) => {
    const matchesFilter = filter === 'all' || job.status === filter;
    const haystack = [job.title, job.description, job.category, ...(job.tags ?? [])].join(' ').toLowerCase();
    return matchesFilter && haystack.includes(query.trim().toLowerCase());
  }), [filter, query]);
  const filters: Filter[] = ['all', 'open', 'in_progress', 'completed', 'cancelled'];

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <div className="eyebrow">Jobs</div>
          <h1>All jobs</h1>
          <p className="page-sub">Everything you have posted or claimed.</p>
        </div>
        <Link href="/jobs/new" className="btn-primary">Post a job</Link>
      </header>
      <section className="jobs-tools" aria-label="Filter jobs">
        <div className="jobs-filters" role="group" aria-label="Filter by status">
          {filters.map((item) => <button key={item} type="button" className={filter === item ? 'active' : ''} aria-pressed={filter === item} onClick={() => setFilter(item)}>{item === 'all' ? 'All jobs' : statusLabel(item)}</button>)}
        </div>
        <label className="jobs-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search jobs, tags, or details" aria-label="Search jobs" /></label>
      </section>
      <div className="job-list">{jobs.map((job) => <JobCard key={job.id} job={job} />)}</div>
      {jobs.length === 0 && <div className="empty"><p>No jobs match those filters.</p><button type="button" className="btn-ghost" onClick={() => { setFilter('all'); setQuery(''); }}>Clear filters</button></div>}
    </main>
  );
}
