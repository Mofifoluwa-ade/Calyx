import { hkdf } from '@noble/hashes/hkdf';
import { scryptAsync } from '@noble/hashes/scrypt';
import { chacha20poly1305 } from '@noble/ciphers/chacha';
import { sha256 } from '@noble/hashes/sha256';
import { secp256k1 } from '@noble/curves/secp256k1';
import { bytesToHex, encodeAbiParameters, hexToBytes, isAddress, keccak256, parseAbiParameters,
  stringToHex, toHex, verifyMessage, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { BN254_FIELD } from './keys.js';
import { sparkNote, sparkScope, type SparkPool, type SparkNote } from './sparkSpend.js';
import { encryptNote, tryDecryptNote } from './notes.js';
import { prepareSparkOutput, sparkRecipient } from './sparkWallet.js';
import { milestoneSession, milestoneSubmission } from './sparkWork.js';

// A separate random recovery secret per deployment. Never use a wallet
// signature, mnemonic, password or the v1 Shield session seed as this input.
export function newSparkSecret(): Hex {
  return bytesToHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
}

// Recovery version 1 fixes the KDF parameters; files cannot request extra work.
const recoveryFormat = 'CalyxShield/v4/recovery/1';
async function recoveryKey(password: string, salt: Hex) {
  const normalized = password.normalize('NFC');
  if ([...normalized.trim()].length < 12 || normalized.length > 1024) throw Error('Use a strong backup passphrase.');
  return scryptAsync(normalized, hexToBytes(salt), { N: 65536, r: 8, p: 1, dkLen: 32 });
}

export async function backupSparkSecret(config: SparkPool, secret: Hex, password: string) {
  const scope = sparkKeys(config, secret).scope.toString();
  const salt = newSparkSecret();
  const nonce = bytesToHex(globalThis.crypto.getRandomValues(new Uint8Array(12)));
  const key = await recoveryKey(password, salt);
  try {
    const cipher = chacha20poly1305(key, hexToBytes(nonce), new TextEncoder().encode(`${recoveryFormat}:${scope}`));
    return JSON.stringify({ format: recoveryFormat, scope, salt, nonce, ciphertext: bytesToHex(cipher.encrypt(hexToBytes(secret))) });
  } finally { key.fill(0); }
}

export async function restoreSparkSecret(config: SparkPool, text: string, password: string): Promise<Hex> {
  if (text.length > 2048) throw Error('Oversized recovery file.');
  const { format, scope, salt, nonce, ciphertext } = JSON.parse(text);
  if (format !== recoveryFormat || scope !== sparkScope(config).toString() ||
      typeof salt !== 'string' || !/^0x[a-f0-9]{64}$/.test(salt) ||
      typeof nonce !== 'string' || !/^0x[a-f0-9]{24}$/.test(nonce) ||
      typeof ciphertext !== 'string' || !/^0x[a-f0-9]{96}$/.test(ciphertext)) throw Error('Wrong deployment or recovery format.');
  const key = await recoveryKey(password, salt as Hex);
  try {
    const cipher = chacha20poly1305(key, hexToBytes(nonce as Hex), new TextEncoder().encode(`${recoveryFormat}:${scope}`));
    const plain = cipher.decrypt(hexToBytes(ciphertext as Hex));
    try { return bytesToHex(plain); } finally { plain.fill(0); }
  } finally { key.fill(0); }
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
    backup: (password: string) => backupSparkSecret(config, secret, password),
    async signSchedule(id: bigint, requester: Address, terms: Hex, schedule: readonly { index: bigint; delivery: Hex }[]) {
      return signer(id).signMessage({ message: { raw: milestoneSession(config, requester, terms, schedule) } });
    },
    async signSubmission(id: bigint, session: Hex, index: bigint, commitment: Hex) {
      return signer(id).signMessage({ message: { raw: milestoneSubmission(session, index, commitment) } });
    },
    async signArbitrator(id: bigint, session: Hex, index: bigint, judge: Address) {
      if (config.chainId !== 31337 || !BigInt(session) || !isAddress(judge) || !BigInt(judge)) throw Error('Invalid arbitrator.');
      const raw = keccak256(encodeAbiParameters(parseAbiParameters('bytes32,bytes32,uint256,address'),
        [keccak256(stringToHex('CalyxArbitrator@1')), session, index, judge]));
      return signer(id).signMessage({ message: { raw } });
    },
    async recipient(id: bigint) {
      const account = signer(id);
      const card = { ...sparkRecipient(config, keys), id, signer: account.address };
      const signature = await account.signMessage({ message: { raw: recipientDigest(card) } });
      return { ...card, signature };
    },
    async paymentRequest(id: bigint, amount: bigint) {
      const account = signer(id);
      const recipient = sparkRecipient(config, keys);
      const card = { ...recipient, id, signer: account.address };
      const output = prepareSparkOutput(config, recipient, amount);
      const { leaf, ciphertext } = output.delivery;
      const plain = tryDecryptNote(ciphertext, keys.noteViewingKey);
      if (!plain || plain.token !== BigInt(config.token) || sparkNote(scope, plain).leaf !== leaf) {
        throw Error('Unable to recover requested note.');
      }
      const signature = await account.signMessage({ message: { raw: recipientDigest(card) } });
      const authorization = await account.signMessage({ message: { raw: paymentDigest(card, leaf, ciphertext) } });
      return { ...card, signature, amount, blinding: output.note.blinding, ciphertext, authorization };
    },
    async acknowledge(lockId: bigint, delivery: Hex, context: Hex) {
      const account = signer(lockId >> 160n);
      if (BigInt.asUintN(160, lockId) !== BigInt(account.address)) throw Error('Wrong receipt signer.');
      const digest = keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,address,bytes32,bytes32'),
        [keccak256(stringToHex('CalyxWorkReceipt@1')), BigInt(config.chainId), config.pool, delivery, context]));
      return account.signMessage({ message: { raw: digest } });
    },
    async settlementReceipt(statement: SettlementStatement, challenge: ReceiptChallenge, now: bigint) {
      const account = signer(statement.lockId >> 160n);
      if (BigInt.asUintN(160, statement.lockId) !== BigInt(account.address)) throw Error('Wrong receipt signer.');
      const raw = settlementDigest(config, statement, challenge, now);
      return account.signMessage({ message: { raw } });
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
export type PaymentRequest = Awaited<ReturnType<SparkKeys['paymentRequest']>>;
function paymentDigest(card: Omit<SignedRecipient, 'signature'>, leaf: bigint, ciphertext: Hex) {
  return keccak256(encodeAbiParameters(parseAbiParameters('bytes32,bytes32,uint256,bytes32'),
    [keccak256(stringToHex('CalyxPaymentRequest@1')), recipientDigest(card), leaf, keccak256(ciphertext)]));
}

/** Exchange privately: the request contains the opening but no spending key. */
export async function paymentFromRequest(config: SparkPool, request: PaymentRequest,
  signer: Address, amount: bigint) {
  const card = { ...request };
  await verifySparkRecipient(config, card, signer);
  if (amount !== card.amount || !/^0x[0-9a-fA-F]{442}$/.test(card.ciphertext)) throw Error('Wrong payment terms.');
  const note = { ownerKey: card.ownerKey, amount, blinding: card.blinding, kind: 0n };
  const { commitment, leaf } = sparkNote(card.scope, note);
  const digest = paymentDigest(card, leaf, card.ciphertext);
  if (!await verifyMessage({ address: signer, message: { raw: digest }, signature: card.authorization })) {
    throw Error('Invalid payment authorization.');
  }
  return { note, commitment, delivery: { version: 4 as const, leaf, ciphertext: card.ciphertext } };
}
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

export interface SettlementStatement {
  index: bigint;
  lockId: bigint;
  delivery: Hex;
  nullifier: Hex;
}

export interface ReceiptChallenge {
  reader: Address;
  nonce: Hex;
  expiry: bigint;
}

function settlementCommitment(s: SettlementStatement) {
  return keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,bytes32'),
    [s.delivery, s.lockId, s.nullifier]));
}

