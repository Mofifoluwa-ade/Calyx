import {
  bytesToHex,
  isHex,
  keccak256,
  stringToHex,
  type Hex,
} from 'viem';
import { BN254_FIELD } from './keys.js';
import { proofLabelHash, proofStatementHash } from './proofEnvelope.js';

/**
 * Transparent hash-based proof spike: arithmetic-circuit ZKBoo
 * (MPC-in-the-head) over the BN254 scalar field, using Keccak-256 for view
 * commitments and Fiat-Shamir. No trusted setup, no pairings, no group
 * assumptions: security rests on Keccak collision/preimage resistance.
 *
 * This is a SPIKE, not the production Spend circuit. It proves knowledge of
 * private inputs to a small fixed arithmetic circuit tagged
 * `calyx-zkboo-demo@1`; the matching Solidity verifier is
 * `contracts/src/privacy/TransparentHashVerifier.sol`. The same proof
 * envelope and verifier-registry seam can later carry a full Spend circuit
 * version.
 *
 * Protocol (per repetition, 137 repetitions => (2/3)^137 < 2^-80):
 *   1. Share each private input additively across 3 parties.
 *   2. Evaluate the circuit in 3 replicated views. Addition gates are local;
 *      multiplication gates use the ZKBoo linear decomposition with a random
 *      mask R_i(g) per party derived from the party's seed:
 *        w_i[c] = w_i[a]w_i[b] + w_{i+1}[a]w_i[b] + w_i[a]w_{i+1}[b]
 *                 + R_i(c) - R_{i+1}(c)
 *   3. Commit to each view: Keccak(domain, party, seed, wire values).
 *   4. Fiat-Shamir challenge e in {0,1,2}; open views e and e+1.
 *   5. Verifier checks output shares sum to the public outputs, the opened
 *      output shares match, commitments open, and view e's transitions are
 *      correct using view e+1 as the neighbor.
 */

export const ZKBOO_MIN_REPETITIONS = 137;
export const ZKBOO_FIELD_MODULUS = BN254_FIELD;
export const ZKBOO_FS_DOMAIN = keccak256(stringToHex('CalyxZKBooFS@1')) as Hex;
export const ZKBOO_COMMIT_DOMAIN = keccak256(stringToHex('CalyxZKBooCommit@1')) as Hex;
export const ZKBOO_RAND_DOMAIN = keccak256(stringToHex('CalyxZKBooRand@1')) as Hex;
export const ZKBOO_SEED_DOMAIN = keccak256(stringToHex('CalyxZKBooSeed@1')) as Hex;
export const ZKBOO_SHARE_DOMAIN = keccak256(stringToHex('CalyxZKBooShare@1')) as Hex;

export type ZkBooGateOp = 'add' | 'mul';

export interface ZkBooGate {
  op: ZkBooGateOp;
  a: number;
  b: number;
}

export interface ZkBooCircuit {
  id: string;
  version: string;
  inputCount: number;
  gates: ZkBooGate[];
  /** Wire indices exposed as public outputs, in public-input order. */
  outputs: number[];
}

/**
 * Small demo circuit used by the spike and the Solidity fixture:
 *   w0, w1 are private inputs
 *   w2 = w0 * w1
 *   w3 = w0 + w1
 *   w4 = w2 * w0
 *   w5 = w4 + w3
 *   public outputs = [w2, w3, w5]
 * Two multiplication gates and two addition gates exercise the full
 * decomposition; this is a demo, not a note/spend statement.
 */
export const ZKBOO_DEMO_CIRCUIT: ZkBooCircuit = {
  id: 'calyx-zkboo-demo',
  version: '1',
  inputCount: 2,
  gates: [
    { op: 'mul', a: 0, b: 1 },
    { op: 'add', a: 0, b: 1 },
    { op: 'mul', a: 2, b: 0 },
    { op: 'add', a: 4, b: 3 },
  ],
  outputs: [2, 3, 5],
};

export function circuitWires(circuit: ZkBooCircuit): number {
  return circuit.inputCount + circuit.gates.length;
}

