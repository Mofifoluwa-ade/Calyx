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
  const guard = new RoutingBypassGuard();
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
