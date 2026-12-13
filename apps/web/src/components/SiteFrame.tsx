'use client';

import { usePathname } from 'next/navigation';
import { AppNav } from '@/components/AppNav';
import { WalletPickerHost } from '@/components/WalletPicker';

export function SiteFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (pathname === '/') {
    return (
      <>
        <div className="landing-frame">{children}</div>
        <WalletPickerHost />
      </>
    );
  }

  // The /app console owns its own rail, top bar and design system.
  if (pathname === '/app' || pathname.startsWith('/app/')) {
    return (
      <>
        {children}
        <WalletPickerHost />
      </>
    );
  }

  return (
    <>
      <div className="shell">
        <AppNav />
        {children}
      </div>
      <WalletPickerHost />
    </>
  );
}