function assertValidCircuit(circuit: ZkBooCircuit): void {
  if (!circuit.id || !circuit.version) throw new Error('Circuit id and version are required.');
  if (!Number.isSafeInteger(circuit.inputCount) || circuit.inputCount < 1) throw new Error('Circuit needs at least one input.');
  if (!Array.isArray(circuit.gates)) throw new Error('Circuit gates are required.');
  const wires = circuitWires(circuit);
  for (let g = 0; g < circuit.gates.length; g += 1) {
    const gate = circuit.gates[g];
    if (gate.op !== 'add' && gate.op !== 'mul') throw new Error(`Unsupported gate op at ${g}.`);
    const out = circuit.inputCount + g;
    if (!Number.isSafeInteger(gate.a) || !Number.isSafeInteger(gate.b)) throw new Error(`Gate ${g} has non-integer inputs.`);
    if (gate.a < 0 || gate.a >= wires || gate.b < 0 || gate.b >= wires) throw new Error(`Gate ${g} input out of range.`);
    if (gate.a >= out || gate.b >= out) throw new Error(`Gate ${g} must use earlier wires.`);
  }
  if (!Array.isArray(circuit.outputs) || circuit.outputs.length === 0) throw new Error('Circuit needs at least one output.');
  for (const wire of circuit.outputs) {
    if (!Number.isSafeInteger(wire) || wire < 0 || wire >= wires) throw new Error('Circuit output wire out of range.');
  }
}

function mod(value: bigint): bigint {
  const reduced = value % ZKBOO_FIELD_MODULUS;
  return reduced >= 0n ? reduced : reduced + ZKBOO_FIELD_MODULUS;
}

function addMod(a: bigint, b: bigint): bigint {
  return mod(a + b);
}

function subMod(a: bigint, b: bigint): bigint {
  return mod(a - b);
}

function mulMod(a: bigint, b: bigint): bigint {
  return mod(a * b);
}

function word(value: bigint | number): Hex {
  const v = typeof value === 'bigint' ? value : BigInt(value);
  if (v < 0n || v >= 1n << 256n) throw new Error('word value out of uint256 range.');
  return (`0x${v.toString(16).padStart(64, '0')}`) as Hex;
}

function fieldWord(value: bigint): Hex {
  if (value < 0n || value >= ZKBOO_FIELD_MODULUS) throw new Error('field value out of range.');
  return word(value);
}

function requireBytes32(value: Hex, name: string): Hex {
  if (!isHex(value) || value.length !== 66) throw new Error(`${name} must be a 32-byte hex string.`);
  return value;
}

function hashWords(parts: Hex[]): Hex {
  return keccak256(('0x' + parts.map((part) => requireBytes32(part, 'hash part').slice(2)).join('')) as Hex) as Hex;
}

function randomSeed(): Hex {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes) as Hex;
}

function derivePartySeed(masterSeed: Hex, repetition: number, party: number): Hex {
  return hashWords([ZKBOO_SEED_DOMAIN, masterSeed, word(repetition), word(party)]);
}

function randomShare(masterSeed: Hex, repetition: number, label: number, index: number): bigint {
  return BigInt(hashWords([ZKBOO_SHARE_DOMAIN, masterSeed, word(repetition), word(label), word(index)])) % ZKBOO_FIELD_MODULUS;
}

function gateMask(seed: Hex, gateIndex: number): bigint {
  return BigInt(hashWords([ZKBOO_RAND_DOMAIN, seed, word(gateIndex)])) % ZKBOO_FIELD_MODULUS;
}

function viewCommitment(party: number, seed: Hex, wires: bigint[]): Hex {
  return hashWords([ZKBOO_COMMIT_DOMAIN, word(party), seed, ...wires.map(fieldWord)]);
}

function proofChallenge(
  circuitIdHash: Hex,
  circuitVersionHash: Hex,
  statementHash: Hex,
  repetition: number,
  outputShares: bigint[],
  commitments: Hex[],
): number {
  const digest = hashWords([
    ZKBOO_FS_DOMAIN,
    circuitIdHash,
    circuitVersionHash,
    statementHash,
    word(repetition),
    ...outputShares.map(fieldWord),
    ...commitments,
  ]);
  return Number(BigInt(digest) % 3n);
}

export function evaluateZkBooCircuit(circuit: ZkBooCircuit, witness: bigint[]): bigint[] {
  assertValidCircuit(circuit);
  if (witness.length !== circuit.inputCount) throw new Error(`Expected ${circuit.inputCount} witness values.`);
  const wires: bigint[] = witness.map((value) => mod(value));
  for (let g = 0; g < circuit.gates.length; g += 1) {
    const gate = circuit.gates[g];
    if (gate.op === 'add') wires.push(addMod(wires[gate.a], wires[gate.b]));
    else wires.push(mulMod(wires[gate.a], wires[gate.b]));
  }
  return circuit.outputs.map((wire) => wires[wire]);
}

export interface ZkBooProof {
  proof: Hex;
  publicInputs: Hex[];
  repetitions: number;
}

export interface ProveZkBooOptions {
  /** Deterministic master seed for fixtures/tests; omitted uses 32 random bytes. */
  masterSeed?: Hex;
  /** Defaults to ZKBOO_MIN_REPETITIONS (137, about 2^-80 soundness). */
  repetitions?: number;
}

