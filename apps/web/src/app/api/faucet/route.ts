import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

const TEMPO_MODERATO = 42431;
const TEMPO_RPC = 'https://rpc.moderato.tempo.xyz';

/**
 * Proxy Tempo's official faucet so the browser can fund an address without CORS.
 * The faucet sends OUSD, pathUSD, AlphaUSD, BetaUSD and ThetaUSD on Moderato.
 */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { address?: unknown; chainId?: unknown } | null;
  const chainId = Number(body?.chainId ?? TEMPO_MODERATO);
  const address = body?.address;

  if (chainId !== TEMPO_MODERATO) {
    return Response.json({ error: 'This faucet only supports Tempo Moderato.' }, { status: 400 });
  }
  if (typeof address !== 'string' || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
    return Response.json({ error: 'Enter a valid 0x wallet address.' }, { status: 400 });
  }

  try {
    const response = await fetch(TEMPO_RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tempo_fundAddress',
        params: [address],
      }),
      cache: 'no-store',
    });
    const payload = (await response.json()) as {
      result?: string[];
      error?: { message?: string };
    };
    if (payload.error) {
      return Response.json({ error: payload.error.message ?? 'Tempo faucet failed.' }, { status: 502 });
    }
    return Response.json({ ok: true, txHashes: payload.result ?? [] });
  } catch {
    return Response.json({ error: 'Could not reach the Tempo faucet.' }, { status: 502 });
  }
}
