import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  OHTTP_KEYS_TYPE,
  OHTTP_REQUEST_TYPE,
  OHTTP_RESPONSE_TYPE,
  OhttpError,
  decapsulateRequest,
  encodeKeyConfigList,
  type BinaryRequest,
  type BinaryResponse,
  type GatewayKeyPair,
} from '@usecalyx/shield-sdk';
import { HttpError, readBody, readResponseBytes, send } from './http.js';
import { RELAY_TOKEN_HEADER, checkRelayToken } from './relay.js';
import { RelayRejected, type Relayer } from './relayer.js';

/**
 * The OHTTP gateway (RFC 9458 §6.3). It decrypts requests but sees only the
 * relay's address. It reaches nothing but the targets configured here:
 * chain RPCs (with a read-mostly JSON-RPC allowlist) and the relayer.
 * Inner requests never carry cookies or identifying headers onward.
 */
export interface GatewayOptions {
  /** Active key and optional previous keys kept for rotation overlap. */
  keys: GatewayKeyPair | GatewayKeyPair[];
  /** chainId -> upstream RPC URL. Reached as /rpc/<chainId>. */
  rpc: Record<number, string>;
  relayer?: Relayer;
  /** Accept encapsulated requests only from a relay presenting this token. */
  relayToken?: string;
  maxBodyBytes?: number;
  /** Cap on a JSON-RPC response read from an upstream node. */
  maxUpstreamBytes?: number;
  upstreamTimeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Methods a privacy client needs. No filters, no subscriptions, no signing. */
export const RPC_METHOD_ALLOWLIST = new Set([
  'eth_chainId',
  'net_version',
  'eth_blockNumber',
  'eth_getBlockByNumber',
  'eth_getBalance',
  'eth_getCode',
  'eth_getStorageAt',
  'eth_getTransactionCount',
  'eth_call',
  'eth_estimateGas',
  'eth_gasPrice',
  'eth_maxPriorityFeePerGas',
  'eth_feeHistory',
  'eth_getLogs',
  'eth_getTransactionByHash',
  'eth_getTransactionReceipt',
  'eth_sendRawTransaction',
]);

const MAX_BATCH = 20;
const MAX_LOG_RANGE = 10_000n;

export function createGatewayHandler(options: GatewayOptions) {
  // Proof envelopes are large (hundreds of KB for transparent proofs), so the
  // default is deliberately higher than Phase 1's 128 KB. Relays can raise
  // their own limit with CALYX_MAX_BODY_BYTES.
  const maxBody = options.maxBodyBytes ?? 512 * 1024;
  const maxUpstream = options.maxUpstreamBytes ?? 2 * 1024 * 1024;
  const keyList = Array.isArray(options.keys) ? options.keys : [options.keys];
  if (keyList.length === 0 || keyList.length > 8) throw new Error('Configure between one and eight gateway keys.');
  if (new Set(keyList.map((key) => key.keyId)).size !== keyList.length) throw new Error('Gateway key ids must be unique.');
  const keyConfig = encodeKeyConfigList(keyList);
  const doFetch = options.fetchImpl ?? fetch;
  const timeout = options.upstreamTimeoutMs ?? 30_000;

  const route = async (request: BinaryRequest): Promise<BinaryResponse> => {
    const path = request.path.split('?')[0];
    const rpcMatch = /^\/rpc\/(\d+)$/.exec(path);
    if (rpcMatch) {
      if (request.method !== 'POST') return text(405, 'POST only.');
      const upstream = options.rpc[Number(rpcMatch[1])];
      if (!upstream) return text(404, 'Chain not served.');
      return forwardRpc(upstream, request.body);
    }
    if (path === '/relayer' && request.method === 'GET') {
      if (!options.relayer) return text(404, 'No relayer here.');
      return json(200, options.relayer.info());
    }
    if (path === '/relayer/actions' && request.method === 'POST') {
      if (!options.relayer) return text(404, 'No relayer here.');
      try {
        const job = await options.relayer.submit(new TextDecoder().decode(request.body));
        return json(202, job);
      } catch (error) {
        if (error instanceof RelayRejected) return json(error.status, { error: error.message });
        return json(500, { error: 'Relayer error.' });
      }
    }
    const jobMatch = /^\/relayer\/actions\/([0-9a-f]{32})$/.exec(path);
    if (jobMatch && request.method === 'GET') {
      const job = options.relayer?.job(jobMatch[1]);
      return job ? json(200, job) : json(404, { error: 'Unknown job.' });
    }
    return text(404, 'Not found.');
  };

  const forwardRpc = async (upstream: string, body: Uint8Array): Promise<BinaryResponse> => {
    let payload: unknown;
    try {
      payload = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return json(400, rpcError(null, -32700, 'Parse error'));
    }
    const calls = Array.isArray(payload) ? payload : [payload];
    if (calls.length === 0 || calls.length > MAX_BATCH) return json(400, rpcError(null, -32600, 'Batch size not allowed'));
    for (const call of calls) {
      const problem = checkRpcCall(call);
      if (problem) {
        const id = call && typeof call === 'object' && 'id' in call ? (call as { id: unknown }).id : null;
        return json(200, Array.isArray(payload) ? calls.map((c) => rpcError(c?.id ?? null, -32601, problem)) : rpcError(id, -32601, problem));
      }
    }
    const upstreamResponse = await doFetch(upstream, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeout),
    });
    const out = await readResponseBytes(upstreamResponse, maxUpstream);
    return { status: upstreamResponse.status, headers: [['content-type', 'application/json']], body: out };
  };

  return async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', 'http://gateway.invalid');
      if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, 'ok');
      if (req.method === 'GET' && url.pathname === '/ohttp-keys') {
        res.setHeader('cache-control', 'public, max-age=300');
        return send(res, 200, keyConfig, OHTTP_KEYS_TYPE);
      }
      if (url.pathname !== '/gateway') throw new HttpError(404, 'Not found.');
      if (req.method !== 'POST') throw new HttpError(405, 'POST only.');
      if (!checkRelayToken(options.relayToken, req.headers[RELAY_TOKEN_HEADER])) throw new HttpError(403, 'Requests must come through the relay.');
      if (req.headers['content-type'] !== OHTTP_REQUEST_TYPE) throw new HttpError(415, `Expected ${OHTTP_REQUEST_TYPE}.`);
      const body = await readBody(req, maxBody);
      const key = keyList.find((candidate) => candidate.keyId === body[0]);
      if (!key) throw new HttpError(422, 'Unknown key id.');
      const { request, seal } = await decapsulateRequest(key, body).catch((error) => {
        if (error instanceof OhttpError) throw new HttpError(error.status, error.message);
        throw error;
      });
      let inner: BinaryResponse;
      try {
        inner = await route(request);
      } catch {
        inner = text(502, 'Upstream unavailable.');
      }
      return send(res, 200, await seal(inner), OHTTP_RESPONSE_TYPE);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (!res.headersSent) send(res, status, error instanceof HttpError ? error.message : 'Gateway error.');
    }
  };
}

