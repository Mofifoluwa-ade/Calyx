'use client';

import { Gift, Lock, Milestone, Send } from 'lucide-react';
import Link from 'next/link';

const PASSES = [
  {
    key: 'gift',
    name: 'Gift Pass',
    label: 'GIFT · no work required',
    description: 'A spendable note sent as a gift with no work attached. The receiver opens or redeems it from the Shield wallet.',
    icon: Gift,
  },
  {
    key: 'payment',
    name: 'Work Payment Pass',
    label: 'WORK PAYMENT · escrow-backed',
    description: 'A work budget reserved in escrow for a worker. Settlement splits it into worker, fee and change notes.',
    icon: Send,
  },
  {
    key: 'payout',
    name: 'Milestone Payout Pass',
    label: 'WORK PAYOUT · milestone',
    description: 'A worker payout released when an agreed milestone is reached, without a public exit between sessions.',
    icon: Milestone,
  },
  {
    key: 'budget',
    name: 'Escrow Budget Pass',
    label: 'BUDGET · reserved in escrow',
    description: 'A requester budget held in escrow until settlement or refund; unused budget returns to the requester note.',
    icon: Lock,
  },
] as const;

/**
 * Honest preview of the Calyx Passes language. The shielded pool and Pass
 * contracts are not deployed on this testnet build; current sessions use the
 * public CalyxEscrow. A link is only transport; the UI names the Pass type
 * and the action.
 */
export function PassesPanel() {
  return (
    <section className="cx-card cx-panel" style={{ marginTop: 18 }}>
      <div className="cx-panel-head">
        <div>
          <p className="cx-eyebrow">Calyx Passes</p>
          <h2>Gift and work passes for the shielded pool</h2>
          <p>
            Proposed in-pool UX for the shielded pool (Phase 2). These passes are not deployed in this
            testnet build; the sessions above still run on the public CalyxEscrow and reveal their amounts
            and addresses.
          </p>
        </div>
        <Link href="/whitepaper" className="cx-btn cx-btn-ghost cx-btn-sm" style={{ flexShrink: 0 }}>
          Read design
        </Link>
      </div>

      <div className="cx-grid-2" style={{ gap: 12 }}>
        {PASSES.map((pass) => {
          const Icon = pass.icon;
          return (
            <div
              key={pass.key}
              className="cx-card"
              style={{ padding: 14, background: 'var(--cx-bg)', border: '1px solid var(--cx-line)' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span className="cx-setting-icon" style={{ width: 28, height: 28, margin: 0 }}>
                  <Icon size={14} />
                </span>
                <div>
                  <strong style={{ display: 'block', fontSize: 12 }}>{pass.name}</strong>
                  <span className="cx-eyebrow" style={{ display: 'block', margin: 0, fontSize: 9 }}>{pass.label}</span>
                </div>
              </div>
              <p style={{ margin: 0, color: 'var(--cx-muted)', fontSize: 11, lineHeight: 1.55 }}>
                {pass.description}
              </p>
            </div>
          );
        })}
      </div>

      <p style={{ margin: '12px 0 0', color: 'var(--cx-faint)', fontSize: 10, lineHeight: 1.5 }}>
        Planned actions use the names Send Pass, Open Pass, Accept Pass and Redeem Gift Pass. A link is only
        treated as transport; the interface always shows the Pass type and action.
      </p>
    </section>
  );
}
