import { Aes128Gcm, CipherSuite, DhkemX25519HkdfSha256, HkdfSha256 } from '@hpke/core';
import { gcm } from '@noble/ciphers/aes';
import { extract, expand } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';
import {
  decodeRequest,
  decodeResponse,
  encodeRequest,
  encodeResponse,
  type BinaryRequest,
  type BinaryResponse,
} from './bhttp.js';

/**
 * Oblivious HTTP (RFC 9458) with DHKEM(X25519, HKDF-SHA256), HKDF-SHA256
 * and AES-128-GCM. Runs on WebCrypto, so the same code works in Node 22+
 * and in browsers.
 *
 * Split trust: the relay sees the client's IP but only ciphertext; the
 * gateway sees the request but only the relay's IP. Neither alone can tie a
 * request to a person. This is weaker than a mixnet against a party that
 * controls both, or against a global timing observer.
 */

export const KEM_X25519_HKDF_SHA256 = 0x0020;
export const KDF_HKDF_SHA256 = 0x0001;
export const AEAD_AES_128_GCM = 0x0001;
export const OHTTP_REQUEST_TYPE = 'message/ohttp-req';
export const OHTTP_RESPONSE_TYPE = 'message/ohttp-res';
export const OHTTP_KEYS_TYPE = 'application/ohttp-keys';

/** The only request headers carried inside an encapsulated request. */
export const FORWARDED_HEADERS = new Set(['content-type', 'accept']);

const NPK = 32;
const NENC = 32;
const NK = 16;
const NN = 12;
const REQUEST_LABEL = new TextEncoder().encode('message/bhttp request');
const RESPONSE_LABEL = new TextEncoder().encode('message/bhttp response');

function suite() {
  return new CipherSuite({ kem: new DhkemX25519HkdfSha256(), kdf: new HkdfSha256(), aead: new Aes128Gcm() });
}

function u16(value: number): Uint8Array {
  return Uint8Array.of(value >> 8, value & 0xff);
}

