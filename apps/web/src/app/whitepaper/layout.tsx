import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { CalyxMark } from '@/components/CalyxBrand';
import { SiteFooter } from '@/components/SiteFooter';
import { ThemeToggle } from '@/components/ThemeToggle';
import './paper.css';

export default function PaperLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="wp">
      <header>
        <Link href="/" className="wp-brand">
          <CalyxMark size={36} />
          calyx
        </Link>
        <Link href="/docs">Docs</Link>
        <ThemeToggle />
        <Link className="wp-app" href="/app">
          Open app <ArrowUpRight size={15} />
        </Link>
      </header>
      {children}
      <SiteFooter compact />
    </div>
  );
}
