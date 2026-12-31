import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

function handleSpotlightPointerMove(e: React.PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = ((e.clientX - rect.left) / rect.width) * 100;
  const y = ((e.clientY - rect.top) / rect.height) * 100;
  e.currentTarget.style.setProperty('--spot-x', `${x.toFixed(1)}%`);
  e.currentTarget.style.setProperty('--spot-y', `${y.toFixed(1)}%`);
}

export function SpotlightCard({
  children,
  className = '',
  as = 'div',
  onClick,
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'button';
  onClick?: () => void;
  [key: string]: unknown;
}) {
  if (as === 'button') {
    return (
      <button
        type="button"
        onClick={onClick}
        onPointerMove={handleSpotlightPointerMove}
        className={`lr-spotlight-card lr-bevel-card lr-press ${className}`}
        {...(rest as Record<string, unknown>)}
      >
        {children}
      </button>
    );
  }
  return (
    <div
      onClick={onClick}
      onPointerMove={handleSpotlightPointerMove}
      className={`lr-spotlight-card lr-bevel-card ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {children}
    </div>
  );
}

export function SlidingTabs<T extends string>({
  tabs,
  value,
  onChange,
  className = '',
  size = 'md',
}: {
  tabs: ReadonlyArray<{ id: T; label: string; icon?: ReactNode }>;
  value: T;
  onChange: (next: T) => void;
  className?: string;
  size?: 'sm' | 'md';
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Map<T, HTMLButtonElement | null>>(new Map());
  const [pill, setPill] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const updatePill = () => {
      const container = containerRef.current;
      const activeEl = buttonRefs.current.get(value);
      if (!container || !activeEl) return;
      const cRect = container.getBoundingClientRect();
      const aRect = activeEl.getBoundingClientRect();
      if (aRect.width === 0) return;
      setPill({
        left: aRect.left - cRect.left,
        width: aRect.width,
      });
    };

    updatePill();
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
  }, [value, tabs]);

  const padClass = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs';

  return (
    <div
      ref={containerRef}
      role="tablist"
      className={`lr-recessed-well relative grid rounded-xl p-1 ${className}`}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {pill.width > 0 && (
        <span
          aria-hidden="true"
          className="lr-tab-pill pointer-events-none absolute bottom-1 top-1 rounded-lg transition-transform duration-200 ease-out"
          style={{
            width: `${pill.width}px`,
            transform: `translate3d(${pill.left}px, 0, 0)`,
          }}
        />
      )}

      {tabs.map((tab) => {
        const active = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              buttonRefs.current.set(tab.id, el);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`relative z-10 flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${padClass} ${
              active
                ? 'text-[var(--color-ivory)]'
                : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function CountUpNumber({
  value,
  suffix = '',
  unit = '',
  unitClassName = 'text-xs font-medium text-[var(--color-ivory-subtle)] ml-1.5',
  animateFromZero = false,
  className = '',
  decimals = 0,
}: {
  value: number;
  suffix?: string;
  unit?: string;
  unitClassName?: string;
  animateFromZero?: boolean;
  className?: string;
  decimals?: number;
}) {
  const initial = animateFromZero && value > 0 ? Math.max(0, Math.round(value * 0.72)) : value;
  const [display, setDisplay] = useState(initial);
  const prevRef = useRef(initial);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = value;

    const prefersReduced =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.dataset.lowBattery === 'true' ||
        document.documentElement.dataset.motion === 'instant');

    if (prefersReduced || Math.abs(value - startVal) < 0.01) {
      setDisplay(value);
      return;
    }

    let rafId = 0;
    const duration = animateFromZero ? 520 : 340;
    const startTime = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(startVal + (value - startVal) * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, animateFromZero]);

  const formatted = decimals > 0 ? display.toFixed(decimals) : Math.round(display).toString();
  return (
    <span className={`inline-flex items-baseline font-mono-tabular ${className}`}>
      <span>
        {formatted}
        {suffix}
      </span>
      {unit ? <span className={`font-sans ${unitClassName}`}>{unit}</span> : null}
    </span>
  );
}

export function ParlorSkeleton({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-[var(--color-parlor-elevated)]/80 ${className}`}
    />
  );
}
