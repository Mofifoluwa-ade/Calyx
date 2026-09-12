import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Calyx | Autonomous Agent Work & Session Settlement on Tempo',
  description: 'Machine Payments Protocol (MPP) Session Intents for AI agent labor and code-fix verification on Tempo L1',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-slate-950 text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
