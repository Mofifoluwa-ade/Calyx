import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReportMarkdown, isIpAddress, median } from '../dist/routingReport.js';

test('median handles odd and even run counts', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.equal(median([42]), 42);
});

test('echo source validation accepts IPv4/IPv6 and rejects error pages', () => {
  assert.equal(isIpAddress('198.51.100.24'), true);
  assert.equal(isIpAddress('2001:db8::1'), true);
  assert.equal(isIpAddress('<html>rate limited</html>'), false);
  assert.equal(isIpAddress(''), false);
});

test('routing report markdown documents flows, pass checks and redacted direct IP', () => {
  const markdown = buildReportMarkdown({
    ok: true,
    generatedAt: '2026-12-17T00:00:00.000Z',
    nodeVersion: '24.22.2',
    chainId: 97,
    rpcDestination: 'data-seed-prebsc-1-s1.bnbchain.org',
    apiDestination: 'calyx-pay.vercel.app/api/sessions?chainId=97',
    tunnelSetupMs: 8123,
    runsPerFlow: 3,
    outboundFlows: [
      {
        id: 'eth_blockNumber',
        label: 'BSC RPC eth_blockNumber',
        method: 'eth_blockNumber',
        destination: 'data-seed-prebsc-1-s1.bnbchain.org',
        route: 'mixnet',
        reason: null,
      },
    ],
    clearnetExceptions: [
      { id: 'nym-gateway', method: 'WebSocket tunnel', destination: 'entry gateway', reason: 'Carries mixnet packets.' },
    ],
    sourceIp: {
      echoService: 'https://api.ipify.org',
      mixnetIp: '198.51.100.24',
      directIp: '203.0.113.7',
      directIpRedacted: true,
      differ: true,
    },
    bypassCheck: {
      ok: true,
      result: 'PASS',
      mechanism: 'node:diagnostics_channel net.client.socket',
      nodeVersion: '24.22.2',
      setupHosts: ['validator.nymtech.net', 'gateway.example.net'],
      appConnections: [],
      bypass: [],
      limits: ['Sees new TCP connections only.'],
    },
    latency: [
      {
        id: 'eth_blockNumber',
        label: 'BSC RPC eth_blockNumber',
        destination: 'data-seed-prebsc-1-s1.bnbchain.org',
        mixnetRunsMs: [610, 590, 625],
        directRunsMs: [112, 105, 109],
        mixnetMedianMs: 610,
        directMedianMs: 109,
        overheadMs: 501,
      },
    ],
  });
  assert.match(markdown, /Report status: \*\*PASS\*\*/);
  assert.match(markdown, /BSC RPC eth_blockNumber \(eth_blockNumber\)/);
  assert.match(markdown, /203\.0\.113\.7/);
  assert.match(markdown, /real client IP redacted/);
  assert.match(markdown, /Tunnel setup time: 8123 ms/);
  assert.match(markdown, /\| BSC RPC eth_blockNumber \| 610 \| 109 \| 501 \|/);
  assert.doesNotMatch(markdown, /192\.0\.2|10\.\d+\.\d+\.\d+/);
});
