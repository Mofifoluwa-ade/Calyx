"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/explore', label: 'Explore' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/jobs', label: 'Jobs' },
  { href: '/wallet', label: 'Wallet' },
];

export function AppNav() {
  const pathname = usePathname();

  return (
    <nav className="app-nav">
      <Link href="/" className="brand">
        <div className="mark">⌁</div>
        <span>calyx</span>
      </Link>

      <div className="nav-links">
        {links.map((l) => {
          const active = pathname === l.href || pathname.startsWith(l.href + '/');
          return (
            <Link
              key={l.href}
              href={l.href}
              className={active ? 'nav-link active' : 'nav-link'}
            >
              {l.label}
            </Link>
          );
        })}
      </div>

      <div className="nav-right">
        <Link href="/jobs/new" className="btn-primary small">
          Post a job
        </Link>
        <div className="status">
          <span className="dot" />
          Online
        </div>
      </div>
    </nav>
  );
}
