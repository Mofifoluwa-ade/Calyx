import { getAddress, isAddress, isHex, keccak256, stringToHex, toHex, encodeAbiParameters, type Address, type Hex } from 'viem';

/**
 * Versioned proof envelopes (Phase 2 groundwork).
 *
 * Every proof — dev Groth16 today, transparent hash-based later — travels in
 * this wrapper so a verifier upgrade can be staged without abandoning notes:
 *
 *   contextHash = keccak256(abi.encode(
 *     keccak256("CalyxProofContext@1"),
 *     reader, expiry, chainId, pool, keccak256(purpose),
 *     keccak256(circuit.id), keccak256(circuit.version),
 *     keccak256(abi.encode(publicInputs))
 *   ))
 *
 * The same formula is implemented in contracts/src/privacy/ProofEnvelopeLib.sol.
 * Keep the two in sync; both test suites share a fixed vector.
 */
export const PROOF_ENVELOPE_VERSION = 1 as const;
export const PROOF_CONTEXT_DOMAIN = 'CalyxProofContext@1';
export const PROOF_CONTEXT_DOMAIN_HASH = keccak256(stringToHex(PROOF_CONTEXT_DOMAIN)) as Hex;
/** SDK-created envelopes may not outlive this short disclosure window. */
export const MAX_PROOF_EXPIRY_SECONDS = 3600;

export interface ProofSystemDescriptor {
  /** e.g. "groth16-dev" or "transparent-hash" */
  id: string;
  /** e.g. "1" or "2026-12" */
  version: string;
}

export interface CircuitDescriptor {
  /** e.g. "spend" or "transfer" */
  id: string;
  /** e.g. "1" */
  version: string;
}

export interface ProofContextInput {
  /** Who this proof is addressed to. The user chooses to disclose to this reader. */
  reader: Address;
  /** Unix seconds after which the disclosure is no longer valid. */
  expiry: number;
  /** Human/machine purpose, e.g. "audit:settled-work" or "payment-receipt". */
  purpose: string;
}

export interface ProofEnvelopeInput {
  proofSystem: ProofSystemDescriptor;
  circuit: CircuitDescriptor;
  chainId: number;
  pool: Address;
  context: ProofContextInput;
  noteVersion: number;
  publicInputs: Hex[];
  proof: Hex;
}

export interface ProofEnvelope extends ProofEnvelopeInput {
  envelopeVersion: typeof PROOF_ENVELOPE_VERSION;
  contextHash: Hex;
}

function labelHash(label: string): Hex {
  if (!label || label.length > 256) throw new Error('Proof labels must be non-empty and at most 256 characters.');
  return keccak256(stringToHex(label)) as Hex;
}

function requireBytes32(value: Hex, name: string): Hex {
  if (!isHex(value) || value.length !== 66) throw new Error(`${name} must be a 32-byte hex string.`);
  return value;
}

function requireHex(value: Hex, name: string): Hex {
  if (!isHex(value) || value.length <= 2 || value.length % 2 !== 0) throw new Error(`${name} must be non-empty even-length hex.`);
  return value;
}

export function proofStatementHash(publicInputs: Hex[]): Hex {
  if (!Array.isArray(publicInputs) || publicInputs.length === 0) throw new Error('publicInputs must be a non-empty array.');
  const normalized = publicInputs.map((value, index) => requireBytes32(value, `publicInputs[${index}]`));
  return keccak256(encodeAbiParameters([{ type: 'bytes32[]' }], [normalized])) as Hex;
}

export function proofContextHash(input: {
  reader: Address;
  expiry: number;
  chainId: number;
  pool: Address;
  purpose: string;
  circuit: CircuitDescriptor;
  publicInputs: Hex[];
}): Hex {
  if (!isAddress(input.reader) || !isAddress(input.pool)) throw new Error('reader and pool must be addresses.');
  if (!Number.isSafeInteger(input.chainId) || input.chainId <= 0) throw new Error('chainId must be a positive integer.');
  if (!Number.isSafeInteger(input.expiry) || input.expiry <= 0) throw new Error('expiry must be a positive unix timestamp.');
  return keccak256(
    encodeAbiParameters(
      [
        { type: 'bytes32' },
        { type: 'address' },
        { type: 'uint64' },
        { type: 'uint256' },
        { type: 'address' },
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'bytes32' },
      ],
      [
        PROOF_CONTEXT_DOMAIN_HASH,
        getAddress(input.reader),
        BigInt(input.expiry),
        BigInt(input.chainId),
        getAddress(input.pool),
        labelHash(input.purpose),
        labelHash(input.circuit.id),
        labelHash(input.circuit.version),
        proofStatementHash(input.publicInputs),
      ],
    ),
  ) as Hex;
}

export function createProofEnvelope(input: ProofEnvelopeInput): ProofEnvelope {
  if (input.context.expiry > Math.floor(Date.now() / 1000) + MAX_PROOF_EXPIRY_SECONDS) {
    throw new Error(`Proof envelope expiry may be at most ${MAX_PROOF_EXPIRY_SECONDS} seconds from now.`);
  }
  return normalizeEnvelope(input);
}

