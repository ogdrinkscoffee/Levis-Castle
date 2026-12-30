export interface EvalBarProps {
  readonly scoreCp?: number | null;
  readonly whiteCp?: number | null;
  readonly mateIn?: number | null;
  readonly whiteMate?: number | null;
  readonly orientation?: 'white' | 'black';
  readonly flipped?: boolean;
  readonly loading?: boolean;
  readonly visible?: boolean;
  readonly engineLabel?: string;
  readonly hideOnShortLandscape?: boolean;
}

const SCALE_TICKS = [14, 30, 50, 70, 86] as const;

export function formatEvalLabel(scoreCp: number, mateIn: number | null): string {
  if (mateIn !== null) {
    const abs = Math.abs(mateIn);
    return `${mateIn > 0 ? '+' : '-'}M${abs}`;
  }
  const pawns = scoreCp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export function evalCpToBarFraction(scoreCp: number, mateIn: number | null): number {
  if (mateIn !== null) {
    return mateIn > 0 ? 0.97 : 0.03;
  }
  const scaled = 0.5 + 0.46 * Math.tanh(scoreCp / 380);
  return Math.max(0.03, Math.min(0.97, scaled));
}

export function EvalBar({
  scoreCp,
  whiteCp,
  mateIn,
  whiteMate,
  orientation,
  flipped = false,
  loading = false,
  visible = true,
  engineLabel = 'Stockfish 19 evaluation',
  hideOnShortLandscape = false,
}: EvalBarProps) {
  if (!visible) return null;

  const resolvedCp = whiteCp ?? scoreCp ?? 0;
  const resolvedMate = whiteMate ?? mateIn ?? null;
  const resolvedOrientation = orientation ?? (flipped ? 'black' : 'white');

  const whiteFraction = evalCpToBarFraction(resolvedCp, resolvedMate);
  const label = formatEvalLabel(resolvedCp, resolvedMate);
  const whiteAhead = resolvedMate !== null ? resolvedMate > 0 : resolvedCp >= 0;
  const badgeOnTop = resolvedOrientation === 'white' ? !whiteAhead : whiteAhead;

  return (
    <div
      className={`relative flex w-7 shrink-0 select-none flex-col overflow-hidden rounded-[5px] border border-[var(--color-parlor-border-strong)] bg-[#1f1a17] shadow-[inset_0_1px_4px_rgba(0,0,0,0.55)] ${
        hideOnShortLandscape ? 'lr-landscape-eval-hide' : ''
      }`}
      role="meter"
      aria-label={engineLabel}
      aria-valuemin={-1000}
      aria-valuemax={1000}
      aria-valuenow={Math.max(-1000, Math.min(1000, Math.round(resolvedCp)))}
      title={engineLabel}
    >
      <span
        className="pointer-events-none absolute inset-0 transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
        style={{
          background: 'linear-gradient(180deg, #f8f2e7 0%, #e7dcc9 100%)',
          transformOrigin: resolvedOrientation === 'white' ? 'bottom' : 'top',
          transform: `scaleY(${whiteFraction})`,
        }}
      />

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
              style={{ top: `${pct}%` }}
            />
          );
        })}
      </div>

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
