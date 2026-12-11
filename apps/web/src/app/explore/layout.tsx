import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Open work',
  robots: { index: false, follow: false },
};

export default function ExploreLayout({ children }: { children: React.ReactNode }) {
  return children;
}
