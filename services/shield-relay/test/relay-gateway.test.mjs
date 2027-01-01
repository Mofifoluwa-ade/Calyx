import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createOhttpFetch, decodeKeyConfigList, generateGatewayKeyPair } from '@usecalyx/shield-sdk';
import { chainsFromEnv, checkRpcCall, createGatewayHandler, createRelayHandler, SHIELD_CHAINS, WindowLimiter } from '../dist/index.js';

async function listen(handler) {
  const server = createServer(handler);
  const sockets = new Set();
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => { for (const s of sockets) s.destroy(); server.close(); },
  };
}

async function stack({ relayToken = 'tok', rpcHandler, keys: providedKeys, gatewayOptions = {} } = {}) {
  const keys = providedKeys ?? await generateGatewayKeyPair(1);
  const upstreamSeen = [];
  const rpc = await listen(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    upstreamSeen.push({ headers: req.headers, body: JSON.parse(body) });
    const reply = rpcHandler ? rpcHandler(JSON.parse(body)) : { jsonrpc: '2.0', id: 1, result: '0xb626' };
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(reply));
  });
  const gatewaySeen = [];
  const gatewayHandler = createGatewayHandler({ keys, rpc: { 46630: rpc.url }, relayToken, ...gatewayOptions });
  const gateway = await listen((req, res) => {
    gatewaySeen.push({ headers: { ...req.headers }, remote: req.socket.remoteAddress });
    return gatewayHandler(req, res);
  });
  const relay = await listen(createRelayHandler({
    gatewayUrl: `${gateway.url}/gateway`,
    gatewayKeysUrl: `${gateway.url}/ohttp-keys`,
    relayToken,
  }));
  return {
    keys, rpc, gateway, relay, upstreamSeen, gatewaySeen,
    close: () => { rpc.close(); gateway.close(); relay.close(); },
  };
}

