import type { FlowAudit } from './flows.js';
import type { HttpTransport } from './transport.js';

let rpcId = 1;

export function safeDestination(url: string, keepPath = false): string {
  try {
    const parsed = new URL(url);
    return keepPath ? `${parsed.host}${parsed.pathname}` : parsed.host;
  } catch {
    return 'invalid-url';
  }
}

export interface RpcCallOptions {
  audit?: FlowAudit;
  flowId?: string;
  timeoutMs?: number;
}

export async function jsonRpc<T = unknown>(
  transport: HttpTransport,
  rpcUrl: string,
  method: string,
  params: unknown[] = [],
  options: RpcCallOptions = {},
): Promise<T> {
  const started = performance.now();
  const id = rpcId++;
  const flowId = options.flowId ?? `rpc:${method}`;
  const destination = safeDestination(rpcUrl);
  const trace = process.env.CALYX_AGENT_TRACE === '1';
  try {
    const response = await transport.fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 90_000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${destination}`);
    }
    const payload = (await response.json()) as { result?: T; error?: { code?: number; message?: string } };
    if (payload.error) {
      throw new Error(`${payload.error.message ?? 'JSON-RPC error'} (${payload.error.code ?? 'unknown'})`);
    }
    const durationMs = performance.now() - started;
    if (trace) console.error(`[calyx-flow] ${method} ${destination} ok ${Math.round(durationMs)}ms`);
    options.audit?.record({
      id: flowId,
      method,
      destination,
      route: transport.route,
      durationMs,
      ok: true,
    });
    return payload.result as T;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const durationMs = performance.now() - started;
    if (trace) console.error(`[calyx-flow] ${method} ${destination} ERR ${Math.round(durationMs)}ms: ${message}`);
    options.audit?.record({
      id: flowId,
      method,
      destination,
      route: transport.route,
      durationMs,
      ok: false,
      error: message,
    });
    throw error;
  }
}

/** Audited fetch for website/API flows through the same transport. */
export async function auditedFetch(
  transport: HttpTransport,
  url: string,
  init: RequestInit = {},
  options: RpcCallOptions = {},
): Promise<Response> {
  const started = performance.now();
  const trace = process.env.CALYX_AGENT_TRACE === '1';
  try {
    const response = await transport.fetch(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(options.timeoutMs ?? 90_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${safeDestination(url, true)}`);
    const durationMs = performance.now() - started;
    if (trace) console.error(`[calyx-flow] ${init.method ?? 'GET'} ${safeDestination(url, true)} ok ${Math.round(durationMs)}ms`);
    options.audit?.record({
      id: options.flowId ?? 'api:fetch',
      method: init.method ?? 'GET',
      destination: safeDestination(url, true),
      route: transport.route,
      durationMs,
      ok: true,
    });
    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const durationMs = performance.now() - started;
    if (trace) console.error(`[calyx-flow] ${init.method ?? 'GET'} ${safeDestination(url, true)} ERR ${Math.round(durationMs)}ms: ${message}`);
    options.audit?.record({
      id: options.flowId ?? 'api:fetch',
      method: init.method ?? 'GET',
      destination: safeDestination(url, true),
      route: transport.route,
      durationMs,
      ok: false,
      error: message,
    });
    throw error;
  }
}

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

/**
 * EIP-1193 provider backed by the Calyx transport. Every viem RPC call
 * (reads, estimates, broadcasts, receipt polling) goes through this provider,
 * so Private Agent Mode never opens a second HTTP client behind our back.
 */
export function createTransportProvider(
  transport: HttpTransport,
  rpcUrl: string,
  audit?: FlowAudit,
): Eip1193Provider {
  return {
    async request({ method, params }) {
      return jsonRpc(transport, rpcUrl, method, params ?? [], { audit });
    },
  };
}
