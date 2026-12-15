import type { ActivityEventType } from './activityTypes';

const VISITOR_KEY = 'calyx.visitor';

function fallbackId() {
  const random = Math.random().toString(36).slice(2);
  return `v-${Date.now().toString(36)}-${random}`;
}

export function getVisitorId() {
  if (typeof window === 'undefined') return fallbackId();
  try {
    const saved = localStorage.getItem(VISITOR_KEY);
    if (saved && /^[a-zA-Z0-9_-]{8,64}$/.test(saved)) return saved;
    const next = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : fallbackId();
    localStorage.setItem(VISITOR_KEY, next);
    return next;
  } catch {
    return fallbackId();
  }
}

export function trackActivity(
  type: ActivityEventType,
  data: {
    wallet?: string | null;
    chainId?: number | null;
    path?: string;
    label?: string;
    ref?: string;
  } = {},
) {
  if (typeof window === 'undefined') return;
  const path = data.path ?? window.location.pathname;
  if (path.startsWith('/admin')) return;

  const body = {
    visitorId: getVisitorId(),
    type,
    path,
    title: typeof document !== 'undefined' ? document.title.slice(0, 160) : undefined,
    wallet: data.wallet ?? undefined,
    chainId: typeof data.chainId === 'number' ? data.chainId : undefined,
    label: data.label?.slice(0, 120),
    ref: data.ref?.slice(0, 120),
    referrer: type === 'pageview' && document.referrer ? document.referrer.slice(0, 300) : undefined,
  };

  try {
    void fetch('/api/activity', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {
      // Analytics must never interrupt the app.
    });
  } catch {
    // Ignore network failures.
  }
}