test('browser preflight stays at the relay and allows the OHTTP media type', async () => {
  const s = await stack();
  try {
    const response = await fetch(`${s.relay.url}/ohttp`, { method: 'OPTIONS', headers: {
      origin: 'https://wallet.example', 'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    } });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.equal(response.headers.get('access-control-allow-headers'), 'content-type');
    assert.equal(response.headers.get('access-control-allow-credentials'), null);
    assert.equal(s.gatewaySeen.length, 0);
  } finally { s.close(); }
});

test('a JSON-RPC call goes client -> relay -> gateway -> RPC and back', async () => {
  const s = await stack();
  try {
    const keyConfig = decodeKeyConfigList(new Uint8Array(await (await fetch(`${s.relay.url}/ohttp-keys`)).arrayBuffer()));
    const ofetch = createOhttpFetch({ relayUrl: `${s.relay.url}/ohttp`, keyConfig, gatewayOrigin: 'https://gateway.calyx.invalid' });
    const res = await ofetch('https://gateway.calyx.invalid/rpc/46630', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: 'id=me', 'accept-language': 'yo-NG' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).result, '0xb626');
    // The gateway saw only the relay's fixed headers, never the client's.
    const seen = s.gatewaySeen.find((r) => r.headers['content-type'] === 'message/ohttp-req');
    assert.equal(seen.headers['user-agent'], 'calyx-shield-relay');
    assert.equal(seen.headers['accept-language'], '*');
    assert.equal(seen.headers.cookie, undefined);
    assert.equal(seen.headers['x-forwarded-for'], undefined);
    // The upstream RPC got the call with no cookie and no client identity.
    assert.equal(s.upstreamSeen[0].headers.cookie, undefined);
    assert.equal(s.upstreamSeen[0].body.method, 'eth_chainId');
  } finally {
    s.close();
  }
});

test('the gateway refuses requests that skip the relay', async () => {
  const s = await stack();
  try {
    const res = await fetch(`${s.gateway.url}/gateway`, { method: 'POST', headers: { 'content-type': 'message/ohttp-req' }, body: new Uint8Array(64) });
    assert.equal(res.status, 403);
  } finally {
    s.close();
  }
});

test('the relay forwards only ciphertext and rejects other content types', async () => {
  const s = await stack();
  try {
    const plain = await fetch(`${s.relay.url}/ohttp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(plain.status, 415);
    const garbage = await fetch(`${s.relay.url}/ohttp`, { method: 'POST', headers: { 'content-type': 'message/ohttp-req' }, body: new Uint8Array(80) });
    assert.equal(garbage.status, 422); // key id 0 is unknown to the gateway
    assert.equal(await garbage.text(), 'Gateway error.');
  } finally {
    s.close();
  }
});

test('disallowed RPC methods never reach the upstream', async () => {
  const s = await stack();
  try {
    const keyConfig = s.keys;
    const ofetch = createOhttpFetch({ relayUrl: `${s.relay.url}/ohttp`, keyConfig, gatewayOrigin: 'https://gateway.calyx.invalid' });
    for (const method of ['eth_sign', 'eth_accounts', 'debug_traceTransaction', 'eth_newFilter', 'personal_unlockAccount']) {
      const res = await ofetch('https://gateway.calyx.invalid/rpc/46630', {
        method: 'POST',
        body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params: [] }),
      });
      const body = await res.json();
      assert.equal(body.error.code, -32601, method);
      assert.equal(body.id, 7);
    }
    const unknownChain = await ofetch('https://gateway.calyx.invalid/rpc/1', { method: 'POST', body: '{}' });
    assert.equal(unknownChain.status, 404);
    const otherPath = await ofetch('https://gateway.calyx.invalid/anything-else');
    assert.equal(otherPath.status, 404);
    assert.equal(s.upstreamSeen.length, 0);
  } finally {
    s.close();
  }
});

test('eth_getLogs needs a bounded block range', () => {
  assert.match(checkRpcCall({ method: 'eth_getLogs', params: [{}] }), /numeric/);
  assert.match(checkRpcCall({ method: 'eth_getLogs', params: [{ fromBlock: '0x0', toBlock: '0x100000' }] }), /too large/);
  assert.match(checkRpcCall({ method: 'eth_getLogs', params: [{ fromBlock: '0xzz', toBlock: '0x20' }] }), /numeric/);
  assert.match(checkRpcCall({ method: 'eth_getLogs', params: [{ fromBlock: '0x20', toBlock: '0x10' }] }), /exceed/);
  assert.equal(checkRpcCall({ method: 'eth_getLogs', params: [{ fromBlock: '0x10', toBlock: '0x20' }] }), null);
  assert.match(checkRpcCall({ method: 'eth_getLogs', params: [{ blockHash: '0xabc' }] }), /blockHash/);
  assert.equal(checkRpcCall({ method: 'eth_getLogs', params: [{ blockHash: '0x' + 'ab'.repeat(32) }] }), null);
  for (const tag of ['latest', 'pending']) {
    assert.equal(checkRpcCall({ method: 'eth_getLogs', params: [{ fromBlock: tag, toBlock: tag }] }), null);
  }
});

test('gateway accepts rotated key ids and list key configs', async () => {
  const older = await generateGatewayKeyPair(1);
  const active = await generateGatewayKeyPair(2);
  const s = await stack({ keys: [active, older] });
  try {
    const configBytes = new Uint8Array(await (await fetch(`${s.gateway.url}/ohttp-keys`)).arrayBuffer());
    const first = decodeKeyConfigList(configBytes);
    assert.equal(first.keyId, 2);
    for (const keyConfig of [active, older]) {
      const ofetch = createOhttpFetch({ relayUrl: `${s.relay.url}/ohttp`, keyConfig,
        gatewayOrigin: 'https://gateway.calyx.invalid' });
      const res = await ofetch('https://gateway.calyx.invalid/rpc/46630', {
        method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
      });
      assert.equal(res.status, 200);
      assert.equal((await res.json()).result, '0xb626');
    }
  } finally { s.close(); }
});

test('gateway rejects malformed log filters without reaching the upstream', async () => {
  const s = await stack();
  try {
    const ofetch = createOhttpFetch({ relayUrl: `${s.relay.url}/ohttp`, keyConfig: s.keys,
      gatewayOrigin: 'https://gateway.calyx.invalid' });
    const res = await ofetch('https://gateway.calyx.invalid/rpc/46630', {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'eth_getLogs',
        params: [{ fromBlock: '0xnothex', toBlock: '0x20' }] }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).error.code, -32601);
    assert.equal(s.upstreamSeen.length, 0);
  } finally { s.close(); }
});

test('gateway and relay cap oversized upstream bodies', async () => {
  const large = await stack({ rpcHandler: () => ({ result: 'x'.repeat(700_000) }) });
  try {
    const request = createOhttpFetch({ relayUrl: `${large.relay.url}/ohttp`, keyConfig: large.keys,
      gatewayOrigin: 'https://gateway.calyx.invalid' });
    const response = await request('https://gateway.calyx.invalid/rpc/46630', {
      method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: ['x'.repeat(520_000)] }),
    });
    assert.equal((await response.json()).result.length, 700_000);
  } finally { large.close(); }
  const s = await stack({
    rpcHandler: () => ({ jsonrpc: '2.0', id: 1, result: 'x'.repeat(5000) }),
    gatewayOptions: { maxUpstreamBytes: 1024 },
  });
  try {
    const ofetch = createOhttpFetch({ relayUrl: `${s.relay.url}/ohttp`, keyConfig: s.keys,
      gatewayOrigin: 'https://gateway.calyx.invalid' });
    const res = await ofetch('https://gateway.calyx.invalid/rpc/46630', {
      method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
    });
    assert.equal(res.status, 502);
  } finally { s.close(); }
});

test('window limiter forgets keys each window', () => {
  let now = 0;
  const limiter = new WindowLimiter(2, 1000, () => now);
  assert.ok(limiter.take('a'));
  assert.ok(limiter.take('a'));
  assert.ok(!limiter.take('a'));
  assert.ok(limiter.take('b'));
  now = 1000;
  assert.ok(limiter.take('a'));
});

test('shield chain config covers Tempo, Robinhood, Giwa and Elysium', () => {
  for (const id of [42431, 46630, 91342, 99801]) assert.ok(SHIELD_CHAINS[id]);
  const escrow = '0x1111111111111111111111111111111111111111';
  const { rpc, relay } = chainsFromEnv({
    CALYX_SHIELD_CHAINS: '42431,46630,91342,99801',
    CALYX_TEMPO_ESCROW: escrow,
    CALYX_ELYSIUM_ESCROW: escrow,
    CALYX_ELYSIUM_RPC_URL: 'https://elysium.example',
  });
  assert.deepEqual(Object.keys(rpc).map(Number).sort((a, b) => a - b), [42431, 46630, 91342, 99801]);
  assert.equal(rpc[99801], 'https://elysium.example');
  assert.equal(relay.length, 2);
  const tempo = relay.find((chain) => chain.chainId === 42431);
  assert.equal(tempo.nativeCurrency.symbol, 'USD');
  assert.equal(relay.find((chain) => chain.chainId === 99801).nativeCurrency.symbol, 'HYPE');
});

test('Anvil sponsorship is opt-in and exposes no extra RPC upstream', () => {
  const pool = '0x' + '22'.repeat(20);
  assert.equal(chainsFromEnv({}).relay.length, 0);
  const { rpc, relay } = chainsFromEnv({ CALYX_ANVIL_SHIELD_POOL: pool });
  assert.equal(rpc[31337], undefined);
  assert.deepEqual(relay, [{ chainId: 31337, name: 'Local Shield', localV4: true,
    rpcUrl: 'http://127.0.0.1:8545', escrow: pool }]);
  assert.throws(() => chainsFromEnv({ CALYX_ANVIL_SHIELD_POOL: '0x' + '00'.repeat(20) }));
});
