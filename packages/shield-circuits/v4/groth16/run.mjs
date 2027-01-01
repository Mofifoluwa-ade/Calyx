// Synthetic data, local development setup only. Never register this verifier.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as snarkjs from 'snarkjs';
import { encodeAbiParameters, keccak256, parseAbiParameters, size } from 'viem';
import { createProofEnvelope, proofContextHash } from '../../../shield-sdk/dist/proofEnvelope.js';
import { checkSparkWitness } from '../../../shield-sdk/dist/sparkSpend.js';
import { publicFields } from '../proof.mjs';
import { scenario } from '../evm/run.mjs';
import { artifact, onAnvil } from '../evm/anvil.mjs';
import { circomInput } from './input.mjs';
import { measureBrowser } from './browser.mjs';
import { r1csSha256, wasmSha256, initialSha256, initialVkeySha256, initialRuntimeKeccak } from './pins.mjs';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const modules = join(repo, 'node_modules');
const base = 'packages/shield-circuits/v4';
mkdirSync(join(repo, base, 'target'), { recursive: true });
const dir = mkdtempSync(join(repo, base, 'target/groth-dev-'));
const file = name => join(dir, name);
const circuit = { id: 'spend', version: '4-groth16-dev-2' };
const proofSystem = { id: 'calyx-groth16-dev', version: '2' };
const wasm = file('spend_js/spend.wasm');
const r1cs = file('spend.r1cs');
const zkey = file('spend_final.zkey');
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const run = (cmd, args, cwd = repo) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

