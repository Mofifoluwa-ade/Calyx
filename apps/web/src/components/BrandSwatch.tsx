'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export type BrandSwatchColor = {
  name: string;
  hex: string;
  rgb: string;
  role: string;
};

export function BrandSwatch({ color }: { color: BrandSwatchColor }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(color.hex);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className="br-swatch">
      <button
        type="button"
        className="br-swatch-chip"
        style={{ background: color.hex }}
        onClick={() => void copy()}
        aria-label={`Copy ${color.name} hex ${color.hex}`}
        title={`Copy ${color.hex}`}
      >
        <span
          className="br-copy-tag"
          style={copied ? { opacity: 1, transform: 'none' } : undefined}
        >
          {copied ? <Check size={11} /> : <Copy size={11} />}
          {copied ? 'Copied' : 'Copy hex'}
        </span>
      </button>
      <div className="br-swatch-meta">
        <div className="br-swatch-name">
          <strong>{color.name}</strong>
          <span>{color.role}</span>
        </div>
        <div className="br-swatch-values">
          <code>{color.hex}</code>
          <span>RGB {color.rgb}</span>
        </div>
      </div>
    </article>
  );
}
