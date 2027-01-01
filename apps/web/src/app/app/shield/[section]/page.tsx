import { notFound, redirect } from 'next/navigation';

export const dynamicParams = false;
export function generateStaticParams() {
  return ['payments', 'escrow', 'proofs', 'recovery'].map(section => ({ section }));
}

export default function Page({ params: { section } }: { params: { section: string } }) {
  if (section !== 'payments' && section !== 'escrow' && section !== 'proofs' && section !== 'recovery') notFound();
  redirect({
    payments: '/app/wallet?view=payments',
    recovery: '/app/wallet?view=recovery',
    escrow: '/app/new?view=milestones',
    proofs: '/app/work?view=proofs',
  }[section]);
}
