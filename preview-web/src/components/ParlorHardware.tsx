import { useId, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

function isMotionDisabled(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  const ds = document.documentElement.dataset;
  return ds.lowBattery === 'true' || ds.motion === 'instant';
}

export interface TiltHardwareCardProps {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'button';
  maxTiltDeg?: number;
  onClick?: () => void;
  ariaLabel?: string;
  testId?: string;
}

/**
 * Tactile 3D hardware chassis card with subtle GPU-composited mouse-tracked
 * tilt (max 5deg) and warm-brass dynamic specular glare.
 * Never wrap the chessboard or piece layers in this component.
 */
export function TiltHardwareCard({
  children,
  className = '',
  as = 'div',
  maxTiltDeg = 4.5,
  onClick,
  ariaLabel,
  testId,
}: TiltHardwareCardProps) {
  const ref = useRef<HTMLDivElement | HTMLButtonElement | null>(null);

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    el.style.setProperty('--spot-x', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--spot-y', `${(py * 100).toFixed(1)}%`);
    if (isMotionDisabled()) {
      el.style.setProperty('--tilt-rx', '0deg');
      el.style.setProperty('--tilt-ry', '0deg');
      return;
    }
    const rx = (0.5 - py) * 2 * maxTiltDeg;
    const ry = (px - 0.5) * 2 * maxTiltDeg;
    el.style.setProperty('--tilt-rx', `${rx.toFixed(2)}deg`);
    el.style.setProperty('--tilt-ry', `${ry.toFixed(2)}deg`);
  };

  const handlePointerLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--tilt-rx', '0deg');
    el.style.setProperty('--tilt-ry', '0deg');
  };

  const sharedClass = `lr-chassis-3d lr-tilt-card lr-spotlight-3d ${className}`;

  if (as === 'button') {
    return (
      <button
        ref={(node) => {
          ref.current = node;
        }}
        type="button"
        onClick={onClick}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        aria-label={ariaLabel}
        data-testid={testId}
        className={`${sharedClass} lr-press-tile text-left`}
      >
        {children}
      </button>
    );
  }

  return (
    <div
      ref={(node) => {
        ref.current = node;
      }}
      onClick={onClick}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label={ariaLabel}
      data-testid={testId}
      className={sharedClass}
    >
      {children}
    </div>
  );
}

/**
 * Pure geometric CSS 3D brass chronometer / astrolabe centerpiece for the Hero stage.
 * Zero organic clipart, zero chess piece paths, compositor-only transforms.
 */
export function ParlorAstrolabe() {
  const stageRef = useRef<HTMLDivElement | null>(null);

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (!el || isMotionDisabled()) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = Math.max(-0.5, Math.min(0.5, (e.clientX - rect.left) / rect.width - 0.5));
    const py = Math.max(-0.5, Math.min(0.5, (e.clientY - rect.top) / rect.height - 0.5));
    // Subtle pointer parallax capped strictly to ±6deg
    el.style.setProperty('--astro-rx', `${(-py * 12).toFixed(2)}deg`);
    el.style.setProperty('--astro-ry', `${(px * 12).toFixed(2)}deg`);
  };

  const handlePointerLeave = () => {
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty('--astro-rx', '0deg');
    el.style.setProperty('--astro-ry', '0deg');
  };

  const ticks = Array.from({ length: 12 }, (_, i) => i * 30);

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-hidden="true"
      data-testid="hero-astrolabe"
      className="lr-astrolabe-stage relative mx-auto flex h-[230px] w-full max-w-[320px] select-none items-center justify-center sm:h-[260px] sm:max-w-[350px]"
    >
      {/* Warm brass breathing radial halo */}
      <div className="lr-astrolabe-halo pointer-events-none absolute inset-2 rounded-full" />

      {/* Grounded dial base shadow */}
      <div className="lr-astrolabe-floor pointer-events-none absolute bottom-3 h-7 w-44 rounded-full" />

      {/* Subtle pointer-tracked gimbal assembly (±6deg max) */}
      <div className="lr-astrolabe-gimbal relative flex h-[200px] w-[200px] items-center justify-center sm:h-[224px] sm:w-[224px]">
        {/* Outer brushed-brass bezel ring: continuous CW (~26s) carrying 2 bright brass spheres */}
        <div className="lr-astro-ring lr-astro-ring-outer absolute inset-0 rounded-full">
          <span className="lr-astro-pip lr-astro-pip-a" />
          <span className="lr-astro-pip lr-astro-pip-a2" />
        </div>

        {/* Middle ticked dial ring (12 engraved marks): counter-rotating CCW (~38s) for parallax depth */}
        <div className="lr-astro-ring lr-astro-ring-mid absolute inset-4 rounded-full">
          {ticks.map((deg) => (
            <span
              key={deg}
              className="lr-astro-tick-wrap"
              style={{ transform: `rotate(${deg}deg)` }}
            >
              <span className={`lr-astro-tick ${deg % 90 === 0 ? 'lr-astro-tick-major' : ''}`} />
            </span>
          ))}
        </div>

        {/* Inner tilted equatorial ring with independent orbiting brass pip (~14s reverse) */}
        <div className="lr-astro-ring lr-astro-ring-inner absolute inset-8 rounded-full" />
        <div className="lr-astro-pip-orbit pointer-events-none absolute inset-8 flex items-center justify-center">
          <span className="lr-astro-pip-inner">
            <span className="lr-astro-pip lr-astro-pip-c" />
          </span>
        </div>

        {/* Precision machined dial face */}
        <div className="lr-astro-face relative flex h-[102px] w-[102px] items-center justify-center rounded-full sm:h-[114px] sm:w-[114px]">
          {/* Crosshair engraving */}
          <span className="lr-astro-crosshair lr-astro-cross-h" />
          <span className="lr-astro-crosshair lr-astro-cross-v" />

          {/* Sweeping chronometer hand */}
          <span className="lr-astro-hand" />

          {/* Breathing domed central brass sphere */}
          <span className="lr-astro-lens relative z-10 h-6 w-6 rounded-full" />
        </div>

        {/* Two floating geometric diamond stars with staggered drift, rotation & twinkle */}
        <span className="lr-astro-diamond lr-astro-diamond-1" />
        <span className="lr-astro-diamond lr-astro-diamond-2" />
      </div>
    </div>
  );
}

