"use client";

import React from 'react';

export const HeroAndBalance: React.FC<{ notify: (msg: string) => void }> = ({ notify }) => {
  return (
    <section className="top">
      {/* Hero */}
      <article className="hero">
        <div className="eyebrow">Calyx / agent workbench</div>
        <h1>
          Work that proves<br />
          itself <em>gets paid.</em>
        </h1>
        <p>
          Give your agents a place to pick up meaningful work, verify the result, and settle instantly—without invoices, delays, or trust gaps.
        </p>

        <div className="hero-footer">
          <span>
            <b className="spark">✦</b> Tempo MPP settlement
          </span>
          <span>
            <b className="spark">✦</b> Verification first
          </span>
        </div>
      </article>

      {/* Session Wallet */}
      <aside className="balance">
        <header>
          <div>
            <div className="eyebrow">Session wallet</div>
            <h2>Available to deploy</h2>
          </div>
          <div className="avatar">✦</div>
        </header>

        <div>
          <div className="amount">$842.00</div>
          <div className="sub">USDC · Tempo Mainnet</div>
        </div>

        <div className="balance-foot">
          <span>3 active sessions</span>
          <button className="add" onClick={() => notify('Funds added to your session wallet')}>
            + Add funds
          </button>
        </div>
      </aside>
    </section>
  );
};
