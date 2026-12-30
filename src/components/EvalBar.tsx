import {
  formatEvalLabel,
  evalCpToBarFraction,
} from '../../packages/core/src/index.ts';
import type {PlayerColor} from '../../packages/contracts/src/index.ts';

export interface EvalBarProps {
  readonly scoreCp: number;
  readonly orientation: PlayerColor;
  readonly loading?: boolean;
  readonly visible?: boolean;
  readonly engineLabel?: string;
  readonly hideOnShortLandscape?: boolean;
}

const SCALE_TICKS = [14, 30, 50, 70, 86] as const;

/**
 * Fixed-width 28px vertical evaluation bar using compositor-only `transform: scaleY(...)`.
 * Features warm ivory/espresso gradient fill, center 0.0 hairline, ±1/±3/±5 ticks,
 * and a crisp rounded score badge anchored to the winning side.
 */
export function EvalBar({
  scoreCp,
  orientation,
  loading = false,
  visible = true,
  engineLabel = 'Estimated eval from built-in pure-TS engine (not Stockfish)',
  hideOnShortLandscape = false,
}: EvalBarProps) {
  const whiteFraction = evalCpToBarFraction(scoreCp);
  const label = formatEvalLabel(scoreCp);
  const whiteAhead = scoreCp >= 0;

  if (!visible) {
    return null;
  }

  const badgeOnTop = orientation === 'white' ? !whiteAhead : whiteAhead;

  return (
    <div
      className={`relative flex w-7 shrink-0 select-none flex-col overflow-hidden rounded-[5px] border border-[var(--color-parlor-border-strong)] bg-[#1f1a17] shadow-[inset_0_1px_4px_rgba(0,0,0,0.55)] ${
        hideOnShortLandscape ? 'lr-landscape-eval-hide' : ''
      }`}
      role="meter"
      aria-label={engineLabel}
      aria-valuemin={-1000}
      aria-valuemax={1000}
      aria-valuenow={Math.max(-1000, Math.min(1000, Math.round(scoreCp)))}
      title={engineLabel}
    >
      {/* White advantage gradient fill (compositor transform-only, origin matches board orientation) */}
      <span
        className="pointer-events-none absolute inset-0 transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
        style={{
          background: 'linear-gradient(180deg, #f8f2e7 0%, #e7dcc9 100%)',
          transformOrigin: orientation === 'white' ? 'bottom' : 'top',
          transform: `scaleY(${whiteFraction})`,
        }}
      />

      {/* Scale ticks (±5, ±3, 0.0 center brass line, ±1) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[5]">
        {SCALE_TICKS.map((pct) => {
          const isCenter = pct === 50;
          return (
            <span
              key={pct}
              className={
                isCenter
                  ? 'absolute inset-x-0 h-px bg-[var(--color-brass)]/75'
                  : 'absolute left-1 right-1 h-px bg-black/22 mix-blend-difference'
              }
              style={{top: `${pct}%`}}
            />
          );
        })}
      </div>

      {/* Crisp rounded numeric eval badge anchored to the winning side */}
      <div
        className={`relative z-10 flex h-full w-full justify-center p-0.5 ${
          badgeOnTop ? 'items-start pt-1' : 'items-end pb-1'
        } ${loading ? 'opacity-65' : 'opacity-100'}`}
      >
        <span
          className={`font-mono-tabular rounded-[3px] px-0.5 py-0.5 text-[9px] font-bold leading-none shadow-sm ${
            whiteAhead
              ? 'bg-[#201b18]/85 text-[#f6efe3]'
              : 'bg-[#f4ede1]/90 text-[#1d1815]'
          }`}
        >
          {label.replace('+', '')}
        </span>
      </div>
    </div>
  );
}
