import type { SVGProps } from 'react';

type ChainLogoProps = Omit<SVGProps<SVGSVGElement>, 'viewBox'> & {
  chainId: number;
  size?: number;
};

/**
 * Compact network marks for the app's four testnets. Intentionally simple and
 * brand-adjacent so they stay legible at 12–24px and work in light/dark themes.
 */
export function ChainLogo({ chainId, size = 22, ...props }: ChainLogoProps) {
  const shared = {
    width: size,
    height: size,
    viewBox: '0 0 32 32',
    'aria-hidden': true,
    focusable: 'false' as const,
    ...props,
  };

  if (chainId === 42431) {
    return (
      <svg {...shared}>
        <rect width="32" height="32" rx="9" fill="#12352e" />
        <path d="M8.5 10.5h15M16 10.5v12.5" stroke="#b7efc8" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M20.5 17.5c1.4.9 2.4 2.2 2.8 4" stroke="#6ee7a0" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (chainId === 46630) {
    return (
      <svg {...shared}>
        <rect width="32" height="32" rx="9" fill="#00c805" />
        <path
          d="M23.5 7.5c-7 .2-12.1 4.1-13.4 10.1l-2 6.9 5.6-4.2c5.2-1.5 8.5-5.6 9.8-12.8Z"
          fill="#fff"
        />
        <path d="M10.5 23.5 19 15" stroke="#0a7f1a" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }

  if (chainId === 91342) {
    return (
      <svg {...shared}>
        <rect width="32" height="32" rx="9" fill="#315fa0" />
        <path
          d="M21.5 11.4a7 7 0 1 0 .2 9.1"
          fill="none"
          stroke="#fff"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M17.5 16h5.3v4.5"
          fill="none"
          stroke="#ddeafe"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (chainId === 99801) {
    return (
      <svg {...shared}>
        <rect width="32" height="32" rx="9" fill="#6447a8" />
        <path
          d="M16 6.5 18.7 13.3 25.5 16l-6.8 2.7L16 25.5l-2.7-6.8L6.5 16l6.8-2.7L16 6.5Z"
          fill="#f3efff"
        />
        <circle cx="16" cy="16" r="2.2" fill="#b7efc8" />
      </svg>
    );
  }

  return (
    <svg {...shared}>
      <rect width="32" height="32" rx="9" fill="#66746c" />
      <path d="M10 16h12M16 10v12" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
