// Only transact on a disposable, loopback-only node started by this process.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { verifierName } from './backend.mjs';
import {
  createPublicClient, encodeDeployData, encodeFunctionData, getContractAddress, http,
  keccak256, parseEventLogs, size, toHex, zeroHash,
} from 'viem';

const contracts = fileURLToPath(new URL('../../../../contracts/', import.meta.url));
export function build() {
  execFileSync('forge', ['build', 'test/WhirIntegration.t.sol', '-q'], { cwd: contracts, stdio: 'inherit' });
}
export function artifact(file, name) {
  return JSON.parse(readFileSync(join(contracts, 'out', file + '.sol', name + '.json'), 'utf8'));
}

export async function onAnvil(test, customPool, port = 0) {
  // Start in the past so tests that fast-forward Anvil (expiry and mature
  // exits) can still create envelopes within the SDK's one-hour wall-clock cap.
  const timestamp = Math.floor(Date.now() / 1000) - 10 * 86400;
  const node = spawn('anvil', ['--host', '127.0.0.1', '--port', String(port), '--chain-id', '31337',
    '--hardfork', 'prague', '--gas-limit', '30000000', '--accounts', '3',
    '--timestamp', String(timestamp)], {
    stdio: ['ignore', 'pipe', 'inherit'], env: { HOME: process.env.HOME, PATH: process.env.PATH },
  });
  try {
    const url = await new Promise((resolve, reject) => {
      node.once('error', reject);
      node.once('exit', () => reject(Error('Anvil stopped before startup.')));
      createInterface({ input: node.stdout }).on('line', line => {
        const match = line.match(/Listening on 127\.0\.0\.1:(\d+)/);
        if (match) resolve(`http://127.0.0.1:${match[1]}`);
      });
    });
    const client = createPublicClient({ transport: http(url, { retryCount: 0 }), pollingInterval: 20 });
    assert.equal(await client.getChainId(), 31337);
    const [from, relayer, outsider] = await client.request({ method: 'eth_accounts' });
    const gas = toHex(16_777_216);
    const tx = async (data, to, sender = from, reject = false) => {
      const hash = await client.request({ method: 'eth_sendTransaction', params: [{ from: sender, to, data, gas }] });
      const receipt = await client.waitForTransactionReceipt({ hash });
      assert.equal(receipt.status, reject ? 'reverted' : 'success', `Transaction ${hash}: ${receipt.gasUsed} gas`);
      if (reject) assert.ok(receipt.gasUsed < BigInt(gas), 'Out of gas is not evidence of rejection');
      return receipt;
    };
    async function deploy(a, args = []) {
      const data = encodeDeployData({ abi: a.abi, bytecode: a.bytecode.object, args });
      assert.ok(size(data) <= 49152);
      const { contractAddress: address, gasUsed } = await tx(data);
      const runtime = await client.getCode({ address });
      assert.ok(size(runtime) > 0 && size(runtime) <= 24576);
      const abi = a.abi;
      const encode = (functionName, args) => encodeFunctionData({ abi, functionName, args });
      return {
        address, codehash: keccak256(runtime), bytes: size(runtime), gasUsed,
        encode,
        send: (fn, args, sender) => tx(encode(fn, args), address, sender),
        refuse: (fn, args, sender) => tx(encode(fn, args), address, sender, true),
        read: (functionName, args = []) => client.readContract({ address, abi, functionName, args }),
        events: (receipt, eventName) => parseEventLogs({
          abi, eventName, logs: receipt.logs.filter(log => log.address.toLowerCase() === address.toLowerCase()),
        }).map(log => log.args),
      };
    }
    const params = readFileSync(join(contracts, 'test/fixtures/spark-t9.hex'), 'utf8').trim();
    const store = artifact('SparkPoseidon', 'SparkParameters');
    const a = await deploy(store, [params, 0n]);
    const b = await deploy(store, [params, 21888n]);
    const token = await deploy(artifact('LegacyTestToken', 'LegacyTestToken'));
    if (customPool) {
      const pool = await customPool(deploy, a.address, b.address, token.address, from, relayer);
      const config = { pool: pool.address, token: token.address, chainId: 31337 };
      return await test({ client, from, relayer, outsider, config, token, pool, deploy });
    }
    const nonce = BigInt(await client.getTransactionCount({ address: from }));
    const predicted = getContractAddress({ from, nonce: nonce + 2n });
    const pool = await deploy(artifact('WhirIntegration.t', 'WhirEvmTestPool'), [a.address, b.address, token.address, predicted]);
    const config = { pool: pool.address, token: token.address, chainId: 31337 };
    async function install(artifactOpenings, pins, head) {
      const openings = await deploy(artifactOpenings, pins);
      const verifier = await deploy(artifact('CalyxWhirVerifier', verifierName), [
        a.address, b.address, pool.address, token.address, openings.address,
      ]);
      assert.equal(predicted.toLowerCase(), verifier.address.toLowerCase());
      assert.equal(await verifier.read('OPENINGS_CODEHASH'), openings.codehash);
      assert.equal(await verifier.read('MATRIX_HEAD'), head);
      console.log(`Openings: ${openings.bytes} B, ${openings.gasUsed} deploy gas, ${openings.codehash}`);
      console.log(`Staged verifier: ${verifier.bytes} B, ${verifier.gasUsed} deploy gas`);
      return verifier;
    }
    await test({ client, from, relayer, config, token, pool, install, deploy });
  } finally {
    node.kill();
  }
}

export async function stage(verifier, fx, stages, relayer, pending, negative) {
  const { proof, pis } = fx;
  const ticket = keccak256(proof);
  const key = await verifier.read('recordKey', [ticket, pis]);
  if (negative) {
    const flip = proof.slice(-1) === '0' ? '1' : '0';
    await verifier.refuse('open', [proof.slice(0, -1) + flip, pis]);
    await verifier.refuse('open', [proof, pis.with(6, toHex(99n, { size: 32 }))]);
    assert.equal((await verifier.read('records', [key]))[0], zeroHash);
  }
  const opened = await verifier.send('open', [proof, pis], relayer);
  const [event] = verifier.events(opened, 'Opened');
  assert.equal(event.ticket, ticket);
  assert.equal(event.key, key);
  const claim = event.claim;
  for (const [name, expected] of [['alpha', fx.alpha], ['point', fx.finalPoint], ['rlc', fx.rlc]]) {
    assert.deepEqual(claim[name], expected.map(BigInt));
  }
  assert.equal(claim.matrixTarget, BigInt(fx.matrixTarget));
  await pending();
  if (negative) {
    const { chunk, next } = stages[0];
    await verifier.refuse('advance', [key, claim, next, chunk.slice(0, -2)]);
    await verifier.refuse('advance', [key, { ...claim, matrixTarget: claim.matrixTarget ^ 1n }, next, chunk]);
  }
  let sum = 0n, max = 0n;
  for (const { chunk, next } of stages) {
    const receipt = await verifier.send('advance', [key, claim, next, chunk], relayer);
    sum += receipt.gasUsed;
    if (receipt.gasUsed > max) max = receipt.gasUsed;
  }
  const [, remaining, result] = await verifier.read('records', [key]);
  assert.equal(remaining, zeroHash);
  assert.equal(result, claim.matrixTarget);
  if (negative) await verifier.refuse('advance', [key, claim, stages[0].next, stages[0].chunk]);
  console.log(`Proof ${size(proof)} B, open ${opened.gasUsed} gas, matrix ${sum} gas (${stages.length} tx, max ${max})`);
}
