// Test-only Forge FFI. Pass hashes instead of multi-kilobyte command-line
// arguments. Only local synthetic PUBLIC data enters this directory.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeAbiParameters, keccak256, parseAbiParameters, stringToHex } from 'viem';
import { verifyProofBytes } from './proof.mjs';

const hash = label => keccak256(stringToHex(label));
const types = parseAbiParameters(
  '(uint32,bytes32,bytes32,bytes32,bytes32,uint256,address,address,uint64,string,bytes32,uint32,bytes32[],bytes),bytes[],(address,uint256,uint128,uint256,uint64,address)',
);

export function poolArguments(e, announcements, terms) {
  const zero = '0x' + '00'.repeat(20);
  const funding = terms
    ? [terms.lock, terms.lockId, terms.amount, terms.kind, BigInt(terms.deadline), `0x${terms.refund.toString(16).padStart(40, '0')}`]
    : [zero, 0n, 0n, 0n, 0n, zero];
  return [[
    e.envelopeVersion, hash(e.proofSystem.id), hash(e.proofSystem.version), hash(e.circuit.id), hash(e.circuit.version),
    BigInt(e.chainId), e.pool, e.context.reader, BigInt(e.context.expiry), e.context.purpose, e.contextHash,
    e.noteVersion, e.publicInputs, e.proof,
  ], announcements.map(a => a.ciphertext), funding];
}

export function saveStep(dir, step, e, announcements, terms) {
  const encoded = encodeAbiParameters(types, poolArguments(e, announcements, terms));
  writeFileSync(join(dir, `step-${step}`), encoded);
  writeFileSync(join(dir, keccak256(e.proof)), e.proof);
}

export function bridge(command, key) {
  const dir = process.env.CALYX_WHIR_TEST_DIR;
  if (!dir) throw new Error('Use the v4 test runner.');
  if (command === 'load' && /^(deposit|[0-7])$/.test(key)) {
    return readFileSync(join(dir, `step-${key}`), 'utf8');
  }
  if (command !== 'verify' || !/^0x[0-9a-f]{64}$/.test(key)) throw new Error('Invalid request.');
  const bytes = readFileSync(join(dir, key), 'utf8');
  if (key !== keccak256(bytes)) throw new Error('Wrong proof file.');
  return encodeAbiParameters([{ type: 'uint256[20]' }], [verifyProofBytes(dir, bytes)]);
}
