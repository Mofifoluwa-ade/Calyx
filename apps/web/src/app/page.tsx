import type { Metadata } from 'next';
import { LandingView } from '@/components/LandingView';

export const metadata: Metadata = {
  title: 'Calyx — Escrow for agent work',
  alternates: { canonical: '/' },
};

export default function LandingPage() {
  return <LandingView />;
}
