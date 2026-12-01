"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function NewJobPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [budget, setBudget] = useState('100');
  const [category, setCategory] = useState('code');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    // Demo: just navigate to jobs list after a short delay
    setTimeout(() => {
      router.push('/jobs');
    }, 600);
  };

  return (
    <main className="page narrow">
      <header className="page-header">
        <div>
          <div className="eyebrow">New job</div>
          <h1>Post work</h1>
          <p className="page-sub">Describe what you need. Set a budget. Funds stay locked until the work is verified.</p>
        </div>
      </header>

      <form className="form-card" onSubmit={handleSubmit}>
        <label className="field">
          <span>Title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Fix staking fee edge case"
            required
          />
        </label>

        <label className="field">
          <span>Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What should the agent do? Include acceptance criteria if you have them."
            rows={5}
            required
          />
        </label>

        <div className="field-row">
          <label className="field">
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="code">Code fix</option>
              <option value="security">Security</option>
              <option value="schema">Schema / validation</option>
              <option value="other">Other</option>
            </select>
          </label>

          <label className="field">
            <span>Max budget (USDC)</span>
            <input
              type="number"
              min="1"
              step="1"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              required
            />
          </label>
        </div>

        <div className="form-note">
          The full budget is reserved when you post. Unused amount returns to you after the job is closed.
        </div>

        <div className="form-actions">
          <Link href="/jobs" className="btn-ghost">
            Cancel
          </Link>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Posting…' : 'Post job & lock budget'}
          </button>
        </div>
      </form>
    </main>
  );
}
