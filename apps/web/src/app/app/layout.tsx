import type { Metadata } from 'next';
import './calyx-app.css';
import './shield/shield.css';
import { CalyxProvider } from '@/components/calyx/CalyxProvider';
import { CalyxShell } from '@/components/calyx/CalyxShell';

export const metadata: Metadata = {
  title: 'App',
  description: 'Open, claim and settle testnet escrow sessions with Calyx.',
  robots: { index: false, follow: false },
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <CalyxProvider>
      <CalyxShell>{children}</CalyxShell>
    </CalyxProvider>
  );
}
