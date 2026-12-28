import assert from 'node:assert/strict';
import net from 'node:net';
import test from 'node:test';
import { RoutingBypassGuard, supportsBypassCheck } from '../dist/leakGuard.js';
import { createPrivateTransport } from '../dist/transport.js';
import { createFlowAudit, summarizeRoutes } from '../dist/flows.js';

test('bypass check requires a Node version that publishes every net.client.socket', () => {
  assert.equal(supportsBypassCheck('20.20.2'), false);
  assert.equal(supportsBypassCheck('22.16.9'), false);
  assert.equal(supportsBypassCheck('22.17.0'), true);
  assert.equal(supportsBypassCheck('24.1.0'), false);
  assert.equal(supportsBypassCheck('24.2.0'), true);
  assert.equal(supportsBypassCheck('24.22.2'), true);
  assert.equal(supportsBypassCheck('25.0.0'), true);
});

function connectOnce(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const finish = () => {
      socket.destroy();
      setTimeout(resolve, 40);
    };
    socket.once('error', finish);
    socket.once('connect', finish);
    setTimeout(finish, 500);
  });
}

test('guard flags an app-phase TCP connection that did not happen during tunnel setup', async () => {
  const guard = new RoutingBypassGuard({ enforce: false });
  guard.start();
  guard.setPhase('app');
  await connectOnce('127.0.0.1', 9);
  guard.stop();
  const result = guard.result();
  assert.equal(result.ok, false);
  assert.ok(result.bypass.some((item) => item.host === '127.0.0.1'));
  assert.throws(() => guard.assertNoBypass(), /Routing bypass detected/);
});

test('guard allows app-phase connections to hosts that were contacted during setup', async () => {
  const server = net.createServer((socket) => socket.end());
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const guard = new RoutingBypassGuard();
  try {
    guard.start();
    guard.setPhase('setup');
    await connectOnce('127.0.0.1', port);
    guard.setPhase('app');
    await connectOnce('127.0.0.1', port);
    guard.stop();
    const result = guard.result();
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.deepEqual(result.setupHosts, ['127.0.0.1']);
  } finally {
    guard.stop();
    await new Promise((resolve) => server.close(resolve));
  }
});

async function withServer(run) {
  let hits = 0;
  const sockets = new Set();
  const server = net.createServer((socket) => {
    hits += 1;
    sockets.add(socket);
    socket.destroy();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(server.address().port, () => hits);
  } finally {
    for (const socket of sockets) socket.destroy();
    server.close();
  }
}

test('starting the guard twice keeps setup hosts and does not reset the run', async () => {
  await withServer(async (port, hits) => {
    const guard = new RoutingBypassGuard();
    try {
      guard.start();
      guard.setPhase('setup');
      await connectOnce('127.0.0.1', port);
      guard.start();
      guard.setPhase('app');
      await connectOnce('127.0.0.1', port);
      guard.stop();
      assert.equal(guard.result().ok, true, JSON.stringify(guard.result()));
      assert.equal(hits(), 2);
    } finally {
      guard.stop();
    }
  });
});

test('enforcing guard blocks an app-phase hostname connection before it reaches the destination', async () => {
  await withServer(async (port, hits) => {
    const guard = new RoutingBypassGuard();
    try {
      guard.start();
      guard.setPhase('app');
      await assert.rejects(() => fetch(`http://localhost:${port}/`), (error) => {
        const cause = error.cause ?? error;
        assert.equal(cause.code, 'CALYX_MIXNET_BYPASS_BLOCKED');
        return true;
      });
      await new Promise((resolve) => setTimeout(resolve, 60));
      assert.equal(hits(), 0, 'blocked request must not reach the server');
    } finally {
      guard.stop();
    }
    const result = guard.result();
    assert.equal(result.ok, false);
    assert.equal(result.enforced, true);
    assert.ok(result.bypass.some((item) => item.host === 'localhost' && item.blocked));
  });
});

test('enforcing guard tears down an app-phase IP-literal connection before it connects', async () => {
  await withServer(async (port) => {
    const guard = new RoutingBypassGuard();
    let connected = false;
    let errorCode;
    try {
      guard.start();
      guard.setPhase('app');
      await new Promise((resolve) => {
        const socket = net.connect({ host: '127.0.0.1', port });
        socket.once('connect', () => {
          connected = true;
          socket.destroy();
          resolve();
        });
        socket.once('error', (error) => {
          errorCode = error.code;
          resolve();
        });
      });
    } finally {
      guard.stop();
    }
    assert.equal(connected, false);
    assert.equal(errorCode, 'CALYX_MIXNET_BYPASS_BLOCKED');
    assert.equal(guard.result().ok, false);
  });
});

test('enforcing guard does not block setup hosts or the explicit baseline phase', async () => {
  await withServer(async (port, hits) => {
    const guard = new RoutingBypassGuard();
    try {
      guard.start();
      guard.setPhase('setup');
      await connectOnce('127.0.0.1', port);
      guard.setPhase('app');
      await connectOnce('127.0.0.1', port);
      guard.setPhase('baseline');
      await fetch(`http://localhost:${port}/`).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 60));
    } finally {
      guard.stop();
    }
    assert.equal(hits(), 3);
    assert.equal(guard.result().ok, true, JSON.stringify(guard.result()));
  });
});

test('private transport fails closed when Nym tunnel setup fails', async () => {
  const mixnet = {
    async setupMixTunnel() {
      throw new Error('gateway unreachable');
    },
    async mixFetch() {
      throw new Error('must not be called');
    },
  };
  await assert.rejects(
    () => createPrivateTransport({ mixnet }),
    /Private Agent Mode failed closed.*gateway unreachable/,
  );
});

test('private transport routes every fetch through mixFetch and labels it mixnet', async () => {
  const calls = [];
  const mixnet = {
    async setupMixTunnel() {
      calls.push('setup');
    },
    async mixFetch(url, init) {
      calls.push(['mixFetch', String(url), init?.method ?? 'GET']);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  };
  const transport = await createPrivateTransport({ mixnet });
  const audit = createFlowAudit();
  const response = await transport.fetch('https://example.test/data');
  assert.deepEqual(await response.json(), { ok: true });
  audit.record({
    id: 'flow',
    method: 'GET',
    destination: 'example.test',
    route: transport.route,
    durationMs: 12.34,
    ok: true,
  });
  assert.equal(transport.mode, 'private');
  assert.equal(transport.route, 'mixnet');
  assert.deepEqual(calls, ['setup', ['mixFetch', 'https://example.test/data', 'GET']]);
  assert.deepEqual(summarizeRoutes(audit.records), { mixnet: 1, clearnet: 0, failed: 0 });
  await transport.close();
});

test('shield guard lets the relay host through and blocks everything else', async () => {
  await withServer(async (port, hits) => {
    const guard = new RoutingBypassGuard({ allowHosts: ['127.0.0.1'], networkLabel: 'the Calyx Shield relay' });
    try {
      guard.start();
      guard.setPhase('app');
      await connectOnce('127.0.0.1', port);
      assert.equal(hits(), 1, 'the relay host is allowed');
      // A hostname is blocked after DNS lookup, before any SYN.
      await connectOnce('localhost', port);
      await new Promise((resolve) => setTimeout(resolve, 60));
      assert.equal(hits(), 1, 'any other host is stopped before it connects');
    } finally {
      guard.stop();
    }
    const result = guard.result();
    assert.equal(result.ok, false);
    assert.deepEqual(result.bypass.map((item) => [item.host, item.blocked]), [['localhost', true]]);
    assert.ok(result.setupHosts.includes('127.0.0.1'));
  });
});