function normalizeEnvelope(input: ProofEnvelopeInput): ProofEnvelope {
  if (!Number.isSafeInteger(input.noteVersion) || input.noteVersion < 1) throw new Error('noteVersion must be a positive integer.');
  if (!input.proofSystem?.id || !input.proofSystem?.version) throw new Error('proofSystem id and version are required.');
  if (!input.circuit?.id || !input.circuit?.version) throw new Error('circuit id and version are required.');
  if (!isAddress(input.pool)) throw new Error('pool must be an address.');
  if (!Array.isArray(input.publicInputs) || input.publicInputs.length === 0) throw new Error('publicInputs must be a non-empty array.');
  const normalizedInputs = input.publicInputs.map((value, index) => requireBytes32(value, `publicInputs[${index}]`));
  const proof = requireHex(input.proof, 'proof');
  const contextHash = proofContextHash({
    reader: input.context.reader,
    expiry: input.context.expiry,
    chainId: input.chainId,
    pool: input.pool,
    purpose: input.context.purpose,
    circuit: input.circuit,
    publicInputs: normalizedInputs,
  });
  return {
    envelopeVersion: PROOF_ENVELOPE_VERSION,
    proofSystem: { id: input.proofSystem.id, version: input.proofSystem.version },
    circuit: { id: input.circuit.id, version: input.circuit.version },
    chainId: input.chainId,
    pool: getAddress(input.pool),
    context: {
      reader: getAddress(input.context.reader),
      expiry: input.context.expiry,
      purpose: input.context.purpose,
    },
    contextHash,
    noteVersion: input.noteVersion,
    publicInputs: normalizedInputs,
    proof,
  };
}

export function serializeProofEnvelope(envelope: ProofEnvelope): string {
  // Stable field order keeps hashes and signatures off-chain reproducible.
  return JSON.stringify({
    envelopeVersion: envelope.envelopeVersion,
    proofSystem: envelope.proofSystem,
    circuit: envelope.circuit,
    chainId: envelope.chainId,
    pool: envelope.pool,
    context: envelope.context,
    contextHash: envelope.contextHash,
    noteVersion: envelope.noteVersion,
    publicInputs: envelope.publicInputs,
    proof: envelope.proof,
  });
}

export function parseProofEnvelope(serialized: string | unknown): ProofEnvelope {
  let raw: unknown = serialized;
  if (typeof serialized === 'string') {
    try {
      raw = JSON.parse(serialized);
    } catch {
      throw new Error('Proof envelope is not valid JSON.');
    }
  }
  if (!raw || typeof raw !== 'object') throw new Error('Proof envelope must be an object.');
  const value = raw as Record<string, any>;
  if (value.envelopeVersion !== PROOF_ENVELOPE_VERSION) {
    throw new Error(`Unsupported proof envelope version: ${String(value.envelopeVersion)}.`);
  }
  if (!value.context || typeof value.context !== 'object') throw new Error('Proof envelope context is missing.');
  if (!value.proofSystem || !value.circuit) throw new Error('Proof envelope is missing proof system or circuit metadata.');
  const envelope = normalizeEnvelope({
    proofSystem: { id: String(value.proofSystem.id ?? ''), version: String(value.proofSystem.version ?? '') },
    circuit: { id: String(value.circuit.id ?? ''), version: String(value.circuit.version ?? '') },
    chainId: Number(value.chainId),
    pool: String(value.pool) as Address,
    context: {
      reader: String(value.context.reader) as Address,
      expiry: Number(value.context.expiry),
      purpose: String(value.context.purpose ?? ''),
    },
    noteVersion: Number(value.noteVersion),
    publicInputs: Array.isArray(value.publicInputs) ? (value.publicInputs as Hex[]) : [],
    proof: String(value.proof ?? '') as Hex,
  });
  if (value.contextHash !== envelope.contextHash) throw new Error('Proof envelope context hash does not match its contents.');
  return envelope;
}

export interface ExpectedProofBinding {
  chainId: number;
  pool: Address;
  circuit: CircuitDescriptor;
  reader: Address;
  purpose: string;
}

/**
 * Validates that an envelope is intact, unexpired and bound to the expected
 * chain, pool, circuit and reader. `now` is injectable for tests.
 */
export function assertProofEnvelopeBinding(envelope: ProofEnvelope, expected: ExpectedProofBinding, now = Math.floor(Date.now() / 1000)): void {
  const recomputed = normalizeEnvelope({
    proofSystem: envelope.proofSystem,
    circuit: envelope.circuit,
    chainId: envelope.chainId,
    pool: envelope.pool,
    context: envelope.context,
    noteVersion: envelope.noteVersion,
    publicInputs: envelope.publicInputs,
    proof: envelope.proof,
  });
  if (recomputed.contextHash !== envelope.contextHash) throw new Error('Proof envelope context hash was tampered with.');
  if (envelope.chainId !== expected.chainId) throw new Error('Proof envelope is bound to a different chain.');
  if (getAddress(envelope.pool) !== getAddress(expected.pool)) throw new Error('Proof envelope is bound to a different pool.');
  if (envelope.circuit.id !== expected.circuit.id || envelope.circuit.version !== expected.circuit.version) {
    throw new Error('Proof envelope uses a different circuit version.');
  }
  if (getAddress(envelope.context.reader) !== getAddress(expected.reader)) throw new Error('Proof envelope is addressed to a different reader.');
  if (envelope.context.purpose !== expected.purpose) throw new Error('Proof envelope has a different purpose.');
  if (envelope.context.expiry < now) throw new Error('Proof envelope has expired.');
}

/** Non-cryptographic helper for showing a deterministic hex id to users/tests. */
export function proofLabelHash(label: string): Hex {
  return labelHash(label);
}

/** Deterministic 32-byte label helper for tests and fixtures. */
export function labelToBytes32(label: string): Hex {
  return labelHash(label);
}

export function bytes32ToLabelHash(value: string): Hex {
  return requireBytes32(value as Hex, 'label');
}

export function encodeProofBytes(value: Hex | Uint8Array): Hex {
  return typeof value === 'string' ? value : (toHex(value) as Hex);
}
