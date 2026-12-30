import { bytesToHex, encodeAbiParameters, getAddress, hexToBytes, keccak256, stringToHex, toHex, type Address, type Hex } from 'viem';
import { transparentNoteCommitment, TRANSPARENT_NOTE_VERSION } from '@usecalyx/shield-sdk/pool';
import { encryptNoteVault, decryptNoteVault, DEFAULT_NOTE_VAULT_SCRYPT_PARAMS } from '@usecalyx/shield-sdk/vault';

export type PassScope = { chainId: number; creator: Address; pool: Address; passes: Address; token: Address };
export type StoredPassNote = {
  chainId: number;
  /** Null until the PassCreated receipt is confirmed. */
  passId: string | null;
  creator: string;
  token: string;
  amount: string;
  ownerKey: Hex;
  blinding: Hex;
  kind: number;
  label: Hex;
  recipientHash: Hex;
  salt: Hex | null;
  expiry: string;
  metadataHash: Hex;
  commitment: Hex;
  createdAt: number;
};

const LEGACY = 'calyx.passNotes';
const WORD = /^0x[0-9a-fA-F]{64}$/;
const UINT = /^(0|[1-9][0-9]{0,77})$/;
const encoder = new TextEncoder();
export const MAX_BACKUP_BYTES = 4 * 1024 * 1024;

export function passNoteOwnerKey(spendingKey: bigint): Hex {
  return keccak256(encodeAbiParameters(
    [{ type: 'bytes32' }, { type: 'uint256' }],
    [keccak256(stringToHex('CalyxPassNoteOwner@2')), spendingKey],
  ));
}

export function passKindBytes32(kind: number): Hex {
  return toHex(BigInt(kind), { size: 32 });
}

function scopeId(scope: PassScope) {
  return ['CalyxPassVault@1', scope.chainId, ...[scope.creator, scope.pool, scope.passes, scope.token].map(a =>
    getAddress(a).toLowerCase())].join(':');
}

function validate(note: StoredPassNote, scope: PassScope, ownerKey: Hex) {
  if (!note || note.chainId !== scope.chainId || getAddress(note.creator) !== getAddress(scope.creator) ||
      getAddress(note.token) !== getAddress(scope.token) || note.ownerKey !== ownerKey ||
      !Number.isInteger(note.kind) || note.kind < 0 || note.kind > 3 ||
      !Number.isSafeInteger(note.createdAt) || note.createdAt < 0 ||
      typeof note.amount !== 'string' || !UINT.test(note.amount) ||
      typeof note.expiry !== 'string' || !UINT.test(note.expiry) || BigInt(note.expiry) >= 1n << 64n ||
      (note.passId !== null && (typeof note.passId !== 'string' || !UINT.test(note.passId) || BigInt(note.passId) >= 1n << 256n)) ||
      ![note.blinding, note.label, note.recipientHash, note.metadataHash, note.commitment].every(v => typeof v === 'string' && WORD.test(v)) ||
      (note.salt !== null && (typeof note.salt !== 'string' || !WORD.test(note.salt))) ||
      (note.salt === null) !== (BigInt(note.recipientHash) === 0n)) throw new Error('Invalid Pass note or wallet.');
  const commitment = transparentNoteCommitment({
    token: scope.token, amount: BigInt(note.amount), ownerKey, blinding: note.blinding, kind: passKindBytes32(note.kind),
  });
  if (commitment !== note.commitment) throw new Error('Pass note commitment mismatch.');
  return note;
}

/** Local ciphertext uses a high-entropy wallet secret. Portable backups use
 * the SDK's independently salted password KDF. Neither key is persisted. */
