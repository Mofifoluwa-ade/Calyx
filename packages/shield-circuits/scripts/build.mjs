// Legacy phase-1 Spend circuit build. Compiles the circuit, runs a local
// DEVELOPMENT Groth16 setup and writes outputs only under this package's
// ignored build directory. It no longer emits a Solidity verifier or fixture
// into contracts/: the old 5-input dev verifier was quarantined (H3) because
// it is incompatible with v4 and must never be deployed. The v4 build lives
// under v4/groth16.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as snarkjs from 'snarkjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '../..');
const build = path.join(root, 'build');
const circuitsDir = path.join(root, 'circuits');
const nodeModules = path.resolve(repo, 'node_modules');
const PTAU_POWER = 15;

mkdirSync(build, { recursive: true });

const sourceHash = createHash('sha256')
  .update(readFileSync(fileURLToPath(import.meta.url)))
  .update(readFileSync(path.join(circuitsDir, 'spend.circom')))
  .update(readFileSync(path.join(circuitsDir, 'merkle.circom')))
  .digest('hex');
const stampFile = path.join(build, 'spend.stamp');
const upToDate =
  existsSync(stampFile) &&
  readFileSync(stampFile, 'utf8') === sourceHash &&
  existsSync(path.join(build, 'spend_final.zkey')) &&
  existsSync(path.join(build, 'spend_vkey.json')) &&
  existsSync(path.join(build, 'spend_js/spend.wasm'));

if (upToDate && !process.argv.includes('--force')) {
  console.log('spend circuit up to date');
  process.exit(0);
}

console.log('compiling spend.circom');
execFileSync(
  'circom',
  [path.join(circuitsDir, 'spend.circom'), '--r1cs', '--wasm', '--sym', '-o', build, '-l', nodeModules, '-l', root],
  { stdio: 'inherit' },
);
const info = await snarkjs.r1cs.info(path.join(build, 'spend.r1cs'));
console.log(`constraints: ${info.nConstraints}`);

const ptau = path.join(build, `dev_pot${PTAU_POWER}_final.ptau`);
{
  console.log(`DEV powers of tau 2^${PTAU_POWER} (throwaway randomness)`);
  const p0 = path.join(build, 'dev_pot_0.ptau');
  const p1 = path.join(build, 'dev_pot_1.ptau');
  await snarkjs.powersOfTau.newAccumulator(await bn128(), PTAU_POWER, p0);
  await snarkjs.powersOfTau.contribute(p0, p1, 'calyx-dev', randomBytes(32).toString('hex'));
  await snarkjs.powersOfTau.preparePhase2(p1, ptau);
}

console.log('DEV groth16 phase 2 setup');
const zkey0 = path.join(build, 'spend_0.zkey');
const zkey = path.join(build, 'spend_final.zkey');
await snarkjs.zKey.newZKey(path.join(build, 'spend.r1cs'), ptau, zkey0);
await snarkjs.zKey.contribute(zkey0, zkey, 'calyx-dev', randomBytes(32).toString('hex'));
const vkey = await snarkjs.zKey.exportVerificationKey(zkey);
writeFileSync(path.join(build, 'spend_vkey.json'), JSON.stringify(vkey, null, 2));

writeFileSync(stampFile, sourceHash);
console.log('done');
process.exit(0);

async function bn128() {
  return snarkjs.curves ? snarkjs.curves.getCurveFromName('bn128') : (await import('ffjavascript')).buildBn128();
}
