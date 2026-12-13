import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Jobs',
  robots: { index: false, follow: false },
};

export default function JobsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
