import './chain-logo.css';

const CHAIN_LOGOS: Record<number, { src: string; slug: string; label: string }> = {
  42431: { src: '/chains/tempo.svg', slug: 'tempo', label: 'Tempo' },
  46630: { src: '/chains/robinhood-feather.svg', slug: 'robinhood', label: 'Robinhood Chain' },
  91342: { src: '/chains/giwa.svg', slug: 'giwa', label: 'GIWA' },
  99801: { src: '/chains/elysium.svg', slug: 'elysium', label: 'Elysium' },
  97: { src: '/chains/bnb.svg', slug: 'bnb', label: 'BNB Smart Chain' },
};

export function ChainLogo({
  chainId,
  size = 22,
  className = '',
}: {
  chainId: number;
  size?: number;
  className?: string;
}) {
  const logo = CHAIN_LOGOS[chainId];

  if (!logo) {
    return (
      <span
        className={`chain-logo chain-logo-fallback ${className}`.trim()}
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" focusable="false">
          <rect width="32" height="32" rx="9" fill="#66746c" />
          <path d="M10 16h12M16 10v12" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  return (
    <span
      className={`chain-logo chain-logo-${logo.slug} ${className}`.trim()}
      style={{ width: size, height: size }}
      title={logo.label}
      aria-hidden="true"
    >
      <img
        src={logo.src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
      />
    </span>
  );
}
