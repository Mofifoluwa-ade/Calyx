import type { Metadata } from 'next';
import './calyx-app.css';
import { CalyxProvider } from '@/components/calyx/CalyxProvider';
import { CalyxShell } from '@/components/calyx/CalyxShell';

export const metadata: Metadata = {
  title: 'Console',
  description: 'Open, claim and settle testnet escrow sessions with Calyx.',
  robots: { index: false, follow: false },
};

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <CalyxProvider>
      <CalyxShell>{children}</CalyxShell>
    </CalyxProvider>
  );
}
