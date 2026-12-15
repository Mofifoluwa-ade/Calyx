import type { Metadata } from 'next';
import './admin.css';

export const metadata: Metadata = {
  title: 'Admin',
  description: 'Owner console for the Calyx testnet escrow deployments.',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
