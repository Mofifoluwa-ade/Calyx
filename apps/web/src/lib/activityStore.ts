import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  ACTIVITY_EVENT_TYPES,
  type ActivityEvent,
  type ActivityEventType,
  type ActivitySnapshot,
  type ActivityStorage,
  type DailyActivity,
  type OnlineVisitor,
} from './activityTypes';

/*
 * Privacy model (see docs/privacy/WEB_ANALYTICS.md):
 * - Visitor ids are random and rotate daily in the browser.
 * - No wallet address, user agent, page title or full referrer is stored.
 *   A visitor only carries a "wallet connected" flag.
 * - Events in the feed carry no visitor id, so they cannot be joined to presence.
 * - Records written by earlier versions (which did hold wallet addresses,
 *   user agents and referrers) are scrubbed on read and on write.
 */

type VisitorRecord = OnlineVisitor;

type DailyBucket = {
  date: string;
  visitors: string[];
  pageviews: number;
  walletConnections: number;
  sessionActions: number;
};

type StoredData = {
  visitors: Record<string, VisitorRecord>;
  events: ActivityEvent[];
  daily: Record<string, DailyBucket>;
};

export type ActivityInput = {
  visitorId: string;
  type: ActivityEventType;
  path: string;
  walletConnected?: boolean;
  chainId?: number;
  label?: string;
  ref?: string;
};

const GLOBAL_KEY = '__calyxSiteActivityStoreV2';
const KV_PREFIX = 'calyx:activity:v2:';
const KV_VISITORS = `${KV_PREFIX}visitors`;
const KV_EVENTS = `${KV_PREFIX}events`;
const DAY_MS = 24 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 75_000;
const VISITOR_TTL_MS = DAY_MS;
const VISITOR_TTL_S = VISITOR_TTL_MS / 1000;
const EVENT_TTL_MS = DAY_MS;
const EVENT_TTL_S = EVENT_TTL_MS / 1000;
// Daily aggregates are counts plus that day's rotating visitor ids (needed for
// distinct counts). Keep them only as long as the admin view can show them.
const DAILY_TTL_DAYS = 31;
const DAILY_WINDOW_DAYS = 30;
const DAILY_SUFFIXES = ['visitors', 'pageviews', 'wallet_connects', 'session_actions'] as const;
const MAX_VISITORS = 2_000;
const MAX_EVENTS = 500;
// Earlier versions kept raw per-day wallet sets for this many days.
const LEGACY_DAILY_TTL_DAYS = 40;
// Fields that only events written by earlier versions carry.
const LEGACY_EVENT_FIELDS = ['visitorId', 'wallet', 'title', 'userAgent', 'referrer'];
const ALLOWED_EVENT_TYPES = new Set<string>(ACTIVITY_EVENT_TYPES);
const SESSION_REF_RE = /^0x[a-fA-F0-9]{64}$/;
const KV_MAINTENANCE_INTERVAL_MS = 10 * 60 * 1000;

function emptyData(): StoredData {
  return { visitors: {}, events: [], daily: {} };
}

let memoryScrubbed = false;

function getMemoryData(): StoredData {
  const globalStore = globalThis as unknown as Record<string, StoredData | undefined>;
  if (!globalStore[GLOBAL_KEY]) globalStore[GLOBAL_KEY] = emptyData();
  if (!memoryScrubbed) {
    globalStore[GLOBAL_KEY] = scrubData(globalStore[GLOBAL_KEY]!);
    memoryScrubbed = true;
  }
  return globalStore[GLOBAL_KEY]!;
}

function envValue(name: string) {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function kvConfig() {
  // Marketplace / legacy Vercel KV injects KV_*; a manual Upstash database uses UPSTASH_*.
  const url = envValue('KV_REST_API_URL') || envValue('UPSTASH_REDIS_REST_URL');
  const token = envValue('KV_REST_API_TOKEN') || envValue('UPSTASH_REDIS_REST_TOKEN');
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ''), token };
}

function isServerless() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.NETLIFY);
}

