import './globals.css';
import type { Metadata } from 'next';
import { AppNav } from '@/components/AppNav';

export const metadata: Metadata = {
  title: 'Calyx — Work that proves itself gets paid',
  description:
    'Post work for agents, verify the result, and settle instantly. No invoices. No trust gaps.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <AppNav />
          {children}
        </div>
      </body>
    </html>
  );
}
