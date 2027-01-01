import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { OHTTP_KEYS_TYPE, OHTTP_REQUEST_TYPE, OHTTP_RESPONSE_TYPE } from '@usecalyx/shield-sdk';
import { HttpError, WindowLimiter, readBody, readResponseBytes, send } from './http.js';

/**
 * The OHTTP relay (RFC 9458 §6.2). It sees who is asking but never what:
 * every request body is HPKE ciphertext for the gateway. It forwards the
 * body to exactly one gateway, with none of the client's headers, and keeps
 * no logs. Run it under a different operator from the gateway.
 */
export interface RelayOptions {
  /** The gateway's encapsulated-request endpoint, e.g. https://gw.example/gateway */
  gatewayUrl: string;
  /** The gateway's key config endpoint, e.g. https://gw.example/ohttp-keys */
  gatewayKeysUrl?: string;
  /** Shared token the gateway uses to accept only this relay. */
  relayToken?: string;
  maxBodyBytes?: number;
  /** Cap on an encapsulated response read from the gateway. */
  maxUpstreamBytes?: number;
  /** Requests per client IP per minute. The count lives in memory only. */
  perClientPerMinute?: number;
  upstreamTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Use the X-Forwarded-For value as the client key (behind a trusted proxy only). */
  trustForwardedFor?: boolean;
}

export const RELAY_TOKEN_HEADER = 'x-calyx-relay-token';

export function createRelayHandler(options: RelayOptions) {
  const maxBody = options.maxBodyBytes ?? 512 * 1024;
  // Padded OHTTP responses add a nonce and AEAD tag on top of a size bucket.
  // Gateway permits 2 MiB of RPC data, plus BHTTP framing, one padding
  // block, the response nonce and authentication tag.
  const maxUpstream = options.maxUpstreamBytes ?? 2 * 1024 * 1024 + 4096 + 32;
  const maxKeyConfig = 16 * 1024;
  const limiter = new WindowLimiter(options.perClientPerMinute ?? 120, 60_000);
  const doFetch = options.fetchImpl ?? fetch;
  const timeout = options.upstreamTimeoutMs ?? 30_000;
  let cachedKeys: { body: Uint8Array; at: number } | null = null;

  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      // Public OHTTP transport never accepts browser credentials.
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-methods', 'POST, GET, OPTIONS');
      res.setHeader('access-control-allow-headers', 'content-type');
      const url = new URL(req.url ?? '/', 'http://relay.invalid');
      if (req.method === 'OPTIONS' && url.pathname === '/ohttp') return send(res, 204, '');
      if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, 'ok');

      if (req.method === 'GET' && url.pathname === '/ohttp-keys') {
        if (!options.gatewayKeysUrl) throw new HttpError(404, 'Not found.');
        // Everyone gets the same cached config, so fetching it reveals nothing.
        if (!cachedKeys || Date.now() - cachedKeys.at > 5 * 60_000) {
          const upstream = await doFetch(options.gatewayKeysUrl, { redirect: 'error', signal: AbortSignal.timeout(timeout) });
          if (!upstream.ok) throw new HttpError(502, 'Gateway keys unavailable.');
          cachedKeys = { body: await readResponseBytes(upstream, maxKeyConfig), at: Date.now() };
        }
        return send(res, 200, cachedKeys.body, OHTTP_KEYS_TYPE);
      }

      if (url.pathname !== '/' && url.pathname !== '/ohttp') throw new HttpError(404, 'Not found.');
      if (req.method !== 'POST') throw new HttpError(405, 'POST only.');
      if (req.headers['content-type'] !== OHTTP_REQUEST_TYPE) throw new HttpError(415, `Expected ${OHTTP_REQUEST_TYPE}.`);

      const forwarded = options.trustForwardedFor ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() : '';
      const clientKey = forwarded || req.socket.remoteAddress || 'unknown';
      if (!limiter.take(clientKey)) throw new HttpError(429, 'Slow down.');

      const body = await readBody(req, maxBody);
      // Fixed headers, the same for every client: nothing of the client's passes.
      const headers: Record<string, string> = {
        'content-type': OHTTP_REQUEST_TYPE,
        'user-agent': 'calyx-shield-relay',
        accept: OHTTP_RESPONSE_TYPE,
        'accept-language': '*',
      };
      if (options.relayToken) headers[RELAY_TOKEN_HEADER] = options.relayToken;
      const upstream = await doFetch(options.gatewayUrl, {
        redirect: 'error',
        method: 'POST',
        headers,
        body: body as unknown as BodyInit,
        signal: AbortSignal.timeout(timeout),
      });
      if (upstream.headers.get('content-type') !== OHTTP_RESPONSE_TYPE) {
        // Error statuses from the gateway are passed on without their bodies.
        throw new HttpError(upstream.ok ? 502 : upstream.status, 'Gateway error.');
      }
      return send(res, 200, await readResponseBytes(upstream, maxUpstream), OHTTP_RESPONSE_TYPE);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 502;
      const message = error instanceof HttpError ? error.message : 'Gateway unreachable.';
      if (!res.headersSent) send(res, status, message);
      else res.destroy();
    }
  };
}

export function checkRelayToken(expected: string | undefined, presented: string | string[] | undefined): boolean {
  if (!expected) return true;
  if (typeof presented !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(presented);
  return a.length === b.length && timingSafeEqual(a, b);
}
