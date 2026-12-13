'use client';

import { SessionBoard } from '@/components/SessionBoard';

export default function ExplorePage() {
  return (
    <SessionBoard
      heading="Open work"
      sub="Sessions still open on the escrow. Claim is one transaction. Nothing on this list is a sample."
      onlyOpen
    />
  );
}