/**
 * Subtle warm-amber floating light motes strictly behind the hero stage.
 * Zero blur/overlay over the chessboard.
 */
export function AmbientParlorMotes() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
    >
      <span className="lr-mote lr-mote-1" />
      <span className="lr-mote lr-mote-2" />
      <span className="lr-mote lr-mote-3" />
      <span className="lr-mote lr-mote-4" />
      <span className="lr-mote lr-mote-5" />
    </div>
  );
}

export interface EloArcGaugeProps {
  readonly min: number;
  readonly max: number;
  readonly value: number;
  readonly isMax: boolean;
  readonly engineLabel: string;
  readonly compact?: boolean;
}

/**
 * Calibrated radial brass Elo gauge with glowing progress arc and machined
 * indicator needle tracking the active engine strength (250–3190 / Max).
 */
export function EloArcGauge({
  min,
  max,
  value,
  isMax,
  engineLabel,
  compact = false,
}: EloArcGaugeProps) {
  const gradId = useId();
  const ratio = isMax ? 1 : Math.max(0, Math.min(1, (value - min) / Math.max(1, max - min)));
  const startAngle = -115;
  const endAngle = 115;
  const sweepDeg = startAngle + (endAngle - startAngle) * ratio;

  const r = 40;
  const cx = 60;
  const cy = compact ? 48 : 46;
  const toRad = (deg: number) => ((deg - 90) * Math.PI) / 180;
  const arcPt = (deg: number, radius = r) => ({
    x: cx + radius * Math.cos(toRad(deg)),
    y: cy + radius * Math.sin(toRad(deg)),
  });

  const start = arcPt(startAngle);
  const end = arcPt(endAngle);
  const trackD = `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 1 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;

  const totalArcLen = ((endAngle - startAngle) * Math.PI * r) / 180;
  const dashOffset = totalArcLen * (1 - ratio);

  const majorTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div
      data-testid="elo-arc-gauge"
      data-engine={engineLabel}
      data-ratio={ratio.toFixed(2)}
      className={`relative flex shrink-0 flex-col items-center justify-center ${
        compact ? 'h-[60px] w-[76px]' : 'h-[76px] w-[96px] sm:h-[88px] sm:w-[112px]'
      }`}
      aria-hidden="true"
    >
      <svg
        viewBox={compact ? '0 0 120 76' : '0 0 120 96'}
        className="h-full w-full overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--color-brass)" stopOpacity="0.65" />
            <stop offset="65%" stopColor="var(--color-brass-text)" stopOpacity="1" />
            <stop offset="100%" stopColor="var(--color-brass-hover)" stopOpacity="1" />
          </linearGradient>
        </defs>

        {/* Recessed dial groove */}
        <path
          d={trackD}
          fill="none"
          stroke="var(--lr-slider-track)"
          strokeWidth={compact ? 8 : 7.5}
          strokeLinecap="round"
        />

        {/* Glowing brass active arc */}
        <path
          d={trackD}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={compact ? 6.5 : 6}
          strokeLinecap="round"
          strokeDasharray={totalArcLen.toFixed(2)}
          strokeDashoffset={dashOffset.toFixed(2)}
          className="lr-gauge-arc"
        />

        {/* Calibrated radial ticks */}
        {majorTicks.map((t) => {
          const deg = startAngle + (endAngle - startAngle) * t;
          const p1 = arcPt(deg, 30.5);
          const p2 = arcPt(deg, 35);
          return (
            <line
              key={t}
              x1={p1.x.toFixed(2)}
              y1={p1.y.toFixed(2)}
              x2={p2.x.toFixed(2)}
              y2={p2.y.toFixed(2)}
              stroke="var(--color-ivory-subtle)"
              strokeOpacity="0.55"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          );
        })}

        {/* Machined indicator needle (shortened slightly for crisp clearance above caption) */}
        <g
          className="lr-gauge-needle"
          style={{
            transform: `rotate(${sweepDeg.toFixed(1)}deg)`,
            transformOrigin: `${cx}px ${cy}px`,
          }}
        >
          <polygon
            points={`${cx - 2},${cy + 3.5} ${cx},${cy - 29} ${cx + 2},${cy + 3.5}`}
            fill="var(--color-brass-text)"
          />
          <circle cx={cx} cy={cy} r="5" fill="var(--color-parlor-elevated)" stroke="var(--color-brass-text)" strokeWidth="2" />
        </g>

        {/* Bottom numeric micro-label with generous clearance below needle hub */}
        {!compact && (
          <text
            x={cx}
            y="88"
            textAnchor="middle"
            className="font-mono-tabular"
            fill="var(--color-ivory-subtle)"
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="0.06em"
          >
            {isMax ? 'MAX' : `${Math.round(ratio * 100)}%`}
          </text>
        )}
      </svg>
    </div>
  );
}
