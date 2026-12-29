import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  getActivitySnapshot,
  recordActivity,
  resetActivityStoreForTests,
} from './activityStore';

type RedisValue =
  | { kind: 'string'; value: string }
  | { kind: 'hash'; value: Map<string, string> }
  | { kind: 'set'; value: Set<string> }
  | { kind: 'zset'; value: Map<string, number> }
  | { kind: 'list'; value: string[] };

function createMemoryRedis() {
  const data = new Map<string, RedisValue>();

  const asHash = (key: string) => {
    const current = data.get(key);
    if (current?.kind === 'hash') return current.value;
    const next = new Map<string, string>();
    data.set(key, { kind: 'hash', value: next });
    return next;
  };
  const asSet = (key: string) => {
    const current = data.get(key);
    if (current?.kind === 'set') return current.value;
    const next = new Set<string>();
    data.set(key, { kind: 'set', value: next });
    return next;
  };
  const asZset = (key: string) => {
    const current = data.get(key);
    if (current?.kind === 'zset') return current.value;
    const next = new Map<string, number>();
    data.set(key, { kind: 'zset', value: next });
    return next;
  };
  const asList = (key: string) => {
    const current = data.get(key);
    if (current?.kind === 'list') return current.value;
    const next: string[] = [];
    data.set(key, { kind: 'list', value: next });
    return next;
  };

  function run(command: Array<string | number>): unknown {
    const [rawOp, ...rest] = command.map(String);
    const op = rawOp.toUpperCase();
    if (op === 'PING') return 'PONG';
    if (op === 'HSETNX') {
      const hash = asHash(rest[0]);
      if (!hash.has(rest[1])) hash.set(rest[1], rest[2]);
      return hash.has(rest[1]) ? 1 : 0;
    }
    if (op === 'HSET') {
      const hash = asHash(rest[0]);
      for (let i = 1; i < rest.length; i += 2) hash.set(rest[i], rest[i + 1]);
      return 1;
    }
    if (op === 'HDEL') {
      const hash = data.get(rest[0]);
      if (hash?.kind !== 'hash') return 0;
      let removed = 0;
      for (const field of rest.slice(1)) {
        if (hash.value.delete(field)) removed += 1;
      }
      return removed;
    }
    if (op === 'HINCRBY') {
      const hash = asHash(rest[0]);
      const next = Number(hash.get(rest[1]) ?? '0') + Number(rest[2]);
      hash.set(rest[1], String(next));
      return next;
    }
    if (op === 'HGETALL') {
      const hash = data.get(rest[0]);
      if (hash?.kind !== 'hash') return [];
      return [...hash.value.entries()].flat();
    }
    if (op === 'EXPIRE') return 1;
    if (op === 'ZADD') {
      asZset(rest[0]).set(rest[2], Number(rest[1]));
      return 1;
    }
    if (op === 'ZREMRANGEBYSCORE') {
      const zset = data.get(rest[0]);
      if (zset?.kind !== 'zset') return 0;
      const min = rest[1] === '-inf' ? Number.NEGATIVE_INFINITY : Number(rest[1]);
      const max = rest[2] === '+inf' ? Number.POSITIVE_INFINITY : Number(rest[2]);
      let removed = 0;
      for (const [member, score] of zset.value) {
        if (score >= min && score <= max) {
          zset.value.delete(member);
          removed += 1;
        }
      }
      return removed;
    }
    if (op === 'ZRANGEBYSCORE') {
      const zset = data.get(rest[0]);
      if (zset?.kind !== 'zset') return [];
      const min = rest[1] === '-inf' ? Number.NEGATIVE_INFINITY : Number(rest[1]);
      const max = rest[2] === '+inf' ? Number.POSITIVE_INFINITY : Number(rest[2]);
      return [...zset.value.entries()]
        .filter(([, score]) => score >= min && score <= max)
        .sort((a, b) => a[1] - b[1])
        .map(([member]) => member);
    }
    if (op === 'ZCARD') {
      const zset = data.get(rest[0]);
      return zset?.kind === 'zset' ? zset.value.size : 0;
    }
    if (op === 'SADD') {
      const set = asSet(rest[0]);
      const before = set.size;
      for (const member of rest.slice(1)) set.add(member);
      return set.size - before;
    }
    if (op === 'SCARD') {
      const set = data.get(rest[0]);
      return set?.kind === 'set' ? set.value.size : 0;
    }
    if (op === 'INCR') {
      const current = data.get(rest[0]);
      const next = Number(current?.kind === 'string' ? current.value : '0') + 1;
      data.set(rest[0], { kind: 'string', value: String(next) });
      return next;
    }
    if (op === 'GET') {
      const current = data.get(rest[0]);
      return current?.kind === 'string' ? current.value : null;
    }
    if (op === 'LPUSH') {
      const list = asList(rest[0]);
      list.unshift(...rest.slice(1));
      return list.length;
    }
    if (op === 'LTRIM') {
      const list = asList(rest[0]);
      const start = Number(rest[1]);
      const stop = Number(rest[2]);
      const trimmed = list.slice(start, stop + 1);
      data.set(rest[0], { kind: 'list', value: trimmed });
      return 'OK';
    }
    if (op === 'LRANGE') {
      const list = data.get(rest[0]);
      if (list?.kind !== 'list') return [];
      const start = Number(rest[1]);
      const stop = Number(rest[2]);
      return stop < 0 ? list.value.slice(start) : list.value.slice(start, stop + 1);
    }
    if (op === 'LREM') {
      const list = data.get(rest[0]);
      if (list?.kind !== 'list') return 0;
      const value = rest[2];
      const index = list.value.indexOf(value);
      if (index === -1) return 0;
      list.value.splice(index, 1);
      return 1;
    }
    if (op === 'DEL') {
      let removed = 0;
      for (const key of rest) {
        if (data.delete(key)) removed += 1;
      }
      return removed;
    }
    throw new Error(`Unsupported Redis command in test mock: ${op}`);
  }

  return { run };
}