async function setup() {
  if (process.env.DEV_CIRCOM_BUILD) {
    mkdirSync(file('spend_js'));
    for (const name of ['spend.r1cs', 'spend_js/spend.wasm']) {
      copyFileSync(join(process.env.DEV_CIRCOM_BUILD, name), file(name));
    }
  } else {
    run(process.env.CIRCOM || 'circom', [`${base}/groth16/spend.circom`, '--O2', '--wasm', '--r1cs',
      '-l', 'node_modules', '-o', dir.slice(repo.length)]);
  }
  assert.equal(hash(r1cs), r1csSha256);
  assert.equal(hash(wasm), wasmSha256);
  if (process.argv.includes('--constraints')) {
    process.env.CALYX_TEST_WASM = wasm;
    await import('../constraints.mjs');
    return;
  }
  const tau = process.env.DEV_PTAU || file('dev.ptau');
  const entropy = () => randomBytes(32).toString('hex');
  if (!process.env.DEV_PTAU && !process.env.DEV_ZKEY) {
    const p = snarkjs.powersOfTau;
    await p.newAccumulator(await snarkjs.curves.getCurveFromName('bn128'), 15, file('initial'));
    await p.contribute(file('initial'), file('dev'), 'dev', entropy());
    await p.preparePhase2(file('dev'), tau);
  }
  console.log('Disposable Groth16 setup');
  if (process.env.DEV_ZKEY) {
    copyFileSync(process.env.DEV_ZKEY, zkey);
    assert.equal(hash(zkey), process.env.DEV_ZKEY_SHA256);
  } else {
    await snarkjs.zKey.newZKey(r1cs, tau, file('initial.zkey'));
    await snarkjs.zKey.contribute(file('initial.zkey'), zkey, 'dev', entropy());
  }
  const vk = await snarkjs.zKey.exportVerificationKey(zkey);
  assert.equal(vk.nPublic, 20);
  writeFileSync(file('spend_vkey.json'), JSON.stringify(vk));
  const source = await snarkjs.zKey.exportSolidityVerifier(zkey, {
    groth16: readFileSync(join(modules, 'snarkjs/templates/verifier_groth16.sol.ejs'), 'utf8'),
  });
  mkdirSync(file('src'));
  writeFileSync(file('src/Groth16Verifier.sol'), source);
  writeFileSync(file('foundry.toml'), `[profile.default]
solc_version = "0.8.24"
evm_version = "cancun"
optimizer = true
optimizer_runs = 200
via_ir = true
`);
  run('forge', ['build', '-q'], dir);
  const custody = process.argv.includes('--custody');
  const conditional = process.argv.includes('--conditional');
  assert.ok(!conditional || (!custody && !process.argv.includes('--queued')));
  const wallet = process.argv.includes('--wallet');
  assert.ok(!wallet || ((custody || conditional) && process.stdin.isTTY), '--wallet requires --custody or --conditional and an interactive terminal');
  run('forge', ['build', 'test/GrothLedger.sol', 'src/privacy/CalyxLegacyMigration.sol',
    ...(conditional ? ['test/ConditionalEscrow.sol'] : []), '-q'], join(repo, 'contracts'));
  const generated = JSON.parse(readFileSync(file('out/Groth16Verifier.sol/Groth16Verifier.json')));
  const pin = keccak256(generated.deployedBytecode.object);
  if (hash(zkey) === initialSha256) {
    assert.equal(hash(file('spend_vkey.json')), initialVkeySha256);
    assert.equal(pin, initialRuntimeKeccak);
  }
  console.log({ pin, vk: hash(file('spend_vkey.json')), zkey: hash(zkey) });
  assert.ok(!custody || !process.argv.includes('--queued'));
  const modes = process.argv.includes('--queued') ? [false, true] : [false];
  let verifier, count = 0;
  async function prove(config, context, publicInputs, witness, funding) {
    checkSparkWitness(config, publicInputs, witness, funding);
    const { chainId, pool } = config;
    const digest = proofContextHash({ ...context, chainId, pool, circuit, publicInputs });
    const fields = publicFields(config, publicInputs, digest, funding);
    const input = circomInput(fields, witness);
    const start = performance.now();
    const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, wasm, zkey);
    console.log(`Proving ${Math.round(performance.now() - start)} ms; process RSS ${Math.round(process.memoryUsage().rss / 1048576)} MiB`);
    assert.deepEqual(publicSignals.map(BigInt), Object.values(fields).flat());
    assert.ok(await snarkjs.groth16.verify(vk, publicSignals, proof));
    const calldata = async p => JSON.parse(`[${await snarkjs.groth16.exportSolidityCallData(p, publicSignals)}]`);
    let [a, b, c, pub] = await calldata(proof);
    if (++count === 1) {
      assert.equal(await verifier.read('verifyProof', [a, b, c, pub]), true);
      for (let i = 0; i < 20; i++) {
        assert.equal(await verifier.read('verifyProof', [a, b, c, pub.with(i, BigInt(pub[i]) ^ 1n)]), false);
      }
      if (process.argv.includes('--browser')) {
        writeFileSync(file('browser-input.json'), JSON.stringify(input, (_, v) =>
          typeof v === 'bigint' ? String(v) : v), { mode: 0o600 });
        const result = await measureBrowser(dir, modules, { zkey: hash(zkey), vkey: hash(file('spend_vkey.json')) }, publicSignals);
        assert.equal(result.ok, true);
        assert.deepEqual(result.publicSignals, publicSignals);
        [a, b, c] = await calldata(result.proof);
      }
    }
    const bytes = encodeAbiParameters(parseAbiParameters('uint256[2],uint256[2][2],uint256[2]'), [a,b,c]);
    assert.equal(size(bytes), 256);
    const envelope = createProofEnvelope({ proofSystem, circuit, chainId, pool, context, noteVersion: 4, publicInputs, proof: bytes });
    assert.ok(Buffer.byteLength(JSON.stringify(envelope)) < 512 * 1024);
    return { envelope };
  }
  for (const queued of modes) {
    console.log(queued ? 'Deferred insertion' : 'Immediate insertion');
    await onAnvil(async env => {
      if (conditional && !wallet) return (await import('./conditional.mjs')).conditionalScenario(env, prove);
      if (!wallet) return scenario(env, prove, null, true, queued, custody);
      const { localWallet } = await import('./wallet.mjs');
      await localWallet(env, repo, dir, hash);
    }, async (deploy, a, b, token, from, relayer) => {
      verifier = await deploy(generated);
      assert.equal(verifier.codehash, pin);
      console.log(`Verifier ${verifier.bytes} bytes, ${verifier.gasUsed} deploy gas`);
      if (conditional) return deploy(artifact('ConditionalEscrow', 'ConditionalPool'),
        [a, b, token, verifier.address, pin, [from, relayer]]);
      if (custody) {
        const pool = await deploy(artifact('CalyxShieldedPoolV4', 'CalyxShieldedPoolV4'),
          [a, b, token, verifier.address, pin, [from, relayer], 2n, 1n]);
        console.log(`V4 pool ${pool.bytes} bytes, ${pool.gasUsed} deploy gas`);
        return pool;
      }
      return deploy(artifact('GrothLedger', 'GrothLedger'), [a, b, token, verifier.address, pin, queued]);
    }, wallet ? 8545 : 0);
  }
  if (!wallet) assert.equal(count, custody ? (process.env.PAIR_DIR ? 18 : 14) : 7 * modes.length);
}

try {
  await setup();
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  if (process.exitCode && process.argv.includes('--keep-on-error')) console.log(`Local debug files: ${dir}`);
  else rmSync(dir, { recursive: true, force: true });
}
// snarkjs worker threads keep Node alive.
process.exit(process.exitCode ?? 0);
