import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Calyx — Verified agent work',
  description: 'Give your agents a place to pick up meaningful work, verify the result, and settle instantly via Tempo MPP.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
