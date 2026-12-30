'use client';

import { useEffect, useRef } from 'react';
import { drawPaper } from './paper';

export function Paper({ kind }: { kind: 'hero' | 'step' | 'panel' | 'row' }) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    let last = '';
    const draw = () => {
      const next = `${host.offsetWidth}x${host.offsetHeight}`;
      if (next === last) return;
      last = next;
      drawPaper(host);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(host);
    window.addEventListener('resize', draw);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', draw);
    };
  }, [kind]);

  return (
    <svg className="paper" ref={ref} aria-hidden="true">
      <path />
    </svg>
  );
}
