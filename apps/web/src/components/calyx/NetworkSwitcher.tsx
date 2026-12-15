'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import { SUPPORTED_CHAINS } from '@/lib/chains';
import { getContracts } from '@/lib/contracts';
import { ChainLogo } from '@/components/ChainLogo';
import { useCalyx } from './CalyxProvider';

export function NetworkSwitcher({
  compact = false,
  align = 'left',
  placement = 'down',
  className = '',
}: {
  compact?: boolean;
  align?: 'left' | 'right';
  placement?: 'up' | 'down';
  className?: string;
}) {
  const { chainId, chain, selectNetwork, switching, contracts } = useCalyx();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = chain;
  if (!current) return null;

  return (
    <div
      ref={rootRef}
      className={`cx-net-switch ${compact ? 'is-compact' : ''} ${open ? 'is-open' : ''} ${className}`.trim()}
    >
      <button
        type="button"
        className="cx-net-switch-btn"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={`${current.name} · Chain ${current.id}`}
      >
        <ChainLogo chainId={current.id} size={compact ? 18 : 24} />
        <span className="cx-net-switch-label">
          <strong>{current.name}</strong>
          {!compact && (
            <small>Chain {current.id} · {contracts?.tokenSymbol ?? 'testnet'}</small>
          )}
        </span>
        {switching ? (
          <Loader2 size={13} className="cx-spin cx-net-chevron" />
        ) : (
          <ChevronDown size={14} className="cx-net-chevron" />
        )}
      </button>

      {open && (
        <div
          className={`cx-net-menu align-${align} place-${placement}`}
          role="listbox"
          aria-label="Select testnet"
        >
          <p className="cx-net-menu-title">Testnets</p>
          {SUPPORTED_CHAINS.map((item) => {
            const active = item.id === chainId;
            const tokenSymbol = getContracts(item.id)?.tokenSymbol ?? 'testnet';
            return (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={active}
                className={active ? 'cx-net-option active' : 'cx-net-option'}
                onClick={() => {
                  setOpen(false);
                  if (!active) void selectNetwork(item.id);
                }}
              >
                <ChainLogo chainId={item.id} size={24} />
                <span className="cx-net-option-label">
                  <strong>{item.name}</strong>
                  <small>Chain {item.id} · {tokenSymbol}</small>
                </span>
                {active && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