export function checkRpcCall(call: unknown): string | null {
  if (!call || typeof call !== 'object') return 'Invalid request';
  const { method, params } = call as { method?: unknown; params?: unknown };
  if (typeof method !== 'string' || !RPC_METHOD_ALLOWLIST.has(method)) return `Method not allowed: ${String(method)}`;
  if (method === 'eth_getLogs') {
    const filter = Array.isArray(params) ? (params[0] as Record<string, unknown> | undefined) : undefined;
    if (!filter || typeof filter !== 'object') return 'eth_getLogs needs a filter';
    if ('blockHash' in filter) {
      return typeof filter.blockHash === 'string' && /^0x[0-9a-fA-F]{64}$/.test(filter.blockHash) &&
        !('fromBlock' in filter || 'toBlock' in filter) ? null : 'Invalid blockHash filter';
    }
    const from = filter.fromBlock;
    const to = filter.toBlock;
    // A matching tag denotes a single block. Mixed ranges need explicit heights.
    if (from === to && (from === 'latest' || from === 'pending' || from === 'safe' || from === 'finalized')) return null;
    if (typeof from !== 'string' || typeof to !== 'string' ||
        !/^0x[0-9a-fA-F]+$/.test(from) || !/^0x[0-9a-fA-F]+$/.test(to)) {
      return 'eth_getLogs needs numeric fromBlock and toBlock';
    }
    let span: bigint;
    try {
      span = BigInt(to) - BigInt(from);
    } catch {
      return 'eth_getLogs needs numeric fromBlock and toBlock';
    }
    if (span < 0n) return 'eth_getLogs fromBlock must not exceed toBlock';
    if (span > MAX_LOG_RANGE) return 'eth_getLogs range too large';
  }
  return null;
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

function text(status: number, message: string): BinaryResponse {
  return { status, headers: [['content-type', 'text/plain; charset=utf-8']], body: new TextEncoder().encode(message) };
}

function json(status: number, value: unknown): BinaryResponse {
  return {
    status,
    headers: [['content-type', 'application/json']],
    body: new TextEncoder().encode(JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v))),
  };
}
