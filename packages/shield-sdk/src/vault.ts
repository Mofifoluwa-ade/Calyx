import { chacha20poly1305 } from '@noble/ciphers/chacha';
import { scryptAsync } from '@noble/hashes/scrypt';
import { bytesToHex, getAddress, hexToBytes, isAddress, isHex, type Address, type Hex } from 'viem';

/**
 * Versioned encrypted note vault / backup.
 *
 * The vault is a JSON envelope encrypted with a user passphrase:
 *   passphrase --scrypt--> 32-byte key
 *   key + nonce + AAD(header) --ChaCha20-Poly1305--> ciphertext
 *
 * The authenticated additional data covers the format, vault version, KDF
 * parameters/salt and cipher parameters/nonce, so editing any header field
 * fails authentication. Each note record carries its own noteVersion and
 * lock metadata so a future note scheme can be backed up or migrated without
 * silently changing what a stored note means.
 *
 * This protects a backup at rest. It does not protect a compromised browser
 * while the vault is unlocked, and there is no recovery service for a lost
 * passphrase.
 */
export const NOTE_VAULT_FORMAT = 'calyx-note-vault' as const;
export const NOTE_VAULT_VERSION = 1 as const;
export const NOTE_VAULT_KDF = 'scrypt' as const;
export const NOTE_VAULT_CIPHER = 'chacha20poly1305' as const;
export const MIN_VAULT_PASSPHRASE_LENGTH = 8;
export const MIN_NOTE_VAULT_SCRYPT_N = 2 ** 14;

export interface NoteVaultScryptParams {
  N: number;
  r: number;
  p: number;
  dkLen: number;
}

export const DEFAULT_NOTE_VAULT_SCRYPT_PARAMS: Readonly<NoteVaultScryptParams> = Object.freeze({
  N: 65536,
  r: 8,
  p: 1,
  dkLen: 32,
});

