// Local Work Proofs. The reader supplies a trusted snapshot and verification
// key pin independently of the worker. No private witness goes to a service.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { groth16, zKey } from 'snarkjs';
import { workStatement, pairStatement } from '@usecalyx/shield-sdk/sparkWork';
import { SPARK_FIELD } from '../../../shield-sdk/dist/sparkField.js';

const profile = pair => pair ? 'calyx-pair-groth16-dev@1' : 'calyx-work-groth16-dev@1';
const hash = (bytes, algorithm = 'sha256') => createHash(algorithm).update(bytes).digest('hex');
export const wasmHash = '6b723aa862003f9ab98efe3b394aa9356f385e4aef3fbfa639a37acd81173258';
const r1csHash = 'f6681fe802398a21b654e2800c6fe627e9282992da8df0a6c7922397ac79c39d';
const pairR1cs = 'c347bf7f2f07e1ace2d1997f911b1f83ac16fa8e44f230153730c11488e927ba';
const pairInitial = '1aabe6f164e84a6276147f1daa20a2ad481f37c1ee4cf7e767a4fceb9aa60f4c';
export const pairWasm = 'c7fa9702880a2f38958c7aa9274cf0edf0cbc13ad108f5cab586e86bccbfa7c2';

export async function setupWork(dir, tau, pair = false) {
  const name = pair ? 'pair' : 'work';
  const file = name => join(dir, name);
  assert.equal(hash(readFileSync(file(`${name}.r1cs`))), pair ? pairR1cs : r1csHash);
  assert.equal(hash(readFileSync(file(`${name}_js/${name}.wasm`))), pair ? pairWasm : wasmHash);
  assert.equal(hash(readFileSync(tau), 'blake2b512'),
    '982372c867d229c236091f767e703253249a9b432c1710b4f326306bfa2428a17b06240359606cfe4d580b10a5a1f63fbed499527069c18ae17060472969ae6e');
  await zKey.newZKey(file(`${name}.r1cs`), tau, file(`${name}.init`));
  assert.equal(hash(readFileSync(file(`${name}.init`))), pair ? pairInitial :
    '78baf00f0ea6131565298c8b63bfe2887c3dd0c1adeb63c40ca07a37c936632f');
  await zKey.contribute(file(`${name}.init`), file(`${name}.zkey`), 'local-dev', randomBytes(64).toString('hex'));
  const vk = JSON.stringify(await zKey.exportVerificationKey(file(`${name}.zkey`)));
  writeFileSync(file(`${name}.json`), vk);
  return { provingKey: hash(readFileSync(file(`${name}.zkey`))), verificationKey: hash(vk) };
}

function statement(request, now, pair) {
  const { config, snapshot, minimum, challenge } = request;
  const s = (pair ? pairStatement : workStatement)(config, snapshot, minimum, challenge, now);
  if (s.candidates < 2) throw Error('Too few eligible settlements.');
  return s;
}

export async function proveWork(request, now, keys, position, dir, provingKey) {
  const pair = Array.isArray(position);
  const name = pair ? 'pair' : 'work';
  const wasm = readFileSync(join(dir, `${name}_js/${name}.wasm`));
  const zkey = readFileSync(join(dir, `${name}.zkey`));
  assert.equal(hash(wasm), pair ? pairWasm : wasmHash);
  assert.equal(hash(zkey), provingKey);
  const witness = statement(request, now, pair).witness(keys, position);
  const { proof, publicSignals } = await groth16.fullProve(witness, wasm, zkey);
  return { version: 1, profile: profile(pair), proof, response: publicSignals[0] };
}

export function workReader(vkBytes, verificationKey, pair = false) {
  assert.equal(hash(vkBytes), verificationKey);
  const vk = JSON.parse(vkBytes.toString());
  assert.equal(vk.nPublic, 6);
  const consumed = new Set();
  return async (request, envelope, clock) => {
    const { fields } = statement(request, clock(), pair);
    const nonce = request.challenge.nonce.toLowerCase();
    if (consumed.has(nonce)) throw Error('Challenge already used.');
    if (envelope.version !== 1 || envelope.profile !== profile(pair) ||
        typeof envelope.response !== 'string' || !/^(0|[1-9]\d{0,76})$/.test(envelope.response) ||
        BigInt(envelope.response) >= SPARK_FIELD) throw Error('Invalid Work Proof envelope.');
    const signals = [envelope.response, ...Object.values(fields).map(String)];
    if (!await groth16.verify(vk, signals, envelope.proof)) throw Error('Invalid Work Proof.');
    if (consumed.has(nonce) || clock() >= request.challenge.expiry) throw Error('Challenge expired or consumed.');
    consumed.add(nonce);
    return true;
  };
}

export async function exerciseWork(config, snapshot, keys, reader, now, dir, pins, pair = false) {
  const challenge = { reader, nonce: `0x${randomBytes(32).toString('hex')}`, expiry: now + 300n };
  const request = { config, snapshot, minimum: pair ? 6n : 4n, challenge };
  const proof = await proveWork(request, now, keys, pair ? [0, 2] : 1, dir, pins.provingKey);
  const verify = workReader(readFileSync(join(dir, pair ? 'pair.json' : 'work.json')), pins.verificationKey, pair);
  const clock = () => now;
  for (const changed of [
    { ...request, minimum: request.minimum + 1n },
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
