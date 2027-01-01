import assert from 'node:assert/strict';
import test from 'node:test';
import { scryptAsync } from '@noble/hashes/scrypt';
import { chacha20poly1305 } from '@noble/ciphers/chacha';
import { bytesToHex, hexToBytes } from 'viem';
import {
  DEFAULT_NOTE_VAULT_SCRYPT_PARAMS,
  NOTE_VAULT_FORMAT,
  NOTE_VAULT_VERSION,
  decryptNoteVault,
  encryptNoteVault,
} from '../dist/index.js';

const FAST_SCRYPT = { N: 16384, r: 8, p: 1 };
const ZERO32 = `0x${'00'.repeat(32)}`;
const NOTES = [
  {
    noteVersion: 3,
    chainId: 91342,
    token: '0x0000000000000000000000000000000000000001',
    amount: '25000000',
    ownerKey: `0x${'11'.repeat(32)}`,
    blinding: `0x${'22'.repeat(32)}`,
    kind: `0x${'00'.repeat(32)}`,
    label: `0x${'33'.repeat(32)}`,
    commitment: `0x${'44'.repeat(32)}`,
    leafIndex: 0,
    metadata: { passId: '0', note: 'gift' },
  },
  {
    noteVersion: 3,
    chainId: 46630,
    token: '0x0000000000000000000000000000000000000002',
    amount: '1',
    ownerKey: `0x${'55'.repeat(32)}`,
    blinding: `0x${'66'.repeat(32)}`,
    kind: `0x${'77'.repeat(32)}`,
    lock: '0x00000000000000000000000000000000000000AA',
    lockId: `0x${'01'.padStart(64, '0')}`,
    commitment: `0x${'88'.repeat(32)}`,
    leafIndex: 7,
  },
];

test('encrypted note vault round-trips versioned notes and randomises output', async () => {
  const passphrase = 'correct horse battery staple';
  const first = await encryptNoteVault({ passphrase, notes: NOTES, scrypt: FAST_SCRYPT });
  const parsed = JSON.parse(first);
  assert.equal(parsed.format, NOTE_VAULT_FORMAT);
  assert.equal(parsed.version, NOTE_VAULT_VERSION);
  assert.equal(parsed.kdf.algorithm, 'scrypt');
  assert.equal(parsed.kdf.N, FAST_SCRYPT.N);
  assert.equal(parsed.kdf.r, FAST_SCRYPT.r);
  assert.equal(parsed.kdf.p, FAST_SCRYPT.p);
  assert.equal(parsed.kdf.dkLen, 32);
  assert.equal(parsed.kdf.salt.length, 34);
  assert.equal(parsed.cipher.algorithm, 'chacha20poly1305');
  assert.equal(parsed.cipher.nonce.length, 26);
  assert.ok(parsed.ciphertext.startsWith('0x'));
  assert.ok(!first.includes(NOTES[0].ownerKey));

  const decrypted = await decryptNoteVault(first, passphrase);
  assert.equal(decrypted.version, NOTE_VAULT_VERSION);
  assert.deepEqual(decrypted.notes, NOTES);

  const second = await encryptNoteVault({ passphrase, notes: NOTES, scrypt: FAST_SCRYPT });
  assert.notEqual(second, first);
  const secondParsed = JSON.parse(second);
  assert.notEqual(secondParsed.kdf.salt, parsed.kdf.salt);
  assert.notEqual(secondParsed.cipher.nonce, parsed.cipher.nonce);
  assert.deepEqual((await decryptNoteVault(second, passphrase)).notes, NOTES);
});

test('vault default KDF parameters are valid and usable', async () => {
  assert.equal(DEFAULT_NOTE_VAULT_SCRYPT_PARAMS.N, 65536);
  assert.equal(DEFAULT_NOTE_VAULT_SCRYPT_PARAMS.r, 8);
  assert.equal(DEFAULT_NOTE_VAULT_SCRYPT_PARAMS.p, 1);
  assert.equal(DEFAULT_NOTE_VAULT_SCRYPT_PARAMS.dkLen, 32);
  const encrypted = await encryptNoteVault({
    passphrase: 'default-params-passphrase',
    notes: [NOTES[0]],
  });
  assert.deepEqual((await decryptNoteVault(encrypted, 'default-params-passphrase')).notes, [NOTES[0]]);
});

test('vault rejects wrong passphrase, tampering and unsupported versions', async () => {
  const passphrase = 'correct horse battery staple';
  const encrypted = await encryptNoteVault({ passphrase, notes: NOTES, scrypt: FAST_SCRYPT });
  await assert.rejects(() => decryptNoteVault(encrypted, 'wrong passphrase'), /wrong passphrase|corrupted/);

  const ciphertextTampered = JSON.parse(encrypted);
  const last = ciphertextTampered.ciphertext.endsWith('00') ? '01' : '00';
  ciphertextTampered.ciphertext = `${ciphertextTampered.ciphertext.slice(0, -2)}${last}`;
  await assert.rejects(() => decryptNoteVault(JSON.stringify(ciphertextTampered), passphrase), /wrong passphrase|corrupted/);

  const nonceTampered = JSON.parse(encrypted);
  const nonceLast = nonceTampered.cipher.nonce.endsWith('00') ? '01' : '00';
  nonceTampered.cipher.nonce = `${nonceTampered.cipher.nonce.slice(0, -2)}${nonceLast}`;
  await assert.rejects(() => decryptNoteVault(JSON.stringify(nonceTampered), passphrase), /wrong passphrase|corrupted/);

  const versionTampered = JSON.parse(encrypted);
  versionTampered.version = 2;
  await assert.rejects(() => decryptNoteVault(JSON.stringify(versionTampered), passphrase), /Unsupported note vault version/);

  const formatTampered = JSON.parse(encrypted);
  formatTampered.format = 'other-vault';
  await assert.rejects(() => decryptNoteVault(JSON.stringify(formatTampered), passphrase), /Unsupported note vault format/);

  const kdfTampered = JSON.parse(encrypted);
  kdfTampered.kdf.N = 2048;
  await assert.rejects(() => decryptNoteVault(JSON.stringify(kdfTampered), passphrase), /corrupted/);

  await assert.rejects(() => decryptNoteVault('not json', passphrase), /valid JSON/);
  await assert.rejects(() => decryptNoteVault('{}', passphrase), /Unsupported note vault format/);
});