export async function openPassVault(scope: PassScope, spendingKey: bigint, storage: Storage) {
  const id = scopeId(scope);
  const owner = passNoteOwnerKey(spendingKey);
  const secret = toHex(spendingKey, { size: 32 });
  const material = await crypto.subtle.importKey('raw', Uint8Array.from(hexToBytes(secret)), 'HKDF', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('CalyxPassStorage@1'), info: encoder.encode(id),
  }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const prefix = `calyx.passVault.1.${keccak256(stringToHex(id))}.`;
  const entry = (note: StoredPassNote) => prefix + keccak256(note.commitment);

  async function read(name: string) {
    const raw = storage.getItem(name);
    if (!raw || raw.length > 16384) throw new Error('Missing or damaged Pass note.');
    const { iv, data } = JSON.parse(raw);
    if (typeof iv !== 'string' || !/^0x[0-9a-f]{24}$/.test(iv) || typeof data !== 'string') throw new Error('Invalid ciphertext.');
    const plain = await crypto.subtle.decrypt({
      name: 'AES-GCM', iv: Uint8Array.from(hexToBytes(iv as Hex)), additionalData: encoder.encode(name),
    }, key, Uint8Array.from(hexToBytes(data as Hex)));
    const note = validate(JSON.parse(new TextDecoder().decode(plain)), scope, owner);
    if (entry(note) !== name) throw new Error('Misplaced Pass note.');
    return note;
  }

  async function save(note: StoredPassNote) {
    validate(note, scope, owner);
    const name = entry(note);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(name) },
      key, encoder.encode(JSON.stringify(note)));
    const envelope = JSON.stringify({ iv: bytesToHex(iv), data: bytesToHex(new Uint8Array(encrypted)) });
    if (envelope.length > 16384) throw new Error('Pass note is too large.');
    storage.setItem(name, envelope);
    if (storage.getItem(name) !== envelope) throw new Error('Pass note was not saved.');
  }

  async function list() {
    const names: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i);
      if (name?.startsWith(prefix)) names.push(name);
    }
    return Promise.all(names.map(read));
  }

  async function merge(incoming: StoredPassNote[], repair = false) {
    const additions = new Map<Hex, StoredPassNote>();
    for (const item of incoming) {
      const note = validate(item, scope, owner);
      let old = additions.get(note.commitment);
      const name = entry(note);
      if (!old && storage.getItem(name) !== null) {
        try {
          old = await read(name);
        } catch (error) {
          // Only a separately authenticated, scope- and owner-checked backup
          // can replace an unreadable record with this exact commitment.
          if (!repair) throw error;
        }
      }
      if (old) {
        if (old.salt !== note.salt || old.recipientHash !== note.recipientHash || old.metadataHash !== note.metadataHash ||
            old.expiry !== note.expiry || old.label !== note.label ||
            (old.passId !== null && note.passId !== null && old.passId !== note.passId)) throw new Error('Conflicting Pass notes.');
        if (old.passId !== null || note.passId === null) continue;
      }
      additions.set(note.commitment, note);
    }
    for (const note of additions.values()) {
      await save(note);
      await read(entry(note));
    }
    return additions.size;
  }

  async function migrate() {
    const raw = storage.getItem(LEGACY);
    if (!raw) return 0;
    const legacy: StoredPassNote[] = JSON.parse(raw);
    if (!Array.isArray(legacy)) throw new Error('Invalid legacy Pass storage.');
    const matches = (note: StoredPassNote) => note?.chainId === scope.chainId &&
      note.creator?.toLowerCase() === scope.creator.toLowerCase() && note.token?.toLowerCase() === scope.token.toLowerCase();
    const own = legacy.filter(matches);
    if (!own.length) return 0;
    await merge(own);
    if (raw !== storage.getItem(LEGACY)) throw new Error('Legacy Pass notes changed. Unlock again.');
    const rest = legacy.filter(note => !matches(note));
    if (rest.length) storage.setItem(LEGACY, JSON.stringify(rest));
    else storage.removeItem(LEGACY);
    return own.length;
  }

  async function backup(passphrase: string) {
    if (passphrase.trim().length < 12) throw new Error('Use at least 12 characters.');
    const notes = await list();
    if (!notes.length) throw new Error('No notes to back up.');
    const text = await encryptNoteVault({ passphrase, notes: notes.map(note => ({
      ...note, token: scope.token, kind: passKindBytes32(note.kind), noteVersion: TRANSPARENT_NOTE_VERSION, scope: id,
    })) });
    if (text.length > MAX_BACKUP_BYTES) throw new Error('Backup exceeds the restore limit.');
    return text;
  }

  async function restore(text: string, passphrase: string) {
    if (text.length > MAX_BACKUP_BYTES) throw new Error('Backup too large.');
    const raw = JSON.parse(text);
    // Bound work before starting scrypt on an untrusted file.
    for (const [k, value] of Object.entries(DEFAULT_NOTE_VAULT_SCRYPT_PARAMS)) {
      if (raw?.kdf?.[k] !== value) throw new Error('Unsupported Pass backup parameters.');
    }
    const vault = await decryptNoteVault(raw, passphrase);
    if (!vault.notes.length) throw new Error('Empty backup.');
    return merge(vault.notes.map(record => {
      const { noteVersion, scope: storedScope, kind, ...note } = record;
      if (noteVersion !== TRANSPARENT_NOTE_VERSION || storedScope !== id || record.lock || record.lockId) {
        throw new Error('Wrong backup scope or note version.');
      }
      return { ...note, kind: Number(BigInt(kind)) } as StoredPassNote;
    }), true);
  }

  return { save, list, migrate, backup, restore };
}

export type PassVault = Awaited<ReturnType<typeof openPassVault>>;
