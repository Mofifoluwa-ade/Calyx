// Independent build check: a synthetic witness, local native verifier and
// the generated openings contract. No pool transactions or registration.
import { mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { fieldToHex } from '../../../shield-sdk/dist/sparkField.js';
import { sparkScope, sparkNote, sparkOwner, sparkNullifier } from '../../../shield-sdk/dist/sparkSpend.js';
import { sparkTree } from '../../../shield-sdk/dist/sparkWallet.js';
import { backend } from './backend.mjs';
import { build, onAnvil } from './anvil.mjs';

const root = resolve(process.env.CALYX_EVM_TOOLS);
const dir = mkdtempSync(join(root, 'check-'));
try {
  const { prepare, prove } = backend(root, dir);
  const { artifact, matrix } = prepare();
  build();
  await onAnvil(async ({ config, deploy }) => {
    const scope = sparkScope(config);
    const input = { amount: 100n, ownerKey: sparkOwner(scope, 7n), kind: 0n, blinding: 11n };
    const { leaf } = sparkNote(scope, input);
    const tree = sparkTree([leaf]);
    const asp = sparkTree([leaf], 'asp');
    const words = [
      tree.root, sparkNullifier(scope, leaf, 0, 7n), asp.root, 0n, 0n, 99n, 123n, 1n, 456n, 0n, 0n, 0n,
    ].map(fieldToHex);
    const { fx } = prove(config, { reader: config.pool, expiry: 2000000000, purpose: 'test:build' }, words, {
      input, spendingKey: 7n, index: 0, siblings: tree.path(0), aspSiblings: asp.path(0), outputs: [null, null],
    });
    const pins = [fx.protocolIdHi, fx.protocolIdLo, fx.pairBinding, BigInt(fx.nargLength)];
    const openings = await deploy(artifact, pins);
    const claim = await openings.read('verifyOpenings', [fx.proof, fx.pis]);
    assert.equal(claim.matrixTarget, BigInt(fx.matrixTarget));
    console.log({ pins, runtime: openings.codehash, matrix: matrix.head,
      sizes: matrix.stages.map(s => (s.chunk.length - 2) / 2) });
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
