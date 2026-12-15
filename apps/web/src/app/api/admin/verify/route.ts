import { NextRequest, NextResponse } from 'next/server';
import { verifyMessage, type Hex } from 'viem';
import {
  ADMIN_CHALLENGE_COOKIE,
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  adminCookieBase,
  allowRateLimit,
  appendLegacyAdminCookieClear,
  clientKey,
  encodeAdminCookie,
  isAdminAddress,
  isAllowedOrigin,
  normalizeAddress,
  parseAdminMessage,
  readChallengeCookie,
  type AdminSession,
} from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 });
  }
  if (!allowRateLimit(`verify:${clientKey(request)}`, 20, 60_000)) {
    return NextResponse.json({ error: 'Too many sign-in attempts. Wait a minute and try again.' }, { status: 429 });
  }

  let body: { address?: unknown; signature?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const address = normalizeAddress(body.address);
  const signature = typeof body.signature === 'string' ? body.signature : '';
  if (!address || !/^0x[0-9a-fA-F]+$/.test(signature)) {
    return NextResponse.json({ error: 'A wallet address and signature are required.' }, { status: 400 });
  }

  const challenge = readChallengeCookie(request);
  if (!challenge) {
    return NextResponse.json({ error: 'Sign-in challenge expired. Request a new one and try again.' }, { status: 400 });
  }
  if (challenge.address.toLowerCase() !== address.toLowerCase()) {
    return NextResponse.json({ error: 'Sign-in challenge does not match this wallet.' }, { status: 400 });
  }
  if (!isAdminAddress(address)) {
    return NextResponse.json({ error: 'This wallet is not an admin.' }, { status: 403 });
  }

  const parsed = parseAdminMessage(challenge.message);
  const now = Date.now();
  const expectedHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || request.nextUrl.host;
  const expectedOrigin = request.headers.get('origin') || request.nextUrl.origin;
  if (!parsed || parsed.address.toLowerCase() !== address.toLowerCase()) {
    return NextResponse.json({ error: 'Invalid sign-in challenge.' }, { status: 400 });
  }
  if (parsed.host !== expectedHost || parsed.uri !== expectedOrigin) {
    return NextResponse.json({ error: 'Sign-in challenge origin mismatch.' }, { status: 400 });
  }
  if (parsed.issuedAt > now + 60_000 || now - parsed.issuedAt > 10 * 60 * 1000 + 60_000) {
    return NextResponse.json({ error: 'Sign-in challenge expired. Request a new one and try again.' }, { status: 400 });
  }
  if (parsed.expirationTime <= now || parsed.expirationTime > now + ADMIN_SESSION_TTL_SECONDS * 1000 + 60_000) {
    return NextResponse.json({ error: 'Sign-in challenge expiration is invalid.' }, { status: 400 });
  }

  let valid = false;
  try {
    valid = await verifyMessage({
      address,
      message: challenge.message,
      signature: signature as Hex,
    });
  } catch {
    valid = false;
  }
  if (!valid) {
    return NextResponse.json({ error: 'Signature verification failed.' }, { status: 401 });
  }

  const session: AdminSession = {
    address,
    exp: parsed.expirationTime,
    message: challenge.message,
    signature: signature as Hex,
  };
  const token = encodeAdminCookie(session);
  const response = NextResponse.json(
    { ok: true, address, expiresAt: session.exp },
    { headers: { 'cache-control': 'no-store' } },
  );
  response.cookies.set(ADMIN_CHALLENGE_COOKIE, '', { ...adminCookieBase, maxAge: 0 });
  appendLegacyAdminCookieClear(response.headers, ADMIN_CHALLENGE_COOKIE);
  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    ...adminCookieBase,
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  });
  return response;
}