function activityFilePath() {
  return process.env.CALYX_ACTIVITY_FILE?.trim() || path.join(process.cwd(), '.data', 'site-activity.json');
}

function storageMode(): ActivityStorage['mode'] {
  if (kvConfig()) return 'kv';
  if (!isServerless() || process.env.CALYX_ACTIVITY_FILE) return 'file';
  return 'memory';
}

function storageInfo(mode: ActivityStorage['mode']): ActivityStorage {
  if (mode === 'kv') {
    return { mode, persistent: true, label: 'Persisted · Upstash Redis' };
  }
  if (mode === 'file') {
    return { mode, persistent: true, label: 'Persisted · local file' };
  }
  return {
    mode,
    persistent: false,
    label: 'Not durable · in-memory on this server instance',
    hint: 'Vercel runs many short-lived instances that do not share memory, so these counters reset and usually stay at zero even while the public site has traffic. Connect Upstash Redis from the Vercel Marketplace so KV_REST_API_URL and KV_REST_API_TOKEN are set, then redeploy. Until then, Vercel Web Analytics is the reliable traffic view. Counts will not match Vercel exactly: this dashboard skips Do Not Track, Global Privacy Control, the Settings opt-out, and /admin, and it identifies a visitor by a daily browser id rather than Vercel’s own visitor hash.',
  };
}

