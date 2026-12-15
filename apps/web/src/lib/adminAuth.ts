import type { NextRequest } from 'next/server';
import { verifyMessage, type Address, type Hex } from 'viem';
import { VERIFIED_DEPLOYMENTS } from './deployments';

export const ADMIN_CHALLENGE_COOKIE = 'calyx_admin_challenge';
export const ADMIN_SESSION_COOKIE = 'calyx_admin_session';
export const ADMIN_CHALLENGE_TTL_MS = 10 * 60 * 1000;
export const ADMIN_SESSION_TTL_SECONDS = 8 * 60 * 60;

export type AdminChallenge = {
  address: Address;
  exp: number;
  message: string;
};

export type AdminSession = {
  address: Address;
  exp: number;
  message: string;
  signature: Hex;
};

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

/**
 * Admin wallets. CALYX_ADMIN_ADDRESSES (comma-separated) overrides this list;
 * otherwise the verified contract owner(s) are the admins.
 */
export function adminAddresses(): Address[] {
  const configured = (process.env.CALYX_ADMIN_ADDRESSES ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value): value is Address => ADDRESS_RE.test(value));
  if (configured.length > 0) return configured;

  const owners = Object.values(VERIFIED_DEPLOYMENTS)
    .map((deployment) => deployment?.owner)
    .filter((value): value is Address => Boolean(value && ADDRESS_RE.test(value)));
  return [...new Set(owners.map((address) => address))];
}

export function isAdminAddress(address: string) {
  const target = address.toLowerCase();
  return adminAddresses().some((allowed) => allowed.toLowerCase() === target);
}

export function normalizeAddress(value: unknown): Address | null {
  if (typeof value !== 'string' || !ADDRESS_RE.test(value)) return null;
  return value as Address;
}

/**
 * Stateless cookie encoding. The security comes from the admin wallet signature
 * stored in the session cookie, not from a server secret: every session read
 * verifies the signed message with viem, so a forged cookie cannot authenticate.
 */
export function encodeAdminCookie(payload: AdminChallenge | AdminSession): string {
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

export function decodeAdminCookie<T>(value: string | undefined | null): T | null {
  if (!value) return null;
  try {
    const payload = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
    if (!payload || typeof payload !== 'object') return null;
    return payload;
  } catch {
    return null;
  }
}

export function createChallenge(address: Address, origin: string, host: string) {
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);
  const nonce = [...nonceBytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const issuedAt = new Date();
  const exp = issuedAt.getTime() + ADMIN_CHALLENGE_TTL_MS;
  const sessionExp = issuedAt.getTime() + ADMIN_SESSION_TTL_SECONDS * 1000;
  const message = [
    `${host} wants you to sign in with your wallet to the Calyx admin console.`,
    '',
    `Address: ${address}`,
    `URI: ${origin}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt.toISOString()}`,
    `Expiration Time: ${new Date(sessionExp).toISOString()}`,
  ].join('\n');
  const challenge: AdminChallenge = { address, exp, message };
  return { challenge, nonce, exp };
}

export function readChallengeCookie(request: NextRequest): AdminChallenge | null {
  const challenge = decodeAdminCookie<AdminChallenge>(request.cookies.get(ADMIN_CHALLENGE_COOKIE)?.value);
  if (!challenge) return null;
  if (!ADDRESS_RE.test(challenge.address)) return null;
  if (typeof challenge.message !== 'string' || typeof challenge.exp !== 'number') return null;
  if (challenge.exp <= Date.now()) return null;
  return challenge;
}

export async function readSessionCookie(request: NextRequest): Promise<AdminSession | null> {
  const session = decodeAdminCookie<AdminSession>(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
  if (!session || typeof session !== 'object') return null;
  if (!ADDRESS_RE.test(session.address)) return null;
  if (typeof session.exp !== 'number' || session.exp <= Date.now()) return null;
  if (typeof session.message !== 'string' || typeof session.signature !== 'string') return null;
  if (!isAdminAddress(session.address)) return null;
  try {
    const valid = await verifyMessage({
      address: session.address,
      message: session.message,
      signature: session.signature,
    });
    return valid ? session : null;
  } catch {
    return null;
  }
}

export const adminCookieBase = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/',
};

export function appendLegacyAdminCookieClear(headers: Headers, name: string) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  headers.append('set-cookie', `${name}=; Path=/api/admin; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
}

export function isAllowedOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return process.env.NODE_ENV !== 'production';
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = [request.headers.get('host'), request.headers.get('x-forwarded-host')]
    .filter(Boolean)
    .flatMap((value) => String(value).split(',').map((part) => part.trim()));
  return hosts.includes(originHost);
}

const buckets = new Map<string, { count: number; resetAt: number }>();

/** Best-effort in-memory rate limiting for admin auth routes. */
export function allowRateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  if (buckets.size > 500) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= max) return false;
  bucket.count += 1;
  return true;
}

export function clientKey(request: NextRequest) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')
    || 'local';
}
