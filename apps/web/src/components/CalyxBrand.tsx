import type { SVGProps } from 'react';

type CalyxMarkProps = Omit<SVGProps<SVGSVGElement>, 'viewBox'> & {
  size?: number;
  /** `dark` for light surfaces, `mint` for the dark rail. */
  tone?: 'dark' | 'mint';
};

/**
 * Calyx mark: three sepals cradling a bud with a diamond seed.
 * The calyx is the botanical enclosure around a bud — the same idea as
 * escrow holding a budget while work is in progress.
 */
export function CalyxMark({ size = 36, tone = 'dark', ...props }: CalyxMarkProps) {
  const dark = tone === 'dark';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Calyx"
      {...props}
    >
      <rect width="64" height="64" rx="18" fill={dark ? '#12352e' : '#b7efc8'} />
      <path d="M32 47 C21 45 14 36 12 22 C21 25 28 34 32 47 Z" fill={dark ? '#86e0a8' : '#2a7d58'} />
      <path d="M32 47 C43 45 50 36 52 22 C43 25 36 34 32 47 Z" fill={dark ? '#86e0a8' : '#2a7d58'} />
      <path d="M32 12 C38.5 20 39.5 32 32 45 C24.5 32 25.5 20 32 12 Z" fill={dark ? '#d9f8e2' : '#12352e'} />
      <path d="M32 27.2 L35 31.5 L32 35.8 L29 31.5 Z" fill={dark ? '#12352e' : '#b7efc8'} />
    </svg>
  );
}