function dayKey(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function lastNDates(days: number, now: number) {
  const today = new Date(now);
  const dates: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
    dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
}

function cleanPath(value: unknown): string {
  if (typeof value !== 'string') return '/';
  const bare = value.split(/[?#]/)[0] || '/';
  return bare.startsWith('/') ? bare.slice(0, 200) : '/';
}

/** Seconds until the UTC day bucket is older than the daily retention window. */
function dailyExpirySeconds(date: string, now: number) {
  const start = Date.parse(`${date}T00:00:00Z`);
  const expiresAt = start + DAILY_TTL_DAYS * DAY_MS;
  return Math.max(1, Math.ceil((expiresAt - now) / 1000));
}

/** Dates whose legacy per-day wallet sets could still exist under their old 40-day TTL. */
function legacyWalletSetDates(now: number) {
  return lastNDates(LEGACY_DAILY_TTL_DAYS + 1, now);
}

function makeEvent(input: ActivityInput, now: number): ActivityEvent {
  return {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    type: input.type,
    timestamp: now,
    path: cleanPath(input.path),
    chainId: input.chainId,
    label: input.label?.slice(0, 120),
    ref: input.ref && SESSION_REF_RE.test(input.ref) ? input.ref : undefined,
  };
}

/** Keep only the fields the current privacy model allows (drops legacy data). */
export function scrubEvent(raw: unknown): ActivityEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const event = raw as Record<string, unknown>;
  if (typeof event.id !== 'string' || typeof event.type !== 'string' || typeof event.timestamp !== 'number') {
    return null;
  }
  if (!ALLOWED_EVENT_TYPES.has(event.type)) return null;
  return {
    id: event.id,
    type: event.type as ActivityEventType,
    timestamp: event.timestamp,
    path: cleanPath(event.path),
    chainId: typeof event.chainId === 'number' ? event.chainId : undefined,
    label: typeof event.label === 'string' ? event.label : undefined,
    ref: typeof event.ref === 'string' && SESSION_REF_RE.test(event.ref) ? event.ref : undefined,
  };
}

function scrubVisitor(raw: Record<string, unknown>): VisitorRecord {
  return {
    id: String(raw.id),
    path: cleanPath(raw.path),
    walletConnected: raw.walletConnected === true || raw.walletConnected === '1' || Boolean(raw.wallet),
    chainId: typeof raw.chainId === 'number' ? raw.chainId : null,
    firstSeen: numberOrZero(raw.firstSeen),
    lastSeen: numberOrZero(raw.lastSeen),
    pageviews: numberOrZero(raw.pageviews),
  };
}

function scrubData(data: StoredData): StoredData {
  const visitors: Record<string, VisitorRecord> = {};
  for (const [id, visitor] of Object.entries(data.visitors)) {
    if (visitor && typeof visitor === 'object') visitors[id] = scrubVisitor(visitor as unknown as Record<string, unknown>);
  }
  const daily: Record<string, DailyBucket> = {};
  for (const [date, bucket] of Object.entries(data.daily)) {
    if (!bucket || typeof bucket !== 'object') continue;
    daily[date] = {
      date,
      visitors: Array.isArray(bucket.visitors)
        ? bucket.visitors.filter((id): id is string => typeof id === 'string')
        : [],
      pageviews: numberOrZero(bucket.pageviews),
      walletConnections: numberOrZero(bucket.walletConnections),
      sessionActions: numberOrZero(bucket.sessionActions),
    };
  }
  return {
    visitors,
    events: data.events.map(scrubEvent).filter((event): event is ActivityEvent => event !== null),
    daily,
  };
}

function nextWalletState(input: ActivityInput, previous: boolean): boolean {
  if (input.type === 'wallet_disconnected') return false;
  if (input.walletConnected) return true;
  return previous;
}

function pruneData(data: StoredData, now: number) {
  const visitorCutoff = now - VISITOR_TTL_MS;
  for (const [id, visitor] of Object.entries(data.visitors)) {
    if (visitor.lastSeen < visitorCutoff) delete data.visitors[id];
  }
  const ids = Object.keys(data.visitors);
  if (ids.length > MAX_VISITORS) {
    ids.sort((a, b) => data.visitors[a].lastSeen - data.visitors[b].lastSeen);
    for (const id of ids.slice(0, ids.length - MAX_VISITORS)) delete data.visitors[id];
  }

  const eventCutoff = now - EVENT_TTL_MS;
  data.events = data.events.filter((event) => event.timestamp >= eventCutoff).slice(0, MAX_EVENTS);

  const dailyCutoff = dayKey(now - DAILY_TTL_DAYS * DAY_MS);
  for (const date of Object.keys(data.daily)) {
    if (date <= dailyCutoff) delete data.daily[date];
  }
}

function applyActivityToData(data: StoredData, input: ActivityInput, now: number) {
  const path = cleanPath(input.path);
  const existing = data.visitors[input.visitorId];
  data.visitors[input.visitorId] = existing
    ? {
        id: existing.id,
        path,
        walletConnected: nextWalletState(input, existing.walletConnected),
        chainId: input.chainId ?? existing.chainId,
        firstSeen: existing.firstSeen,
        lastSeen: now,
        pageviews: existing.pageviews + (input.type === 'pageview' ? 1 : 0),
      }
    : {
        id: input.visitorId,
        path,
        walletConnected: nextWalletState(input, false),
        chainId: input.chainId ?? null,
        firstSeen: now,
        lastSeen: now,
        pageviews: input.type === 'pageview' ? 1 : 0,
      };

  if (input.type !== 'heartbeat') {
    data.events.unshift(makeEvent(input, now));
    if (data.events.length > MAX_EVENTS) data.events.length = MAX_EVENTS;
  }

  const date = dayKey(now);
  const bucket: DailyBucket = data.daily[date] ?? {
    date,
    visitors: [],
    pageviews: 0,
    walletConnections: 0,
    sessionActions: 0,
  };
  if (input.type === 'pageview' || input.type === 'heartbeat') {
    if (!bucket.visitors.includes(input.visitorId)) bucket.visitors.push(input.visitorId);
  }
  if (input.type === 'pageview') bucket.pageviews += 1;
  if (input.type === 'wallet_connected') bucket.walletConnections += 1;
  if (input.type.startsWith('session_')) bucket.sessionActions += 1;
  data.daily[date] = bucket;
}

function buildSnapshotFromData(data: StoredData, now: number, mode: ActivityStorage['mode']): ActivitySnapshot {
  pruneData(data, now);
  const allVisitors = Object.values(data.visitors);
  const online = allVisitors
    .filter((visitor) => now - visitor.lastSeen <= ONLINE_WINDOW_MS)
    .sort((a, b) => b.lastSeen - a.lastSeen);
  const visitors: OnlineVisitor[] = online.slice(0, 50).map((visitor) => ({
    id: visitor.id,
    path: visitor.path,
    walletConnected: visitor.walletConnected,
    chainId: visitor.chainId,
    firstSeen: visitor.firstSeen,
    lastSeen: visitor.lastSeen,
    pageviews: visitor.pageviews,
  }));
  const daily: DailyActivity[] = lastNDates(DAILY_WINDOW_DAYS, now).map((date) => {
    const bucket = data.daily[date];
    return {
      date,
      visitors: bucket?.visitors.length ?? 0,
      pageviews: bucket?.pageviews ?? 0,
      walletConnections: bucket?.walletConnections ?? 0,
      sessionActions: bucket?.sessionActions ?? 0,
    };
  });
  const today = daily[daily.length - 1];
  const onlineWallets = visitors.filter((visitor) => visitor.walletConnected).length;

  return {
    generatedAt: now,
    online: online.length,
    visitors,
    stats: {
      online: online.length,
      uniqueVisitors24h: allVisitors.length,
      pageviewsToday: today?.pageviews ?? 0,
      onlineWallets,
      walletConnectionsToday: today?.walletConnections ?? 0,
      sessionActionsToday: today?.sessionActions ?? 0,
    },
    daily,
    events: data.events.slice(0, 80),
    storage: storageInfo(mode),
  };
}

/* -------------------------------------------------------------------------- */
/* Local JSON file backend (dev / self-hosted)                                */
/* -------------------------------------------------------------------------- */

let fileLock: Promise<unknown> = Promise.resolve();

function withFileLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = fileLock.then(fn, fn);
  fileLock = run.then(() => undefined, () => undefined);
  return run;
}

async function readFileData(): Promise<{ data: StoredData; raw: string | null }> {
  try {
    const raw = await fs.readFile(activityFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredData>;
    return {
      raw,
      data: scrubData({
        visitors: parsed.visitors && typeof parsed.visitors === 'object' ? parsed.visitors : {},
        events: Array.isArray(parsed.events) ? parsed.events : [],
        daily: parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : {},
      }),
    };
  } catch {
    return { raw: null, data: emptyData() };
  }
}

async function writeFileData(data: StoredData) {
  const target = activityFilePath();
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(data), 'utf8');
  await fs.rename(temp, target);
}

async function recordFileActivity(input: ActivityInput) {
  await withFileLock(async () => {
    const now = Date.now();
    const { data } = await readFileData();
    applyActivityToData(data, input, now);
    pruneData(data, now);
    await writeFileData(data);
  });
}

async function getFileSnapshot(): Promise<ActivitySnapshot> {
  return withFileLock(async () => {
    const now = Date.now();
    const { data, raw } = await readFileData();
    const snapshot = buildSnapshotFromData(data, now, 'file');
    // Persist cleanup on read too, so legacy fields or expired records are not
    // left on disk indefinitely when no new event arrives after the upgrade.
    if (raw !== null && JSON.stringify(data) !== raw) await writeFileData(data);
    return snapshot;
  });
}

/* -------------------------------------------------------------------------- */
/* Vercel KV / Upstash Redis REST backend                                     */
/* -------------------------------------------------------------------------- */

async function kvPipeline(commands: Array<Array<string | number>>): Promise<unknown[]> {
  const config = kvConfig();
  if (!config) throw new Error('KV is not configured.');
  const response = await fetch(`${config.url}/pipeline`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(commands),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Activity KV request failed (${response.status}).`);
  const payload = (await response.json()) as Array<{ result?: unknown; error?: string }>;
  if (!Array.isArray(payload)) throw new Error('Unexpected KV response.');
  return payload.map((item) => {
    if (item?.error) throw new Error(item.error);
    return item?.result;
  });
}

async function pingKv() {
  const [pong] = await kvPipeline([['PING']]);
  if (pong !== 'PONG' && pong !== 'pong') {
    throw new Error('Activity KV ping failed.');
  }
}

function visitorKey(id: string) {
  return `${KV_PREFIX}visitor:${id}`;
}

function dayPrefix(date: string) {
  return `${KV_PREFIX}day:${date}:`;
}

function parseHash(raw: unknown): Record<string, string> {
  if (Array.isArray(raw)) {
    const output: Record<string, string> = {};
    for (let index = 0; index < raw.length - 1; index += 2) {
      output[String(raw[index])] = String(raw[index + 1]);
    }
    return output;
  }
  if (raw && typeof raw === 'object') {
    const output: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      output[key] = String(value);
    }
    return output;
  }
  return {};
}

function numberOrZero(value: unknown) {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** True for an event that is past EVENT_TTL_MS, unreadable, or written by an earlier version. */
function isStaleOrLegacyEvent(raw: string, cutoff: number): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return true;
  }
  if (!parsed || typeof parsed !== 'object') return true;
  const event = parsed as Record<string, unknown>;
  if (typeof event.timestamp !== 'number' || event.timestamp < cutoff) return true;
  return LEGACY_EVENT_FIELDS.some((field) => field in event);
}

let lastKvMaintenance = 0;

/**
 * Enforces feed and daily retention in KV and removes data from earlier versions.
 *
 * Every new event refreshes the feed list's EXPIRE, so on a site with steady
 * traffic the list never expires as a whole: without this, events older than
 * EVENT_TTL_MS (and legacy events holding wallet addresses and permanent
 * visitor ids) would stay until MAX_EVENTS newer events pushed them out.
 * LREM by value is safe against a concurrent LPUSH or LTRIM, unlike trimming
 * by index. Legacy per-day wallet sets are deleted for their whole old
 * 40-day lifetime, not only the days the admin view shows. Legacy daily keys
 * older than the 31-day window are deleted and the rest are capped to it.
 */
async function maintainKv(now: number) {
  if (now - lastKvMaintenance < KV_MAINTENANCE_INTERVAL_MS) return;
  lastKvMaintenance = now;
  try {
    const [rawList] = await kvPipeline([['LRANGE', KV_EVENTS, 0, -1]]);
    const items = Array.isArray(rawList) ? rawList.map(String) : [];
    const cutoff = now - EVENT_TTL_MS;
    const commands: Array<Array<string | number>> = items
      .filter((item) => isStaleOrLegacyEvent(item, cutoff))
      .map((item) => ['LREM', KV_EVENTS, 1, item]);
    const legacyDates = legacyWalletSetDates(now);
    const keep = new Set(lastNDates(DAILY_TTL_DAYS, now));
    for (const date of legacyDates) {
      const prefix = dayPrefix(date);
      commands.push(['DEL', `${prefix}wallets`]);
      if (keep.has(date)) {
        const ttl = dailyExpirySeconds(date, now);
        for (const suffix of DAILY_SUFFIXES) commands.push(['EXPIRE', `${prefix}${suffix}`, ttl]);
      } else {
        for (const suffix of DAILY_SUFFIXES) commands.push(['DEL', `${prefix}${suffix}`]);
      }
    }
    if (commands.length > 0) await kvPipeline(commands);
  } catch (error) {
    console.error('[calyx-activity] KV maintenance failed:', error);
  }
}

async function recordKvActivity(input: ActivityInput) {
  const now = Date.now();
  const id = input.visitorId;
  const key = visitorKey(id);
  const date = dayKey(now);
  const prefix = dayPrefix(date);
  const commands: Array<Array<string | number>> = [];

  commands.push(['HSETNX', key, 'id', id]);
  commands.push(['HSETNX', key, 'firstSeen', String(now)]);
  commands.push(['HSETNX', key, 'pageviews', '0']);
  commands.push(['HSETNX', key, 'walletConnected', '0']);
  commands.push(['HSET', key, 'path', cleanPath(input.path), 'lastSeen', String(now)]);
  // Legacy fields from before the privacy rework; never written any more.
  commands.push(['HDEL', key, 'userAgent', 'referrer', 'wallet']);
  if (input.type === 'wallet_disconnected') commands.push(['HSET', key, 'walletConnected', '0']);
  else if (input.walletConnected) commands.push(['HSET', key, 'walletConnected', '1']);
  if (typeof input.chainId === 'number') commands.push(['HSET', key, 'chainId', String(input.chainId)]);
  if (input.type === 'pageview') commands.push(['HINCRBY', key, 'pageviews', 1]);
  commands.push(['EXPIRE', key, VISITOR_TTL_S]);

  commands.push(['ZADD', KV_VISITORS, now, id]);
  commands.push(['ZREMRANGEBYSCORE', KV_VISITORS, '-inf', now - VISITOR_TTL_MS]);
  commands.push(['EXPIRE', KV_VISITORS, VISITOR_TTL_S]);

  if (input.type === 'pageview' || input.type === 'heartbeat') {
    commands.push(['SADD', `${prefix}visitors`, id]);
  }
  if (input.type === 'pageview') commands.push(['INCR', `${prefix}pageviews`]);
  if (input.type === 'wallet_connected') commands.push(['INCR', `${prefix}wallet_connects`]);
  if (input.type.startsWith('session_')) commands.push(['INCR', `${prefix}session_actions`]);
  const dailyTtl = dailyExpirySeconds(date, now);
  for (const suffix of DAILY_SUFFIXES) {
    commands.push(['EXPIRE', `${prefix}${suffix}`, dailyTtl]);
  }

  if (input.type !== 'heartbeat') {
    commands.push(['LPUSH', KV_EVENTS, JSON.stringify(makeEvent(input, now))]);
    commands.push(['LTRIM', KV_EVENTS, 0, MAX_EVENTS - 1]);
    commands.push(['EXPIRE', KV_EVENTS, EVENT_TTL_S]);
  }

  await kvPipeline(commands);
  await maintainKv(now);
}

async function getKvSnapshot(): Promise<ActivitySnapshot> {
  const now = Date.now();
  await pingKv();
  await maintainKv(now);
  const eventCutoff = now - EVENT_TTL_MS;
  const dates = lastNDates(DAILY_WINDOW_DAYS, now);
  const legacyDates = legacyWalletSetDates(now);
  const commands: Array<Array<string | number>> = [
    ['ZRANGEBYSCORE', KV_VISITORS, now - ONLINE_WINDOW_MS, '+inf'],
    ['ZREMRANGEBYSCORE', KV_VISITORS, '-inf', now - VISITOR_TTL_MS],
    ['ZCARD', KV_VISITORS],
    ['LRANGE', KV_EVENTS, 0, 79],
  ];
  for (const date of dates) {
    const prefix = dayPrefix(date);
    commands.push(['SCARD', `${prefix}visitors`]);
    commands.push(['GET', `${prefix}pageviews`]);
    commands.push(['GET', `${prefix}wallet_connects`]);
    commands.push(['GET', `${prefix}session_actions`]);
  }
  // Earlier versions kept raw wallet addresses per day; delete them on sight.
  for (const date of legacyDates) {
    commands.push(['DEL', `${dayPrefix(date)}wallets`]);
  }

  const results = await kvPipeline(commands);
  let cursor = 0;
  const onlineIdsRaw = results[cursor++];
  const onlineIds = Array.isArray(onlineIdsRaw) ? onlineIdsRaw.map(String) : [];
  cursor += 1; // ZREMRANGEBYSCORE result
  const uniqueVisitors24h = numberOrZero(results[cursor++]);
  const eventsRaw = results[cursor++];
  const events = Array.isArray(eventsRaw)
    ? eventsRaw
        .map((item) => {
          try {
            return scrubEvent(JSON.parse(String(item)));
          } catch {
            return null;
          }
        })
        .filter((event): event is ActivityEvent => event !== null && event.timestamp >= eventCutoff)
    : [];

  const daily: DailyActivity[] = [];
  for (const date of dates) {
    const visitors = numberOrZero(results[cursor++]);
    const pageviews = numberOrZero(results[cursor++]);
    const walletConnections = numberOrZero(results[cursor++]);
    const sessionActions = numberOrZero(results[cursor++]);
    daily.push({ date, visitors, pageviews, walletConnections, sessionActions });
  }

  const ids = onlineIds.slice(0, 50);
  let visitors: OnlineVisitor[] = [];
  if (ids.length > 0) {
    const hashResults = await kvPipeline(ids.map((id) => ['HGETALL', visitorKey(id)]));
    const legacyCleanup: Array<Array<string | number>> = [];
    visitors = hashResults
      .map((raw, index) => {
        const hash = parseHash(raw);
        const id = ids[index];
        const hasLegacyFields = ['wallet', 'userAgent', 'referrer'].some((field) => field in hash);
        const path = cleanPath(hash.path);
        if (hasLegacyFields) {
          legacyCleanup.push(['HDEL', visitorKey(id), 'wallet', 'userAgent', 'referrer']);
          // Preserve the non-identifying "wallet connected" flag derived from
          // a legacy wallet address before deleting the address itself.
          if (hash.wallet && hash.walletConnected !== '1') {
            legacyCleanup.push(['HSET', visitorKey(id), 'walletConnected', '1']);
          }
        }
        if (typeof hash.path === 'string' && hash.path !== path) {
          legacyCleanup.push(['HSET', visitorKey(id), 'path', path]);
        }
        return {
          id,
          path,
          walletConnected: hash.walletConnected === '1' || Boolean(hash.wallet),
          chainId: hash.chainId ? Number(hash.chainId) : null,
          firstSeen: numberOrZero(hash.firstSeen) || now,
          lastSeen: numberOrZero(hash.lastSeen) || now,
          pageviews: numberOrZero(hash.pageviews),
        };
      })
      .sort((a, b) => b.lastSeen - a.lastSeen);
    if (legacyCleanup.length > 0) {
      try {
        await kvPipeline(legacyCleanup);
      } catch (error) {
        console.error('[calyx-activity] KV legacy cleanup failed:', error);
      }
    }
  }

  const today = daily[daily.length - 1];
  const onlineWallets = visitors.filter((visitor) => visitor.walletConnected).length;

  return {
    generatedAt: now,
    online: onlineIds.length,
    visitors,
    stats: {
      online: onlineIds.length,
      uniqueVisitors24h,
      pageviewsToday: today?.pageviews ?? 0,
      onlineWallets,
      walletConnectionsToday: today?.walletConnections ?? 0,
      sessionActionsToday: today?.sessionActions ?? 0,
    },
    daily,
    events: events.slice(0, 80),
    storage: storageInfo('kv'),
  };
}

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

export async function recordActivity(input: ActivityInput) {
  const mode = storageMode();
  if (mode === 'kv') {
    try {
      await recordKvActivity(input);
    } catch (error) {
      // Keep the public site unaffected, but do not hide the miss in a
      // per-instance memory store the admin dashboard will never read.
      console.error('[calyx-activity] KV write failed:', error);
    }
    return;
  }
  if (mode === 'file') {
    await recordFileActivity(input);
    return;
  }
  const now = Date.now();
  const data = getMemoryData();
  applyActivityToData(data, input, now);
  pruneData(data, now);
}

export async function getActivitySnapshot(): Promise<ActivitySnapshot> {
  const mode = storageMode();
  if (mode === 'kv') return getKvSnapshot();
  if (mode === 'file') return getFileSnapshot();
  return buildSnapshotFromData(getMemoryData(), Date.now(), 'memory');
}

/** Test-only: drop process memory so cases do not leak into each other. */
export function resetActivityStoreForTests() {
  const globalStore = globalThis as unknown as Record<string, StoredData | undefined>;
  delete globalStore[GLOBAL_KEY];
  memoryScrubbed = false;
  lastKvMaintenance = 0;
}
