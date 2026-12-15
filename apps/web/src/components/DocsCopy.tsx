'use client';

import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

function useCopy(value: string) {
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

  return { copied, copy };
}

export function CopyInline({ value, children }: { value: string; children?: ReactNode }) {
  const { copied, copy } = useCopy(value);
  return (
    <button type="button" className="dc-copy-inline" onClick={() => void copy()} title={copied ? 'Copied' : `Copy ${value}`}>
      <code>{children ?? value}</code>
      {copied ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}

export function CodeBlock({ title, code }: { title?: string; code: string }) {
  const { copied, copy } = useCopy(code);
  return (
    <div className="dc-code">
      <div className="dc-code-bar">
        <span>{title ?? 'Terminal'}</span>
        <button type="button" onClick={() => void copy()}>
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}
