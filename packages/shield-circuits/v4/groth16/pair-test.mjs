import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { wtns } from 'snarkjs';
import { newSparkSecret, sparkKeys, sparkNullifier, pairStatement, poseidon8 } from '@usecalyx/shield-sdk';
import { setupWork, proveWork, pairWasm, workReader } from './work.mjs';
import { measureBrowser } from './browser.mjs';

const dir = process.env.PAIR_DIR ?? '.data/shield-v4/pair-1';
try {
  if (process.argv.includes('--setup')) {
    mkdirSync(dir);
    execFileSync(process.env.CIRCOM || 'circom', ['packages/shield-circuits/v4/groth16/pair.circom',
      '--O2', '--wasm', '--r1cs', '-l', 'node_modules', '-o', dir], { stdio: 'inherit' });
    const pins = await setupWork(dir, process.env.DEV_PTAU, true);
    console.log(`PAIR_PK=${pins.provingKey} PAIR_VK=${pins.verificationKey}`);
    process.exit(0);
  }
  const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '22'.repeat(20) };
  const keys = sparkKeys(config, newSparkSecret());
  const snapshot = { hash: newSparkSecret(), settlements: [5n, 7n, 10n].map((amount, i) => ({
    index: 6 + i, amount, leaf: 20n + BigInt(i),
    nullifier: sparkNullifier(keys.scope, 20n + BigInt(i), 6 + i, keys.spendingKey),
  })) };
  const challenge = { reader: config.token, nonce: newSparkSecret(), expiry: 200n };
  const request = { config, snapshot, challenge, minimum: 12n };
  const proof = await proveWork(request, 100n, keys, [0, 1], dir, process.env.PAIR_PK);
  const reader = () => workReader(readFileSync(join(dir, 'pair.json')), process.env.PAIR_VK, true);
  const verify = reader();
  const clock = () => 100n;
  await assert.rejects(verify({ ...request, minimum: 13n }, proof, clock));
  await assert.rejects(verify({ ...request, challenge: { ...challenge, nonce: newSparkSecret() } }, proof, clock));
  await assert.rejects(verify(request, { ...proof, profile: 'calyx-work-groth16-dev@1' }, clock));
  await assert.rejects(verify(request, proof, () => 200n));
  assert.ok(await verify(request, proof, clock));
  await assert.rejects(verify(request, proof, clock));
  const s = pairStatement(config, snapshot, 12n, challenge, 100n);
  const input = s.witness(keys, [0, 1]);
  const check = data => wtns.calculate(data, join(dir, 'pair_js/pair.wasm'), { type: 'mem' });
  await check(input);
  const repeat = Object.fromEntries(['index', 'leaf', 'amount', 'position', 'siblings'].map(k => [k, [input[k][1], input[k][1]]]));
  for (const patch of [repeat, { minimum: 13n }, { amount: [6n, 7n] }, { spendingKey: keys.spendingKey + 1n },
    { position: [1, 0] }, { siblings: input.siblings.toReversed() }]) await assert.rejects(check({ ...input, ...patch }));
  console.log(`Pair proof and negative witnesses passed; ${JSON.stringify(proof).length} bytes.`);
  if (process.argv.includes('--browser')) {
    const f = s.fields;
    const response = poseidon8([412n, f.scope, f.root, f.minimum, f.challengeHi, f.challengeLo, keys.spendingKey, 0n]).toString();
    const path = join(dir, 'browser-input.json');
    writeFileSync(path, JSON.stringify(input, (_, v) => typeof v === 'bigint' ? String(v) : v), { flag: 'wx', mode: 0o600 });
    try {
      const result = await measureBrowser(dir, 'node_modules', { zkey: process.env.PAIR_PK, vkey: process.env.PAIR_VK, pair: true },
        [response, ...Object.values(f).map(String)], pairWasm);
      assert.equal(result.ok, true);
      assert.ok(await reader()(request, { ...proof, proof: result.proof, response }, clock));
    } finally { unlinkSync(path); }
  }
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
