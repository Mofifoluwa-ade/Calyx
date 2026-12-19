// End to end on a local anvil chain: a worker with a fresh, never-funded
// session address claims, settles and withdraws through
// OHTTP relay -> gateway -> transaction relayer, and reads chain state
// through the same path. Skips when Foundry (forge + anvil) is not installed.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, defineChain, http, keccak256, toHex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import {
  createOhttpFetch,
  escrowDomain,
  generateGatewayKeyPair,
  sessionWorkerAccount,
  signClaim,
  signSettle,
  signWithdraw,
} from '@calyx/shield-sdk';
import { createGatewayHandler, createRelayHandler, Relayer } from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const contractsDir = join(here, '../../../contracts');
const foundryBin = [process.env.FOUNDRY_BIN, join(process.env.HOME ?? '', '.foundry/bin')].filter(Boolean);
const which = (name) => {
  for (const dir of foundryBin) if (existsSync(join(dir, name))) return join(dir, name);
  try {
    return execFileSync('which', [name], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
};
const forge = which('forge');
const anvil = which('anvil');
const CHAIN_ID = 46630;
// anvil's well-known dev keys: test-only, never funded anywhere real.
const DEPLOYER_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const RELAYER_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';
const FEE_RECIPIENT = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';

async function listen(handler) {
  const server = createServer(handler);
  const sockets = new Set();
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => { for (const s of sockets) s.destroy(); server.close(); } };
}

test('worker claims, settles and withdraws through OHTTP and the relayer', { skip: !forge || !anvil ? 'forge/anvil not installed' : false, timeout: 600_000 }, async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'calyx-shield-e2e-'));
  const solc = process.env.CALYX_SOLC ? ['--use', process.env.CALYX_SOLC] : [];
  execFileSync(forge, ['build', '--offline', ...solc, '--out', outDir, '--cache-path', join(outDir, 'cache'), 'src/CalyxEscrow.sol', 'test/mocks/MockTIP20.sol'], {
    cwd: contractsDir,
    stdio: 'pipe',
  });
  const artifact = (file, name) => JSON.parse(readFileSync(join(outDir, file, `${name}.json`), 'utf8'));
  const escrowArtifact = artifact('CalyxEscrow.sol', 'CalyxEscrow');
  const tokenArtifact = artifact('MockTIP20.sol', 'MockTIP20');

  const port = 20000 + Math.floor(Math.random() * 20000);
  const node = spawn(anvil, ['--port', String(port), '--chain-id', String(CHAIN_ID), '--silent'], { stdio: 'ignore' });
  const cleanup = [];
  cleanup.push(() => node.kill());
  cleanup.push(() => rmSync(outDir, { recursive: true, force: true }));
  try {
    const rpcUrl = `http://127.0.0.1:${port}`;
    const chain = defineChain({ id: CHAIN_ID, name: 'anvil-rh', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } });
    const direct = createPublicClient({ chain, transport: http(rpcUrl) });
    for (let i = 0; i < 100; i += 1) {
      try { await direct.getChainId(); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
    }

    // Requester side (not private in Phase 1): deploy, list token, open a claimable session.
    const deployer = createWalletClient({ chain, account: privateKeyToAccount(DEPLOYER_KEY), transport: http(rpcUrl) });
    const deploy = async (art, args = []) => {
      const hash = await deployer.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args });
      return (await direct.waitForTransactionReceipt({ hash })).contractAddress;
    };
    const token = await deploy(tokenArtifact);
    const escrow = await deploy(escrowArtifact, [FEE_RECIPIENT]);
    const write = async (address, abi, functionName, args) =>
      direct.waitForTransactionReceipt({ hash: await deployer.writeContract({ address, abi, functionName, args }) });
    await write(escrow, escrowArtifact.abi, 'setSupportedToken', [token, true, false]);
    await write(token, tokenArtifact.abi, 'approve', [escrow, 2n ** 255n]);
    const sessionId = keccak256(toHex('e2e-session'));
    await write(escrow, escrowArtifact.abi, 'openSession', [sessionId, '0x0000000000000000000000000000000000000000', token, 100_000_000n, 3600n, keccak256(toHex('task'))]);

    // Network layer: gateway (with relayer) and relay, two separate servers.
    const keys = await generateGatewayKeyPair(1);
    const relayer = new Relayer({
      privateKey: RELAYER_KEY,
      chains: [{ chainId: CHAIN_ID, name: 'anvil-rh', rpcUrl, escrow }],
      minDelayMs: 0,
      maxDelayMs: 50,
    });
    const gateway = await listen(createGatewayHandler({ keys, rpc: { [CHAIN_ID]: rpcUrl }, relayer, relayToken: 't' }));
    cleanup.push(gateway.close);
    const relay = await listen(createRelayHandler({ gatewayUrl: `${gateway.url}/gateway`, relayToken: 't' }));
    cleanup.push(relay.close);

    // Worker side: everything goes through the relay.
    const origin = 'https://gateway.calyx.invalid';
    const ofetch = createOhttpFetch({ relayUrl: `${relay.url}/ohttp`, keyConfig: keys, gatewayOrigin: origin });
    const privateRpc = createPublicClient({ chain, transport: http(`${origin}/rpc/${CHAIN_ID}`, { fetchFn: ofetch }) });
    const api = async (path, body) => {
      const res = await ofetch(`${origin}${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)) } : {});
      return { status: res.status, body: await res.json() };
    };
    const run = async (action) => {
      const queued = await api('/relayer/actions', action);
      assert.equal(queued.status, 202, JSON.stringify(queued.body));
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
    await run(claim);
    const session = await privateRpc.readContract({ address: escrow, abi: escrowArtifact.abi, functionName: 'sessions', args: [sessionId] });
    assert.equal(session[2].toLowerCase(), worker.address.toLowerCase());

    // Replays and foreign escrows are refused before any gas is spent.
    assert.equal((await api('/relayer/actions', claim)).status, 409);
    const foreign = await signClaim({ ...base, escrow: token, sessionId, generation: 0 });
    assert.equal((await api('/relayer/actions', foreign)).status, 400);

    // The requester signs a voucher off-chain; the worker cashes it via the relayer.
    const requester = privateKeyToAccount(DEPLOYER_KEY);
    const voucherSignature = await requester.signTypedData({
      domain: escrowDomain(CHAIN_ID, escrow),
      types: { Voucher: [
        { name: 'sessionId', type: 'bytes32' }, { name: 'generation', type: 'uint32' }, { name: 'worker', type: 'address' },
        { name: 'cumulativeAmount', type: 'uint256' }, { name: 'isFinal', type: 'bool' }, { name: 'memoHash', type: 'bytes32' },
      ] },
      primaryType: 'Voucher',
      message: { sessionId, generation: 0, worker: worker.address, cumulativeAmount: 40_000_000n, isFinal: false, memoHash: keccak256('0x') },
    });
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
    for (const fn of cleanup.reverse()) fn();
  }
});
