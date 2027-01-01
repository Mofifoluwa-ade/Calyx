'use client';

import { Analytics, type BeforeSendEvent } from '@vercel/analytics/next';
import { analyticsEnabled, privateWorkspace } from '@/lib/activityClient';

/**
 * Vercel Web Analytics with the same rules as first-party presence: nothing is
 * sent for Global Privacy Control, Do Not Track, a Settings opt-out or admin
 * pages, and query strings and fragments are stripped from every URL.
 */
function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  if (!analyticsEnabled()) return null;
  try {
    const url = new URL(event.url);
    if (url.pathname.startsWith('/admin') || privateWorkspace(url) || privateWorkspace(new URL(window.location.href))) return null;
    url.search = '';
    url.hash = '';
    return { ...event, url: url.toString() };
  } catch {
    return null;
  }
}

export function PrivateAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