export function proveZkBoo(
  circuit: ZkBooCircuit,
  witness: bigint[],
  options: ProveZkBooOptions = {},
): ZkBooProof {
  assertValidCircuit(circuit);
  if (witness.length !== circuit.inputCount) throw new Error(`Expected ${circuit.inputCount} witness values.`);
  const normalizedWitness = witness.map((value) => mod(value));
  const publicOutputs = evaluateZkBooCircuit(circuit, normalizedWitness);
  const publicInputs = publicOutputs.map((value) => fieldWord(value));

  const repetitions = options.repetitions ?? ZKBOO_MIN_REPETITIONS;
  if (!Number.isSafeInteger(repetitions) || repetitions < 1) throw new Error('repetitions must be a positive integer.');
  const masterSeed = options.masterSeed ? requireBytes32(options.masterSeed, 'masterSeed') : randomSeed();
  const circuitIdHash = proofLabelHash(circuit.id);
  const circuitVersionHash = proofLabelHash(circuit.version);
  const statementHash = proofStatementHash(publicInputs);
  const inputCount = circuit.inputCount;
  const wiresCount = circuitWires(circuit);
  const outputCount = circuit.outputs.length;

  const outWords: Hex[] = [];
  for (let repetition = 0; repetition < repetitions; repetition += 1) {
    const seeds = [0, 1, 2].map((party) => derivePartySeed(masterSeed, repetition, party));
    const views: bigint[][] = [
      new Array<bigint>(wiresCount).fill(0n),
      new Array<bigint>(wiresCount).fill(0n),
      new Array<bigint>(wiresCount).fill(0n),
    ];

    for (let i = 0; i < inputCount; i += 1) {
      const share0 = randomShare(masterSeed, repetition, 0, i);
      const share1 = randomShare(masterSeed, repetition, 1, i);
      views[0][i] = share0;
      views[1][i] = share1;
      views[2][i] = mod(normalizedWitness[i] - share0 - share1);
    }

    for (let g = 0; g < circuit.gates.length; g += 1) {
      const gate = circuit.gates[g];
      const out = inputCount + g;
      if (gate.op === 'add') {
        for (let party = 0; party < 3; party += 1) {
          views[party][out] = addMod(views[party][gate.a], views[party][gate.b]);
        }
      } else {
        for (let party = 0; party < 3; party += 1) {
          const next = (party + 1) % 3;
          const maskHere = gateMask(seeds[party], g);
          const maskNext = gateMask(seeds[next], g);
          const term = addMod(
            addMod(
              mulMod(views[party][gate.a], views[party][gate.b]),
              mulMod(views[next][gate.a], views[party][gate.b]),
            ),
            mulMod(views[party][gate.a], views[next][gate.b]),
          );
          views[party][out] = subMod(addMod(term, maskHere), maskNext);
        }
      }
    }

    // Party-major output shares: [party0 outputs..., party1 outputs..., party2 outputs...]
    const outputShares: bigint[] = [];
    for (let party = 0; party < 3; party += 1) {
      for (const outputWire of circuit.outputs) outputShares.push(views[party][outputWire]);
    }
    if (outputShares.length !== 3 * outputCount) throw new Error('Internal output-share mismatch.');

    const commitments = [0, 1, 2].map((party) => viewCommitment(party, seeds[party], views[party]));
    const e = proofChallenge(circuitIdHash, circuitVersionHash, statementHash, repetition, outputShares, commitments);
    const e1 = (e + 1) % 3;

    outWords.push(...outputShares.map(fieldWord));
    outWords.push(...commitments);
    outWords.push(seeds[e], seeds[e1]);
    outWords.push(...views[e].map(fieldWord));
    outWords.push(...views[e1].map(fieldWord));
  }

  return {
    proof: ('0x' + outWords.map((w) => w.slice(2)).join('')) as Hex,
    publicInputs,
    repetitions,
  };
}

export interface VerifyZkBooOptions {
  /** Override the minimum repetition count; defaults to 137 for production soundness. */
  minRepetitions?: number;
}

function parseBytes32Word(proof: Hex, wordIndex: number): Hex {
  const start = 2 + wordIndex * 64;
  return (`0x${proof.slice(start, start + 64)}`) as Hex;
}

function parseFieldWord(proof: Hex, wordIndex: number): bigint {
  const value = BigInt(parseBytes32Word(proof, wordIndex));
  if (value >= ZKBOO_FIELD_MODULUS) throw new Error('Field element out of range.');
  return value;
}

/**
 * Verifies a ZKBoo spike proof, mirroring TransparentHashVerifier.sol. Returns
 * false (never throws) for malformed or non-canonical proofs.
 */