export interface VaultNoteRecord {
  noteVersion: number;
  chainId: number;
  token: Address;
  /** Decimal string, matching the app/SDK note storage format. */
  amount: string;
  ownerKey: Hex;
  blinding: Hex;
  kind: Hex;
  lock?: Address;
  lockId?: Hex;
  commitment?: Hex;
  leafIndex?: number;
  label?: Hex;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface DecryptedNoteVault {
  /** A legacy password or KDF was used. Export a new backup immediately. */
  needsReencryption?: true;
  version: typeof NOTE_VAULT_VERSION;
  notes: VaultNoteRecord[];
}

export interface EncryptedNoteVault {
  format: typeof NOTE_VAULT_FORMAT;
  version: typeof NOTE_VAULT_VERSION;
  kdf: NoteVaultScryptParams & {
    algorithm: typeof NOTE_VAULT_KDF;
    salt: Hex;
  };
  cipher: {
    algorithm: typeof NOTE_VAULT_CIPHER;
    nonce: Hex;
  };
  ciphertext: Hex;
}

export interface EncryptNoteVaultInput {
  passphrase: string;
  notes: VaultNoteRecord[];
  /** Optional KDF overrides for tests or deliberate hardening. */
  scrypt?: Partial<Pick<NoteVaultScryptParams, 'N' | 'r' | 'p'>>;
}

const MAX_NOTES = 10_000;
const ZERO_BYTES32 = `0x${'00'.repeat(32)}`;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

function requirePassphrase(passphrase: string): string {
  if (typeof passphrase !== 'string') throw new Error('A vault passphrase is required.');
  // Normalize before length checking and key derivation so visually identical
  // composed/decomposed passphrases open the same backup.
  const normalized = passphrase.normalize('NFC');
  if ([...normalized].length < MIN_VAULT_PASSPHRASE_LENGTH) {
    throw new Error(`Vault passphrase must be at least ${MIN_VAULT_PASSPHRASE_LENGTH} characters.`);
  }
  if (normalized.trim().length === 0) throw new Error('Vault passphrase cannot be blank.');
  return normalized;
}

function requireBytes32(value: unknown, name: string): Hex {
  if (typeof value !== 'string' || !isHex(value) || value.length !== 66) {
    throw new Error(`${name} must be a 32-byte hex string.`);
  }
  return value as Hex;
}

function optionalBytes32(value: unknown, name: string): Hex | undefined {
  if (value === undefined) return undefined;
  return requireBytes32(value, name);
}

function validateScryptParams(params: NoteVaultScryptParams, recovering = false): NoteVaultScryptParams {
  const { N, r, p, dkLen } = params;
  if (!Number.isInteger(N) || N < (recovering ? 2 : MIN_NOTE_VAULT_SCRYPT_N) || N > 2 ** 18 || (N & (N - 1)) !== 0) {
    throw new Error('Vault scrypt N must be a power of two between 2^14 and 2^18.');
  }
  if (!Number.isInteger(r) || r < (recovering ? 1 : 8) || r > 32) throw new Error('Invalid vault scrypt r.');
  if (!Number.isInteger(p) || p < 1 || p > 16) throw new Error('Vault scrypt p must be between 1 and 16.');
  if (dkLen !== 32) throw new Error('Vault scrypt dkLen must be 32.');
  if (N * r > 2 ** 21) throw new Error('Vault scrypt memory parameters exceed the vault limit.');
  return { N, r, p, dkLen };
}

function validateVaultNote(note: unknown, index: number): VaultNoteRecord {
  if (!note || typeof note !== 'object' || Array.isArray(note)) {
    throw new Error(`Vault note ${index} must be an object.`);
  }
  const record = note as Record<string, unknown>;
  const noteVersion = record.noteVersion;
  if (!Number.isSafeInteger(noteVersion) || (noteVersion as number) < 1) {
    throw new Error(`Vault note ${index} has an invalid noteVersion.`);
  }
  const chainId = record.chainId;
  if (!Number.isSafeInteger(chainId) || (chainId as number) < 1) {
    throw new Error(`Vault note ${index} has an invalid chainId.`);
  }
  if (typeof record.token !== 'string' || !isAddress(record.token)) {
    throw new Error(`Vault note ${index} has an invalid token address.`);
  }
  if (typeof record.amount !== 'string' || !/^[0-9]+$/.test(record.amount)) {
    throw new Error(`Vault note ${index} amount must be a decimal integer string.`);
  }
  try {
    if (BigInt(record.amount) <= 0n) throw new Error('zero');
  } catch {
    throw new Error(`Vault note ${index} amount must be greater than zero.`);
  }
  requireBytes32(record.ownerKey, `Vault note ${index} ownerKey`);
  requireBytes32(record.blinding, `Vault note ${index} blinding`);
  requireBytes32(record.kind, `Vault note ${index} kind`);
  optionalBytes32(record.commitment, `Vault note ${index} commitment`);
  optionalBytes32(record.label, `Vault note ${index} label`);

  const lock = record.lock;
  const lockId = optionalBytes32(record.lockId, `Vault note ${index} lockId`);
  if (lock !== undefined) {
    if (typeof lock !== 'string' || !isAddress(lock)) {
      throw new Error(`Vault note ${index} has an invalid lock address.`);
    }
    if (getAddress(lock).toLowerCase() === ZERO_ADDRESS) {
      if (lockId !== undefined && lockId.toLowerCase() !== ZERO_BYTES32) {
        throw new Error(`Vault note ${index} lockId must be zero when lock is the zero address.`);
      }
    } else if (lockId !== undefined && lockId.toLowerCase() === ZERO_BYTES32) {
      throw new Error(`Vault note ${index} lockId must be non-zero when lock is set.`);
    }
  } else if (lockId !== undefined && lockId.toLowerCase() !== ZERO_BYTES32) {
    throw new Error(`Vault note ${index} lockId requires a lock address.`);
  }

  if (record.leafIndex !== undefined) {
    if (!Number.isSafeInteger(record.leafIndex) || (record.leafIndex as number) < 0) {
      throw new Error(`Vault note ${index} has an invalid leafIndex.`);
    }
  }
  if (record.metadata !== undefined) {
    if (!record.metadata || typeof record.metadata !== 'object' || Array.isArray(record.metadata)) {
      throw new Error(`Vault note ${index} metadata must be an object.`);
    }
  }
  return record as VaultNoteRecord;
}

function validatePayload(notes: unknown): VaultNoteRecord[] {
  if (!Array.isArray(notes)) throw new Error('Vault notes must be an array.');
  if (notes.length > MAX_NOTES) throw new Error(`Vault supports at most ${MAX_NOTES} notes.`);
  return notes.map((note, index) => validateVaultNote(note, index));
}

function canonicalHeader(vault: Omit<EncryptedNoteVault, 'ciphertext'>): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({
      format: vault.format,
      version: vault.version,
      kdf: {
        algorithm: vault.kdf.algorithm,
        N: vault.kdf.N,
        r: vault.kdf.r,
        p: vault.kdf.p,
        dkLen: vault.kdf.dkLen,
        salt: vault.kdf.salt,
      },
      cipher: {
        algorithm: vault.cipher.algorithm,
        nonce: vault.cipher.nonce,
      },
    }),
  );
}

function canonicalHex(value: unknown, name: string, expectedBytes?: number): { hex: Hex; bytes: Uint8Array } {
  if (typeof value !== 'string' || !isHex(value) || value.length % 2 !== 0) {
    throw new Error(`${name} must be even-length hex.`);
  }
  const bytes = hexToBytes(value as Hex);
  if (expectedBytes !== undefined && bytes.length !== expectedBytes) {
    throw new Error(`${name} must be ${expectedBytes} bytes.`);
  }
  return { hex: bytesToHex(bytes) as Hex, bytes };
}

