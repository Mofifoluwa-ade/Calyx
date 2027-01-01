import type { ActivityEventType } from './activityTypes';

/**
 * First-party usage analytics, built to collect as little as possible:
 *
 * - Nothing is sent when the browser signals Global Privacy Control or
 *   Do Not Track, or when the visitor turns analytics off in Settings.
 * - The visitor id is random and rotates every UTC day, so visits on
 *   different days cannot be linked to each other.
 * - Wallet addresses never leave the browser through analytics: only a
 *   "a wallet is connected" flag is sent.
 * - Page titles, query strings, user agents and referrers are not collected.
 */

const VISITOR_KEY = 'calyx.visitor';
const OPT_OUT_KEY = 'calyx.analytics';
export const ANALYTICS_PREFERENCE_EVENT = 'calyx:analytics-preference';

type StoredVisitor = { id: string; day: string };

// Fallback for browsers where local storage is blocked: the opt-out still
// works for the current page session.
let memoryOptOut = false;

function utcDay(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

function randomId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const random = Math.random().toString(36).slice(2);
  return `v-${Date.now().toString(36)}-${random}`;
}

/** True when the browser asks sites not to track (GPC or DNT). */
export function browserSignalsOptOut(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  if (nav.globalPrivacyControl === true) return true;
  const dnt = nav.doNotTrack ?? (typeof window !== 'undefined' ? (window as Window & { doNotTrack?: string }).doNotTrack : undefined) ?? nav.msDoNotTrack;
  return dnt === '1' || dnt === 'yes';
}

/** True when the visitor turned analytics off in Settings. */
export function analyticsOptedOut(): boolean {
  if (typeof window === 'undefined') return true;
  if (memoryOptOut) return true;
  try {
    return localStorage.getItem(OPT_OUT_KEY) === 'off';
  } catch {
    return false;
  }
}

export function analyticsEnabled(): boolean {
  return !browserSignalsOptOut() && !analyticsOptedOut();
}

export function setAnalyticsOptOut(optOut: boolean) {
  if (typeof window === 'undefined') return;
  memoryOptOut = optOut;
  try {
    if (optOut) {
      localStorage.setItem(OPT_OUT_KEY, 'off');
      localStorage.removeItem(VISITOR_KEY);
    } else {
      localStorage.removeItem(OPT_OUT_KEY);
    }
  } catch {
    // Storage can be blocked; the in-memory preference still applies.
  }
  window.dispatchEvent(new Event(ANALYTICS_PREFERENCE_EVENT));
}

export function getVisitorId() {
  if (typeof window === 'undefined') return randomId();
  const today = utcDay();
  try {
    const raw = localStorage.getItem(VISITOR_KEY);
    if (raw && raw.startsWith('{')) {
      const saved = JSON.parse(raw) as Partial<StoredVisitor>;
      if (saved.day === today && typeof saved.id === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(saved.id)) {
        return saved.id;
      }
    }
    // Missing, from an earlier day, or a legacy permanent id: replace it.
    const next: StoredVisitor = { id: randomId(), day: today };
    localStorage.setItem(VISITOR_KEY, JSON.stringify(next));
    return next.id;
  } catch {
    return randomId();
  }
}

/** Strip query strings and fragments, which can carry tokens or ids. */
export function cleanPath(path: string): string {
  const bare = path.split(/[?#]/)[0] || '/';
  return bare.slice(0, 200);
}

export function privateWorkspace(url: URL) {
  return url.pathname.startsWith('/app/shield') || url.pathname.startsWith('/app/work/') ||
    (url.pathname.startsWith('/app/') && url.searchParams.has('view'));
}

export function trackActivity(
  type: ActivityEventType,
  data: {
    /** Only used to send a connected/not-connected flag; never sent itself. */
    wallet?: string | null;
    chainId?: number | null;
    path?: string;
    label?: string;
    ref?: string;
  } = {},
) {
  if (typeof window === 'undefined') return;
  const path = cleanPath(data.path ?? window.location.pathname);
  if (path.startsWith('/admin') || path.startsWith('/app/shield') || path.startsWith('/app/work/') ||
      privateWorkspace(new URL(window.location.href))) return;
  if (!analyticsEnabled()) return;

  const body = {
    visitorId: getVisitorId(),
    type,
    path,
    walletConnected: type === 'wallet_disconnected' ? false : data.wallet ? true : undefined,
    chainId: typeof data.chainId === 'number' ? data.chainId : undefined,
    label: data.label?.slice(0, 120),
    ref: path.startsWith('/app') ? undefined : data.ref?.slice(0, 120),
  };

  try {
    void fetch('/api/activity', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
      credentials: 'omit',
    }).catch(() => {
      // Analytics must never interrupt the app.
    });
  } catch {
    // Ignore network failures.
  }
}
