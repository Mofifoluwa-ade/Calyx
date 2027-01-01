'use client';

import { Eye, ShieldCheck } from 'lucide-react';
import { shieldRelayConfigured } from '@/lib/shield';
import { useCalyx } from './CalyxProvider';

/** A worker identity preference only. It never changes requester funding or existing claims. */
export function ClaimMethod({ disabled = false }: { disabled?: boolean }) {
  const { chainId, directClaims, setDirectClaims, shieldKeys } = useCalyx();
  if (chainId === 97) return null;
  return <div className="cx-claim-method">
    <div>
      <strong>Claim work with</strong>
      <p aria-live="polite">{directClaims
        ? 'Your connected address will appear on new claims. The payout amount is public.'
        : !shieldRelayConfigured()
          ? 'Shield relay unavailable. Select Public wallet to claim with your connected address.'
          : `A new worker address for each job. Payout amounts are public. ${shieldKeys ? 'Keys unlocked.' : 'Unlock when you claim.'}`}</p>
    </div>
    <div className="cx-route-switch" role="group" aria-label="Worker address for new claims">
      <button type="button" disabled={disabled} aria-pressed={!directClaims} onClick={() => setDirectClaims(false)}>
        <ShieldCheck size={15} /> Shield
      </button>
      <button type="button" disabled={disabled} aria-pressed={directClaims} onClick={() => setDirectClaims(true)}>
        <Eye size={15} /> Public wallet
      </button>
    </div>
  </div>;
}
