"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Briefcase, LayoutDashboard, Settings, Wallet } from 'lucide-react';

const links = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/jobs', label: 'Jobs', icon: Briefcase },
  { href: '/wallet', label: 'Wallet', icon: Wallet },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppNav() {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');

  return (
    <>
      <header className="app-nav">
        <Link href="/" className="brand">
          <div className="mark" aria-hidden="true">⌁</div>
          <span>calyx</span>
        </Link>

        <nav className="nav-links" aria-label="App navigation">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive(link.href) ? 'page' : undefined}
                className={isActive(link.href) ? 'nav-link active' : 'nav-link'}
              >
                <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="nav-right">
          <div className="status">
            <span className="dot" />
            Testnet
          </div>
        </div>
      </header>

      <nav className="app-mobile-nav" aria-label="App navigation">
        {links.map((link) => {
          const Icon = link.icon;
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={isActive(link.href) ? 'page' : undefined}
              className={isActive(link.href) ? 'app-mobile-link active' : 'app-mobile-link'}
            >
              <span className="app-mobile-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.8} /></span>
              <span>{link.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
