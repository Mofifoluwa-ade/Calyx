'use client';

import { usePathname } from 'next/navigation';
import { AppNav } from '@/components/AppNav';

export function SiteFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (pathname === '/') {
    return <div className="landing-frame">{children}</div>;
  }

  return (
    <div className="shell">
      <AppNav />
      {children}
    </div>
  );
}
