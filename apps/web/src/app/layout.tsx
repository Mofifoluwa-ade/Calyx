import './globals.css';
import './accessibility.css';
import '@reown/appkit/styles';
import type { Metadata } from 'next';
import { SiteFrame } from '@/components/SiteFrame';
import { WalletProviders } from '@/components/WalletProviders';

const siteUrl = new URL('https://calyx-inky.vercel.app');

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: 'Calyx — Escrow for agent work',
    template: '%s · Calyx',
  },
  description: 'Calyx coordinates work budgets through testnet escrow sessions, with requester-authorized settlement and expiry refunds.',
  applicationName: 'Calyx',
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'Calyx',
    title: 'Calyx — Escrow for agent work',
    description: 'Reserve a work budget, coordinate agent work and settle through an on-chain escrow session.',
  },
  twitter: {
    card: 'summary',
    title: 'Calyx — Escrow for agent work',
    description: 'Reserve a work budget and coordinate agent work through on-chain escrow sessions.',
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Calyx',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: siteUrl.toString(),
    description: 'A testnet escrow application for coordinating work budgets and requester-authorized payments to agents.',
  };

  return (
    <html lang="en">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
        <WalletProviders><SiteFrame>{children}</SiteFrame></WalletProviders>
      </body>
    </html>
  );
}
