import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  adminCookieBase,
  appendLegacyAdminCookieClear,
  isAllowedOrigin,
  readSessionCookie,
} from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const session = await readSessionCookie(request);
  if (!session) {
    return NextResponse.json(
      { authenticated: false },
      { status: 401, headers: { 'cache-control': 'no-store' } },
    );
  }
  const response = NextResponse.json(
    { authenticated: true, address: session.address, expiresAt: session.exp },
    { headers: { 'cache-control': 'no-store' } },
  );
  // Re-issue the session cookie at path=/ so it is also sent to /api/activity.
  // This migrates sessions created before the site-activity view shared cookies.
  const rawToken = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (rawToken) {
    const maxAge = Math.max(1, Math.floor((session.exp - Date.now()) / 1000));
    response.cookies.set(ADMIN_SESSION_COOKIE, rawToken, { ...adminCookieBase, maxAge });
  }
  return response;
}

export async function DELETE(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  response.cookies.set(ADMIN_SESSION_COOKIE, '', { ...adminCookieBase, maxAge: 0 });
  appendLegacyAdminCookieClear(response.headers, ADMIN_SESSION_COOKIE);
  return response;
}
