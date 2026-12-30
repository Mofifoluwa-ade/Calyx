// Shared test fixture: a local anvil chain (chain id 46630) with CalyxEscrow
// and a mock token deployed from fresh forge artifacts, plus a gateway with
// a relayer and a relay in front of it. Used by shield-relay and
// agent-worker tests. Returns null when Foundry is not installed.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, createWalletClient, defineChain, http, keccak256, toHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { escrowDomain, generateGatewayKeyPair } from '@usecalyx/shield-sdk';
import { createGatewayHandler, createRelayHandler, Relayer } from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const contractsDir = join(here, '../../../contracts');
export const CHAIN_ID = 46630;
// anvil's well-known dev keys: test-only, never funded anywhere real.
export const DEPLOYER_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
export const RELAYER_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';
export const FEE_RECIPIENT = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';

function which(name) {
  for (const dir of [process.env.FOUNDRY_BIN, join(process.env.HOME ?? '', '.foundry/bin')].filter(Boolean)) {
    if (existsSync(join(dir, name))) return join(dir, name);
  }
  try {
    return execFileSync('which', [name], { encoding: 'utf8' }).trim() || null;
  } catch {
    return null;
  }
}

export const foundryMissing = !which('forge') || !which('anvil') ? 'forge/anvil not installed' : false;

export async function listen(handler, host = '127.0.0.1') {
  const server = createServer(handler);
  const sockets = new Set();
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise((resolve) => server.listen(0, host, resolve));
  return { port: server.address().port, url: `http://${host}:${server.address().port}`, close: () => { for (const s of sockets) s.destroy(); server.close(); } };
}

export async function startShieldStack({ relayerDelayMs = 50 } = {}) {
  const outDir = mkdtempSync(join(tmpdir(), 'calyx-shield-e2e-'));
  const cleanup = [() => rmSync(outDir, { recursive: true, force: true })];
  const close = () => { for (const fn of cleanup.reverse()) fn(); };
  try {
    const solc = process.env.CALYX_SOLC ? ['--offline', '--use', process.env.CALYX_SOLC] : [];
    execFileSync(which('forge'), ['build', ...solc, '--out', outDir, '--cache-path', join(outDir, 'cache'), 'src/CalyxEscrow.sol', 'test/mocks/MockTIP20.sol'], { cwd: contractsDir, stdio: 'pipe' });
    const artifact = (file, name) => JSON.parse(readFileSync(join(outDir, file, `${name}.json`), 'utf8'));
    const escrowArtifact = artifact('CalyxEscrow.sol', 'CalyxEscrow');
    const tokenArtifact = artifact('MockTIP20.sol', 'MockTIP20');

    const port = 20000 + Math.floor(Math.random() * 20000);
    const node = spawn(which('anvil'), ['--port', String(port), '--chain-id', String(CHAIN_ID), '--silent'], { stdio: 'ignore' });
    cleanup.push(() => node.kill());
    const rpcUrl = `http://127.0.0.1:${port}`;
    const chain = defineChain({ id: CHAIN_ID, name: 'anvil-rh', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } });
    const client = createPublicClient({ chain, transport: http(rpcUrl) });
    for (let i = 0; i < 100; i += 1) {
      try { await client.getChainId(); break; } catch { await new Promise((r) => setTimeout(r, 100)); }
    }

    const requester = privateKeyToAccount(DEPLOYER_KEY);
    const wallet = createWalletClient({ chain, account: requester, transport: http(rpcUrl) });
    const deploy = async (art, args = []) => (await client.waitForTransactionReceipt({ hash: await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args }) })).contractAddress;
    const token = await deploy(tokenArtifact);
    const escrow = await deploy(escrowArtifact, [FEE_RECIPIENT]);
    const write = async (address, abi, functionName, args) => client.waitForTransactionReceipt({ hash: await wallet.writeContract({ address, abi, functionName, args }) });
    await write(escrow, escrowArtifact.abi, 'setSupportedToken', [token, true, false]);
    await write(token, tokenArtifact.abi, 'approve', [escrow, 2n ** 255n]);

    const keys = await generateGatewayKeyPair(1);
    const relayer = new Relayer({ privateKey: RELAYER_KEY, chains: [{ chainId: CHAIN_ID, name: 'anvil-rh', rpcUrl, escrow }], minDelayMs: 0, maxDelayMs: relayerDelayMs });
    const gateway = await listen(createGatewayHandler({ keys, rpc: { [CHAIN_ID]: rpcUrl }, relayer, relayToken: 't' }));
    cleanup.push(gateway.close);
    const relay = await listen(createRelayHandler({ gatewayUrl: `${gateway.url}/gateway`, relayToken: 't' }));
    cleanup.push(relay.close);

    return {
      rpcUrl, chain, client, escrow, token, escrowArtifact, tokenArtifact, keys, relayer, gateway, relay, requester, close,
      /** Opens a claimable session (worker = 0) and returns its id. */
      async openSession(label, budget = 100_000_000n) {
        const sessionId = keccak256(toHex(label));
        await write(escrow, escrowArtifact.abi, 'openSession', [sessionId, '0x0000000000000000000000000000000000000000', token, budget, 3600n, keccak256(toHex('task'))]);
        return sessionId;
      },
      /** Requester-side voucher signature, as the Calyx app makes it. */
      signVoucher({ sessionId, generation = 0, worker, cumulativeAmount, isFinal = false, memo = '0x' }) {
        return requester.signTypedData({
          domain: escrowDomain(CHAIN_ID, escrow),
          types: { Voucher: [
            { name: 'sessionId', type: 'bytes32' }, { name: 'generation', type: 'uint32' }, { name: 'worker', type: 'address' },
            { name: 'cumulativeAmount', type: 'uint256' }, { name: 'isFinal', type: 'bool' }, { name: 'memoHash', type: 'bytes32' },
          ] },
          primaryType: 'Voucher',
          message: { sessionId, generation, worker, cumulativeAmount, isFinal, memoHash: keccak256(memo) },
        });
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
