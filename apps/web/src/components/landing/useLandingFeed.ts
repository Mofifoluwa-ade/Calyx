'use client';

import { useEffect, useState } from 'react';
import { SUPPORTED_CHAINS } from '@/lib/chains';
import type { MarketFeed, MarketSessionJson } from '@/lib/market';
import { readSessionNotes } from '@/lib/sessionNotes';

export type LandingSession = MarketSessionJson & {
  chainId: number;
  chainName: string;
  title: string;
  description: string;
};

export type LandingFeedState = {
  loading: boolean;
  error: string | null;
  partialError: boolean;
  sessions: LandingSession[];
  heldRaw: bigint;
  heldDecimals: number;
  mixedTokens: boolean;
  tokenSymbols: string[];
  activeCount: number;
  settledCount: number;
  truncated: boolean;
};

const EMPTY: LandingFeedState = {
  loading: true,
  error: null,
  partialError: false,
  sessions: [],
  heldRaw: 0n,
  heldDecimals: 6,
  mixedTokens: false,
  tokenSymbols: [],
  activeCount: 0,
  settledCount: 0,
  truncated: false,
};

function remainingHeld(session: MarketSessionJson) {
  if (session.state === 'settled' || session.state === 'refunded') return 0n;
  const budget = BigInt(session.budgetRaw);
  const released = BigInt(session.releasedRaw);
  return budget > released ? budget - released : 0n;
}

export function useLandingFeed() {
  const [state, setState] = useState<LandingFeedState>(EMPTY);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const notes = readSessionNotes();
      const results = await Promise.all(
        SUPPORTED_CHAINS.map(async (chain) => {
          try {
            const response = await fetch(`/api/sessions?chainId=${chain.id}`);
            if (!response.ok) throw new Error('Could not read sessions.');
            return (await response.json()) as MarketFeed;
          } catch {
            return {
              chainId: chain.id,
              chainName: chain.name,
              configured: true,
              escrow: null,
              token: null,
              tokenSymbol: 'tUSD',
              decimals: 6,
              truncated: false,
              sessions: [],
              error: 'Could not read sessions from this testnet.',
            } satisfies MarketFeed;
          }
        }),
      );

      if (cancelled) return;

      const failed = results.filter((feed) => feed.error);
      const usable = results.filter((feed) => !feed.error);
      if (usable.length === 0) {
        setState({
          ...EMPTY,
          loading: false,
          error: 'The testnet feeds did not answer. Refresh once they respond.',
        });
        window.dispatchEvent(new Event('calyx:landing-feed'));
        return;
      }

      const sessions: LandingSession[] = usable.flatMap((feed) =>
        feed.sessions.map((session) => {
          const note = notes.find((item) => item.sessionId.toLowerCase() === session.sessionId.toLowerCase());
          return {
            ...session,
            chainId: feed.chainId,
            chainName: feed.chainName,
            title: note?.title || `Session ${session.sessionId.slice(0, 10)}…${session.sessionId.slice(-6)}`,
            description:
              note?.description ||
              (session.worker
                ? 'A worker is assigned. The brief itself is not stored on-chain.'
                : 'Open escrow session. The brief itself is not stored on-chain.'),
          };
        }),
      );

      sessions.sort((a, b) => Number(b.expiryTimestamp) - Number(a.expiryTimestamp));

      const symbols = [...new Set(sessions.map((session) => session.tokenSymbol))];
      const heldRaw = sessions.reduce((sum, session) => sum + remainingHeld(session), 0n);
      const decimals = sessions[0]?.decimals ?? 6;

      setState({
        loading: false,
        error: null,
        partialError: failed.length > 0,
        sessions,
        heldRaw,
        heldDecimals: decimals,
        mixedTokens: symbols.length > 1,
        tokenSymbols: symbols,
        activeCount: sessions.filter((session) => session.state === 'open' || session.state === 'claimed').length,
        settledCount: sessions.filter((session) => session.state === 'settled').length,
        truncated: usable.some((feed) => feed.truncated),
      });
      window.dispatchEvent(new Event('calyx:landing-feed'));
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
