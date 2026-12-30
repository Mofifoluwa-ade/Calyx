import type { Metadata } from 'next';
import { LandingView } from '@/components/LandingView';

export const metadata: Metadata = {
  title: 'Calyx — Work that proves itself gets paid',
  alternates: { canonical: '/' },
};

export default function LandingPage() {
  return <LandingView />;
}
