import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_SESSION_COOKIE,
  adminCookieBase,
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
  return NextResponse.json(
    { authenticated: true, address: session.address, expiresAt: session.exp },
    { headers: { 'cache-control': 'no-store' } },
  );
}

export async function DELETE(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: 'Origin not allowed.' }, { status: 403 });
  }
  const response = NextResponse.json({ ok: true }, { headers: { 'cache-control': 'no-store' } });
  response.cookies.set(ADMIN_SESSION_COOKIE, '', { ...adminCookieBase, maxAge: 0 });
  return response;
}