async function readBody(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

async function startMockRedis(token: string) {
  const redis = createMemoryRedis();
  const server: Server = createServer(async (request, response) => {
    if (request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401).end('unauthorized');
      return;
    }
    if (request.method !== 'POST' || request.url !== '/pipeline') {
      response.writeHead(404).end('not found');
      return;
    }
    const commands = JSON.parse(await readBody(request)) as Array<Array<string | number>>;
    const payload = commands.map((command) => {
      try {
        return { result: redis.run(command) };
      } catch (error) {
        return { error: error instanceof Error ? error.message : 'command failed' };
      }
    });
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(payload));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Mock Redis did not bind a port.');
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

const ENV_KEYS = [
  'VERCEL',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'CALYX_ACTIVITY_FILE',
] as const;

describe('activity store', () => {
  const originalEnv = new Map<string, string | undefined>();
  let tempDir: string | undefined;
  let mock: { url: string; close: () => Promise<void> } | undefined;

  beforeEach(async () => {
    for (const key of ENV_KEYS) originalEnv.set(key, process.env[key]);
    for (const key of ENV_KEYS) delete process.env[key];
    resetActivityStoreForTests();
    tempDir = await mkdtemp(path.join(tmpdir(), 'calyx-activity-'));
    process.env.CALYX_ACTIVITY_FILE = path.join(tempDir, 'site-activity.json');
  });

  afterEach(async () => {
    if (mock) {
      await mock.close();
      mock = undefined;
    }
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = undefined;
    }
    for (const key of ENV_KEYS) {
      const value = originalEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    resetActivityStoreForTests();
  });

  it('counts pageviews and visitors in the local file store', async () => {
    await recordActivity({ visitorId: 'visitor-aaa111', type: 'pageview', path: '/docs?x=1' });
    await recordActivity({ visitorId: 'visitor-aaa111', type: 'heartbeat', path: '/docs' });
    await recordActivity({ visitorId: 'visitor-bbb222', type: 'pageview', path: '/app' });
    await recordActivity({ visitorId: 'visitor-bbb222', type: 'wallet_connected', path: '/app', walletConnected: true });

    const snapshot = await getActivitySnapshot();
    assert.equal(snapshot.storage.mode, 'file');
    assert.equal(snapshot.storage.persistent, true);
    assert.equal(snapshot.stats.uniqueVisitors24h, 2);
    assert.equal(snapshot.stats.pageviewsToday, 2);
    assert.equal(snapshot.stats.walletConnectionsToday, 1);
    assert.equal(snapshot.online, 2);
    assert.equal(snapshot.events[0]?.path, '/app');
    assert.equal(snapshot.daily.at(-1)?.visitors, 2);

    const saved = JSON.parse(await readFile(process.env.CALYX_ACTIVITY_FILE!, 'utf8')) as {
      visitors: Record<string, { path: string }>;
    };
    assert.equal(saved.visitors['visitor-aaa111']?.path, '/docs');
  });

  it('marks Vercel memory mode as not durable', async () => {
    delete process.env.CALYX_ACTIVITY_FILE;
    process.env.VERCEL = '1';
    await recordActivity({ visitorId: 'visitor-ccc333', type: 'pageview', path: '/' });
    const snapshot = await getActivitySnapshot();
    assert.equal(snapshot.storage.mode, 'memory');
    assert.equal(snapshot.storage.persistent, false);
    assert.match(snapshot.storage.hint ?? '', /do not share memory/);
    assert.equal(snapshot.stats.pageviewsToday, 1);
  });

  it('counts the same traffic through Upstash Redis REST', async () => {
    mock = await startMockRedis('test-token');
    process.env.VERCEL = '1';
    process.env.KV_REST_API_URL = mock.url;
    process.env.KV_REST_API_TOKEN = 'test-token';

    await recordActivity({ visitorId: 'visitor-ddd444', type: 'pageview', path: '/' });
    await recordActivity({ visitorId: 'visitor-ddd444', type: 'heartbeat', path: '/' });
    await recordActivity({ visitorId: 'visitor-eee555', type: 'pageview', path: '/docs' });
    await recordActivity({
      visitorId: 'visitor-eee555',
      type: 'session_opened',
      path: '/app/new',
      walletConnected: true,
      ref: `0x${'ab'.repeat(32)}`,
    });

    const snapshot = await getActivitySnapshot();
    assert.equal(snapshot.storage.mode, 'kv');
    assert.equal(snapshot.storage.persistent, true);
    assert.equal(snapshot.stats.uniqueVisitors24h, 2);
    assert.equal(snapshot.stats.pageviewsToday, 2);
    assert.equal(snapshot.stats.sessionActionsToday, 1);
    assert.equal(snapshot.stats.onlineWallets, 1);
    assert.equal(snapshot.online, 2);
    assert.equal(snapshot.daily.at(-1)?.pageviews, 2);
    assert.equal(snapshot.events.some((event) => event.type === 'session_opened'), true);
  });

  it('accepts the Upstash REST env names as well as the Marketplace KV names', async () => {
    mock = await startMockRedis('upstash-token');
    process.env.VERCEL = '1';
    process.env.UPSTASH_REDIS_REST_URL = `${mock.url}/`;
    process.env.UPSTASH_REDIS_REST_TOKEN = 'upstash-token';

    await recordActivity({ visitorId: 'visitor-fff666', type: 'pageview', path: '/app' });
    const snapshot = await getActivitySnapshot();
    assert.equal(snapshot.storage.mode, 'kv');
    assert.equal(snapshot.stats.pageviewsToday, 1);
  });

  it('does not hide a Redis outage behind empty in-memory zeros', async () => {
    process.env.VERCEL = '1';
    process.env.KV_REST_API_URL = 'http://127.0.0.1:1';
    process.env.KV_REST_API_TOKEN = 'bad-token';
    await recordActivity({ visitorId: 'visitor-ggg777', type: 'pageview', path: '/' });
    await assert.rejects(() => getActivitySnapshot(), /fetch failed|Activity KV|ECONNREFUSED|KV/i);
  });
});
