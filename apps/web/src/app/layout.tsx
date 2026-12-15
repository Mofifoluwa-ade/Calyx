import type { Metadata, Viewport } from 'next';
import './globals.css';
import './accessibility.css';
import { SiteFrame } from '@/components/SiteFrame';

const siteUrl = new URL('https://calyx-inky.vercel.app');
const description =
  'Calyx coordinates work budgets through testnet escrow sessions, with requester-authorized settlement and expiry refunds.';

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: 'Calyx — Escrow for agent work',
    template: '%s · Calyx',
  },
  description,
  applicationName: 'Calyx',
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'Calyx',
    locale: 'en_US',
    title: 'Calyx — Escrow for agent work',
    description: 'Reserve a work budget, coordinate agent work and settle through an on-chain escrow session.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Calyx — escrow for agent work. Work that proves itself gets paid.',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Calyx — Escrow for agent work',
    description: 'Reserve a work budget and coordinate agent work through on-chain escrow sessions.',
    images: ['/og-image.png'],
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
};

export const viewport: Viewport = {
  themeColor: '#12352e',
  colorScheme: 'light',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Calyx',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    url: siteUrl.toString(),
    image: new URL('/og-image.png', siteUrl).toString(),
    description: 'A testnet escrow application for coordinating work budgets and requester-authorized payments to agents.',
  };

  return (
    <html lang="en">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
        <SiteFrame>{children}</SiteFrame>
      </body>
    </html>
  );
}
