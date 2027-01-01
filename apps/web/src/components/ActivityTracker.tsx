'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { trackActivity } from '@/lib/activityClient';

/**
 * Privacy-minimal, first-party site presence + page activity. Mounted once in the root layout.
 * Admin pages are excluded; presence is simply a pageview + heartbeat every 25s.
 */
export function ActivityTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || pathname.startsWith('/admin') || pathname.startsWith('/app/shield')) return;

    trackActivity('pageview', { path: pathname });
    trackActivity('heartbeat', { path: pathname });

    const beat = () => {
      if (document.visibilityState === 'visible') trackActivity('heartbeat', { path: pathname });
    };
    const timer = window.setInterval(beat, 25_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') beat();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onVisibility);
    };
  }, [pathname]);

  return null;
}
