import {
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

export interface SlidingTabItem<T extends string> {
  readonly id: T;
  readonly label: ReactNode;
  readonly testId?: string;
  readonly ariaLabel?: string;
  readonly title?: string;
}

export interface SlidingTabsProps<T extends string> {
  readonly items: readonly SlidingTabItem<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly ariaLabel: string;
  readonly testId?: string;
  readonly size?: 'sm' | 'md';
  readonly className?: string;
}

/**
 * Zero-dependency React Bits–style sliding pill tab control.
 * Uses pure compositor-only `transform: translateX(...)` with zero layout shift.
 */
export function SlidingTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  testId,
  size = 'sm',
  className = '',
}: SlidingTabsProps<T>) {
  const activeIdx = Math.max(
    0,
    items.findIndex((item) => item.id === value),
  );
  const count = Math.max(1, items.length);

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      data-testid={testId}
      className={`relative grid rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-0.5 shadow-inner ${className}`}
      style={{gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))`}}
    >
      {/* GPU sliding active pill */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0.5 left-0.5 rounded-[5px] bg-[var(--color-brass)] shadow-[0_1px_4px_rgba(0,0,0,0.45)] transition-transform duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
        style={{
          width: `calc((100% - 4px) / ${count})`,
          transform: `translateX(${activeIdx * 100}%)`,
        }}
      />

      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={item.ariaLabel}
            data-testid={item.testId}
            title={item.title}
            onClick={() => onChange(item.id)}
            className={`relative z-10 flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[5px] px-2 font-medium transition-colors duration-150 ${
              size === 'md' ? 'min-h-[38px] text-xs' : 'min-h-[34px] text-xs'
            } ${
              active
                ? 'font-semibold text-[#171412]'
                : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Updates CSS variables `--spot-x` / `--spot-y` on pointer move for the
 * Aceternity-style warm brass hover spotlight (zero React re-renders).
 */
export function useSpotlightHandlers() {
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  function onPointerMove(e: ReactPointerEvent<HTMLElement>) {
    const target = e.currentTarget;
    const x = e.clientX;
    const y = e.clientY;
    if (rafRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = requestAnimationFrame(() => {
      const rect = target.getBoundingClientRect();
      target.style.setProperty('--spot-x', `${x - rect.left}px`);
      target.style.setProperty('--spot-y', `${y - rect.top}px`);
      rafRef.current = null;
    });
  }

  return {onPointerMove};
}

export interface SpotlightCardProps extends HTMLAttributes<HTMLDivElement> {
  readonly children: ReactNode;
}

export function SpotlightCard({children, className = '', onPointerMove, ...rest}: SpotlightCardProps) {
  const spotlight = useSpotlightHandlers();
  return (
    <div
      {...rest}
      onPointerMove={(e) => {
        spotlight.onPointerMove(e);
        onPointerMove?.(e);
      }}
      className={`lr-bevel-card lr-spotlight-card rounded-lg ${className}`}
    >
      {children}
    </div>
  );
}

export interface CountUpNumberProps {
  readonly value: number;
  readonly className?: string;
}

/**
 * Smooth 300ms count-up triggered ONLY when `value` changes after initial mount.
 * Snaps immediately on first render and under prefers-reduced-motion / Low Battery Mode.
 */
export function CountUpNumber({value, className = ''}: CountUpNumberProps) {
  const [displayValue, setDisplayValue] = useState<number>(value);
  const prevRef = useRef<number>(value);

  useEffect(() => {
    const from = prevRef.current;
    prevRef.current = value;
    if (from === value) {
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.dataset.lowBattery === 'true');

    if (prefersReduced || typeof requestAnimationFrame !== 'function') {
      setDisplayValue(value);
      return;
    }

    const durationMs = 300;
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayValue(Math.round(from + (value - from) * eased));
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
    };
  }, [value]);

  return <span className={`font-mono-tabular ${className}`}>{displayValue}</span>;
}