function settlementDigest(config: SparkPool, s: SettlementStatement, c: ReceiptChallenge, now: bigint) {
  if (config.chainId !== 31337 || now < 0n || c.expiry <= now || c.expiry > now + 3600n ||
      !isAddress(c.reader) || !BigInt(c.reader) || !/^0x[0-9a-fA-F]{64}$/.test(c.nonce) || !BigInt(c.nonce) ||
      s.index < 0n || s.index >= 1n << 24n || s.lockId >> 160n === 0n || s.lockId >= 1n << 252n) {
    throw Error('Invalid settlement challenge.');
  }
  return keccak256(encodeAbiParameters(parseAbiParameters('bytes32,uint256,uint256,bytes32,address,bytes32,uint64'),
    [keccak256(stringToHex('CalyxSettledWork@1')), sparkScope(config), s.index, settlementCommitment(s),
      c.reader, c.nonce, c.expiry]));
}

/** Reader supplies a fresh challenge, its own clock and settledWork(index) from
 * a confirmed trusted pool. Consume the nonce once, after successful verification.
 * This signed receipt is transferable and identifies a public work position. */
export async function verifySettlementReceipt(config: SparkPool, statement: SettlementStatement, challenge: ReceiptChallenge,
  now: bigint, confirmedCommitment: Hex, signature: Hex) {
  if (confirmedCommitment !== settlementCommitment(statement)) throw Error('Unconfirmed settlement.');
  const address = toHex(BigInt.asUintN(160, statement.lockId), { size: 20 });
  const raw = settlementDigest(config, statement, challenge, now);
  if (!await verifyMessage({ address, message: { raw }, signature })) throw Error('Wrong settlement receipt.');
  return address;
}
