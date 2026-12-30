export type LandingPillVariant = 'held' | 'progress' | 'settled' | 'refund';

export function LandingStatusPill({
  variant,
  children,
  className = '',
  state,
}: {
  variant: LandingPillVariant;
  children: React.ReactNode;
  className?: string;
  state?: string;
}) {
  return (
    <span className={`status-pill ${variant}${className ? ` ${className}` : ''}`} data-state={state}>
      <span className="status-dot" aria-hidden="true" />
      <span className="status-label">{children}</span>
    </span>
  );
}
