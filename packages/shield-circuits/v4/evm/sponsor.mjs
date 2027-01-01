import assert from 'node:assert/strict';
import { createOhttpFetch, generateGatewayKeyPair } from '@usecalyx/shield-sdk';
import { listen, RELAYER_KEY } from '../../../../services/shield-relay/test/anvil-fixture.mjs';
import { createGatewayHandler, createRelayHandler, Relayer } from '../../../../services/shield-relay/dist/index.js';

export async function sponsoredPayment(client, pool, args) {
  const keys = await generateGatewayKeyPair(1);
  const relayer = new Relayer({ privateKey: RELAYER_KEY, minDelayMs: 0, maxDelayMs: 10,
    chains: [{ chainId: 31337, name: 'Anvil', rpcUrl: client.transport.url, escrow: pool.address, localV4: true }] });
  const gateway = await listen(createGatewayHandler({ keys, rpc: {}, relayer, relayToken: 'fixture' }));
  let relay;
  try {
    relay = await listen(createRelayHandler({ gatewayUrl: `${gateway.url}/gateway`, relayToken: 'fixture' }));
    const origin = 'https://gateway.calyx.invalid';
    const send = createOhttpFetch({ relayUrl: `${relay.url}/ohttp`, keyConfig: keys, gatewayOrigin: origin });
    const action = { kind: 'shield-v4', chainId: 31337, pool: pool.address, data: pool.encode('spend', args) };
    const post = changes => send(`${origin}/relayer/actions`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...action, ...changes }) });
    for (const change of [{ chainId: 42431 }, { pool: relayer.account.address },
      { data: action.data + '00' }, { data: pool.encode('refund', [0n]) }]) assert.equal((await post(change)).status, 400);
    const results = await Promise.all([post({}), post({})]);
    assert.deepEqual(results.map(r => r.status).sort(), [202, 409]);
    const job = await results.find(r => r.status === 202).json();
    const final = await relayer.waitFor(job.id);
    assert.equal(final.state, 'confirmed', final.error);
    const receipt = await client.getTransactionReceipt({ hash: final.txHash });
    assert.equal(receipt.from.toLowerCase(), relayer.account.address.toLowerCase());
    assert.equal(receipt.to.toLowerCase(), pool.address.toLowerCase());
    console.log('V4 OHTTP sponsored payment, selector checks and replay rejection passed.');
    return receipt;
  } finally { relay?.close(); gateway.close(); }
}
