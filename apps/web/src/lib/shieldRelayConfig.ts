import { hexToBytes, type Hex } from 'viem';
import { decodeKeyConfigList } from '@usecalyx/shield-sdk/ohttp';

export type ShieldRelayConfig = {
  /** Relay origin, e.g. https://relay.example (without /ohttp). */
  relayBaseUrl: string;
  /** Encapsulated request endpoint, e.g. https://relay.example/ohttp. */
  relayActionUrl: string;
  /** Gateway key config endpoint served by the relay. */
  relayKeysUrl: string;
  /** Logical origin used inside the binary HTTP request. */
  gatewayOrigin: string;
  /** Out-of-band pin, optional only on loopback. */
  pinnedKeyConfig: Hex | null;
};

function normalizeRelayBase(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  return trimmed.replace(/\/ohttp$/i, '');
}

export function localSponsorConfigured(env = settings() as Record<string, string | undefined>) {
  const config = getShieldRelayConfig(env);
  return !!config && [config.relayBaseUrl, config.gatewayOrigin].every(value =>
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(value).hostname));
}

function endpoint(value: string): URL {
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) {
    throw new Error('Invalid Shield endpoint.');
  }
  return url;
}

function settings() {
  return {
    NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL: process.env.NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL,
    NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN: process.env.NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN,
    NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG: process.env.NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG,
  };
}

/** A partial configuration must never silently select direct RPC. */
export function readRelaySettings(env: Record<string, string | undefined> = settings()) {
  const config = getShieldRelayConfig(env);
  if (!config && Object.keys(settings()).some(key => env[key]?.trim())) {
    throw Error('Invalid Shield relay configuration. Direct RPC fallback disabled.');
  }
  return config;
}

export function getShieldRelayConfig(env: Record<string, string | undefined> = settings()): ShieldRelayConfig | null {
  const rawRelay = env.NEXT_PUBLIC_CALYX_SHIELD_RELAY_URL?.trim();
  if (!rawRelay) return null;
  let relayBaseUrl: string;
  try {
    relayBaseUrl = normalizeRelayBase(rawRelay);
    endpoint(relayBaseUrl);
  } catch {
    return null;
  }
  const rawGateway = env.NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_ORIGIN?.trim();
  if (!rawGateway) return null;
  let gatewayOrigin: string;
  try {
    const gateway = endpoint(rawGateway);
    if (gateway.pathname !== '/') return null;
    gatewayOrigin = gateway.origin;
    if (gatewayOrigin === endpoint(relayBaseUrl).origin) return null;
  } catch {
    return null;
  }
  const rawPin = env.NEXT_PUBLIC_CALYX_SHIELD_GATEWAY_KEY_CONFIG?.trim();
  const pinnedKeyConfig = rawPin && /^0x[0-9a-fA-F]+$/.test(rawPin) && rawPin.length % 2 === 0
    ? (rawPin as Hex)
    : null;
  if (rawPin && !pinnedKeyConfig) return null;
  if (pinnedKeyConfig) {
    try { decodeKeyConfigList(hexToBytes(pinnedKeyConfig)); } catch { return null; }
  } else if (![relayBaseUrl, gatewayOrigin].every(value =>
    ['localhost', '127.0.0.1', '[::1]'].includes(endpoint(value).hostname))) return null;
  return {
    relayBaseUrl,
    relayActionUrl: `${relayBaseUrl}/ohttp`,
    relayKeysUrl: `${relayBaseUrl}/ohttp-keys`,
    gatewayOrigin,
    pinnedKeyConfig,
  };
}
