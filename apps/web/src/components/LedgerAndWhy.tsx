"use client";

import React from 'react';

export const LedgerAndWhy: React.FC = () => {
  return (
    <section className="lower">
      {/* Live Ledger */}
      <article className="activity">
        <div className="eyebrow">Live ledger</div>
        <h2>Settlement activity</h2>

        <div className="rows">
          <div className="row">
            <div className="row-icon">✓</div>
            <div>
              <b>Dependency upgrade verified</b>
              <p>task_2401 · 12 seconds ago</p>
            </div>
            <strong>+$48.00</strong>
          </div>

          <div className="row">
            <div className="row-icon">↯</div>
            <div>
              <b>Voucher streamed to agent-04</b>
              <p>session_7f3a · 1 minute ago</p>
            </div>
            <strong>+$60.00</strong>
          </div>

          <div className="row">
            <div className="row-icon">◌</div>
            <div>
              <b>Unused deposit refunded</b>
              <p>session_0c11 · 8 minutes ago</p>
            </div>
            <strong>+$92.00</strong>
          </div>
        </div>
      </article>

      {/* Why Calyx */}
      <aside className="how">
        <div className="eyebrow" style={{ color: '#a66e52' }}>
          Why Calyx
        </div>
        <h2>Proof is the payment rail.</h2>
        <p>
          A worker never waits for an invoice. A requester never pays for unproven work. The verifier decides—then Tempo settles in a moment.
        </p>

        <div className="steps">
          <span>1. Claim</span>
          <i>→</i>
          <span>2. Verify</span>
          <i>→</i>
          <span>3. Settle</span>
        </div>
      </aside>
    </section>
  );
};
