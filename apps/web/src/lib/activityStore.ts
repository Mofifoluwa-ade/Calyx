import type {
  ActivityEvent,
  ActivityEventType,
  ActivitySnapshot,
  OnlineVisitor,
} from './activityTypes';

type VisitorRecord = OnlineVisitor & {
  userAgent: string | null;
  referrer: string | null;
};

type ActivityStore = {
  visitors: Map<string, VisitorRecord>;
  events: ActivityEvent[];
};

const GLOBAL_KEY = '__calyxSiteActivityStore';
const ONLINE_WINDOW_MS = 75_000;
const VISITOR_TTL_MS = 24 * 60 * 60 * 1000;
const EVENT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_VISITORS = 2_000;
const MAX_EVENTS = 500;

function getStore(): ActivityStore {
  const globalStore = globalThis as unknown as Record<string, ActivityStore | undefined>;
  if (!globalStore[GLOBAL_KEY]) {
    globalStore[GLOBAL_KEY] = { visitors: new Map(), events: [] };
  }
  return globalStore[GLOBAL_KEY]!;
}

function prune(store: ActivityStore, now: number) {
  for (const [id, visitor] of store.visitors) {
    if (now - visitor.lastSeen > VISITOR_TTL_MS) store.visitors.delete(id);
  }
  if (store.visitors.size > MAX_VISITORS) {
    const oldest = [...store.visitors.entries()]
      .sort((a, b) => a[1].lastSeen - b[1].lastSeen)
      .slice(0, store.visitors.size - MAX_VISITORS);
    for (const [id] of oldest) store.visitors.delete(id);
  }
  if (store.events.length > MAX_EVENTS) store.events.length = MAX_EVENTS;
  const cutoff = now - EVENT_TTL_MS;
  if (store.events.length && store.events[store.events.length - 1].timestamp < cutoff) {
    store.events = store.events.filter((event) => event.timestamp >= cutoff);
  }
}

export type ActivityInput = {
  visitorId: string;
  type: ActivityEventType;
  path: string;
  title?: string;
  wallet?: string;
  chainId?: number;
  label?: string;
  ref?: string;
  userAgent?: string;
  referrer?: string;
};

export function recordActivity(input: ActivityInput) {
  const now = Date.now();
  const store = getStore();
  prune(store, now);

  const existing = store.visitors.get(input.visitorId);
  const nextVisitor: VisitorRecord = existing
    ? {
        ...existing,
        lastSeen: now,
        path: input.path,
        wallet: input.wallet ?? existing.wallet,
        chainId: input.chainId ?? existing.chainId,
        userAgent: input.userAgent ?? existing.userAgent,
        referrer: input.referrer ?? existing.referrer,
        pageviews: existing.pageviews + (input.type === 'pageview' ? 1 : 0),
      }
    : {
        id: input.visitorId,
        firstSeen: now,
        lastSeen: now,
        path: input.path,
        wallet: input.wallet ?? null,
        chainId: input.chainId ?? null,
        userAgent: input.userAgent ?? null,
        referrer: input.referrer ?? null,
        pageviews: input.type === 'pageview' ? 1 : 0,
      };
  store.visitors.set(input.visitorId, nextVisitor);

  if (input.type !== 'heartbeat') {
    const event: ActivityEvent = {
      id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      type: input.type,
      timestamp: now,
      visitorId: input.visitorId,
      path: input.path,
      title: input.title,
      wallet: input.wallet,
      chainId: input.chainId,
      label: input.label,
      ref: input.ref,
    };
    store.events.unshift(event);
    if (store.events.length > MAX_EVENTS) store.events.length = MAX_EVENTS;
  }
}

export function getActivitySnapshot(): ActivitySnapshot {
  const now = Date.now();
  const store = getStore();
  prune(store, now);

  const allVisitors = [...store.visitors.values()];
  const online = allVisitors
    .filter((visitor) => now - visitor.lastSeen <= ONLINE_WINDOW_MS)
    .sort((a, b) => b.lastSeen - a.lastSeen);

  const onlineVisitors: OnlineVisitor[] = online.slice(0, 50).map((visitor) => ({
    id: visitor.id,
    path: visitor.path,
    wallet: visitor.wallet,
    chainId: visitor.chainId,
    firstSeen: visitor.firstSeen,
    lastSeen: visitor.lastSeen,
    pageviews: visitor.pageviews,
  }));

  const activeWallets5m = new Set(
    online
      .filter((visitor) => visitor.wallet && now - visitor.lastSeen <= 5 * 60_000)
      .map((visitor) => visitor.wallet!.toLowerCase()),
  ).size;

  const pageviews24h = allVisitors.reduce((total, visitor) => total + visitor.pageviews, 0);
  const walletConnections24h = store.events.filter((event) => event.type === 'wallet_connected').length;
  const sessionActions24h = store.events.filter((event) => event.type.startsWith('session_')).length;

  return {
    generatedAt: now,
    online: online.length,
    visitors: onlineVisitors,
    stats: {
      online: online.length,
      uniqueVisitors24h: allVisitors.length,
      pageviews24h,
      activeWallets5m,
      walletConnections24h,
      sessionActions24h,
    },
    events: store.events
      .filter((event) => now - event.timestamp <= EVENT_TTL_MS)
      .slice(0, 80),
  };
}
