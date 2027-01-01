import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { wtns } from 'snarkjs';
import { newSparkSecret, sparkKeys, sparkNullifier, workStatement } from '@usecalyx/shield-sdk';
import { setupWork, exerciseWork, wasmHash, workReader } from './work.mjs';
import { measureBrowser } from './browser.mjs';
import { poseidon8 } from '@usecalyx/shield-sdk';

const dir = process.env.WORK_DIR ?? '.data/shield-v4/work-1';
try {
  if (process.argv.includes('--setup')) {
    mkdirSync(dir, { recursive: false });
    execFileSync(process.env.CIRCOM || 'circom', ['packages/shield-circuits/v4/groth16/work.circom',
      '--O2', '--wasm', '--r1cs', '-l', 'node_modules', '-o', dir], { stdio: 'inherit' });
    const pins = await setupWork(dir, process.env.DEV_PTAU);
    console.log(`WORK_PK=${pins.provingKey} WORK_VK=${pins.verificationKey}`);
  } else {
    const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '22'.repeat(20) };
    const keys = sparkKeys(config, newSparkSecret());
    const snapshot = { hash: newSparkSecret(), settlements: [5n, 7n].map((amount, i) => ({
      index: 6 + i, amount, leaf: 20n + BigInt(i),
      nullifier: sparkNullifier(keys.scope, 20n + BigInt(i), 6 + i, keys.spendingKey),
    })) };
    const pins = { provingKey: process.env.WORK_PK, verificationKey: process.env.WORK_VK };
    await exerciseWork(config, snapshot, keys, config.token, 100n, dir, pins);
    const challenge = { reader: config.token, nonce: newSparkSecret(), expiry: 200n };
    if (process.argv.includes('--browser')) {
      const s = workStatement(config, snapshot, 4n, challenge, 100n);
      const input = s.witness(keys, 1);
      const f = s.fields;
      const response = poseidon8([411n, f.scope, f.root, f.minimum, f.challengeHi, f.challengeLo,
        keys.spendingKey, snapshot.settlements[1].nullifier]).toString();
      const path = join(dir, 'browser-input.json');
      writeFileSync(path, JSON.stringify(input, (_, v) => typeof v === 'bigint' ? String(v) : v), { flag: 'wx', mode: 0o600 });
      try {
        const result = await measureBrowser(dir, 'node_modules', { zkey: pins.provingKey, vkey: pins.verificationKey },
          [response, ...Object.values(f).map(String)], wasmHash);
        assert.equal(result.ok, true);
        const verify = workReader(readFileSync(join(dir, 'work.json')), pins.verificationKey);
        await verify({ config, snapshot, challenge, minimum: 4n }, {
          version: 1, profile: 'calyx-work-groth16-dev@1', proof: result.proof, response,
        }, () => 100n);
      } finally { unlinkSync(path); }
    }
    const w = workStatement(config, snapshot, 7n, challenge, 100n).witness(keys, 1);
    const check = input => wtns.calculate(input, join(dir, 'work_js/work.wasm'), { type: 'mem' });
    await check(w);
    for (const patch of [{ amount: 8n }, { minimum: 8n }, { spendingKey: 0n }, { spendingKey: keys.spendingKey + 1n },
      { position: 0 }, { index: 6 }, { leaf: 1n }, { siblings: w.siblings.with(0, 0n) }]) {
      await assert.rejects(check({ ...w, ...patch }));
    }
    console.log('Work witness constraints passed.');
  }
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
