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

  // Brand guidelines, docs and whitepaper are standalone editorial pages with their own frames.
  if (pathname === '/brand' || pathname === '/docs' || pathname === '/whitepaper') {
    return <>{children}</>;
  }

  // Owner-only admin console. Standalone frame; never linked from public nav or footer.
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return (
      <>
        {children}
        <WalletPickerHost />
      </>
    );
  }

  // Unknown routes render the standalone 404 page without the legacy shell wrapper.
  return (
    <>
      {children}
      <WalletPickerHost />
    </>
  );
}
