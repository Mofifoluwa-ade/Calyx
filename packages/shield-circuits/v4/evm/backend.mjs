// Offline, synthetic inputs only. The prover and generated verifier use the
// pinned Keccak profile. They are incompatible with the stock native CLI.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProofEnvelope, proofContextHash } from '../../../shield-sdk/dist/proofEnvelope.js';
import { checkSparkWitness } from '../../../shield-sdk/dist/sparkSpend.js';
import { publicFields, witnessToml } from '../proof.mjs';
import { packMatrix } from './matrix.mjs';

// Profile 4 is the default. --compact keeps the profile 3 build and
// --baseline keeps profile 2 for comparison; all three share the same
// sparse openings build and constructor pins.
export const profileNumber = process.argv.includes('--baseline') ? 2 : process.argv.includes('--compact') ? 3 : 4;
export const sparse = profileNumber >= 3;
export const version = String(profileNumber);
const circuit = { id: 'spend', version: `4-whir-evm-${version}` };
const proofSystem = { id: 'calyx-whir-evm', version };
// Reproduced across independent synthetic proofs. Never select a verifier
// from a proof submitted to the pool.
export const verifierName = profileNumber === 2
  ? 'CalyxWhirVerifier'
  : profileNumber === 3
    ? 'CalyxCompactWhirVerifier'
    : 'CalyxProfile4WhirVerifier';
export const constructorArgs = sparse ? [
  '0x7fa3285cd2c0de2b515ccca80f58807072636cb87e8d23576399213fc89dad98',
  '0xc6babcee607a913c09dbe6695cca4251c838d46ec067c16ef53baf2dd1b861ea',
  '0x3620a165765e60252531681b747f837b1c53be68d49fd2f1f900000000000000',
  13244n,
] : [
  '0xfe11c1cb160bf35c11fcec4ba125301e31cc39a0c8f86a09eda8403d1cede55e',
  '0x252e20ccf260f13114cd4ae7ab74bd8456cb4024ca3f85251fff3c6e0996ff7f',
  '0x3620a165765e60252531681b747f837b1c53be68d49fd2f1f900000000000000',
  13244n,
];
const src = fileURLToPath(new URL('../', import.meta.url));
const profile = {
  PK_SEC: '100', PK_RATE: '8', PK_FOLD0: '4', PK_FOLD: '4', PK_POW: '20',
  PK_DIGEST_BYTES: '25', PK_DEDUP: '1', PK_ELIDE: '1',
  CALYX_SPARSE_R1CS: sparse ? '1' : '0',
};

