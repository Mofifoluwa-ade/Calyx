// Export a witness-free verifier build only after the pinned contracts
// deploy successfully together. Never copy the toolchain or test ledger.
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeDeployData, keccak256, size } from 'viem';
import { artifact, build, onAnvil } from './anvil.mjs';
import { backend, constructorArgs, version, verifierName } from './backend.mjs';

if (!process.env.CALYX_EVM_TOOLS) throw Error('Set CALYX_EVM_TOOLS to the directory built by bootstrap.py');
const root = resolve(process.env.CALYX_EVM_TOOLS);
const dir = mkdtempSync(join(root, 'compile-'));
const target = fileURLToPath(new URL('../target/', import.meta.url));
const contracts = fileURLToPath(new URL('../../../../contracts/', import.meta.url));
try {
  build();
  const { artifact: openings, matrix } = backend(root, dir).prepare();
  let codehash;
  await onAnvil(async ({ install }) => {
    const verifier = await install(openings, constructorArgs, matrix.head);
    codehash = await verifier.read('OPENINGS_CODEHASH');
  });
  const data = encodeDeployData({ abi: openings.abi, bytecode: openings.bytecode.object, args: constructorArgs });
  mkdirSync(target, { recursive: true });
  const dest = mkdtempSync(join(target, `whir-evm-${version}-`));
  const write = (path, data) => writeFileSync(join(dest, path), data);
  const json = (path, obj) => write(path, JSON.stringify(obj, (_, v) => typeof v === 'bigint' ? String(v) : v, 2) + '\n');
  cpSync(join(dir, 'src'), join(dest, 'src'), { recursive: true });
  for (const file of ['LICENSE-MIT', 'NOTICE', 'foundry.toml', 'export.env']) {
    copyFileSync(join(dir, file), join(dest, file));
  }
  const local = join(dest, 'calyx');
  mkdirSync(local);
  for (const file of ['SparkPoseidon', 'IShieldContextVerifier', 'CalyxWhirVerifier']) {
    copyFileSync(join(contracts, 'src/privacy', file + '.sol'), join(local, file + '.sol'));
  }
  copyFileSync(join(contracts, 'test/fixtures/spark-t9.hex'), join(local, 'spark-t9.hex'));
  for (const [file, name] of [['SparkPoseidon', 'SparkParameters'], ['CalyxWhirVerifier', verifierName]]) {
    const { abi, bytecode } = artifact(file, name);
    json(`calyx/${name}.json`, { abi, bytecode: bytecode.object });
  }
  write('openings-init.hex', data + '\n');
  json('openings-abi.json', openings.abi);
  json('matrix.json', matrix);
  json('manifest.json', {
    status: 'Local research only. No custody or public registration.',
    proofSystem: `calyx-whir-evm@${version}`, circuit: `spend@4-whir-evm-${version}`, verifierName,
    noteVersion: 4, envelopeVersion: 1,
    openings: { compiler: '0.8.30', constructorArgs, runtimeCodehash: codehash, initCodehash: keccak256(data) },
    calyxCompiler: '0.8.24', matrixHead: matrix.head, stages: matrix.stages.length,
    matrixBytes: matrix.stages.reduce((n, { chunk }) => n + size(chunk), 0),
  });
  console.log('Verifier build:', dest);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
