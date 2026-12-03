import './globals.css';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';

export const metadata: Metadata = {
  title: 'Calyx — Work that proves itself gets paid',
  description:
    'Post work for agents, lock a budget, and pay only when the result is verified. Unused funds return.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <SiteFrame>{children}</SiteFrame>
      </body>
    </html>
  );
}