export function backend(root, dir) {
  const research = join(root, 'research/howl-whir-evm');
  const cli = join(root, 'provekit/target/release/provekit-cli');
  const out = join(dir, 'export');
  const sol = join(dir, 'src');
  const env = {
    HOME: process.env.HOME, PATH: process.env.PATH, SKIP_DOTENV: '1', NO_COLOR: '1',
    RAYON_NUM_THREADS: '3', RUST_LOG: 'error', ...profile,
  };
  function run(command, args, extra = {}) {
    const p = spawnSync(command, args, {
      cwd: dir, encoding: 'utf8', env: { ...env, ...extra }, maxBuffer: 32 * 1024 * 1024, timeout: 900_000,
    });
    if (p.error) throw p.error;
    if (p.status !== 0) {
      if (args[0] !== 'prove') console.error(p.stderr.slice(-1500));
      throw Error(`${command} ${args[0]} failed (${p.signal ?? p.status})`);
    }
    return p;
  }
  const python = (script, ...args) => run('python3', ['-I', join(research, 'analysis', script + '.py'), ...args]).stdout;
  const read = name => readFileSync(join(dir, name), 'utf8');
  const exportKey = args => run(cli, ['evm-export', '-v', 'spend.pkv', '-o', out, ...args]);

  function prepare() {
    // Only copy the circuit. The pinned compiler embeds the beta-26 Noir frontend.
    const project = join(dir, 'circuit');
    mkdirSync(join(project, 'src'), { recursive: true });
    for (const file of ['main.nr', 'poseidon.nr', 'params.nr']) {
      copyFileSync(join(src, 'src', file), join(project, 'src', file));
    }
    copyFileSync(join(src, 'Nargo.toml'), join(project, 'Nargo.toml'));
    run(cli, ['prepare', project, '--hash', 'keccak', '--witness-mode', 'zk', '-p', 'spend.pkp', '-v', 'spend.pkv']);
    exportKey([]);
    // Pass the exact profile to the generator's format checks.
    writeFileSync(join(dir, 'export.env'), Object.entries(profile).map(([k, v]) => `${k}=${v}\n`).join(''));
    console.log(read('export/meta.txt').split('challenge_offsets')[0].trim());
    mkdirSync(sol);
    for (const file of ['WhirTranscript.sol', 'WhirMath.sol', 'WhirOpen.sol']) {
      copyFileSync(join(research, 'sol/src/whir', file), join(sol, file));
    }
    for (const file of ['LICENSE-MIT', 'NOTICE']) {
      copyFileSync(join(research, file), join(dir, file));
    }
    const generated = join(sol, 'generated');
    console.log(python('sol_gen', 'spend', out, generated).trim());
    // Only use the openings verifier. The upstream matrix specialization
    // and empty pins refer to another circuit shape.
    for (const name of ['WhirSpendVerifier.sol', 'SpendPins.sol']) rmSync(join(generated, 'spend', name));
    writeFileSync(join(dir, 'foundry.toml'), `[profile.default]
solc_version = "0.8.30"
evm_version = "prague"
via_ir = true
optimizer = true
optimizer_runs = 20000
`);
    run('forge', ['build']);
    const artifact = JSON.parse(read('out/SpartanWhirVerifierSpend.sol/SpartanWhirVerifierSpend.json'));
    const matrix = packMatrix(out, profileNumber);
    const expectedHead = profileNumber === 4
      ? '0x8acdf786bf60950bba73b33570379e75b8ca65054fde6159a33e41b64f718dbb'
      : profileNumber === 3
        ? '0x4b4100b81d4c22ea3327cc09b7bbd12155ed059611baa2693589b4cc84f0631e'
        : '0x65eee9bc7ec647b59dedbb9a649ce1f0aab4b27afbd74a6678a75e9e6f13f4fc';
    assert.equal(matrix.head, expectedHead,
      'Unexpected Spend matrix; review the compiled circuit before changing this pin');
    console.log(`Matrix: ${matrix.stages.length} stages; head ${matrix.head}`);
    return { artifact, matrix };
  }

  function prove(config, context, publicInputs, witness, funding) {
    checkSparkWitness(config, publicInputs, witness, funding);
    const { chainId, pool } = config;
    const hash = proofContextHash({ ...context, chainId, pool, circuit, publicInputs });
    const fields = publicFields(config, publicInputs, hash, funding);
    const input = join(dir, 'Prover.toml');
    const start = performance.now();
    try {
      writeFileSync(input, witnessToml(fields, witness), { flag: 'wx', mode: 0o600 });
      run(cli, ['prove', '-p', 'spend.pkp', '-i', input, '-o', 'spend.np']);
    } finally {
      rmSync(input, { force: true });
    }
    console.log(`Proving: ${Math.round(performance.now() - start)} ms`);
    const trace = run(cli, ['verify', '-v', 'spend.pkv', '--proof', 'spend.np'], {
      PK_TRACE: '1', PK_VSEQ: '1', PK_DUMP: '1',
    });
    exportKey(['--proof', 'spend.np']);
    const lines = (trace.stdout + '\n' + trace.stderr).replace(/\x1b\[[0-9;]*m/g, '').split('\n');
    writeFileSync(join(out, 'vseq.txt'), lines.filter(line => /^(TRACE|DUMP|VSEQ|WT) /.test(line)).join('\n'));
    const ref = python('final_claim_ref', out);
    assert.equal(JSON.parse(ref).match, true);
    writeFileSync(join(dir, 'claim.json'), ref);
    python('proof_fixture', out, join(dir, 'claim.json'), join(dir, 'fixture.json'));
    const fx = JSON.parse(read('fixture.json'));
    assert.deepEqual(fx.pis.map(BigInt), [...fields.statement, fields.scope, ...fields.context, fields.binding, ...fields.funding]);
    const envelope = createProofEnvelope({
      proofSystem, circuit, chainId, pool, context, noteVersion: 4, publicInputs, proof: fx.proof,
    });
    const pins = [fx.protocolIdHi, fx.protocolIdLo, fx.pairBinding, BigInt(fx.nargLength)];
    assert.deepEqual(pins, constructorArgs);
    return { envelope, fx };
  }
  return { prepare, prove };
}
