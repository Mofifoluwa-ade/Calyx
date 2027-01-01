// Local development only. No network requests. Never accept prover-supplied
// keys: compile the verifier from the local circuit in a fresh directory.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bytesToHex, hexToBytes } from 'viem';
import { assertProofEnvelopeBinding, createProofEnvelope, proofContextHash } from '../../shield-sdk/dist/proofEnvelope.js';
import { sparkScope, checkSparkWitness } from '../../shield-sdk/dist/sparkSpend.js';
import { decodeSparkInputs } from '../../shield-sdk/dist/sparkStatement.js';
import { poseidon8 } from '../../shield-sdk/dist/sparkPoseidon.js';
import './params.mjs';

const circuit = { id: 'spend', version: '4-whir-1' };
const proofSystem = { id: 'calyx-whir', version: '1' };
const circuitDir = fileURLToPath(new URL('.', import.meta.url));
const limit = 4 * 1024 * 1024;

function run(cwd, args) {
  const result = spawnSync('provekit-cli', args, {
    cwd, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, timeout: 600_000,
    env: { ...process.env, RAYON_NUM_THREADS: '2', RUST_LOG: 'error', NO_COLOR: '1' },
  });
  if (result.error) throw result.error;
  // Raw compiler / witness diagnostics may contain secrets.
  if (result.status !== 0) {
    if (args[0] === 'prepare') console.error(result.stderr.slice(-1200));
    throw new Error(`ProveKit ${args[0]} failed (${result.signal ?? result.status}).`);
  }
  return result.stdout;
}

export function publicFields(config, words, hash, terms) {
  const statement = decodeSparkInputs(words);
  const scope = sparkScope(config);
  const context = [BigInt(hash) >> 128n, BigInt(hash) & ((1n << 128n) - 1n)];
  const binding = poseidon8([409n, scope, ...context, statement[1], statement[6], statement[8], 0n]);
  const funding = terms ? [BigInt(terms.lock), terms.lockId, terms.amount, terms.kind] : [0n, 0n, 0n, 0n];
  return { statement, scope, context, binding, funding };
}

export function witnessToml(fields, witness) {
  const notes = [witness.input, ...witness.outputs];
  const values = {
    ...fields, spending_key: witness.spendingKey, index: witness.index, siblings: witness.siblings,
    asp_siblings: witness.aspSiblings ?? Array(24).fill(0n),
    amounts: notes.map(n => n?.amount ?? 0n), blindings: notes.map(n => n?.blinding ?? 0n),
    kinds: notes.map(n => n?.kind ?? 0n), owners: witness.outputs.map(n => n?.ownerKey ?? 0n),
  };
  return Object.entries(values).map(([key, v]) =>
    `${key} = ${JSON.stringify(Array.isArray(v) ? v.map(String) : String(v))}`).join('\n');
}

export function prepare(dir) {
  run(dir, ['prepare', circuitDir, '--target-dir', join(dir, 'target'), '--pkp', 'spend.pkp', '--pkv', 'spend.pkv', '--force']);
}

export function prove(dir, config, context, publicInputs, witness, terms) {
  checkSparkWitness(config, publicInputs, witness, terms);
  const { chainId, pool } = config;
  const hash = proofContextHash({ ...context, chainId, pool, circuit, publicInputs });
  const fields = publicFields(config, publicInputs, hash, terms);
  const input = join(dir, 'Prover.toml');
  const proof = join(dir, 'spend.np');
  try {
    writeFileSync(input, witnessToml(fields, witness), { flag: 'wx', mode: 0o600 });
    run(dir, ['prove', '-p', 'spend.pkp', '-i', input, '-o', proof]);
    return createProofEnvelope({
      proofSystem, circuit, chainId, pool, context, noteVersion: 4, publicInputs, proof: bytesToHex(readFileSync(proof)),
    });
  } finally {
    rmSync(input, { force: true });
    rmSync(proof, { force: true });
  }
}

/** Verify the proof AND compare all public fields with the validated
 * envelope. The CLI's verify command alone verifies a self-contained proof. */
export function verify(dir, config, envelope, expected) {
  if (envelope.envelopeVersion !== 1 || envelope.noteVersion !== 4 ||
      envelope.proofSystem.id !== proofSystem.id || envelope.proofSystem.version !== proofSystem.version ||
      envelope.proof.length > 2 + limit * 2) throw new Error('Unsupported proof.');
  const { chainId, pool } = config;
  assertProofEnvelopeBinding(envelope, { ...expected, chainId, pool, circuit });
  const fields = publicFields(config, envelope.publicInputs, envelope.contextHash, expected.funding);
  const values = verifyProofBytes(dir, envelope.proof);
  const expectedFields = [...fields.statement, fields.scope, ...fields.context, fields.binding, ...fields.funding];
  if (values.length !== expectedFields.length || expectedFields.some((word, i) => word !== values[i])) {
    throw new Error('Proof public inputs mismatch.');
  }
}

/** Internal bridge for the Forge test. The caller MUST compare all fields. */
export function verifyProofBytes(dir, bytes) {
  if (!/^0x(?:[a-fA-F0-9]{2})+$/.test(bytes) || bytes.length > 2 + limit * 2) throw new Error('Invalid proof bytes.');
  const proof = join(dir, 'verify.np');
  try {
    writeFileSync(proof, hexToBytes(bytes), { flag: 'wx', mode: 0o600 });
    run(dir, ['verify', '-v', 'spend.pkv', '--proof', proof]);
    const output = run(dir, ['show-inputs', 'spend.pkv', proof, '--hex']);
    const values = [...output.matchAll(/:\s*(0x[\da-f]+)\s*$/gmi)].map(match => BigInt(match[1]));
    if (values.length !== 20) throw new Error(`Expected 20 public fields, got ${values.length}.`);
    return values;
  } finally {
    rmSync(proof, { force: true });
  }
}
