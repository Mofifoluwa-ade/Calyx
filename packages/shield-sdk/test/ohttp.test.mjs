import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OhttpError,
  createOhttpFetch,
  decapsulateRequest,
  decodeKeyConfigList,
  decodeRequest,
  decodeResponse,
  encapsulateRequest,
  encodeKeyConfigList,
  encodeRequest,
  encodeResponse,
  encodeVarint,
  gatewayKeyPairFromPrivate,
  generateGatewayKeyPair,
} from '../dist/index.js';

const hex = (bytes) => Buffer.from(bytes).toString('hex');

test('varints match RFC 9000 examples', () => {
  assert.equal(hex(encodeVarint(37)), '25');
  assert.equal(hex(encodeVarint(15293)), '7bbd');
  assert.equal(hex(encodeVarint(494878333)), '9d7f3e7d');
  assert.equal(hex(encodeVarint(2 ** 32)), 'c000000100000000');
  assert.throws(() => encodeVarint(2 ** 62), /out of range/);
});

test('binary HTTP request matches the RFC 9292 known-length example', () => {
  // RFC 9292 §5.1 (headers without the trailing padding).
  const encoded = encodeRequest({
    method: 'GET',
    scheme: 'https',
    authority: '',
    path: '/hello.txt',
    headers: [
      ['user-agent', 'curl/7.16.3 libcurl/7.16.3 OpenSSL/0.9.7l zlib/1.2.3'],
      ['host', 'www.example.com'],
      ['accept-language', 'en, mi'],
    ],
    body: new Uint8Array(),
  });
  // Built by hand from RFC 9292 §3: framing 0, four control fields,
  // a length-prefixed field section, empty content, empty trailers.
  const lp = (str) => Buffer.concat([Buffer.from([Buffer.byteLength(str)]), Buffer.from(str)]);
  const fields = Buffer.concat([
    lp('user-agent'), lp('curl/7.16.3 libcurl/7.16.3 OpenSSL/0.9.7l zlib/1.2.3'),
    lp('host'), lp('www.example.com'),
    lp('accept-language'), lp('en, mi'),
  ]);
  const expected = Buffer.concat([
    Buffer.from([0x00]), lp('GET'), lp('https'), lp(''), lp('/hello.txt'),
    Buffer.from([0x40 | (fields.length >> 8), fields.length & 0xff]), fields,
    Buffer.from([0x00, 0x00]),
  ]);
  assert.equal(hex(encoded), expected.toString('hex'));
  const decoded = decodeRequest(encoded);
  assert.equal(decoded.method, 'GET');
  assert.equal(decoded.path, '/hello.txt');
  assert.deepEqual(decoded.headers[2], ['accept-language', 'en, mi']);
  // Padding after a known-length message is allowed.
  const padded = new Uint8Array(encoded.length + 8);
  padded.set(encoded);
  assert.equal(decodeRequest(padded).path, '/hello.txt');
});

test('binary HTTP response round-trips and skips 1xx', () => {
  const body = new TextEncoder().encode('{"ok":true}');
  const encoded = encodeResponse({ status: 200, headers: [['Content-Type', 'application/json']], body });
  const decoded = decodeResponse(encoded);
  assert.equal(decoded.status, 200);
  assert.deepEqual(decoded.headers, [['content-type', 'application/json']]);
  assert.equal(new TextDecoder().decode(decoded.body), '{"ok":true}');
  // 1xx informational before the final response.
  const withInfo = Uint8Array.from([0x01, 0x40, 0x67, 0x00, ...encoded.slice(1)]);
  assert.equal(decodeResponse(withInfo).status, 200);
});

test('key config list round-trips and rejects foreign suites', async () => {
  const keys = await generateGatewayKeyPair(7);
  const list = encodeKeyConfigList([keys]);
  const parsed = decodeKeyConfigList(list);
  assert.equal(parsed.keyId, 7);
  assert.equal(hex(parsed.publicKey), hex(keys.publicKey));
  const foreign = Uint8Array.from(list);
  foreign[4] = 0x10; // KEM id 0x0010 (P-256)
  assert.throws(() => decodeKeyConfigList(foreign), /no X25519/);
  const again = await gatewayKeyPairFromPrivate(keys.privateKey, 7);
  assert.equal(hex(again.publicKey), hex(keys.publicKey));
});

test('request and response encapsulation round-trip', async () => {
  const keys = await generateGatewayKeyPair(1);
  const request = {
    method: 'POST',
    scheme: 'https',
    authority: 'gateway.calyx.invalid',
    path: '/rpc/46630',
    headers: [['content-type', 'application/json']],
    body: new TextEncoder().encode('{"jsonrpc":"2.0","id":1,"method":"eth_chainId"}'),
  };
  const client = await encapsulateRequest(keys, request);
  assert.equal(client.body[0], 1);
  const gateway = await decapsulateRequest(keys, client.body);
  assert.equal(gateway.request.path, '/rpc/46630');
  assert.equal(new TextDecoder().decode(gateway.request.body), new TextDecoder().decode(request.body));
  const sealed = await gateway.seal({ status: 200, headers: [], body: new TextEncoder().encode('0xb626') });
  const opened = await client.open(sealed);
  assert.equal(new TextDecoder().decode(opened.body), '0xb626');

  // Tampering is detected on both legs.
  const tampered = Uint8Array.from(client.body);
  tampered[tampered.length - 1] ^= 1;
  await assert.rejects(() => decapsulateRequest(keys, tampered), (e) => e instanceof OhttpError && e.status === 400);
  const badResponse = Uint8Array.from(sealed);
  badResponse[badResponse.length - 1] ^= 1;
  await assert.rejects(() => client.open(badResponse));

  // Wrong key id and a different gateway key are refused.
  const other = await generateGatewayKeyPair(1);
  await assert.rejects(() => decapsulateRequest({ ...keys, keyId: 2 }, client.body), (e) => e.status === 422);
  await assert.rejects(() => decapsulateRequest(other, client.body), (e) => e.status === 400);
});

test('createOhttpFetch sends only ciphertext and refuses other origins', async () => {
  const keys = await generateGatewayKeyPair(1);
  const seen = [];
  const transportFetch = async (url, init) => {
    seen.push({ url, init });
    const { request, seal } = await decapsulateRequest(keys, new Uint8Array(init.body));
    const echo = JSON.stringify({ path: request.path, headers: request.headers });
    return new Response(await seal({ status: 201, headers: [['x-test', '1']], body: new TextEncoder().encode(echo) }), {
      headers: { 'content-type': 'message/ohttp-res' },
    });
  };
  const ofetch = createOhttpFetch({
    relayUrl: 'https://relay.example/ohttp',
    gatewayOrigin: 'https://gateway.calyx.invalid',
    keyConfig: keys,
    transportFetch,
  });
  const response = await ofetch('https://gateway.calyx.invalid/feed?x=1', {
    headers: { 'content-type': 'application/json', cookie: 'secret=1', 'user-agent': 'me', 'accept-language': 'yo-NG', 'x-custom': '1' },
  });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('x-test'), '1');
  const echoed = await response.json();
  assert.equal(echoed.path, '/feed?x=1');
  assert.deepEqual(echoed.headers, [['content-type', 'application/json']]);
  assert.equal(seen[0].url, 'https://relay.example/ohttp');
  assert.ok(!Buffer.from(seen[0].init.body).toString('latin1').includes('/feed'));
  await assert.rejects(() => ofetch('https://evil.example/'), /only reaches/);
});
