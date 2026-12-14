'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, Check, Copy, Inbox } from 'lucide-react';
import type { MarketSessionJson } from '@/lib/market';
import { CalyxMark } from '@/components/CalyxBrand';
import {
  STATUS_LABEL,
  STATUS_TONE,
  expiryLabel,
  relativeExpiry,
  shortAddress,
  shortId,
} from './utils';

export function StatusPill({ status }: { status: MarketSessionJson['state'] }) {
  return <span className={`cx-pill ${STATUS_TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button
      type="button"
      className={copied ? 'cx-copy done' : 'cx-copy'}
      onClick={() => void copy()}
      aria-label={copied ? 'Copied' : label}
      title={copied ? 'Copied' : label}
    >
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}

export function HashLink({
  value,
  display,
  label = 'Copy value',
}: {
  value: string;
  display?: string;
  label?: string;
}) {
  return (
    <span className="cx-hash">
      <code title={value}>{display ?? shortId(value)}</code>
      <CopyButton value={value} label={label} />
    </span>
  );
}

export function SessionTicket({
  session,
  title,
  description,
  chainId,
  index,
}: {
  session: MarketSessionJson;
  title?: string;
  description?: string;
  chainId: number;
  index: number;
}) {
  const displayTitle = title || `Session ${shortId(session.sessionId)}`;
  const subtitle = description
    || (session.worker
      ? `Worker ${shortAddress(session.worker)} is assigned. The brief itself is not stored on-chain.`
      : 'Open escrow session. The brief itself is not stored on-chain.');

  return (
    <Link href={`/app/work/${session.sessionId}?chain=${chainId}`} className="cx-ticket">
      <div className="cx-ticket-stub" aria-hidden="true">
        <span className="cx-ticket-stub-mark"><CalyxMark size={20} /></span>
        <small>{String(index + 1).padStart(2, '0')}</small>
      </div>

      <div className="cx-ticket-body">
        <div className="cx-ticket-titleline">
          <StatusPill status={session.state} />
          {session.state !== 'settled' && session.state !== 'refunded' && (
            <span className="cx-tag">{relativeExpiry(session)}</span>
          )}
        </div>
        <h3 className="cx-ticket-title">{displayTitle}</h3>
        <p className="cx-ticket-sub">{subtitle}</p>
        <div className="cx-ticket-meta">
          <span>From {shortAddress(session.requester)}</span>
          <span>{session.worker ? `To ${shortAddress(session.worker)}` : 'No worker yet'}</span>
          <span>{expiryLabel(session)}</span>
        </div>
      </div>

      <div className="cx-ticket-side">
        <span className="cx-ticket-amount">{session.budget}</span>
        <span className="cx-ticket-amount-label">{session.tokenSymbol} budget</span>
        {session.releasedRaw !== '0' && (
          <span className="cx-ticket-released">{session.released} released</span>
        )}
      </div>

      <span className="cx-ticket-arrow" aria-hidden="true"><ArrowUpRight size={15} /></span>
    </Link>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="cx-empty">
      <span className="cx-empty-mark" aria-hidden="true">{icon ?? <Inbox size={19} />}</span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  unit,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  sub: string;
  unit?: string;
  icon?: React.ReactNode;
}) {
  return (
    <article className="cx-stat">
      <span className="cx-stat-label">{icon}{label}</span>
      <div className="cx-stat-value">{value}{unit && <small>{unit}</small>}</div>
      <span className="cx-stat-sub">{sub}</span>
    </article>
  );
}