function readU16(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export interface KeyConfig {
  keyId: number;
  publicKey: Uint8Array;
}

/** The final request bucket reserves the header, encapsulated key and AEAD tag
 * within the 512 KiB wire limit. The gateway still sees the plaintext. */
export const DEFAULT_PADDING_BUCKETS: readonly number[] = [
  512, 1024, 2048, 4096, 8192, 16_384, 32_768, 65_536, 131_072, 262_144, 524_288 - 7 - NENC - 16,
];

/** RFC 9292 permits zero padding after a known-length message. */
export function padBhttpMessage(message: Uint8Array, buckets: readonly number[] = DEFAULT_PADDING_BUCKETS): Uint8Array {
  if (buckets.length === 0) return message;
  let target = buckets[buckets.length - 1];
  for (const bucket of buckets) {
    if (message.length <= bucket) {
      target = bucket;
      break;
    }
  }
  if (message.length > target) target = Math.ceil(message.length / 4096) * 4096;
  if (target === message.length) return message;
  const padded = new Uint8Array(target);
  padded.set(message);
  return padded;
}

/** RFC 9458 §3 key configuration for our single supported suite. */
export function encodeKeyConfig(config: KeyConfig): Uint8Array {
  if (config.publicKey.length !== NPK) throw new Error('X25519 public keys are 32 bytes.');
  return concat(
    Uint8Array.of(config.keyId & 0xff),
    u16(KEM_X25519_HKDF_SHA256),
    config.publicKey,
    u16(4),
    u16(KDF_HKDF_SHA256),
    u16(AEAD_AES_128_GCM),
  );
}

/** application/ohttp-keys: each config prefixed by a 2-byte length. */
export function encodeKeyConfigList(configs: KeyConfig[]): Uint8Array {
  return concat(...configs.map((config) => {
    const encoded = encodeKeyConfig(config);
    return concat(u16(encoded.length), encoded);
  }));
}

/** Parses a key config list and returns the first config we can use. */
export function decodeKeyConfigList(bytes: Uint8Array): KeyConfig {
  let offset = 0;
  while (offset + 2 <= bytes.length) {
    const length = readU16(bytes, offset);
    const config = bytes.slice(offset + 2, offset + 2 + length);
    offset += 2 + length;
    if (config.length < 1 + 2 + NPK + 2) continue;
    if (readU16(config, 1) !== KEM_X25519_HKDF_SHA256) continue;
    const algsLength = readU16(config, 3 + NPK);
    for (let i = 5 + NPK; i + 4 <= 5 + NPK + algsLength && i + 4 <= config.length; i += 4) {
      if (readU16(config, i) === KDF_HKDF_SHA256 && readU16(config, i + 2) === AEAD_AES_128_GCM) {
        return { keyId: config[0], publicKey: config.slice(3, 3 + NPK) };
      }
    }
  }
  throw new Error('OHTTP key config list has no X25519 / HKDF-SHA256 / AES-128-GCM key.');
}

function header(keyId: number): Uint8Array {
  return concat(Uint8Array.of(keyId & 0xff), u16(KEM_X25519_HKDF_SHA256), u16(KDF_HKDF_SHA256), u16(AEAD_AES_128_GCM));
}

function responseKeys(secret: Uint8Array, enc: Uint8Array, responseNonce: Uint8Array) {
  const prk = extract(sha256, secret, concat(enc, responseNonce));
  return {
    key: expand(sha256, prk, new TextEncoder().encode('key'), NK),
    nonce: expand(sha256, prk, new TextEncoder().encode('nonce'), NN),
  };
}

/* ------------------------------------------------------------------ */
/* Client                                                              */
/* ------------------------------------------------------------------ */

export interface EncapsulatedRequest {
  body: Uint8Array;
  /** Decrypts the gateway's encapsulated response for this request. */
  open(encapsulatedResponse: Uint8Array): Promise<BinaryResponse>;
}

export async function encapsulateRequest(
  config: KeyConfig,
  request: BinaryRequest,
  options: { paddingBuckets?: readonly number[] | false } = {},
): Promise<EncapsulatedRequest> {
  const hpke = suite();
  const hdr = header(config.keyId);
  const recipientPublicKey = await hpke.kem.deserializePublicKey(config.publicKey.buffer.slice(
    config.publicKey.byteOffset,
    config.publicKey.byteOffset + config.publicKey.byteLength,
  ) as ArrayBuffer);
  const sender = await hpke.createSenderContext({ recipientPublicKey, info: concat(REQUEST_LABEL, Uint8Array.of(0), hdr) });
  const enc = new Uint8Array(sender.enc);
  const encoded = encodeRequest(request);
  const padded = options.paddingBuckets === false ? encoded : padBhttpMessage(encoded, options.paddingBuckets);
  const ct = new Uint8Array(await sender.seal(padded));
  const secret = new Uint8Array(await sender.export(RESPONSE_LABEL, Math.max(NN, NK)));
  return {
    body: concat(hdr, enc, ct),
    async open(encapsulatedResponse) {
      const size = Math.max(NN, NK);
      if (encapsulatedResponse.length < size + 16) throw new Error('OHTTP response too short.');
      const responseNonce = encapsulatedResponse.slice(0, size);
      const { key, nonce } = responseKeys(secret, enc, responseNonce);
      const plain = gcm(key, nonce).decrypt(encapsulatedResponse.slice(size));
      return decodeResponse(plain);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Gateway                                                             */
/* ------------------------------------------------------------------ */

export interface GatewayKeyPair {
  keyId: number;
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

export async function generateGatewayKeyPair(keyId = 1): Promise<GatewayKeyPair> {
  const hpke = suite();
  const pair = await hpke.kem.generateKeyPair();
  return {
    keyId,
    publicKey: new Uint8Array(await hpke.kem.serializePublicKey(pair.publicKey)),
    privateKey: new Uint8Array(await hpke.kem.serializePrivateKey(pair.privateKey)),
  };
}

export async function gatewayKeyPairFromPrivate(privateKey: Uint8Array, keyId = 1): Promise<GatewayKeyPair> {
  if (privateKey.length !== 32) throw new Error('X25519 private keys are 32 bytes.');
  const { x25519 } = await import('@noble/curves/ed25519');
  // Copy out of the caller's buffer. A small Node Buffer is a view over a shared
  // pool, so its `.buffer` is not the 32-byte key.
  const key = Uint8Array.from(privateKey);
  return { keyId, privateKey: key, publicKey: x25519.getPublicKey(key) };
}

export class OhttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export interface DecapsulatedRequest {
  request: BinaryRequest;
  /** Encrypts the response back to the client. */
  seal(response: BinaryResponse): Promise<Uint8Array>;
}

export async function decapsulateRequest(keys: GatewayKeyPair, body: Uint8Array): Promise<DecapsulatedRequest> {
  if (body.length < 7 + NENC + 16) throw new OhttpError('Encapsulated request too short.', 400);
  const keyId = body[0];
  if (keyId !== keys.keyId) throw new OhttpError('Unknown key id.', 422);
  if (
    readU16(body, 1) !== KEM_X25519_HKDF_SHA256 ||
    readU16(body, 3) !== KDF_HKDF_SHA256 ||
    readU16(body, 5) !== AEAD_AES_128_GCM
  ) {
    throw new OhttpError('Unsupported HPKE suite.', 422);
  }
  // Uint8Array.from, not slice: Buffer.slice returns a view over shared memory.
  const hdr = body.slice(0, 7);
  const enc = body.slice(7, 7 + NENC);
  const ct = body.slice(7 + NENC);
  const hpke = suite();
  const recipientKey = await hpke.kem.deserializePrivateKey(Uint8Array.from(keys.privateKey).buffer as ArrayBuffer);
  let recipient;
  let plain: Uint8Array;
  try {
    recipient = await hpke.createRecipientContext({ recipientKey, enc: Uint8Array.from(enc).buffer as ArrayBuffer, info: concat(REQUEST_LABEL, Uint8Array.of(0), hdr) });
    plain = new Uint8Array(await recipient.open(Uint8Array.from(ct).buffer as ArrayBuffer));
  } catch {
    throw new OhttpError('Could not decrypt request.', 400);
  }
  let request: BinaryRequest;
  try {
    request = decodeRequest(plain);
  } catch (error) {
    throw new OhttpError(error instanceof Error ? error.message : 'Bad binary HTTP request.', 400);
  }
  const secret = new Uint8Array(await recipient.export(RESPONSE_LABEL, Math.max(NN, NK)));
  return {
    request,
    async seal(response) {
      const responseNonce = randomBytes(Math.max(NN, NK));
      const { key, nonce } = responseKeys(secret, enc, responseNonce);
      // Pad responses too, so the relay cannot fingerprint action types by size.
      return concat(responseNonce, gcm(key, nonce).encrypt(padBhttpMessage(encodeResponse(response))));
    },
  };
}

/* ------------------------------------------------------------------ */
/* fetch()-compatible client                                           */
/* ------------------------------------------------------------------ */

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface OhttpFetchOptions {
  /** URL of the OHTTP relay (operator A). */
  relayUrl: string;
  /** The gateway's key config (fetch it once, out of band or via the relay). */
  keyConfig: KeyConfig;
  /** Logical origin the gateway serves, e.g. https://gateway.calyx.invalid */
  gatewayOrigin: string;
  /** Transport used to reach the relay. Defaults to globalThis.fetch. */
  transportFetch?: FetchLike;
  /** Disable or override fixed size buckets (tests may set false). */
  paddingBuckets?: readonly number[] | false;
}

/**
 * fetch() that sends every request to the gateway through the relay. Only
 * URLs under `gatewayOrigin` are accepted, so callers cannot accidentally
 * send a request around the relay with this function.
 */
export function createOhttpFetch(options: OhttpFetchOptions): FetchLike {
  const origin = new URL(options.gatewayOrigin);
  const transport = options.transportFetch ?? ((input, init) => globalThis.fetch(input, init));
  return async (input, init = {}) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (url.origin !== origin.origin) {
      throw new Error(`OHTTP fetch only reaches ${origin.origin}; refused ${url.origin}.`);
    }
    const headers: Array<[string, string]> = [];
    new Headers(init.headers).forEach((value, name) => {
      // Allowlist: anything else (cookies, language, user agent) could
      // fingerprint the client to the gateway.
      if (FORWARDED_HEADERS.has(name)) headers.push([name, value]);
    });
    const body =
      init.body === undefined || init.body === null
        ? new Uint8Array()
        : typeof init.body === 'string'
          ? new TextEncoder().encode(init.body)
          : init.body instanceof Uint8Array
            ? init.body
            : new Uint8Array(await new Response(init.body as BodyInit).arrayBuffer());
    const encapsulated = await encapsulateRequest(options.keyConfig, {
      method: (init.method ?? 'GET').toUpperCase(),
      scheme: url.protocol.replace(':', ''),
      authority: url.host,
      path: `${url.pathname}${url.search}`,
      headers,
      body,
    }, { paddingBuckets: options.paddingBuckets });
    const relayed = await transport(options.relayUrl, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { 'content-type': OHTTP_REQUEST_TYPE },
      body: encapsulated.body as unknown as BodyInit,
      signal: init.signal ?? undefined,
    });
    if (!relayed.ok) throw new Error(`OHTTP relay answered HTTP ${relayed.status}.`);
    if (relayed.headers.get('content-type') !== OHTTP_RESPONSE_TYPE) {
      throw new Error('OHTTP relay did not return an encapsulated response.');
    }
    const inner = await encapsulated.open(new Uint8Array(await relayed.arrayBuffer()));
    return new Response(inner.body.length ? (inner.body as unknown as BodyInit) : null, {
      status: inner.status,
      headers: inner.headers,
    });
  };
}
