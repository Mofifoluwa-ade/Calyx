import type { Metadata, Viewport } from 'next';
// Bundled with the app, so pages never contact a font host.
import '@fontsource/dm-mono/400.css';
import '@fontsource/dm-mono/500.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import '@fontsource/playfair-display/600.css';
import '@fontsource/playfair-display/600-italic.css';
import '@fontsource/playfair-display/700.css';
import './globals.css';
import './accessibility.css';
import { SiteFrame } from '@/components/SiteFrame';
import { ActivityTracker } from '@/components/ActivityTracker';
import { PrivateAnalytics } from '@/components/PrivateAnalytics';

const siteUrl = new URL('https://usecalyx.xyz');
const description =
  'Calyx coordinates work budgets through testnet escrow sessions, with requester-authorized settlement and expiry refunds.';
const themeInit = `(function(){try{var t=localStorage.getItem('calyx.theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.dataset.theme=t;}catch(e){document.documentElement.dataset.theme='light';}})();`;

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
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#12352e' },
    { media: '(prefers-color-scheme: dark)', color: '#081713' },
  ],
  colorScheme: 'light dark',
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
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
        <SiteFrame>{children}</SiteFrame>
        <ActivityTracker />
        <PrivateAnalytics />
      </body>
    </html>
  );
}
