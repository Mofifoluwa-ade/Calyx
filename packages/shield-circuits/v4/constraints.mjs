// Compile and execute the circuit without passing through the SDK witness
// checker. All inputs are synthetic. No proof is produced by this test.
import { spawnSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { rmSync, writeFileSync } from 'node:fs';
import { publicFields, witnessToml } from './proof.mjs';
import { sparkScope, sparkOwner, sparkNote, sparkNullifier } from '../../shield-sdk/dist/sparkSpend.js';
import { sparkTree } from '../../shield-sdk/dist/sparkWallet.js';
import { fieldToHex } from '../../shield-sdk/dist/sparkField.js';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const name = `Prover-test-${process.pid}`;
const config = { chainId: 31337, pool: '0x' + '11'.repeat(20), token: '0x' + '33'.repeat(20) };
const scope = sparkScope(config);
const input = {
  ownerKey: sparkOwner(scope, 7n), amount: 100n, kind: 1n, blinding: 11n,
  lock: '0x' + '44'.repeat(20), lockId: 42n,
};
const { leaf } = sparkNote(scope, input);
const leaves = [33n, leaf];
const pool = sparkTree(leaves);
const asp = sparkTree([0n, leaf], 'asp');
const mature = sparkTree([0n, leaf], 'mature');
const witness = { input, index: 1, spendingKey: 7n, siblings: pool.path(1), aspSiblings: asp.path(1), outputs: [null, null] };
const words = [
  pool.root, sparkNullifier(scope, leaf, 1, 7n), asp.root, 0n, 0n, 99n, 123n, 1n, 456n, BigInt(input.lock), 42n, 1n,
];
const hash = '0x' + 'ff'.repeat(32);
const fields = publicFields(config, words.map(fieldToHex), hash);
const wasm = process.argv.includes('--constraints') && process.env.CALYX_TEST_WASM;
const check = wasm && (await import('./groth16/constraints.mjs')).calculator(wasm);
async function execute(label, statement, secret, valid) {
  if (check) return check(label, statement, secret, valid);
  const file = join(cwd, `${name}.toml`);
  try {
    writeFileSync(file, witnessToml(statement, secret), { mode: 0o600, flag: 'wx' });
    const result = spawnSync('nargo', ['execute', '-p', name, name], { cwd, encoding: 'utf8' });
    if (result.error) throw result.error;
    assert.equal(result.status === 0, valid, `${label}: ${result.stderr.slice(0, 450)}`);
    if (!valid) assert.match(result.stderr + result.stdout, /assert|constraint|unsatisfied/i);
    console.log(`${label}: ${valid ? 'accepted' : 'rejected'}`);
  } finally {
    rmSync(file, { force: true });
    rmSync(join(cwd, 'target', `${name}.gz`), { force: true });
  }
}
await execute('locked withdrawal', fields, witness, true);
await execute('mature exit', { ...fields, statement: words.with(0, mature.root).with(2, 0n) },
  { ...witness, siblings: mature.path(1), aspSiblings: undefined }, true);
for (const [label, i] of [['wrong root', 0], ['wrong ASP', 2], ['inflation', 5], ['wrong lock', 9], ['wrong ID', 10], ['wrong index', 11]]) {
  await execute(label, { ...fields, statement: words.with(i, words[i] + 1n) }, witness, false);
}
await execute('wrong owner', fields, { ...witness, spendingKey: 8n }, false);
await execute('wrong context', { ...fields, context: [0n, fields.context[1]] }, witness, false);

const unlocked = { ...input, lock: undefined, lockId: undefined };
const source = sparkNote(scope, unlocked).leaf;
const ordinary = sparkTree([source]);
const approved = sparkTree([source], 'asp');
const funding = publicFields(config, [
  ordinary.root, sparkNullifier(scope, source, 0, 7n), approved.root, leaf, ...Array(8).fill(0n),
].map(fieldToHex), hash, input);
const fundWitness = {
  input: unlocked, index: 0, spendingKey: 7n, siblings: ordinary.path(0), aspSiblings: approved.path(0), outputs: [input, null],
};
await execute('fund work payment', funding, fundWitness, true);
for (const [i, part] of ['wrapper', 'lock id', 'budget', 'kind'].entries()) {
  await execute(`changed ${part}`, { ...funding, funding: funding.funding.with(i, funding.funding[i] + 1n) }, fundWitness, false);
}
await execute('unregistered lock', { ...funding, funding: [0n, 0n, 0n, 0n] }, fundWitness, false);

// Groth16 dev-2 only. Recompute the advertised commitment so rejection
// cannot be explained by an inconsistent output leaf.
if (check) {
  for (const slot of [0, 1]) {
    for (const kind of [0n, 1n, 2n, 3n, 1n << 200n]) {
      const output = { ...unlocked, kind, blinding: 29n };
      const statement = funding.statement.with(3, 0n).with(3 + slot, sparkNote(scope, output).leaf);
      await execute(`slot ${slot} kind ${kind}`, publicFields(config, statement.map(fieldToHex), hash),
        { ...fundWitness, outputs: [null, null].with(slot, output) }, kind <= 2n);
    }
  }
}
