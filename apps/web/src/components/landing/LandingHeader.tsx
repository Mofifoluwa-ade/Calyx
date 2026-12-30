'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ThemeToggle } from '@/components/ThemeToggle';

const MOBILE_NAV = '(max-width: 639px)';

export function LandingHeader() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const linksRef = useRef<HTMLUListElement>(null);
  const scrollYRef = useRef(0);

  useEffect(() => {
    if (!open) return;

    scrollYRef.current = window.scrollY;
    const button = buttonRef.current;
    const { body } = document;
    body.style.position = 'fixed';
    body.style.top = `-${scrollYRef.current}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';

    const firstLink = linksRef.current?.querySelector<HTMLElement>('a');
    firstLink?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const links = [...(linksRef.current?.querySelectorAll<HTMLElement>('a') ?? [])];
      const order = [buttonRef.current, ...links].filter((node): node is HTMLElement => Boolean(node));
      if (order.length === 0) return;

      const index = order.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && (index <= 0)) {
        event.preventDefault();
        order[order.length - 1]?.focus();
      } else if (!event.shiftKey && index === order.length - 1) {
        event.preventDefault();
        order[0]?.focus();
      }
    };

    const onResize = () => {
      if (!window.matchMedia(MOBILE_NAV).matches) setOpen(false);
    };

    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      body.style.position = '';
      body.style.top = '';
      body.style.left = '';
      body.style.right = '';
      body.style.width = '';
      window.scrollTo(0, scrollYRef.current);
      button?.focus();
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <header className="site-header">
      <div className="container nav">
        <Link className="brand" href="/" aria-label="Calyx home">
          <img className="logo-light" src="/calyx-logo.svg" alt="" width={230} height={64} />
          <img className="logo-dark" src="/calyx-logo-dark.svg" alt="" width={230} height={64} />
        </Link>
        <nav className="nav-right" aria-label="Main navigation">
          <ul className={open ? 'nav-links open' : 'nav-links'} id="nav-links" ref={linksRef}>
            <li><a href="#how-it-works" onClick={close}>How it works</a></li>
            <li><a href="#jobs" onClick={close}>Jobs</a></li>
            <li><Link href="/docs" onClick={close}>Docs</Link></li>
          </ul>
          <ThemeToggle showLabel />
          <Link className="btn btn-primary" href="/app">Launch app</Link>
          <button
            ref={buttonRef}
            className="menu-toggle"
            type="button"
            aria-label={open ? 'Close navigation' : 'Open navigation'}
            aria-expanded={open}
            aria-controls="nav-links"
            onClick={() => setOpen((value) => !value)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 8h16M4 16h16" />}
            </svg>
          </button>
        </nav>
      </div>
    </header>
  );
}