export function verifyZkBooProof(
  circuit: ZkBooCircuit,
  proof: Hex,
  publicInputs: Hex[],
  options: VerifyZkBooOptions = {},
): boolean {
  try {
    assertValidCircuit(circuit);
    if (!isHex(proof) || proof.length < 2 || (proof.length - 2) % 64 !== 0) return false;
    if (!Array.isArray(publicInputs) || publicInputs.length !== circuit.outputs.length) return false;
    const publicValues = publicInputs.map((value) => {
      const parsed = BigInt(requireBytes32(value, 'public input'));
      if (parsed >= ZKBOO_FIELD_MODULUS) throw new Error('Public input out of range.');
      return parsed;
    });
    const wiresCount = circuitWires(circuit);
    const outputCount = circuit.outputs.length;
    const wordsPerRepetition = 3 * outputCount + 3 + 2 + 2 * wiresCount;
    const totalWords = (proof.length - 2) / 64;
    if (totalWords % wordsPerRepetition !== 0) return false;
    const repetitions = totalWords / wordsPerRepetition;
    const minRepetitions = options.minRepetitions ?? ZKBOO_MIN_REPETITIONS;
    if (repetitions < minRepetitions) return false;

    const circuitIdHash = proofLabelHash(circuit.id);
    const circuitVersionHash = proofLabelHash(circuit.version);
    const statementHash = proofStatementHash(publicInputs);

    let offset = 0;
    for (let repetition = 0; repetition < repetitions; repetition += 1) {
      const outputShares: bigint[] = [];
      for (let i = 0; i < 3 * outputCount; i += 1) outputShares.push(parseFieldWord(proof, offset + i));
      const commitments = [0, 1, 2].map((party) => parseBytes32Word(proof, offset + 3 * outputCount + party));
      const challenge = proofChallenge(circuitIdHash, circuitVersionHash, statementHash, repetition, outputShares, commitments);
      const challenge1 = (challenge + 1) % 3;
      const seedsWord = offset + 3 * outputCount + 3;
      const seedE = parseBytes32Word(proof, seedsWord);
      const seedE1 = parseBytes32Word(proof, seedsWord + 1);
      const viewOffset = seedsWord + 2;
      const viewE: bigint[] = [];
      const viewE1: bigint[] = [];
      for (let i = 0; i < wiresCount; i += 1) viewE.push(parseFieldWord(proof, viewOffset + i));
      for (let i = 0; i < wiresCount; i += 1) viewE1.push(parseFieldWord(proof, viewOffset + wiresCount + i));

      if (viewCommitment(challenge, seedE, viewE) !== commitments[challenge]) return false;
      if (viewCommitment(challenge1, seedE1, viewE1) !== commitments[challenge1]) return false;

      for (let outputIndex = 0; outputIndex < outputCount; outputIndex += 1) {
        const sum = addMod(
          addMod(outputShares[outputIndex], outputShares[outputCount + outputIndex]),
          outputShares[2 * outputCount + outputIndex],
        );
        if (sum !== publicValues[outputIndex]) return false;
        if (outputShares[challenge * outputCount + outputIndex] !== viewE[circuit.outputs[outputIndex]]) return false;
        if (outputShares[challenge1 * outputCount + outputIndex] !== viewE1[circuit.outputs[outputIndex]]) return false;
      }

      for (let g = 0; g < circuit.gates.length; g += 1) {
        const gate = circuit.gates[g];
        const out = circuit.inputCount + g;
        if (gate.op === 'add') {
          if (viewE[out] !== addMod(viewE[gate.a], viewE[gate.b])) return false;
        } else {
          const maskE = gateMask(seedE, g);
          const maskE1 = gateMask(seedE1, g);
          const term = addMod(
            addMod(
              mulMod(viewE[gate.a], viewE[gate.b]),
              mulMod(viewE1[gate.a], viewE[gate.b]),
            ),
            mulMod(viewE[gate.a], viewE1[gate.b]),
          );
          const expected = subMod(addMod(term, maskE), maskE1);
          if (viewE[out] !== expected) return false;
        }
      }
      offset += wordsPerRepetition;
    }
    return true;
  } catch {
    return false;
  }
}

/** Human-readable statement labels for the demo circuit (handy for docs/tests). */
export function zkbooDemoStatement(a: bigint, b: bigint): { publicInputs: Hex[]; witness: bigint[] } {
  const witness = [mod(a), mod(b)];
  const outputs = evaluateZkBooCircuit(ZKBOO_DEMO_CIRCUIT, witness);
  return { publicInputs: outputs.map(fieldWord), witness };
}
