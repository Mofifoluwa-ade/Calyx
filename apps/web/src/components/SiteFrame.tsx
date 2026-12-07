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
