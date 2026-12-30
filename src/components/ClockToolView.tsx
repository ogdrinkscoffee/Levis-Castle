import {useEffect, useState} from 'react';
import {
  Lock,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  OTB_CLOCK_PRESETS,
  createStandaloneClock,
  formatClockMs,
  resetStandaloneClock,
  tapStandaloneClock,
  tickStandaloneClock,
  toggleStandaloneClockLock,
  toggleStandaloneClockPause,
  type StandaloneClockMode,
  type StandaloneClockState,
} from '../../packages/core/src/index.ts';
import {soundEngine} from '../adapters/sound.ts';

export interface ClockToolViewProps {
  readonly soundEnabled: boolean;
  readonly onToggleSound: () => void;
  readonly hapticsEnabled: boolean;
}

export function ClockToolView({
  soundEnabled,
  onToggleSound,
  hapticsEnabled,
}: ClockToolViewProps) {
  const [clock, setClock] = useState<StandaloneClockState>(() =>
    createStandaloneClock({
      label: '5+0',
      initialMs: 300_000,
      bonusMs: 0,
      mode: 'fischer',
    }),
  );
  const [rotateTop, setRotateTop] = useState(true);
  const [configOpen, setConfigOpen] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(5);
  const [customBonusSec, setCustomBonusSec] = useState(3);
  const [customMode, setCustomMode] = useState<StandaloneClockMode>('bronstein');

  // Monotonic tick loop using performance.now() with strict unmount & visibility cleanup (RULE-06).
  useEffect(() => {
    if (!clock.running || clock.paused || clock.flaggedColor !== null) {
      return;
    }
    const timer = window.setInterval(() => {
      setClock((prev) => tickStandaloneClock(prev, performance.now()));
    }, 60);

    const onVisibility = () => {
      if (document.hidden) {
        setClock((prev) =>
          prev.running && !prev.paused
            ? toggleStandaloneClockPause(prev, performance.now())
            : prev,
        );
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [clock.running, clock.paused, clock.flaggedColor]);

  function handleTap(color: 'white' | 'black') {
    const next = tapStandaloneClock(clock, color, performance.now());
    if (next !== clock) {
      setClock(next);
      if (soundEnabled) {
        soundEngine.playMove();
      }
      if (hapticsEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(14);
        } catch {
          // Ignore devices disallowing vibrate without gesture
        }
      }
    }
  }

  function applyCustomPreset() {
    const mins = Math.max(1, Math.min(180, Math.round(customMinutes)));
    const bonus = Math.max(0, Math.min(120, Math.round(customBonusSec)));
    setClock(
      createStandaloneClock({
        label: `${mins}+${bonus}${customMode === 'bronstein' ? 'd' : ''}`,
        initialMs: mins * 60_000,
        bonusMs: bonus * 1000,
        mode: customMode,
      }),
    );
    setConfigOpen(false);
  }

  const blackActive = clock.activeColor === 'black' && clock.running && !clock.paused;
  const whiteActive = clock.activeColor === 'white' && clock.running && !clock.paused;

  return (
    <main className="mx-auto flex h-[calc(var(--lr-full-vh)-var(--safe-top)-var(--safe-bottom)-124px)] min-h-[460px] w-full max-w-[920px] flex-col gap-2 px-3 py-2 sm:px-6 lg:h-[calc(var(--lr-full-vh)-56px)] lg:py-3">
      {/* Black Pad (top — optionally rotated 180° for face-to-face OTB play) */}
      <button
        type="button"
        data-testid="otb-clock-black"
        disabled={clock.flaggedColor !== null}
        onClick={() => handleTap('black')}
        aria-label={`Black clock: ${formatClockMs(clock.blackMs)}, ${clock.blackMoves} ${clock.blackMoves === 1 ? 'move' : 'moves'}`}
        className={`relative flex min-h-[140px] flex-1 flex-col items-center justify-center rounded-md border px-6 py-4 transition-colors select-none ${
          clock.flaggedColor === 'black'
            ? 'border-[var(--color-crimson-accent)] bg-[var(--color-crimson-accent)]/20 text-[var(--color-ivory)]'
            : blackActive
              ? 'border-[var(--color-brass)] bg-[var(--color-parlor-elevated)] text-[var(--color-ivory)]'
              : 'border-[var(--color-parlor-border)] bg-[#14110F] text-[var(--color-ivory-muted)] hover:border-[var(--color-parlor-border-strong)]'
        } ${rotateTop ? 'rotate-180' : ''}`}
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--color-ivory-subtle)]">
          Black · {clock.blackMoves} {clock.blackMoves === 1 ? 'move' : 'moves'}
        </span>
        <span className="font-mono-tabular mt-2 text-5xl font-semibold tracking-tight sm:text-7xl">
          {formatClockMs(clock.blackMs)}
        </span>
        {clock.flaggedColor === 'black' && (
          <span className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-crimson-accent)]">
            Flag Fallen
          </span>
        )}
      </button>

      {/* Center Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-shell)] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="otb-clock-pause"
            disabled={clock.activeColor === null || clock.flaggedColor !== null}
            onClick={() => setClock((prev) => toggleStandaloneClockPause(prev, performance.now()))}
            aria-label={clock.paused ? 'Resume clock' : 'Pause clock'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border-strong)] text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-35 lg:min-h-[38px] lg:min-w-[38px]"
          >
            {clock.paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>

          <button
            type="button"
            data-testid="otb-clock-reset"
            disabled={clock.locked}
            onClick={() => setClock((prev) => resetStandaloneClock(prev))}
            aria-label="Reset clock"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border-strong)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-35 lg:min-h-[38px] lg:min-w-[38px]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setClock((prev) => toggleStandaloneClockLock(prev))}
            aria-pressed={clock.locked}
            aria-label={clock.locked ? 'Unlock reset' : 'Lock reset'}
            className={`flex min-h-[44px] min-w-[44px] items-center justify-center rounded border lg:min-h-[38px] lg:min-w-[38px] ${
              clock.locked
                ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-brass)]'
                : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
            }`}
          >
            {clock.locked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute clock click' : 'Enable clock click'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)] lg:min-h-[38px] lg:min-w-[38px]"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>

        <span className="font-mono-tabular text-xs font-medium text-[var(--color-ivory-muted)]">
          {clock.presetLabel} · {clock.mode === 'bronstein' ? 'Bronstein' : 'Fischer'}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRotateTop((r) => !r)}
            aria-pressed={rotateTop}
            className={`min-h-[44px] rounded border px-2.5 text-[11px] font-medium lg:min-h-[38px] ${
              rotateTop
                ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
            }`}
          >
            180° Top
          </button>
          <button
            type="button"
            data-testid="otb-clock-presets-btn"
            onClick={() => setConfigOpen((o) => !o)}
            className="inline-flex min-h-[44px] items-center gap-1 rounded bg-[var(--color-brass)] px-3 text-xs font-semibold text-[#171412] lg:min-h-[38px]"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Presets
          </button>
        </div>
      </div>

      {/* Inline Presets & Custom Delay Panel */}
      {configOpen && (
        <div className="rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] p-3">
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {OTB_CLOCK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setClock(
                    createStandaloneClock({
                      label: preset.label,
                      initialMs: preset.initialMs,
                      bonusMs: preset.bonusMs,
                      mode: preset.mode,
                    }),
                  );
                  setConfigOpen(false);
                }}
                className="font-mono-tabular min-h-[44px] rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[36px]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-[var(--color-parlor-border)] pt-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                Minutes
              </span>
              <input
                type="number"
                min={1}
                max={180}
                value={customMinutes}
                onChange={(e) => setCustomMinutes(Number(e.target.value) || 1)}
                className="font-mono-tabular min-h-[38px] w-20 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-[var(--color-ivory)]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                Bonus (s)
              </span>
              <input
                type="number"
                min={0}
                max={120}
                value={customBonusSec}
                onChange={(e) => setCustomBonusSec(Number(e.target.value) || 0)}
                className="font-mono-tabular min-h-[38px] w-20 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-[var(--color-ivory)]"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                Rule
              </span>
              <select
                value={customMode}
                onChange={(e) => setCustomMode(e.target.value as StandaloneClockMode)}
                className="min-h-[38px] rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-[var(--color-ivory)]"
              >
                <option value="fischer">Fischer increment</option>
                <option value="bronstein">Bronstein delay</option>
              </select>
            </label>
            <button
              type="button"
              onClick={applyCustomPreset}
              className="min-h-[38px] rounded bg-[var(--color-brass)] px-4 font-semibold text-[#171412]"
            >
              Apply Custom
            </button>
          </div>
        </div>
      )}

      {/* White Pad (bottom) */}
      <button
        type="button"
        data-testid="otb-clock-white"
        disabled={clock.flaggedColor !== null}
        onClick={() => handleTap('white')}
        aria-label={`White clock: ${formatClockMs(clock.whiteMs)}, ${clock.whiteMoves} ${clock.whiteMoves === 1 ? 'move' : 'moves'}`}
        className={`relative flex min-h-[140px] flex-1 flex-col items-center justify-center rounded-md border px-6 py-4 transition-colors select-none ${
          clock.flaggedColor === 'white'
            ? 'border-[var(--color-crimson-accent)] bg-[var(--color-crimson-accent)]/20 text-[var(--color-ivory)]'
            : whiteActive
              ? 'border-[var(--color-brass)] bg-[#EFE6D7] text-[#171412]'
              : 'border-[var(--color-parlor-border-strong)] bg-[#26201C] text-[var(--color-ivory)] hover:border-[var(--color-brass)]/60'
        }`}
      >
        <span
          className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${
            whiteActive ? 'text-[#4F4031]' : 'text-[var(--color-ivory-subtle)]'
          }`}
        >
          White · {clock.whiteMoves} {clock.whiteMoves === 1 ? 'move' : 'moves'}
        </span>
        <span className="font-mono-tabular mt-2 text-5xl font-semibold tracking-tight sm:text-7xl">
          {formatClockMs(clock.whiteMs)}
        </span>
        {clock.activeColor === null && (
          <span className="mt-2 text-xs text-[var(--color-ivory-muted)]">
            Tap either pad to start opponent&apos;s clock
          </span>
        )}
        {clock.flaggedColor === 'white' && (
          <span className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-crimson-accent)]">
            Flag Fallen
          </span>
        )}
      </button>
    </main>
  );
}