function parseVault(input: string | EncryptedNoteVault): EncryptedNoteVault {
  let raw: unknown = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      throw new Error('Note vault is not valid JSON.');
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Note vault must be an object.');
  const value = raw as Record<string, any>;
  if (value.format !== NOTE_VAULT_FORMAT) throw new Error('Unsupported note vault format.');
  if (value.version !== NOTE_VAULT_VERSION) {
    throw new Error(`Unsupported note vault version: ${String(value.version)}.`);
  }
  if (!value.kdf || typeof value.kdf !== 'object' || value.kdf.algorithm !== NOTE_VAULT_KDF) {
    throw new Error('Unsupported note vault KDF.');
  }
  if (!value.cipher || typeof value.cipher !== 'object' || value.cipher.algorithm !== NOTE_VAULT_CIPHER) {
    throw new Error('Unsupported note vault cipher.');
  }
  const salt = canonicalHex(value.kdf.salt, 'Vault salt', 16);
  const nonce = canonicalHex(value.cipher.nonce, 'Vault nonce', 12);
  const ciphertext = canonicalHex(value.ciphertext, 'Vault ciphertext');
  if (ciphertext.bytes.length < 16) throw new Error('Vault ciphertext is too short.');
  const params = validateScryptParams({
    N: value.kdf.N,
    r: value.kdf.r,
    p: value.kdf.p,
    dkLen: value.kdf.dkLen,
  }, true);
  return {
    format: NOTE_VAULT_FORMAT,
    version: NOTE_VAULT_VERSION,
    kdf: { algorithm: NOTE_VAULT_KDF, ...params, salt: salt.hex },
    cipher: { algorithm: NOTE_VAULT_CIPHER, nonce: nonce.hex },
    ciphertext: ciphertext.hex,
  };
}

/**
 * Encrypts notes into a versioned backup envelope. Returns a JSON string
 * suitable for download or storage. Caller should use a strong, unique
 * passphrase and keep it out of the same backup location.
 */
export async function encryptNoteVault(input: EncryptNoteVaultInput): Promise<string> {
  const passphrase = requirePassphrase(input.passphrase);
  const notes = validatePayload(input.notes);
  const params = validateScryptParams({
    ...DEFAULT_NOTE_VAULT_SCRYPT_PARAMS,
    ...input.scrypt,
    dkLen: 32,
  });
  const salt = new Uint8Array(16);
  const nonce = new Uint8Array(12);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(nonce);
  const header: Omit<EncryptedNoteVault, 'ciphertext'> = {
    format: NOTE_VAULT_FORMAT,
    version: NOTE_VAULT_VERSION,
    kdf: { algorithm: NOTE_VAULT_KDF, ...params, salt: bytesToHex(salt) as Hex },
    cipher: { algorithm: NOTE_VAULT_CIPHER, nonce: bytesToHex(nonce) as Hex },
  };
  const key = await scryptAsync(new TextEncoder().encode(passphrase), salt, {
    ...params,
    maxmem: 2 ** 31,
  });
  const plaintext = new TextEncoder().encode(
    JSON.stringify({ version: NOTE_VAULT_VERSION, notes } satisfies DecryptedNoteVault),
  );
  const ciphertext = chacha20poly1305(key, nonce, canonicalHeader(header)).encrypt(plaintext);
  const vault: EncryptedNoteVault = {
    ...header,
    ciphertext: bytesToHex(ciphertext) as Hex,
  };
  return JSON.stringify(vault);
}

/**
 * Decrypts and validates a vault backup. Throws on a wrong passphrase,
 * altered header/ciphertext, unsupported format/version or invalid note.
 */
export async function decryptNoteVault(
  input: string | EncryptedNoteVault,
  passphrase: string,
): Promise<DecryptedNoteVault> {
  if (typeof passphrase !== 'string' || !passphrase.length) throw Error('A vault passphrase is required.');
  const vault = parseVault(input);
  const salt = hexToBytes(vault.kdf.salt);
  const nonce = hexToBytes(vault.cipher.nonce);
  const normalized = passphrase.normalize('NFC');
  const { N, r, p, dkLen } = vault.kdf;
  let legacy = N < MIN_NOTE_VAULT_SCRYPT_N || r < 8 || !normalized.trim() ||
    [...normalized].length < MIN_VAULT_PASSPHRASE_LENGTH;
  let plaintext: Uint8Array | undefined;
  // V1 used the exact UTF-8 input before normalization was introduced.
  for (const password of new Set([normalized, passphrase])) {
    const key = await scryptAsync(new TextEncoder().encode(password), salt, { N, r, p, dkLen, maxmem: 2 ** 31 });
    try {
      plaintext = chacha20poly1305(key, nonce, canonicalHeader(vault)).decrypt(hexToBytes(vault.ciphertext));
      legacy ||= password !== normalized;
      break;
    } catch {
      // Only an authenticated payload may be returned.
    } finally {
      key.fill(0);
    }
  }
  if (!plaintext) throw new Error('Could not decrypt note vault: wrong passphrase or corrupted data.');
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw new Error('Decrypted note vault payload is not valid JSON.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Decrypted note vault payload must be an object.');
  }
  const value = payload as Record<string, unknown>;
  if (value.version !== NOTE_VAULT_VERSION) {
    throw new Error(`Unsupported decrypted note vault version: ${String(value.version)}.`);
  }
  return { version: NOTE_VAULT_VERSION, notes: validatePayload(value.notes), ...(legacy ? { needsReencryption: true as const } : {}) };
}
