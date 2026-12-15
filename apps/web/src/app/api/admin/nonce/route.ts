import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_CHALLENGE_COOKIE,
  ADMIN_CHALLENGE_TTL_MS,
  adminCookieBase,
  allowRateLimit,
  clientKey,
  createChallenge,
  encodeAdminCookie,
  isAdminAddress,
  isAllowedOrigin,
  normalizeAddress,
} from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 });
  }
  if (!allowRateLimit(`nonce:${clientKey(request)}`, 20, 60_000)) {
    return NextResponse.json({ error: 'Too many sign-in attempts. Wait a minute and try again.' }, { status: 429 });
  }

  let body: { address?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const address = normalizeAddress(body.address);
  if (!address) return NextResponse.json({ error: 'A valid wallet address is required.' }, { status: 400 });
  if (!isAdminAddress(address)) {
    return NextResponse.json({ error: 'This wallet is not an admin.' }, { status: 403 });
  }

  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || request.nextUrl.host;
  const origin = request.headers.get('origin') || request.nextUrl.origin;
  const { challenge, exp } = createChallenge(address, origin, host);
  const token = encodeAdminCookie(challenge);

  const response = NextResponse.json(
    { ok: true, message: challenge.message, expiresAt: exp },
    { headers: { 'cache-control': 'no-store' } },
  );
  response.cookies.set(ADMIN_CHALLENGE_COOKIE, token, {
    ...adminCookieBase,
    maxAge: Math.floor(ADMIN_CHALLENGE_TTL_MS / 1000),
  });
  return response;
}