test('vault validates passphrase, KDF parameters and note records', async () => {
  const passphrase = 'correct horse battery staple';
  await assert.rejects(() => encryptNoteVault({ passphrase: '', notes: NOTES }), /passphrase/);
  await assert.rejects(() => encryptNoteVault({ passphrase: 'short', notes: NOTES }), /at least 8/);
  await assert.rejects(() => encryptNoteVault({ passphrase: '        ', notes: NOTES }), /blank/);
  await assert.rejects(() => encryptNoteVault({ passphrase, notes: [], scrypt: { N: 2048 } }), /between 2\^14/);
  await assert.rejects(() => encryptNoteVault({ passphrase, notes: [], scrypt: { N: 1000 } }), /power of two/);
  await assert.rejects(() => encryptNoteVault({ passphrase, notes: [], scrypt: { r: 0 } }), /scrypt r/);
  await assert.rejects(() => encryptNoteVault({ passphrase, notes: [], scrypt: { p: 99 } }), /scrypt p/);

  const base = NOTES[0];
  await assert.rejects(
    () => encryptNoteVault({ passphrase, notes: [{ ...base, amount: '0' }], scrypt: FAST_SCRYPT }),
    /amount/,
  );
  await assert.rejects(
    () => encryptNoteVault({ passphrase, notes: [{ ...base, amount: '1.5' }], scrypt: FAST_SCRYPT }),
    /decimal integer/,
  );
  await assert.rejects(
    () => encryptNoteVault({ passphrase, notes: [{ ...base, noteVersion: 0 }], scrypt: FAST_SCRYPT }),
    /noteVersion/,
  );
  await assert.rejects(
    () => encryptNoteVault({ passphrase, notes: [{ ...base, ownerKey: '0x1234' }], scrypt: FAST_SCRYPT }),
    /ownerKey/,
  );
  await assert.rejects(
    () =>
      encryptNoteVault({
        passphrase,
        notes: [{ ...base, lock: '0x0000000000000000000000000000000000000000', lockId: `0x${'01'.padStart(64, '0')}` }],
        scrypt: FAST_SCRYPT,
      }),
    /lockId must be zero/,
  );
  await assert.rejects(
    () =>
      encryptNoteVault({
        passphrase,
        notes: [{ ...base, lockId: `0x${'01'.padStart(64, '0')}` }],
        scrypt: FAST_SCRYPT,
      }),
    /requires a lock address/,
  );
  await assert.rejects(
    () => encryptNoteVault({ passphrase, notes: [{ ...base, leafIndex: -1 }], scrypt: FAST_SCRYPT }),
    /leafIndex/,
  );
  await assert.rejects(
    () => encryptNoteVault({ passphrase, notes: [{ ...base, metadata: [] }], scrypt: FAST_SCRYPT }),
    /metadata/,
  );
  await assert.rejects(
    () => encryptNoteVault({ passphrase, notes: [{ ...base, token: 'not-an-address' }], scrypt: FAST_SCRYPT }),
    /token address/,
  );
  // A note with a zero lock id is accepted and preserved.
  const zeroLock = { ...base, lock: '0x0000000000000000000000000000000000000000', lockId: ZERO32 };
  const vault = await encryptNoteVault({ passphrase, notes: [zeroLock], scrypt: FAST_SCRYPT });
  assert.deepEqual((await decryptNoteVault(vault, passphrase)).notes, [zeroLock]);
});

test('vault passphrases are NFC-normalized', async () => {
  const composed = 'caf\u00e9-strong-passphrase';
  const decomposed = 'cafe\u0301-strong-passphrase';
  const encrypted = await encryptNoteVault({ passphrase: composed, notes: NOTES, scrypt: FAST_SCRYPT });
  assert.deepEqual((await decryptNoteVault(encrypted, decomposed)).notes, NOTES);
});

test('legacy v1 recovery authenticates original Unicode bytes and flags weak backups', async () => {
  const { ciphertext: _, ...header } = JSON.parse(await encryptNoteVault({
    notes: [], passphrase: 'a long passphrase', scrypt: FAST_SCRYPT,
  }));
  header.kdf.N = 1024;
  const password = 'e\u0301x';
  const key = await scryptAsync(password, hexToBytes(header.kdf.salt), { ...FAST_SCRYPT, N: 1024, dkLen: 32 });
  const cipher = chacha20poly1305(key, hexToBytes(header.cipher.nonce), Buffer.from(JSON.stringify(header)));
  const ciphertext = bytesToHex(cipher.encrypt(Buffer.from(JSON.stringify({ version: 1, notes: NOTES }))));
  const recovered = await decryptNoteVault({ ...header, ciphertext }, password);
  assert.equal(recovered.needsReencryption, true);
  assert.equal(recovered.notes.length, NOTES.length);
});
