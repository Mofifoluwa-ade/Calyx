"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const links = [
  { href: '/dashboard', label: 'Dashboard', icon: '◫' },
  { href: '/jobs', label: 'Jobs', icon: '↗' },
  { href: '/wallet', label: 'Wallet', icon: '◈' },
  { href: '/settings', label: 'Settings', icon: '⚙' },
];

export function AppNav() {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  return (
    <>
      <header className="app-nav">
        <Link href="/" className="brand">
          <div className="mark">⌁</div>
          <span>calyx</span>
        </Link>

        <nav className="nav-links" aria-label="App navigation">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive(link.href) ? 'page' : undefined}
              className={isActive(link.href) ? 'nav-link active' : 'nav-link'}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="nav-right">
          <div className="status">
            <span className="dot" />
            Online
          </div>
        </div>
      </header>

      <nav className="app-mobile-nav" aria-label="App navigation">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isActive(link.href) ? 'page' : undefined}
            className={isActive(link.href) ? 'app-mobile-link active' : 'app-mobile-link'}
          >
            <span className="app-mobile-icon" aria-hidden="true">{link.icon}</span>
            <span>{link.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
