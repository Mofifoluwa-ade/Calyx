import { isAddress, type Address, type Hex } from 'viem';
import { proofLabelHash } from './proofEnvelope.js';
import { SparkTranscript, hexToField } from './sparkField.js';

export const SPARK_SYSTEM = { id: 'calyx-spark', version: '1' } as const;
export const SPARK_CIRCUIT = { id: 'spend', version: '4' } as const;
export const SPARK_NOTE_VERSION = 4;

// root, nullifier, ASP root, outputs, withdrawal, recipient, fee, relayer, lock, ID, index.
const INPUT_BITS = [254, 254, 254, 254, 254, 128, 160, 128, 160, 160, 254, 24];

/** Wire bounds only. Pool policy and the Spend relation require separate checks. */
export function decodeSparkInputs(words: readonly Hex[]): bigint[] {
  if (words.length !== INPUT_BITS.length) throw new Error('Expected 12 Spark public inputs.');
  return INPUT_BITS.map((bits, i) => {
    const value = hexToField(words[i]);
    if (value >= 1n << BigInt(bits)) throw new Error(`Spark input ${i} exceeds uint${bits}.`);
    return value;
  });
}

/** Start from the configured pool token and the validated envelope context.
 * The prover must still absorb the proof parameters and commitments. */
export function sparkSpendTranscript(token: Address, contextHash: Hex, publicInputs: readonly Hex[]): SparkTranscript {
  if (!isAddress(token) || BigInt(token) === 0n) throw new Error('Expected a nonzero pool token.');
  const inputs = decodeSparkInputs(publicInputs);
  const transcript = new SparkTranscript();
  for (const label of [SPARK_SYSTEM.id, SPARK_SYSTEM.version, SPARK_CIRCUIT.id, SPARK_CIRCUIT.version]) {
    transcript.absorbHex(proofLabelHash(label));
  }
  transcript.absorbUint(SPARK_NOTE_VERSION);
  transcript.absorbUint(BigInt(token));
  transcript.absorbHex(contextHash);
  for (const value of inputs) transcript.absorbField(value);
  return transcript;
}
