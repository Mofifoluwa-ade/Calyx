// End to end on a local anvil chain: a worker with a fresh, never-funded
// session address claims, settles and withdraws through
// OHTTP relay -> gateway -> transaction relayer, and reads chain state
// through the same path. Skips when Foundry (forge + anvil) is not installed.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createPublicClient, http } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { createOhttpFetch, sessionWorkerAccount, signClaim, signSettle, signWithdraw } from '@usecalyx/shield-sdk';
import { CHAIN_ID, foundryMissing, startShieldStack } from './anvil-fixture.mjs';

test('worker claims, settles and withdraws through OHTTP and the relayer', { skip: foundryMissing, timeout: 600_000 }, async () => {
  const stack = await startShieldStack();
  try {
    const { chain, client: direct, escrow, token, escrowArtifact, tokenArtifact, keys, relay } = stack;
    const sessionId = await stack.openSession('e2e-session');

    // Worker side: everything goes through the relay.
    const origin = 'https://gateway.calyx.invalid';
    const ofetch = createOhttpFetch({ relayUrl: `${relay.url}/ohttp`, keyConfig: keys, gatewayOrigin: origin });
    const privateRpc = createPublicClient({ chain, transport: http(`${origin}/rpc/${CHAIN_ID}`, { fetchFn: ofetch }) });
    const api = async (path, body) => {
      const res = await ofetch(`${origin}${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) } : {});
      return { status: res.status, body: await res.json() };
    };
    const run = async (action, concurrent = false) => {
      const attempts = await Promise.all(Array.from({ length: concurrent ? 2 : 1 },
        () => api('/relayer/actions', action)));
      if (concurrent) assert.deepEqual(attempts.map(r => r.status).sort(), [202, 409]);
      const queued = attempts.find(r => r.status === 202) ?? attempts[0];
      assert.equal(queued.status, 202, JSON.stringify(queued.body));
      assert.ok(!('client' in queued.body));
      for (let i = 0; i < 200; i += 1) {
        const { body } = await api(`/relayer/actions/${queued.body.id}`);
        if (body.state === 'confirmed') return body;
        assert.notEqual(body.state, 'failed', body.error);
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error('relay job did not confirm');
    };

    const info = await api('/relayer');
    assert.equal(info.body.chains[0].escrow.toLowerCase(), escrow.toLowerCase());
    assert.equal(await privateRpc.getChainId(), CHAIN_ID);

    const sessionSeed = generatePrivateKey();
    const worker = sessionWorkerAccount({ sessionSeed, chainId: CHAIN_ID, escrow, sessionId });
    const base = { account: worker, chainId: CHAIN_ID, escrow };

    // Claim.
    const claim = await signClaim({ ...base, sessionId, generation: 0 });
    await run(claim, true);
    const session = await privateRpc.readContract({ address: escrow, abi: escrowArtifact.abi, functionName: 'sessions', args: [sessionId] });
    assert.equal(session[2].toLowerCase(), worker.address.toLowerCase());

    // Replays and foreign escrows are refused before any gas is spent.
    assert.equal((await api('/relayer/actions', claim)).status, 409);
    const foreign = await signClaim({ ...base, escrow: token, sessionId, generation: 0 });
    assert.equal((await api('/relayer/actions', foreign)).status, 400);

    // The requester signs a voucher off-chain; the worker cashes it via the relayer.
    const voucherSignature = await stack.signVoucher({ sessionId, worker: worker.address, cumulativeAmount: 40_000_000n });
    // A settle the contract would reject fails simulation, and costs the relayer nothing.
    const tooMuch = await signSettle({ ...base, sessionId, generation: 0, cumulativeAmount: 50_000_000n, isFinal: false, voucherSignature });
    const rejected = await api('/relayer/actions', tooMuch);
    assert.equal(rejected.status, 422);
    assert.match(rejected.body.error, /Invalid voucher signature/);

    await run(await signSettle({ ...base, sessionId, generation: 0, cumulativeAmount: 40_000_000n, isFinal: false, voucherSignature }));
    const feeBps = BigInt(session[9]);
    const owed = 40_000_000n - (40_000_000n * feeBps) / 10_000n;
    assert.equal(await privateRpc.readContract({ address: escrow, abi: escrowArtifact.abi, functionName: 'claimable', args: [token, worker.address] }), owed);

    // Withdraw the credit to a payout address of the worker's choosing.
    const payout = privateKeyToAccount(generatePrivateKey()).address;
    await run(await signWithdraw({ ...base, token, to: payout }));
    assert.equal(await privateRpc.readContract({ address: token, abi: tokenArtifact.abi, functionName: 'balanceOf', args: [payout] }), owed);

    // The session address never held gas and never sent a transaction.
    assert.equal(await direct.getBalance({ address: worker.address }), 0n);
    assert.equal(await direct.getTransactionCount({ address: worker.address }), 0);
  } finally {
    stack.close();
  }
});
