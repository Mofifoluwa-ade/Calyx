'use client';

import { usePathname } from 'next/navigation';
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

  // The /app section owns its own rail, top bar and design system.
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
      <div className="shell">{children}</div>
      <WalletPickerHost />
    </>
  );
}
