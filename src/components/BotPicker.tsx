import {useMemo, useRef} from 'react';
import {RotateCcw, ShieldAlert, Sparkles, Upload, X} from 'lucide-react';
import type {EngineKind, PackRuntimeState} from '../../packages/contracts/src/index.ts';
import {
  BOT_CUSTOM_ELO_MAX,
  BOT_CUSTOM_ELO_MIN,
  BOT_CUSTOM_ELO_STEP,
  BOT_RATING_DISCLAIMER,
  EXTENDED_BOT_PROFILES,
  SLIDER_PLAYSTYLE_OPTIONS,
  buildCustomBotProfile,
  getBuiltInBotProfile,
  type BotSelectionId,
  type BuiltInBotId,
  type ExtendedBotStatsRow,
  type SliderPlaystyle,
} from '../../packages/core/src/index.ts';
import {BotProfileEmblem, getBotAccentTheme} from './BotProfileEmblem.tsx';
import {InfoPopover} from './InfoPopover.tsx';
import {SlidingTabs, useSpotlightHandlers} from './ParlorMotion.tsx';

export type {BotSelectionId};

export interface BotPickerProps {
  readonly selectedBotId: BotSelectionId;
  readonly customElo: number;
  readonly customPlaystyle: SliderPlaystyle;
  readonly engineMode?: EngineKind;
  readonly stockfishElo?: number;
  readonly stockfishUncapped?: boolean;
  readonly maiaElo?: number;
  readonly stockfishInstalled?: boolean;
  readonly maiaInstalled?: boolean;
  readonly stockfishState?: PackRuntimeState;
  readonly maiaState?: PackRuntimeState;
  readonly stockfishEloMin?: number;
  readonly stockfishEloMax?: number;
  readonly botStats?: readonly ExtendedBotStatsRow[];
  readonly compact?: boolean;
  readonly onSelectBuiltIn: (botId: BuiltInBotId) => void;
  readonly onSelectCustom: () => void;
  readonly onCustomEloChange: (elo: number) => void;
  readonly onCustomPlaystyleChange: (style: SliderPlaystyle) => void;
  readonly onEngineModeChange?: (mode: EngineKind) => void;
  readonly onStockfishEloChange?: (elo: number) => void;
  readonly onStockfishUncappedChange?: (uncapped: boolean) => void;
  readonly onMaiaEloChange?: (elo: number) => void;
  readonly onOpenPacks?: () => void;
  readonly onRetryStockfish?: () => void;
  readonly onRetryMaia?: () => void;
  readonly onCancelMaia?: () => void;
  readonly onImportMaiaFile?: (file: File) => void;
}

const ELO_PRESETS: readonly {label: string; elo: number}[] = [
  {label: 'Beginner 500', elo: 500},
  {label: 'Casual 1000', elo: 1000},
  {label: 'Club 1400', elo: 1400},
  {label: 'Expert 1800', elo: 1800},
  {label: 'Apex 2000', elo: 2000},
];

const SF_PRESETS: readonly number[] = [1350, 1600, 2000, 2500, 3000];
const MAIA_RATINGS: readonly number[] = [1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000];

