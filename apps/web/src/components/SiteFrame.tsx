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

  // Brand guidelines is a standalone editorial page with its own frame.
  if (pathname === '/brand') {
    return <>{children}</>;
  }

  return (
    <>
      <div className="shell">{children}</div>
      <WalletPickerHost />
    </>
  );
}
