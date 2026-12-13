import { Suspense } from 'react';
import { SessionDetailView } from '@/components/calyx/SessionDetailView';

export default function ConsoleSessionPage() {
  return (
    <Suspense
      fallback={
        <main className="cx-page">
          <div className="cx-skeleton" aria-label="Loading session"><i /><i /><i /></div>
        </main>
      }
    >
      <SessionDetailView />
    </Suspense>
  );
}
