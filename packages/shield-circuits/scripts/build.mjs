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
import { createTree, poseidon, TREE_DEPTH } from '../lib/tree.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '../..');
const build = path.join(root, 'build');
const circuitsDir = path.join(root, 'circuits');
const nodeModules = path.resolve(repo, 'node_modules');
// Legacy outputs stay local to this package and are never compiled by Forge.
const verifierOut = path.join(build, 'SpendVerifier.dev.sol.txt');
const fixtureOut = path.join(build, 'SpendProofFixture.dev.sol.txt');
const PTAU_POWER = 15;

mkdirSync(build, { recursive: true });

const sourceHash = createHash('sha256')
  .update(readFileSync(path.join(circuitsDir, 'spend.circom')))
  .update(readFileSync(path.join(circuitsDir, 'merkle.circom')))
  .digest('hex');
const stampFile = path.join(build, 'spend.stamp');
const upToDate =
  existsSync(stampFile) &&
  readFileSync(stampFile, 'utf8') === sourceHash &&
  existsSync(path.join(build, 'spend_final.zkey')) &&
  existsSync(verifierOut) &&
  existsSync(fixtureOut);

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
if (!existsSync(ptau)) {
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

const templates = { groth16: readFileSync(path.join(nodeModules, 'snarkjs/templates/verifier_groth16.sol.ejs'), 'utf8') };
let verifier = await snarkjs.zKey.exportSolidityVerifier(zkey, templates);
verifier = verifier
  .replace(/pragma solidity [^;]+;/, 'pragma solidity ^0.8.24;')
  .replace('contract Groth16Verifier', 'contract SpendVerifier')
  .replace(
    /^/,
    '// GENERATED legacy phase-1 artifact. NEVER DEPLOY: dev setup randomness is not\n' +
      '// destroyed, and this 5-input verifier does not match v4’s 20-input relation.\n',
  );
writeFileSync(verifierOut, verifier);

console.log('proof fixture');
const fixture = await makeFixture(zkey);
writeFileSync(fixtureOut, fixture);
writeFileSync(stampFile, sourceHash);
console.log('done');
process.exit(0);

async function bn128() {
  return snarkjs.curves ? snarkjs.curves.getCurveFromName('bn128') : (await import('ffjavascript')).buildBn128();
}

async function makeFixture(zkeyPath) {
  const hash = await poseidon();
  const tree = await createTree(TREE_DEPTH);
  // A few unrelated leaves so the proven note is not leaf 0.
  for (let i = 1n; i <= 3n; i += 1n) tree.insert(hash([i, i]));
  const spendingKey = 0x1234567890abcdefn;
  const token = BigInt('0x7E955252E15c84f5768B83c41a71F9eba181802F');
  const amount = 25_000_000n;
  const blinding = 0xb11dn;
  const kind = 0n;
  const ownerKey = hash([spendingKey]);
  const commitment = hash([token, amount, ownerKey, blinding, kind]);
  const leafIndex = tree.insert(commitment);
  const nullifierHash = hash([commitment, spendingKey, BigInt(leafIndex)]);
  const extDataHash = 42n;
  const input = {
    root: tree.root(),
    nullifierHash,
    token,
    amount,
    extDataHash,
    spendingKey,
    blinding,
    kind,
    leafIndex: BigInt(leafIndex),
    pathElements: tree.path(leafIndex),
  };
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(
    input,
    path.join(build, 'spend_js/spend.wasm'),
    zkeyPath,
  );
  const calldata = await snarkjs.groth16.exportSolidityCallData(proof, publicSignals);
  const [a, b, c, pub] = JSON.parse(`[${calldata}]`);
  const lit = (value) => (Array.isArray(value) ? `[${value.map(lit).join(', ')}]` : `uint256(${value})`);
  return `// SPDX-License-Identifier: MIT
// GENERATED by packages/shield-circuits/scripts/build.mjs. Matches the
// verifier generated in the same run.
pragma solidity ^0.8.24;

library SpendProofFixture {
    function proof()
        internal
        pure
        returns (uint256[2] memory a, uint256[2][2] memory b, uint256[2] memory c, uint256[5] memory pub)
    {
        a = ${lit(a)};
        b = ${lit(b)};
        c = ${lit(c)};
        pub = ${lit(pub)};
    }
}
`;
}
