'use client';

import Link from 'next/link';
import { CalyxMark } from '@/components/CalyxBrand';
import { useState } from 'react';
import { Check, Copy, Inbox } from 'lucide-react';
import type { MarketSessionJson } from '@/lib/market';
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
      {copied ? <Check size={16} /> : <Copy size={16} />}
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
  /** Position in the list, printed on the stub. */
  index: number;
}) {
  const displayTitle = title || `Session ${shortId(session.sessionId)}`;
  const subtitle = description
    || (session.state === 'open'
      ? 'Waiting for a worker. The brief is not stored on-chain.'
      : 'The written brief is not stored on-chain.');

  return (
    <Link href={`/app/work/${session.sessionId}?chain=${chainId}`} className="cx-slip cx-ticket">
      <div className="cx-part cx-part-mark" aria-hidden="true">
        <CalyxMark size={34} />
        <small>{String(index + 1).padStart(2, '0')}</small>
      </div>

      <div className="cx-part cx-part-body">
        <div className="cx-ticket-titleline">
          <StatusPill status={session.state} />
          {(session.state === 'open' || session.state === 'claimed') && (
            <span className="cx-ticket-left">{relativeExpiry(session)}</span>
          )}
        </div>
        <h3 className="cx-ticket-title">{displayTitle}</h3>
        <p className="cx-ticket-sub">{subtitle}</p>
        <div className="cx-ticket-meta">
          <span>From <span className="cx-mono">{shortAddress(session.requester)}</span></span>
          <span>{session.worker ? <>To <span className="cx-mono">{shortAddress(session.worker)}</span></> : 'No worker yet'}</span>
          <span>{session.state === 'open' || session.state === 'claimed' ? 'Expires' : 'Expiry'} {expiryLabel(session)}</span>
        </div>
      </div>

      <div className="cx-part cx-part-end">
        <span className="cx-ticket-amount">{session.budget}</span>
        <span className="cx-ticket-amount-label">{session.tokenSymbol} budget</span>
        {session.releasedRaw !== '0' && (
          <span className="cx-ticket-released">{session.released} released</span>
        )}
      </div>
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
}: {
  label: string;
  value: React.ReactNode;
  sub: string;
  unit?: string;
}) {
  return (
    <article className="cx-stat">
      <span className="cx-stat-label">{label}</span>
      <div className="cx-stat-value">{value}{unit && <small>{unit}</small>}</div>
      <span className="cx-stat-sub">{sub}</span>
    </article>
  );
}