export function BotPicker({
  selectedBotId,
  customElo,
  customPlaystyle,
  engineMode = 'pure-ts',
  stockfishElo = 1500,
  stockfishUncapped = false,
  maiaElo = 1500,
  stockfishInstalled = false,
  maiaInstalled = false,
  stockfishState,
  maiaState,
  stockfishEloMin = 1320,
  stockfishEloMax = 3190,
  botStats,
  compact = false,
  onSelectBuiltIn,
  onSelectCustom,
  onCustomEloChange,
  onCustomPlaystyleChange,
  onEngineModeChange,
  onStockfishEloChange,
  onStockfishUncappedChange,
  onMaiaEloChange,
  onOpenPacks,
  onRetryStockfish,
  onRetryMaia,
  onCancelMaia,
  onImportMaiaFile,
}: BotPickerProps) {
  const isCustomMode = selectedBotId === 'custom';
  const spotlight = useSpotlightHandlers();
  const maiaFileInputRef = useRef<HTMLInputElement | null>(null);

  const sfStatus = stockfishState?.status ?? (stockfishInstalled ? 'installed' : 'not_installed');
  const maiaStatus = maiaState?.status ?? (maiaInstalled ? 'installed' : 'not_installed');
  const sfLoading =
    sfStatus === 'downloading' || sfStatus === 'verifying' || sfStatus === 'installing';
  const maiaLoading =
    maiaStatus === 'downloading' || maiaStatus === 'verifying' || maiaStatus === 'installing';

  const activeProfile = useMemo(() => {
    if (isCustomMode) {
      return buildCustomBotProfile(customElo, customPlaystyle);
    }
    return getBuiltInBotProfile(selectedBotId) ?? EXTENDED_BOT_PROFILES[4];
  }, [isCustomMode, selectedBotId, customElo, customPlaystyle]);

  const statsMap = useMemo(() => {
    const map = new Map<string, ExtendedBotStatsRow>();
    if (botStats) {
      for (const row of botStats) {
        map.set(row.botId, row);
      }
    }
    return map;
  }, [botStats]);

  const activeRecord = !isCustomMode ? statsMap.get(activeProfile.id) ?? null : null;

  const sliderPct = Math.round(
    ((activeProfile.estimatedElo - BOT_CUSTOM_ELO_MIN) /
      (BOT_CUSTOM_ELO_MAX - BOT_CUSTOM_ELO_MIN)) *
      100,
  );

  const clampedSfElo = Math.max(stockfishEloMin, Math.min(stockfishEloMax, stockfishElo));
  const sfPct = Math.round(
    ((clampedSfElo - stockfishEloMin) / Math.max(1, stockfishEloMax - stockfishEloMin)) * 100,
  );

  return (
    <div className="w-full @container" data-testid="bot-picker">
      {/* Compact Engine Backend Selector: TS | SF19 | Maia-2 with status dot + single (i) popover */}
      {onEngineModeChange && (
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <SlidingTabs<EngineKind>
            testId="engine-mode-tabs"
            ariaLabel="Chess engine backend"
            value={engineMode}
            onChange={onEngineModeChange}
            className="flex-1"
            items={[
              {
                id: 'pure-ts',
                testId: 'engine-tab-ts',
                ariaLabel: 'Pure TypeScript engine (ready offline)',
                label: (
                  <>
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        engineMode === 'pure-ts'
                          ? 'bg-[#171412]/70'
                          : 'bg-[var(--color-emerald-accent)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>TS</span>
                  </>
                ),
              },
              {
                id: 'stockfish-19',
                testId: 'engine-tab-sf19',
                ariaLabel:
                  sfStatus === 'error'
                    ? 'Stockfish 19 Lite (activation error)'
                    : sfStatus === 'installed'
                      ? 'Stockfish 19 Lite (ready)'
                      : 'Stockfish 19 Lite (auto-activates offline)',
                label: (
                  <>
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        engineMode === 'stockfish-19'
                          ? 'bg-[#171412]/70'
                          : sfStatus === 'installed'
                            ? 'bg-[var(--color-emerald-accent)]'
                            : sfStatus === 'error'
                              ? 'bg-[var(--color-crimson-accent)]'
                              : sfLoading
                                ? 'animate-pulse bg-[var(--color-brass)]'
                                : 'bg-[var(--color-brass)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>SF19</span>
                  </>
                ),
              },
              {
                id: 'maia-2',
                testId: 'engine-tab-maia2',
                ariaLabel:
                  maiaStatus === 'installed'
                    ? 'Maia-2 ONNX (model loaded)'
                    : maiaLoading
                      ? 'Maia-2 ONNX (loading model)'
                      : 'Maia-2 ONNX (model not loaded)',
                label: (
                  <>
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        engineMode === 'maia-2'
                          ? 'bg-[#171412]/70'
                          : maiaStatus === 'installed'
                            ? 'bg-[var(--color-emerald-accent)]'
                            : maiaStatus === 'error'
                              ? 'bg-[var(--color-crimson-accent)]'
                              : maiaLoading
                                ? 'animate-pulse bg-[var(--color-brass)]'
                                : 'bg-[var(--color-ivory-subtle)]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>Maia-2</span>
                  </>
                ),
              },
            ]}
          />
          <InfoPopover
            label="Engine & rating info"
            title="Isolated Offline Engines"
            body={`TS ships 10 built-in personalities (${BOT_RATING_DISCLAIMER}). SF19 (GPL-3.0, 1.87 MB) auto-activates in an isolated UCI Web Worker with SHA-256 verification. Maia-2 (MIT) lazily loads model.onnx (or user-imported .onnx); Maia-3 (AGPL-3.0) is excluded.`}
            align="right"
          />
        </div>
      )}

      {/* Engine Mode 2: Stockfish 19 Lite (Zero install gates — auto-activates on idle or on demand) */}
      {engineMode === 'stockfish-19' ? (
        <div
          className="lr-bevel-card rounded-lg p-3.5"
          data-testid="sf19-controls-panel"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[var(--color-ivory)]">
                  Stockfish 19 Lite
                </span>
                {sfStatus === 'installed' ? (
                  <span
                    data-testid="sf19-ready-label"
                    className="text-[11px] font-medium text-[var(--color-emerald-accent)]"
                  >
                    Ready
                  </span>
                ) : sfLoading ? (
                  <span
                    data-testid="sf19-activating-label"
                    className="font-mono-tabular text-[11px] font-medium text-[var(--color-brass)]"
                  >
                    {sfStatus === 'verifying'
                      ? 'Verifying SHA-256…'
                      : `Activating ${stockfishState?.progressPct ?? 0}%…`}
                  </span>
                ) : sfStatus === 'error' ? (
                  <span
                    data-testid="sf19-error-label"
                    className="text-[11px] font-medium text-[var(--color-crimson-accent)]"
                  >
                    Load error
                  </span>
                ) : (
                  <span className="text-[11px] text-[var(--color-ivory-muted)]">
                    Auto-loads offline
                  </span>
                )}
              </div>
              <button
                type="button"
                data-testid="sf-uncapped-toggle"
                aria-pressed={stockfishUncapped}
                onClick={() => onStockfishUncappedChange?.(!stockfishUncapped)}
                className={`lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium ${
                  stockfishUncapped
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass)] font-semibold text-[#171412]'
                    : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Max / Uncapped
              </button>
            </div>

            {sfStatus === 'error' && stockfishState?.errorMessage && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 px-2.5 py-2 text-[11px] text-[var(--color-ivory)]"
              >
                <span className="min-w-0 flex-1">{stockfishState.errorMessage}</span>
                {onRetryStockfish && (
                  <button
                    type="button"
                    onClick={onRetryStockfish}
                    className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded bg-[var(--color-brass)] px-2.5 text-[11px] font-semibold text-[#171412]"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Retry
                  </button>
                )}
              </div>
            )}

            {stockfishUncapped ? (
              <div
                data-testid="sf-uncapped-readout"
                className="rounded-md border border-[var(--color-brass)]/50 bg-[var(--color-parlor-bg)] px-3 py-2 text-xs text-[var(--color-ivory)]"
              >
                <span className="font-semibold text-[var(--color-brass)]">Max / Uncapped</span>
                <span className="ml-2 text-[11px] text-[var(--color-ivory-muted)]">
                  Full Stockfish 19 search strength
                </span>
              </div>
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor={compact ? 'lr-sf-elo-compact' : 'lr-sf-elo-home'}
                    className="text-xs text-[var(--color-ivory-muted)]"
                  >
                    UCI Elo
                  </label>
                  <span
                    className="font-mono-tabular text-base font-semibold text-[var(--color-brass)]"
                    data-testid="sf-elo-readout"
                  >
                    {clampedSfElo}
                  </span>
                </div>
                <input
                  id={compact ? 'lr-sf-elo-compact' : 'lr-sf-elo-home'}
                  type="range"
                  min={stockfishEloMin}
                  max={stockfishEloMax}
                  step={10}
                  value={clampedSfElo}
                  onChange={(e) => onStockfishEloChange?.(Number(e.target.value))}
                  aria-label="Stockfish 19 UCI Elo"
                  style={{'--slider-pct': `${sfPct}%`} as React.CSSProperties}
                  className="lr-slider"
                />
                <div className="flex justify-between text-[10px] text-[var(--color-ivory-subtle)]">
                  <span className="font-mono-tabular">{stockfishEloMin}</span>
                  <span className="font-mono-tabular">2250</span>
                  <span className="font-mono-tabular">{stockfishEloMax}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SF_PRESETS.map((elo) => (
                    <button
                      key={elo}
                      type="button"
                      onClick={() => {
                        onStockfishUncappedChange?.(false);
                        onStockfishEloChange?.(elo);
                      }}
                      aria-pressed={clampedSfElo === elo}
                      className={`lr-press font-mono-tabular min-h-[32px] rounded-md border px-2.5 text-[11px] font-medium ${
                        clampedSfElo === elo
                          ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                          : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      {elo}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      ) : engineMode === 'maia-2' ? (
        /* Engine Mode 3: Maia-2 ONNX (MIT — lazy default fetch or user .onnx import) */
        <div
          className="lr-bevel-card rounded-lg p-3.5"
          data-testid="maia2-controls-panel"
        >
          {onImportMaiaFile && (
            <input
              ref={maiaFileInputRef}
              type="file"
              accept=".onnx"
              className="hidden"
              aria-label="Choose MIT Maia-2 .onnx model file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) {
                  onImportMaiaFile(file);
                }
              }}
            />
          )}

          {maiaLoading ? (
            <div className="space-y-2.5 text-xs" data-testid="maia2-loading-panel">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--color-brass)]">
                  {maiaStatus === 'verifying'
                    ? 'Verifying Maia-2 SHA-256…'
                    : 'Loading Maia-2 ONNX model…'}
                </span>
                <span className="font-mono-tabular font-semibold text-[var(--color-ivory)]">
                  {maiaState?.progressPct ?? 0}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-parlor-bg)]">
                <div
                  className="h-full origin-left bg-[var(--color-brass)] transition-transform duration-150 motion-reduce:transition-none"
                  style={{
                    transform: `scaleX(${Math.max(0.03, (maiaState?.progressPct ?? 0) / 100)})`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-ivory-muted)]">
                <span>MIT-licensed ONNX neural weights</span>
                {onCancelMaia && (
                  <button
                    type="button"
                    data-testid="picker-cancel-maia2-btn"
                    onClick={onCancelMaia}
                    className="lr-press inline-flex min-h-[30px] items-center gap-1 rounded border border-[var(--color-parlor-border-strong)] px-2.5 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ) : maiaStatus !== 'installed' ? (
            <div className="space-y-2.5 text-xs" data-testid="maia2-not-loaded">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-brass)]" />
                <div>
                  <p className="font-semibold text-[var(--color-ivory)]">
                    Maia-2 Not Loaded
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-ivory-muted)]">
                    {maiaState?.errorMessage ??
                      'Place MIT-licensed model.onnx at /engines/maia-2/model.onnx or import a local .onnx file.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onRetryMaia && (
                  <button
                    type="button"
                    data-testid="picker-retry-maia2-btn"
                    onClick={onRetryMaia}
                    className="lr-press inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[var(--color-brass)] px-3 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry
                  </button>
                )}
                {(onImportMaiaFile || onOpenPacks) && (
                  <button
                    type="button"
                    data-testid="picker-import-maia2-btn"
                    onClick={() => {
                      if (onImportMaiaFile) {
                        maiaFileInputRef.current?.click();
                      } else {
                        onOpenPacks?.();
                      }
                    }}
                    className="lr-press inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
                    Import .onnx
                  </button>
                )}
                {onEngineModeChange && (
                  <>
                    <button
                      type="button"
                      data-testid="picker-fallback-ts-btn"
                      onClick={() => onEngineModeChange('pure-ts')}
                      className="lr-press inline-flex min-h-[36px] items-center rounded-md border border-[var(--color-parlor-border)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                    >
                      Play TS
                    </button>
                    <button
                      type="button"
                      data-testid="picker-fallback-sf19-btn"
                      onClick={() => onEngineModeChange('stockfish-19')}
                      className="lr-press inline-flex min-h-[36px] items-center rounded-md border border-[var(--color-parlor-border)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                    >
                      Play SF19
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--color-ivory)]">
                    Target Rating
                  </span>
                  {maiaState?.customFileName && (
                    <span className="font-mono-tabular truncate text-[10px] text-[var(--color-emerald-accent)]">
                      {maiaState.customFileName}
                    </span>
                  )}
                </div>
                <span className="font-mono-tabular text-sm font-semibold text-[var(--color-brass)]">
                  {maiaElo}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {MAIA_RATINGS.map((elo) => (
                  <button
                    key={elo}
                    type="button"
                    onClick={() => onMaiaEloChange?.(elo)}
                    aria-pressed={maiaElo === elo}
                    className={`lr-press font-mono-tabular min-h-[34px] rounded-md border text-[11px] font-medium ${
                      maiaElo === elo
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {elo}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Engine Mode 1: Pure TypeScript 10-Bot Uniform Roster + Custom Slider */
        <>
          <div className="mb-2 flex items-center justify-between gap-2">
            <SlidingTabs<'roster' | 'custom'>
              ariaLabel="Choose opponent mode"
              value={isCustomMode ? 'custom' : 'roster'}
              onChange={(mode) => {
                if (mode === 'custom') {
                  onSelectCustom();
                } else if (isCustomMode) {
                  onSelectBuiltIn('rowan');
                }
              }}
              className="w-[230px]"
              items={[
                {id: 'roster', label: 'Bot Roster'},
                {id: 'custom', label: 'Custom Elo'},
              ]}
            />
          </div>

          {!isCustomMode ? (
            <div
              className={`grid gap-1.5 ${
                compact
                  ? 'lr-scroll max-h-[248px] grid-cols-2 overflow-y-auto pr-0.5'
                  : 'grid-cols-2 @[440px]:grid-cols-5'
              }`}
              role="radiogroup"
              aria-label="Built-in chess bots"
            >
              {EXTENDED_BOT_PROFILES.map((bot) => {
                const active = bot.id === selectedBotId;
                const accent = getBotAccentTheme(bot.playstyle);
                return (
                  <button
                    key={bot.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-bot-card={bot.id}
                    onClick={() => onSelectBuiltIn(bot.id)}
                    onPointerMove={spotlight.onPointerMove}
                    title={`${bot.name} (~${bot.estimatedElo}) · ${bot.playstyleLabel}`}
                    className={`lr-spotlight-card lr-press group relative flex h-[64px] flex-col justify-between overflow-hidden rounded-xl px-2.5 py-2 text-left transition-all duration-150 sm:h-[72px] sm:py-2.5 ${
                      active
                        ? 'lr-border-beam lr-border-beam-soft border border-[var(--color-brass)] bg-[linear-gradient(180deg,rgba(200,155,75,0.20)_0%,rgba(42,33,24,0.96)_100%)] shadow-[inset_0_1px_0_rgba(255,236,192,0.24),0_6px_22px_rgba(200,155,75,0.18)]'
                        : 'lr-bevel-card hover:border-[var(--color-parlor-border-strong)] hover:bg-[linear-gradient(180deg,rgba(62,53,46,0.95)_0%,rgba(36,31,27,0.98)_100%)] hover:shadow-[inset_0_1px_0_rgba(255,236,192,0.12),0_4px_14px_rgba(0,0,0,0.34)]'
                    }`}
                  >
                    {/* Subtle playstyle accent top hairline */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-x-3 top-0 h-[1.5px] rounded-full transition-opacity duration-150 ${
                        active ? 'opacity-100' : 'opacity-45 group-hover:opacity-90'
                      }`}
                      style={{
                        background: `linear-gradient(90deg, transparent, ${active ? '#E6BD6A' : accent.stroke}, transparent)`,
                      }}
                    />

                    {/* Row 1: Bespoke medallion + Name */}
                    <div className="relative z-10 flex w-full items-center gap-2">
                      <BotProfileEmblem
                        botId={bot.id}
                        playstyle={bot.playstyle}
                        className="h-6 w-6 shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:scale-[1.06] sm:h-7 sm:w-7"
                      />
                      <span className="truncate text-[12.5px] font-semibold tracking-tight text-[var(--color-ivory)] sm:text-[13px]">
                        {bot.name}
                      </span>
                    </div>

                    {/* Row 2: Brass Elo + clean playstyle label (zero truncation on 5x2) */}
                    <div className="relative z-10 flex w-full items-baseline justify-between gap-1 leading-[1.35]">
                      <span
                        className={`font-mono-tabular shrink-0 text-[10.5px] font-semibold ${
                          active ? 'text-[#F0CA7A]' : 'text-[var(--color-brass)]'
                        }`}
                      >
                        ~{bot.estimatedElo}
                      </span>
                      <span
                        className="truncate pb-px text-[10px] font-medium tracking-[-0.01em] text-[var(--color-ivory-subtle)]"
                        data-style-label={bot.id}
                      >
                        {bot.playstyleLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div
              className="lr-bevel-card rounded-lg p-3.5"
              data-testid="custom-elo-panel"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <label
                  htmlFor={compact ? 'lr-custom-elo-compact' : 'lr-custom-elo-home'}
                  className="text-xs font-semibold text-[var(--color-ivory)]"
                >
                  Target Strength
                </label>
                <div className="flex items-baseline gap-2">
                  <span
                    className="font-mono-tabular text-lg font-semibold text-[var(--color-brass)]"
                    data-testid="custom-elo-readout"
                  >
                    ~{activeProfile.estimatedElo}
                  </span>
                  <span className="text-[11px] text-[var(--color-ivory-muted)]">
                    {activeProfile.tierLabel}
                  </span>
                </div>
              </div>

              <input
                id={compact ? 'lr-custom-elo-compact' : 'lr-custom-elo-home'}
                type="range"
                min={BOT_CUSTOM_ELO_MIN}
                max={BOT_CUSTOM_ELO_MAX}
                step={BOT_CUSTOM_ELO_STEP}
                value={customElo}
                onChange={(e) => onCustomEloChange(Number(e.target.value))}
                aria-label="Custom bot estimated Elo"
                style={{'--slider-pct': `${sliderPct}%`} as React.CSSProperties}
                className="lr-slider mt-1"
              />

              <div className="flex justify-between text-[10px] text-[var(--color-ivory-subtle)]">
                <span className="font-mono-tabular">{BOT_CUSTOM_ELO_MIN}</span>
                <span className="font-mono-tabular">1050</span>
                <span className="font-mono-tabular">{BOT_CUSTOM_ELO_MAX}</span>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {ELO_PRESETS.map((preset) => (
                  <button
                    key={preset.elo}
                    type="button"
                    onClick={() => onCustomEloChange(preset.elo)}
                    aria-pressed={customElo === preset.elo}
                    className={`lr-press min-h-[34px] rounded-md border px-2.5 text-[11px] font-medium ${
                      customElo === preset.elo
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="mt-3">
                <span className="mb-1.5 block text-[11px] font-medium text-[var(--color-ivory-muted)]">
                  Playstyle bias
                </span>
                <div
                  className="grid grid-cols-3 gap-1.5 @[420px]:grid-cols-5"
                  role="group"
                  aria-label="Custom bot playstyle"
                >
                  {SLIDER_PLAYSTYLE_OPTIONS.map((style) => {
                    const active = customPlaystyle === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        aria-pressed={active}
                        title={style.summary}
                        onClick={() => onCustomPlaystyleChange(style.id)}
                        className={`lr-press min-h-[36px] rounded-md border px-2 py-1 text-[11px] font-medium ${
                          active
                            ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                            : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                        }`}
                      >
                        {style.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Compact 1-Line Selected Bot Spotlight Bar (keeps W-D-L cleanly out of grid cards) */}
          {!compact && (() => {
            const spotlightAccent = getBotAccentTheme(activeProfile.playstyle);
            return (
              <div
                data-testid="selected-bot-bar"
                className="lr-bevel-card mt-2.5 flex min-h-[48px] items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {!isCustomMode && (
                    <BotProfileEmblem
                      botId={activeProfile.id}
                      playstyle={activeProfile.playstyle}
                      className="h-7 w-7 shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]"
                    />
                  )}
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 sm:flex-nowrap">
                    <span className="shrink-0 font-semibold text-[var(--color-ivory)]">
                      {activeProfile.name}
                    </span>
                    <span className="font-mono-tabular shrink-0 font-semibold text-[var(--color-brass)]">
                      ~{activeProfile.estimatedElo}
                    </span>
                    <span
                      className="hidden shrink-0 items-center gap-1 rounded border border-white/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-ivory)] sm:inline-flex"
                      style={{backgroundColor: spotlightAccent.badgeBg}}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{backgroundColor: spotlightAccent.stroke}}
                      />
                      {activeProfile.playstyleLabel}
                    </span>
                    <span className="truncate text-[11px] text-[var(--color-ivory-muted)]">
                      {activeProfile.tagline}
                    </span>
                  </div>
                </div>

                {activeRecord && activeRecord.total > 0 && (
                  <span
                    data-testid="selected-bot-record"
                    className="font-mono-tabular shrink-0 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--color-ivory-muted)]"
                    title={`Record vs ${activeProfile.name}: ${activeRecord.wins} wins, ${activeRecord.draws} draws, ${activeRecord.losses} losses`}
                  >
                    {activeRecord.wins}W · {activeRecord.draws}D · {activeRecord.losses}L
                  </span>
                )}
              </div>
            );
          })()}
        </>
      )}
    </div>
  );
}
