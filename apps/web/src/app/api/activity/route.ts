import { NextRequest, NextResponse } from 'next/server';
import { ACTIVITY_EVENT_TYPES, type ActivityEventType } from '@/lib/activityTypes';
import { allowRateLimit, clientKey, readSessionCookie } from '@/lib/adminAuth';
import { getActivitySnapshot, recordActivity } from '@/lib/activityStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_TYPES = new Set<string>(ACTIVITY_EVENT_TYPES);
const VISITOR_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

function cleanString(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
}

export async function POST(request: NextRequest) {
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
  const path = typeof body.path === 'string' && body.path.startsWith('/') ? body.path.slice(0, 200) : '/';
  if (!visitorId || !type) {
    return NextResponse.json({ error: 'A valid visitor and activity type are required.' }, { status: 400 });
  }

  const wallet = typeof body.wallet === 'string' && ADDRESS_RE.test(body.wallet) ? body.wallet : undefined;
  const chainId = typeof body.chainId === 'number' && Number.isInteger(body.chainId) ? body.chainId : undefined;

  await recordActivity({
    visitorId,
    type,
    path,
    title: cleanString(body.title, 160),
    wallet,
    chainId,
    label: cleanString(body.label, 120),
    ref: cleanString(body.ref, 120),
    userAgent: cleanString(request.headers.get('user-agent'), 240),
    referrer: cleanString(body.referrer, 300),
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
  return NextResponse.json(await getActivitySnapshot(), {
    headers: { 'cache-control': 'no-store' },
  });
}
