import { useId } from 'react';

export interface CastleEmblemProps {
  readonly className?: string;
}

/**
 * Architectural crenellated castle tower emblem for Levi's Castle.
 * Pure SVG with crisp parapet geometry and zero cross finials.
 */
export function CastleEmblem({ className = 'h-7 w-7' }: CastleEmblemProps) {
  const gradId = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 36 36"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="5" x2="30" y2="31" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--color-brass-text)" />
          <stop offset="55%" stopColor="var(--color-brass)" />
          <stop offset="100%" stopColor="color-mix(in srgb, var(--color-brass) 68%, black)" />
        </linearGradient>
      </defs>
      <rect
        x="2.5"
        y="2.5"
        width="31"
        height="31"
        rx="8"
        fill="var(--color-parlor-surface)"
        stroke={`url(#${gradId})`}
        strokeWidth="1.4"
      />
      <path
        d="M9.5 13V8.5H12.75V10.8H16.25V8.5H19.75V10.8H23.25V8.5H26.5V13L24 15.2V24.8L26.2 27.5H9.8L12 24.8V15.2L9.5 13Z"
        fill={`url(#${gradId})`}
        stroke="var(--color-parlor-bg)"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M15.6 24.8V20.5C15.6 19.2 16.65 18.2 18 18.2C19.35 18.2 20.4 19.2 20.4 20.5V24.8"
        fill="var(--color-parlor-bg)"
      />
      <rect x="9" y="27.5" width="18" height="2.4" rx="1" fill="var(--color-brass-text)" />
    </svg>
  );
}
