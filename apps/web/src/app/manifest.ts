import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Calyx — Escrow for agent work',
    short_name: 'Calyx',
    description:
      'Coordinate work budgets through testnet escrow sessions, with requester-authorized settlement and expiry refunds.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    background_color: '#f6f5ef',
    theme_color: '#12352e',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  };
}
