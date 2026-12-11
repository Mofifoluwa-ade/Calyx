import { NextRequest } from 'next/server';
import { DEFAULT_CHAIN, getChain } from '@/lib/chains';
import { getMarketSession, isSessionId, listMarketSessions } from '@/lib/market';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const chainParam = request.nextUrl.searchParams.get('chainId');
  const chainId = chainParam ? Number(chainParam) : DEFAULT_CHAIN.id;
  if (!Number.isInteger(chainId) || !getChain(chainId)) {
    return Response.json({ error: 'Unknown testnet.' }, { status: 400 });
  }

  const sessionId = request.nextUrl.searchParams.get('sessionId');
  if (sessionId) {
    if (!isSessionId(sessionId)) return Response.json({ error: 'Session id must be a 32-byte hex value.' }, { status: 400 });
    const one = await getMarketSession(chainId, sessionId);
    return Response.json(one);
  }

  return Response.json(await listMarketSessions(chainId));
}
