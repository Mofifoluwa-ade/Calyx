// Runs the shield-claim / shield-settle / shield-withdraw CLI as a child
// process against a local anvil chain behind a real relay, gateway and
// relayer. The child talks to the relay at "localhost"; the gateway and the
// chain are on 127.0.0.1, which the child's guard would block.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { encodeKeyConfigList } from '@usecalyx/shield-sdk';
import { CHAIN_ID, foundryMissing, startShieldStack } from '../../shield-relay/test/anvil-fixture.mjs';

const run = promisify(execFile);
const cli = join(dirname(fileURLToPath(import.meta.url)), '../dist/cli.js');

test('shield worker claims, settles and withdraws over OHTTP with a gasless session address', { skip: foundryMissing, timeout: 600_000 }, async () => {
  const stack = await startShieldStack();
  try {
    const sessionId = await stack.openSession('agent-shield-session');
    const env = {
      ...process.env,
      CALYX_SHIELD_CHAIN_ID: String(CHAIN_ID),
      CALYX_SHIELD_RELAY_URL: `http://localhost:${stack.relay.port}/ohttp`,
      CALYX_SHIELD_GATEWAY_KEY_CONFIG: `0x${Buffer.from(encodeKeyConfigList([stack.keys])).toString('hex')}`,
      CALYX_ROBINHOOD_ESCROW: stack.escrow,
      CALYX_WORKER_PRIVATE_KEY: generatePrivateKey(),
    };
    const agent = async (...args) => JSON.parse((await run(process.execPath, [cli, ...args], { env, timeout: 120_000 })).stdout);

    const claim = await agent('shield-claim', '--session', sessionId);
    assert.equal(claim.claimed, true);
    assert.equal(claim.state, 'confirmed');
    assert.equal(claim.guard.ok, true);
    assert.deepEqual(claim.guard.bypass, []);
    assert.ok(claim.routeAudit.records.length > 0);
    assert.ok(claim.routeAudit.records.every((record) => record.route === 'ohttp'));
    const sessionWorker = claim.sessionWorker;
    const session = await stack.client.readContract({ address: stack.escrow, abi: stack.escrowArtifact.abi, functionName: 'sessions', args: [sessionId] });
    assert.equal(session[2].toLowerCase(), sessionWorker.toLowerCase());

    // Same wallet, same session: the CLI re-derives the same session address.
    const voucher = await stack.signVoucher({ sessionId, worker: sessionWorker, cumulativeAmount: 60_000_000n, isFinal: true });
    const settle = await agent('shield-settle', '--session', sessionId, '--amount', '60000000', '--voucher', voucher, '--final');
    assert.equal(settle.sessionWorker, sessionWorker);
    assert.equal(settle.state, 'confirmed');

    const payout = privateKeyToAccount(generatePrivateKey()).address;
    const withdraw = await agent('shield-withdraw', '--session', sessionId, '--token', stack.token, '--to', payout);
    assert.equal(withdraw.state, 'confirmed');
    const feeBps = BigInt(session[9]);
    const paid = await stack.client.readContract({ address: stack.token, abi: stack.tokenArtifact.abi, functionName: 'balanceOf', args: [payout] });
    assert.equal(paid, 60_000_000n - (60_000_000n * feeBps) / 10_000n);

    // Neither the session address nor the worker's wallet ever touched the chain.
    for (const address of [sessionWorker, privateKeyToAccount(env.CALYX_WORKER_PRIVATE_KEY).address]) {
      assert.equal(await stack.client.getTransactionCount({ address }), 0);
      assert.equal(await stack.client.getBalance({ address }), 0n);
    }
  } finally {
    stack.close();
  }
});

test('shield worker refuses to start without a pinned gateway key config', async () => {
  const env = { ...process.env, CALYX_SHIELD_RELAY_URL: 'https://relay.example/ohttp', CALYX_SHIELD_GATEWAY_KEY_CONFIG: '' };
  await assert.rejects(() => run(process.execPath, [cli, 'shield-claim'], { env }), /CALYX_SHIELD_GATEWAY_KEY_CONFIG/);
});

test('shield worker refuses plain-http relays other than localhost', async () => {
  const env = { ...process.env, CALYX_SHIELD_RELAY_URL: 'http://relay.example/ohttp', CALYX_SHIELD_GATEWAY_KEY_CONFIG: '0x00' };
  await assert.rejects(() => run(process.execPath, [cli, 'shield-claim'], { env }), /https/);
});
