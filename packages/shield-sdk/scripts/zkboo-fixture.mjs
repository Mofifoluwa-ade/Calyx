// Regenerates the Solidity test fixture for the transparent ZKBoo demo proof.
// Run from the repo root after building @usecalyx/shield-sdk:
//   node packages/shield-sdk/scripts/zkboo-fixture.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ZKBOO_DEMO_CIRCUIT,
  proveZkBoo,
  verifyZkBooProof,
} from '../dist/zkboo.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const outDir = resolve(root, 'contracts/test/fixtures');
const masterSeed = `0x${'42'.repeat(32)}`;
const result = proveZkBoo(ZKBOO_DEMO_CIRCUIT, [3n, 5n], { masterSeed });
if (!verifyZkBooProof(ZKBOO_DEMO_CIRCUIT, result.proof, result.publicInputs)) {
  throw new Error('generated ZKBoo fixture did not verify');
}

mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'zkboo-demo-proof.hex'), `${result.proof}\n`);
writeFileSync(
  resolve(outDir, 'zkboo-demo-proof.json'),
  `${JSON.stringify(
    {
      circuit: ZKBOO_DEMO_CIRCUIT,
      witness: ['3', '5'],
      masterSeed,
      repetitions: result.repetitions,
      publicInputs: result.publicInputs,
      proof: result.proof,
    },
    null,
    2,
  )}\n`,
);
console.log(
  `wrote zkboo fixture proof=${(result.proof.length - 2) / 2} bytes repetitions=${result.repetitions}`,
);
