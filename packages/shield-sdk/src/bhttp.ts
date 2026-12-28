/**
 * Binary HTTP (RFC 9292), known-length messages only: what Oblivious HTTP
 * carries. Header names are lower-cased on encode, as RFC 9292 requires.
 */

export interface BinaryRequest {
  method: string;
  scheme: string;
  authority: string;
  path: string;
  headers: Array<[string, string]>;
  body: Uint8Array;
}

export interface BinaryResponse {
  status: number;
  headers: Array<[string, string]>;
  body: Uint8Array;
}

const text = new TextEncoder();
const untext = new TextDecoder('utf-8', { fatal: true });
const MAX_VARINT = 2n ** 62n - 1n;

export function encodeVarint(value: number): Uint8Array {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('varint out of range');
  if (value < 0x40) return Uint8Array.of(value);
  if (value < 0x4000) return Uint8Array.of(0x40 | (value >> 8), value & 0xff);
  if (value < 0x40000000) {
    return Uint8Array.of(0x80 | (value >>> 24), (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
  }
  let big = BigInt(value);
  if (big > MAX_VARINT) throw new Error('varint out of range');
  const out = new Uint8Array(8);
  for (let i = 7; i >= 0; i -= 1) {
    out[i] = Number(big & 0xffn);
    big >>= 8n;
  }
  out[0] |= 0xc0;
  return out;
}

class Reader {
  offset = 0;
  constructor(private readonly bytes: Uint8Array) {}
  get remaining() {
    return this.bytes.length - this.offset;
  }
  varint(): number {
    if (this.remaining < 1) throw new Error('bhttp: truncated varint');
    const first = this.bytes[this.offset];
    const length = 1 << (first >> 6);
    if (this.remaining < length) throw new Error('bhttp: truncated varint');
    let value = BigInt(first & 0x3f);
    for (let i = 1; i < length; i += 1) value = (value << 8n) | BigInt(this.bytes[this.offset + i]);
    this.offset += length;
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('bhttp: varint too large');
    return Number(value);
  }
  take(length: number): Uint8Array {
    if (length > this.remaining) throw new Error('bhttp: truncated field');
    const out = this.bytes.slice(this.offset, this.offset + length);
    this.offset += length;
    return out;
  }
  lengthPrefixed(): Uint8Array {
    return this.take(this.varint());
  }
  /** Trailing zero padding is allowed after a known-length message. */
  assertOnlyPadding() {
    for (let i = this.offset; i < this.bytes.length; i += 1) {
      if (this.bytes[i] !== 0) throw new Error('bhttp: unexpected trailing data');
    }
  }
}

function concat(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function lp(bytes: Uint8Array): Uint8Array {
  return concat([encodeVarint(bytes.length), bytes]);
}

function encodeFields(headers: Array<[string, string]>): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const [name, value] of headers) {
    parts.push(lp(text.encode(name.toLowerCase())), lp(text.encode(value)));
  }
  return lp(concat(parts));
}

function decodeFields(reader: Reader): Array<[string, string]> {
  const section = new Reader(reader.lengthPrefixed());
  const headers: Array<[string, string]> = [];
  while (section.remaining > 0) {
    headers.push([untext.decode(section.lengthPrefixed()), untext.decode(section.lengthPrefixed())]);
  }
  return headers;
}

/** Reads trailers if present; truncated messages may omit them (RFC 9292 §3.8). */
function skipTrailers(reader: Reader) {
  if (reader.remaining === 0) return;
  decodeFields(reader);
}

export function encodeRequest(request: BinaryRequest): Uint8Array {
  return concat([
    encodeVarint(0),
    lp(text.encode(request.method)),
    lp(text.encode(request.scheme)),
    lp(text.encode(request.authority)),
    lp(text.encode(request.path)),
    encodeFields(request.headers),
    lp(request.body),
    encodeVarint(0),
  ]);
}

export function decodeRequest(bytes: Uint8Array): BinaryRequest {
  const reader = new Reader(bytes);
  if (reader.varint() !== 0) throw new Error('bhttp: only known-length requests are supported');
  const method = untext.decode(reader.lengthPrefixed());
  const scheme = untext.decode(reader.lengthPrefixed());
  const authority = untext.decode(reader.lengthPrefixed());
  const path = untext.decode(reader.lengthPrefixed());
  const headers = decodeFields(reader);
  const body = reader.remaining > 0 ? reader.lengthPrefixed() : new Uint8Array();
  skipTrailers(reader);
  reader.assertOnlyPadding();
  return { method, scheme, authority, path, headers, body };
}

export function encodeResponse(response: BinaryResponse): Uint8Array {
  if (response.status < 200 || response.status > 599) throw new Error('bhttp: final status must be 200-599');
  return concat([
    encodeVarint(1),
    encodeVarint(response.status),
    encodeFields(response.headers),
    lp(response.body),
    encodeVarint(0),
  ]);
}

export function decodeResponse(bytes: Uint8Array): BinaryResponse {
  const reader = new Reader(bytes);
  if (reader.varint() !== 1) throw new Error('bhttp: only known-length responses are supported');
  let status = reader.varint();
  // Skip informational (1xx) responses.
  while (status >= 100 && status < 200) {
    decodeFields(reader);
    status = reader.varint();
  }
  if (status < 200 || status > 599) throw new Error('bhttp: invalid status');
  const headers = decodeFields(reader);
  const body = reader.remaining > 0 ? reader.lengthPrefixed() : new Uint8Array();
  skipTrailers(reader);
  reader.assertOnlyPadding();
  return { status, headers, body };
}
