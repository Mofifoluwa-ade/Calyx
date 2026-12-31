import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, encodeAbiParameters, hexToBytes, isAddress, keccak256, parseAbiParameters,
  stringToHex, toHex, verifyMessage, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { BN254_FIELD } from './keys.js';
import { sparkNote, sparkScope, type SparkPool, type SparkNote } from './sparkSpend.js';
import { encryptNote, tryDecryptNote } from './notes.js';
import { sparkRecipient } from './sparkWallet.js';

// A separate random recovery secret per deployment. Never use a wallet
// signature, mnemonic, password or the v1 Shield session seed as this input.
export function newSparkSecret(): Hex {
  return bytesToHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
}

export function sparkKeys(config: SparkPool, secret: Hex) {
  if (!/^0x[0-9a-fA-F]{64}$/.test(secret) || !BigInt(secret)) throw Error('Invalid v4 recovery secret.');
  const scope = sparkScope(config);
  const salt = hexToBytes(toHex(scope, { size: 32 }));
  function scalar(role: string, modulus: bigint) {
    const material = hkdf(sha256, hexToBytes(secret), salt, new TextEncoder().encode(`CalyxShield/v4/keys/1/${role}`), 48);
    try { return BigInt(bytesToHex(material)) % (modulus - 1n) + 1n; }
    finally { material.fill(0); }
  }
  const keys = {
    spendingKey: scalar('spend', BN254_FIELD),
    noteViewingKey: toHex(scalar('view', secp256k1.CURVE.n), { size: 32 }),
  };
  function signer(id: bigint) {
    if (id <= 0n || id >= 1n << 92n) throw Error('Invalid recipient ID.');
    const { ownerKey, viewingKey } = sparkRecipient(config, keys);
    return privateKeyToAccount(toHex(scalar(`receipt/${id}/${ownerKey}/${viewingKey}`, secp256k1.CURVE.n), { size: 32 }));
  }
  return {
    ...keys, scope,
    async recipient(id: bigint) {
      const account = signer(id);
      const card = { ...sparkRecipient(config, keys), id, signer: account.address };
      const signature = await account.signMessage({ message: { raw: recipientDigest(card) } });
      return { ...card, signature };
    },
    async acknowledge(lockId: bigint, delivery: Hex, context: Hex) {
      const account = signer(lockId >> 160n);
      if (BigInt.asUintN(160, lockId) !== BigInt(account.address)) throw Error('Wrong receipt signer.');
      const digest = keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,address,bytes32,bytes32'),
        [keccak256(stringToHex('CalyxWorkReceipt@1')), BigInt(config.chainId), config.pool, delivery, context]));
      return account.signMessage({ message: { raw: digest } });
    },
  };
}

export type SparkKeys = ReturnType<typeof sparkKeys>;

// Encrypt only one opening to a reviewer's fresh public key. The reviewer
// checks against a confirmed leaf and public lock terms obtained separately.
export function discloseSparkNote(config: SparkPool, note: SparkNote, reviewerPublicKey: Hex) {
  const { leaf } = sparkNote(sparkScope(config), note);
  return { version: 1 as const, leaf, ciphertext: encryptNote({ ...note, token: BigInt(config.token) }, reviewerPublicKey) };
}

export function readSparkDisclosure(config: SparkPool, record: ReturnType<typeof discloseSparkNote>,
  reviewerKey: Hex, expectedLeaf: bigint, terms?: Required<Pick<SparkNote, 'lock' | 'lockId'>>) {
  const plain = tryDecryptNote(record.ciphertext, reviewerKey);
  const note = plain && { ...plain, lock: terms?.lock, lockId: terms?.lockId };
  if (record.version !== 1 || !note || note.token !== BigInt(config.token) || record.leaf !== expectedLeaf ||
      sparkNote(sparkScope(config), note).leaf !== expectedLeaf) throw Error('Invalid note disclosure.');
  return note;
}
export type SignedRecipient = Awaited<ReturnType<SparkKeys['recipient']>>;
function recipientDigest(card: Omit<SignedRecipient, 'signature'>) {
  return keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,uint256,uint256,bytes,address'),
    [keccak256(stringToHex('CalyxRecipient@1')), card.scope, card.id, card.ownerKey, card.viewingKey, card.signer]));
}

/** Obtain expectedSigner separately from the recipient, never from an untrusted card. */
export async function verifySparkRecipient(config: SparkPool, card: SignedRecipient, expectedSigner: Address) {
  if (!isAddress(expectedSigner) || card.signer.toLowerCase() !== expectedSigner.toLowerCase() ||
      card.id <= 0n || card.id >= 1n << 92n || card.scope !== sparkScope(config) ||
      card.ownerKey <= 0n || card.ownerKey >= BN254_FIELD || !/^0x0[23][0-9a-fA-F]{64}$/.test(card.viewingKey) ||
      !await verifyMessage({ address: expectedSigner, message: { raw: recipientDigest(card) }, signature: card.signature })) {
    throw Error('Invalid signed recipient.');
  }
  return (card.id << 160n) | BigInt(expectedSigner);
}

export function workDelivery(index: bigint, leaf: bigint, ciphertext: Hex, lockId: bigint,
  amount: bigint, kind: bigint, deadline: bigint, requester: Address) {
  return keccak256(encodeAbiParameters(parseAbiParameters('uint256,uint256,bytes32,uint256,uint128,uint256,uint64,address'),
    [index, leaf, keccak256(ciphertext), lockId, amount, kind, deadline, requester]));
}
