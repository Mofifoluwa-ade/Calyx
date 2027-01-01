import { notFound } from 'next/navigation';
import { ShieldView } from '@/components/calyx/ShieldView';

export const dynamicParams = false;
export function generateStaticParams() {
  return ['payments', 'escrow', 'proofs', 'recovery'].map(section => ({ section }));
}

export default function Page({ params: { section } }: { params: { section: string } }) {
  if (section !== 'payments' && section !== 'escrow' && section !== 'proofs' && section !== 'recovery') notFound();
  return <ShieldView section={section} />;
}
