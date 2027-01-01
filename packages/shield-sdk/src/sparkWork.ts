import { chacha20poly1305 } from '@noble/ciphers/chacha';
import { bytesToHex, encodeAbiParameters, hexToBytes, isAddress, keccak256, parseAbiParameters,
  stringToHex, type Address, type Hex } from 'viem';
import { sparkScope, sparkNullifier, type SparkPool } from './sparkSpend.js';
import { sparkTree } from './sparkWallet.js';
import { poseidon8 } from './sparkPoseidon.js';
import type { ReceiptChallenge, SparkKeys } from './sparkKeys.js';

export interface WorkSnapshot {
  hash: Hex;
  settlements: readonly { index: number; leaf: bigint; amount: bigint; nullifier: bigint }[];
}

function localScope(config: SparkPool) {
  if (config.chainId !== 31337) throw Error('Development only.');
  return sparkScope(config);
}

/** Both parties independently replay the confirmed pool history at the
 * agreed block. Never use a root or a policy supplied by the prover. */
function workTree(config: SparkPool, snapshot: WorkSnapshot, minimum: bigint,
  challenge: ReceiptChallenge, now: bigint, pair: boolean) {
  const scope = localScope(config);
  const { expiry, nonce, reader } = challenge;
  if (minimum < 1n || minimum >= 1n << (pair ? 129n : 128n) || !isAddress(reader) || !BigInt(reader) ||
      !/^0x[0-9a-fA-F]{64}$/.test(nonce) || !BigInt(nonce) || now < 0n || expiry <= now || expiry > now + 3600n) {
    throw Error('Invalid Work Proof request.');
  }
  const tree = sparkTree(snapshot.settlements.map(s => poseidon8(
    [410n, scope, BigInt(s.index), s.leaf, s.nullifier, s.amount])));
  const digest = BigInt(keccak256(encodeAbiParameters(
    parseAbiParameters('bytes32,bytes32,address,bytes32,uint64'),
    [keccak256(stringToHex(pair ? 'CalyxPrivateWorkPair@1' : 'CalyxPrivateSettledWork@1')), snapshot.hash, reader, nonce, expiry])));
  const fields = { root: tree.root, scope, minimum, challengeHi: digest >> 128n, challengeLo: BigInt.asUintN(128, digest) };
  return { fields, tree, scope };
}

export function workStatement(config: SparkPool, snapshot: WorkSnapshot, minimum: bigint,
  challenge: ReceiptChallenge, now: bigint) {
  const { fields, tree, scope } = workTree(config, snapshot, minimum, challenge, now, false);
  return { fields, candidates: snapshot.settlements.filter(s => s.amount >= minimum).length,
    witness(keys: SparkKeys, position: number) {
      const s = snapshot.settlements[position];
      if (!s || keys.scope !== scope || s.amount < minimum ||
          sparkNullifier(scope, s.leaf, s.index, keys.spendingKey) !== s.nullifier) throw Error('Ineligible work position.');
      return { ...fields, spendingKey: keys.spendingKey, amount: s.amount, index: s.index,
        leaf: s.leaf, position, siblings: tree.path(position) };
    } };
}

export function pairStatement(config: SparkPool, snapshot: WorkSnapshot, minimum: bigint,
  challenge: ReceiptChallenge, now: bigint) {
  const { fields, tree, scope } = workTree(config, snapshot, minimum, challenge, now, true);
  const rows = snapshot.settlements;
  if (new Set(rows.map(s => s.index)).size !== rows.length) throw Error('Duplicate work index.');
  // Count qualifying unordered pairs in O(n log n), without enumerating them.
  const values = rows.map(s => s.amount).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  let candidates = 0;
  for (let i = 0, j = values.length - 1; i < j;) {
    if (values[i] + values[j] < minimum) i++;
    else { candidates += j - i; j--; }
  }
  return { fields, candidates, witness(keys: SparkKeys, positions: readonly number[]) {
    const position = [...positions].sort((a, b) => a - b);
    const pair = position.map(i => rows[i]);
    if (position.length !== 2 || position[0] === position[1] || keys.scope !== scope ||
        pair.some(s => !s || sparkNullifier(scope, s.leaf, s.index, keys.spendingKey) !== s.nullifier) ||
        pair[0].amount + pair[1].amount < minimum) throw Error('Ineligible work pair.');
    return { ...fields, spendingKey: keys.spendingKey, amount: pair.map(s => s.amount),
      index: pair.map(s => s.index), leaf: pair.map(s => s.leaf), position, siblings: position.map(i => tree.path(i)) };
  } };
}

export function milestoneSession(config: SparkPool, requester: Address, terms: Hex,
  schedule: readonly { index: bigint; delivery: Hex }[]) {
  localScope(config);
  if (!BigInt(terms) || !schedule.length || schedule.length > 32 ||
      new Set(schedule.map(m => m.index)).size !== schedule.length) throw Error('Invalid schedule.');
  return keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,address,address,bytes32,uint256[],bytes32[]'),
    [keccak256(stringToHex('CalyxMilestones@1')), BigInt(config.chainId), config.pool, requester, terms,
      schedule.map(m => m.index), schedule.map(m => m.delivery)]));
}

export function milestoneSubmission(session: Hex, index: bigint, commitment: Hex) {
  return keccak256(encodeAbiParameters(parseAbiParameters('bytes32,bytes32,uint256,bytes32'),
    [keccak256(stringToHex('CalyxSubmission@1')), session, index, commitment]));
}

// Deliver the fresh file key to the counterparty over an authenticated
// private channel. Only the randomized ciphertext hash goes on-chain.
export function sealWorkFile(config: SparkPool, plaintext: Uint8Array) {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(`CalyxWorkFile@1:${localScope(config)}`);
  const sealed = chacha20poly1305(key, nonce, aad).encrypt(plaintext);
  const file = new Uint8Array(12 + sealed.length);
  file.set(nonce);
  file.set(sealed, 12);
  return { key: bytesToHex(key), file, commitment: keccak256(file) };
}

export function openWorkFile(config: SparkPool, file: Uint8Array, key: Hex, expected: Hex) {
  if (keccak256(file) !== expected) throw Error('Work file commitment mismatch.');
  const aad = new TextEncoder().encode(`CalyxWorkFile@1:${localScope(config)}`);
  return chacha20poly1305(hexToBytes(key), file.slice(0, 12), aad).decrypt(file.slice(12));
}
