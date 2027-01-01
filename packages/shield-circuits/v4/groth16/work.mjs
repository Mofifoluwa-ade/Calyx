// Local Work Proofs. The reader supplies a trusted snapshot and verification
// key pin independently of the worker. No private witness goes to a service.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { groth16, zKey } from 'snarkjs';
import { workStatement } from '@usecalyx/shield-sdk/sparkWork';
import { SPARK_FIELD } from '../../../shield-sdk/dist/sparkField.js';

const profile = 'calyx-work-groth16-dev@1';
const hash = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
export const wasmHash = '6b723aa862003f9ab98efe3b394aa9356f385e4aef3fbfa639a37acd81173258';
const r1csHash = 'f6681fe802398a21b654e2800c6fe627e9282992da8df0a6c7922397ac79c39d';

export async function setupWork(dir, tau) {
  const file = name => join(dir, name);
  assert.equal(hash(readFileSync(file('work.r1cs'))), r1csHash);
  assert.equal(hash(readFileSync(file('work_js/work.wasm'))), wasmHash);
  assert.equal(hash(readFileSync(tau), 'blake2b512'),
    '982372c867d229c236091f767e703253249a9b432c1710b4f326306bfa2428a17b06240359606cfe4d580b10a5a1f63fbed499527069c18ae17060472969ae6e');
  await zKey.newZKey(file('work.r1cs'), tau, file('work.init'));
  assert.equal(hash(readFileSync(file('work.init'))),
    '78baf00f0ea6131565298c8b63bfe2887c3dd0c1adeb63c40ca07a37c936632f');
  await zKey.contribute(file('work.init'), file('work.zkey'), 'local-dev', randomBytes(64).toString('hex'));
  const vk = JSON.stringify(await zKey.exportVerificationKey(file('work.zkey')));
  writeFileSync(file('work.json'), vk);
  return { provingKey: hash(readFileSync(file('work.zkey'))), verificationKey: hash(vk) };
}

function statement(request, now) {
  const { config, snapshot, minimum, challenge } = request;
  const s = workStatement(config, snapshot, minimum, challenge, now);
  if (s.candidates < 2) throw Error('Too few eligible settlements.');
  return s;
}

export async function proveWork(request, now, keys, position, dir, provingKey) {
  const wasm = readFileSync(join(dir, 'work_js/work.wasm'));
  const zkey = readFileSync(join(dir, 'work.zkey'));
  assert.equal(hash(wasm), wasmHash);
  assert.equal(hash(zkey), provingKey);
  const witness = statement(request, now).witness(keys, position);
  const { proof, publicSignals } = await groth16.fullProve(witness, wasm, zkey);
  return { version: 1, profile, proof, response: publicSignals[0] };
}

export function workReader(vkBytes, verificationKey) {
  assert.equal(hash(vkBytes), verificationKey);
  const vk = JSON.parse(vkBytes.toString());
  assert.equal(vk.nPublic, 6);
  const consumed = new Set();
  return async (request, envelope, clock) => {
    const { fields } = statement(request, clock());
    const nonce = request.challenge.nonce.toLowerCase();
    if (consumed.has(nonce)) throw Error('Challenge already used.');
    if (envelope.version !== 1 || envelope.profile !== profile ||
        typeof envelope.response !== 'string' || !/^(0|[1-9]\d{0,76})$/.test(envelope.response) ||
        BigInt(envelope.response) >= SPARK_FIELD) throw Error('Invalid Work Proof envelope.');
    const signals = [envelope.response, ...Object.values(fields).map(String)];
    if (!await groth16.verify(vk, signals, envelope.proof)) throw Error('Invalid Work Proof.');
    if (consumed.has(nonce) || clock() >= request.challenge.expiry) throw Error('Challenge expired or consumed.');
    consumed.add(nonce);
    return true;
  };
}

export async function exerciseWork(config, snapshot, keys, reader, now, dir, pins) {
  const challenge = { reader, nonce: `0x${randomBytes(32).toString('hex')}`, expiry: now + 300n };
  const request = { config, snapshot, minimum: 4n, challenge };
  const proof = await proveWork(request, now, keys, 1, dir, pins.provingKey);
  const verify = workReader(readFileSync(join(dir, 'work.json')), pins.verificationKey);
  const clock = () => now;
  for (const changed of [
    { ...request, minimum: 5n },
    { ...request, challenge: { ...challenge, reader: config.pool } },
    { ...request, snapshot: { ...snapshot, settlements: snapshot.settlements.toReversed() } },
  ]) await assert.rejects(verify(changed, proof, clock), /Invalid Work Proof/);
  await assert.rejects(verify(request, proof, () => challenge.expiry));
  await assert.rejects(verify(request, { ...proof, version: 2 }, clock));
  await assert.rejects(verify(request, { ...proof, response: '0' }, clock));
  assert.equal(await verify(request, JSON.parse(JSON.stringify(proof)), clock), true);
  await assert.rejects(verify(request, proof, clock), /already used/);
  console.log(`Private Work Proof passed; ${JSON.stringify(proof).length} bytes.`);
}
