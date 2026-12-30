import { createOhttpFetch, type KeyConfig } from '@usecalyx/shield-sdk';
import type { FlowRoute, TransportMode } from './flows.js';

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface HttpTransport {
  mode: TransportMode;
  route: FlowRoute;
  fetch: FetchLike;
  close(): Promise<void>;
}

export interface MixnetModule {
  setupMixTunnel(opts?: unknown): Promise<void>;
  mixFetch(input: string | URL | Request, init?: RequestInit): Promise<Response>;
  disconnectMixTunnel?: () => Promise<void> | void;
}

/**
 * Private Agent Mode transport. It always uses Nym mix-fetch and fails
 * closed: there is no silent fallback to native fetch or clearnet HTTP.
 */
export async function createPrivateTransport(options: {
  mixnet?: MixnetModule;
  setupOptions?: unknown;
} = {}): Promise<HttpTransport> {
  const mixnet =
    options.mixnet ??
    ((await import('@nymproject/mix-fetch')) as unknown as MixnetModule);

  if (typeof mixnet.setupMixTunnel !== 'function' || typeof mixnet.mixFetch !== 'function') {
    throw new Error('Nym mix-fetch module is missing setupMixTunnel/mixFetch.');
  }

  try {
    await mixnet.setupMixTunnel(options.setupOptions);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Private Agent Mode failed closed: Nym tunnel setup failed (${message}). No clearnet fallback is allowed.`);
  }

  return {
    mode: 'private',
    route: 'mixnet',
    fetch: (input, init) => mixnet.mixFetch(input, init),
    async close() {
      try {
        await mixnet.disconnectMixTunnel?.();
      } catch {
        // The Node process exits after the command; disconnect is best effort.
      }
    },
  };
}

/**
 * Explicit direct transport. Used only for documented latency baselines and
 * non-private developer runs. Agent commands default to Private Agent Mode.
 */
export function createDirectTransport(): HttpTransport {
  return {
    mode: 'direct',
    route: 'clearnet',
    fetch: (input, init) => globalThis.fetch(input, init),
    async close() {},
  };
}

/**
 * Calyx Shield transport (Tempo, Robinhood, Giwa and Elysium). Every request
 * is an Oblivious HTTP request to our gateway, sent through a relay run by someone else:
 * the relay sees this machine's IP but only ciphertext, the gateway sees the
 * request but only the relay's IP. Only URLs under `gatewayOrigin` can be
 * fetched; anything else throws, so there is no clearnet fallback.
 */
export function createShieldTransport(options: {
  relayUrl: string;
  keyConfig: KeyConfig;
  gatewayOrigin: string;
}): HttpTransport {
  const fetch = createOhttpFetch(options);
  return {
    mode: 'shield',
    route: 'ohttp',
    fetch,
    async close() {},
  };
}
