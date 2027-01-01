import { NextRequest, NextResponse } from 'next/server';
import { ACTIVITY_EVENT_TYPES, type ActivityEventType } from '@/lib/activityTypes';
import { allowRateLimit, clientKey, readSessionCookie } from '@/lib/adminAuth';
import { getActivitySnapshot, recordActivity } from '@/lib/activityStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_TYPES = new Set<string>(ACTIVITY_EVENT_TYPES);
const VISITOR_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const SESSION_REF_RE = /^0x[a-fA-F0-9]{64}$/;

function cleanString(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
}

/** Server-side backstop for the browser check: honour GPC and DNT headers. */
function requestOptsOut(request: NextRequest) {
  return request.headers.get('sec-gpc') === '1' || request.headers.get('dnt') === '1';
}

export async function POST(request: NextRequest) {
  if (requestOptsOut(request)) {
    return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  }
  if (!allowRateLimit(`activity:${clientKey(request)}`, 240, 60_000)) {
    return new Response(null, { status: 204 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const visitorId = typeof body.visitorId === 'string' && VISITOR_RE.test(body.visitorId) ? body.visitorId : null;
  const type = typeof body.type === 'string' && ALLOWED_TYPES.has(body.type) ? (body.type as ActivityEventType) : null;
  const path = typeof body.path === 'string' && body.path.startsWith('/')
    ? (body.path.split(/[?#]/)[0] || '/').slice(0, 200)
    : '/';
  if (!visitorId || !type) {
    return NextResponse.json({ error: 'A valid visitor and activity type are required.' }, { status: 400 });
  }

  // Wallet addresses, titles, referrers and user agents are never stored, even
  // if an older client still sends them: only a connected flag is kept.
  const walletConnected = body.walletConnected === true
    || (typeof body.wallet === 'string' && body.wallet.length > 0);
  const chainId = typeof body.chainId === 'number' && Number.isInteger(body.chainId) ? body.chainId : undefined;
  const ref = typeof body.ref === 'string' && SESSION_REF_RE.test(body.ref) ? body.ref : undefined;

  await recordActivity({
    visitorId,
    type,
    path,
    walletConnected,
    chainId,
    label: cleanString(body.label, 120),
    ref,
  });

  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}

export async function GET(request: NextRequest) {
  const session = await readSessionCookie(request);
  if (!session) {
    return NextResponse.json(
      { error: 'Admin sign-in required.' },
      { status: 401, headers: { 'cache-control': 'no-store' } },
    );
  }
  try {
    return NextResponse.json(await getActivitySnapshot(), {
      headers: { 'cache-control': 'no-store' },
    });
  } catch (error) {
    console.error('[calyx-activity] snapshot failed:', error);
    return NextResponse.json(
      { error: 'Could not read site activity from Redis. Check KV_REST_API_URL / KV_REST_API_TOKEN (or the UPSTASH_REDIS_REST_* pair) and redeploy.' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
