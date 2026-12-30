import { useMemo, useRef } from 'react';
import { Lock, Minus, Plus, Sparkles, Swords, Users } from 'lucide-react';
import {
  EU_AI_ACT_DISCLOSURE,
  MAIA3_ELO_MAX,
  MAIA3_ELO_MIN,
  PARLOR_BOTS,
  STOCKFISH_ELO_MAX,
  STOCKFISH_ELO_MIN,
  TIME_CONTROL_PRESETS,
  clampMaia3Elo,
  clampStockfishElo,
  eloPresets,
  formatEngineBadge,
  getMaia3PackStatus,
  type ColorChoice,
  type ParlorBot,
  type StrengthSelection,
  type TimeControlPreset,
} from '../core/parlorData';
import type { PickerPreferences } from '../core/storage';
import { BotProfileEmblem, getBotAccentTheme, resolveBotStyle } from './BotProfileEmblem';
import { InfoPopover } from './InfoPopover';
import { SlidingTabs } from './ParlorMotion';

function handleCardSpotlight(e: React.PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const x = ((e.clientX - rect.left) / rect.width) * 100;
  const y = ((e.clientY - rect.top) / rect.height) * 100;
  e.currentTarget.style.setProperty('--spot-x', `${x.toFixed(1)}%`);
  e.currentTarget.style.setProperty('--spot-y', `${y.toFixed(1)}%`);
}

export interface BotPickerProps {
  readonly picker: PickerPreferences;
  readonly onChange: (next: PickerPreferences) => void;
  readonly onStartEngineGame: (override?: Partial<PickerPreferences>) => void;
  readonly onStartPassAndPlay: () => void;
  readonly onOpenPackManager: () => void;
  readonly compact?: boolean;
}

export interface StartMatchConfig {
  mode: 'stockfish19' | 'pass_and_play';
  playerColor: ColorChoice;
  strength: StrengthSelection;
  opponentLabel: string;
  timeControl: TimeControlPreset;
}

export function resolveSelectedTimeControl(picker: PickerPreferences): TimeControlPreset {
  if (picker.timeControlId === 'custom') {
    const mins = Math.max(1, Math.min(180, Math.round(picker.customBaseMinutes || 10)));
    const inc = Math.max(0, Math.min(60, Math.round(picker.customIncrementSeconds || 0)));
    return {
      id: 'custom',
      label: `${mins}+${inc} Custom`,
      category: 'custom',
      baseMs: mins * 60_000,
      incrementMs: inc * 1_000,
    };
  }
  return (
    TIME_CONTROL_PRESETS.find((t) => t.id === picker.timeControlId) ?? TIME_CONTROL_PRESETS[5]
  );
}

export function resolveMatchConfig(picker: PickerPreferences): StartMatchConfig {
  const tc = resolveSelectedTimeControl(picker);
  if (picker.tab === 'roster') {
    const bot =
      PARLOR_BOTS.find((b) => b.id === picker.selectedBotId) ?? PARLOR_BOTS[PARLOR_BOTS.length - 1];
    return {
      mode: 'stockfish19',
      playerColor: picker.colorChoice,
      strength:
        bot.engine === 'stockfish19' ? { kind: 'max' } : { kind: 'elo', elo: bot.elo },
      opponentLabel: bot.name,
      timeControl: tc,
    };
  }
  const label =
    picker.strength.kind === 'max'
      ? 'Stockfish 19 Max'
      : picker.humanLikeMaia3
      ? `Maia-3 (${picker.strength.elo})`
      : `Stockfish 19 (${picker.strength.elo})`;
  return {
    mode: 'stockfish19',
    playerColor: picker.colorChoice,
    strength: picker.strength,
    opponentLabel: label,
    timeControl: tc,
  };
}

export function BotPicker({
  picker,
  onChange,
  onStartEngineGame,
  onStartPassAndPlay,
  onOpenPackManager,
  compact = false,
}: BotPickerProps) {
  const sliderRef = useRef<HTMLInputElement | null>(null);
  const maia3 = useMemo(() => getMaia3PackStatus(), []);

  const selectedBot: ParlorBot = useMemo(
    () => PARLOR_BOTS.find((b) => b.id === picker.selectedBotId) ?? PARLOR_BOTS[PARLOR_BOTS.length - 1],
    [picker.selectedBotId]
  );

  const activeEngine =
    picker.tab === 'roster'
      ? selectedBot.engine
      : picker.humanLikeMaia3
      ? 'maia3'
      : 'stockfish19';

  const isMaiaBlocked = activeEngine === 'maia3' && !maia3.enabled;
  const badge = formatEngineBadge(activeEngine);

  const sliderMin = picker.humanLikeMaia3 ? MAIA3_ELO_MIN : STOCKFISH_ELO_MIN;
  const sliderMax = picker.humanLikeMaia3 ? MAIA3_ELO_MAX : STOCKFISH_ELO_MAX;
  const currentEloValue =
    picker.strength.kind === 'max'
      ? sliderMax
      : picker.humanLikeMaia3
      ? clampMaia3Elo(picker.strength.elo)
      : clampStockfishElo(picker.strength.elo);

  const sliderPct = Math.round(
    ((currentEloValue - sliderMin) / Math.max(1, sliderMax - sliderMin)) * 100
  );

  const presets = eloPresets(picker.humanLikeMaia3);

  const setElo = (elo: number) => {
    const clamped = picker.humanLikeMaia3 ? clampMaia3Elo(elo) : clampStockfishElo(elo);
    onChange({
      ...picker,
      strength: { kind: 'elo', elo: clamped },
    });
  };

  const toggleHumanLike = () => {
    const nextHuman = !picker.humanLikeMaia3;
    const baseElo = picker.strength.kind === 'max' ? 2000 : picker.strength.elo;
    const nextElo = nextHuman ? clampMaia3Elo(baseElo) : clampStockfishElo(baseElo);
    onChange({
      ...picker,
      humanLikeMaia3: nextHuman,
      strength: { kind: 'elo', elo: nextElo },
    });
  };

  return (
    <div className="w-full space-y-3.5 @container" data-testid="merged-engine-picker">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SlidingTabs<'roster' | 'custom'>
          tabs={[
            { id: 'roster', label: 'Bot Roster' },
            { id: 'custom', label: 'Custom Elo' },
          ]}
          value={picker.tab}
          onChange={(tab) => onChange({ ...picker, tab })}
          className="w-[240px]"
        />

        <div className="flex items-center gap-1.5">
          <span
            data-testid="engine-badge-pill"
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
              badge.engine === 'maia3'
                ? 'border-[var(--color-brass)]/50 bg-[var(--color-brass-dim)] text-[var(--color-brass-text)]'
                : 'border-[var(--color-emerald-accent)]/40 bg-[var(--color-emerald-accent)]/12 text-[var(--color-emerald-accent)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                badge.engine === 'maia3'
                  ? maia3.enabled
                    ? 'bg-[var(--color-emerald-accent)]'
                    : 'bg-[var(--color-brass)]'
                  : 'bg-[var(--color-emerald-accent)]'
              }`}
            />
            {badge.label}
          </span>
          <InfoPopover
            label="Engine licensing and architecture details"
            title="Offline Engines"
            body="Stockfish 19 runs locally inside an isolated classic Web Worker for full strength and custom UCI ratings. Maia-3 neural weights remain fail-closed until verified and unlocked inside Pack Manager."
            align="right"
          />
        </div>
      </div>

      {picker.tab === 'roster' ? (
        <div className="space-y-2.5">
          <div
            className={`grid gap-1.5 ${
              compact
                ? 'lr-scroll max-h-[250px] grid-cols-2 overflow-y-auto pr-0.5'
                : 'grid-cols-2 @[460px]:grid-cols-3 @[600px]:grid-cols-4'
            }`}
            role="radiogroup"
            aria-label="Parlor bot opponents"
          >
            {PARLOR_BOTS.map((bot) => {
              const active = bot.id === selectedBot.id;
              const style = resolveBotStyle(bot.id);
              const accent = getBotAccentTheme(style);
              const botLocked = bot.engine === 'maia3' && !maia3.enabled;
              return (
                <button
                  key={bot.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-bot-card={bot.id}
                  onClick={() => onChange({ ...picker, selectedBotId: bot.id })}
                  onPointerMove={handleCardSpotlight}
                  title={`${bot.name} (${bot.elo}) - ${bot.style}`}
                  className={`lr-spotlight-card lr-press group relative flex min-h-[68px] flex-col justify-between overflow-hidden rounded-xl px-2.5 py-2 text-left transition-all duration-150 ${
                    active
                      ? 'lr-border-beam lr-border-beam-soft border border-[var(--color-brass)] bg-[var(--color-brass-dim)] shadow-md'
                      : 'lr-bevel-card hover:border-[var(--color-parlor-border-strong)] hover:bg-[var(--color-parlor-elevated)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-x-3 top-0 h-[2px] rounded-full transition-opacity duration-150 ${
                      active ? 'opacity-100' : 'opacity-45 group-hover:opacity-90'
                    }`}
                    style={{
                      background: `linear-gradient(90deg, transparent, ${accent.stroke}, transparent)`,
                    }}
                  />

                  <div className="relative z-10 flex w-full items-center gap-2">
                    <BotProfileEmblem
                      botId={bot.id}
                      playstyle={style}
                      className="h-6 w-6 shrink-0 transition-transform duration-150 group-hover:scale-[1.06]"
                    />
                    <span className="truncate text-[12.5px] font-semibold tracking-tight text-[var(--color-ivory)]">
                      {bot.name}
                    </span>
                  </div>

                  <div className="relative z-10 flex w-full items-center justify-between gap-1 text-[11px]">
                    <span className="font-mono-tabular font-semibold text-[var(--color-brass-text)]">
                      {bot.engine === 'stockfish19' ? 'Max' : bot.elo}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--color-ivory-muted)]">
                      {botLocked && <Lock className="h-2.5 w-2.5" aria-hidden="true" />}
                      {bot.engine === 'stockfish19' ? 'SF19' : 'Maia-3'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lr-bevel-card flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2.5">
              <BotProfileEmblem
                botId={selectedBot.id}
                className="h-7 w-7 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[var(--color-ivory)]">
                    {selectedBot.name}
                  </span>
                  <span className="font-mono-tabular font-semibold text-[var(--color-brass-text)]">
                    {selectedBot.engine === 'stockfish19' ? 'Uncapped' : `${selectedBot.elo} Elo`}
                  </span>
                </div>
                <p className="truncate text-[11px] text-[var(--color-ivory-muted)]">
                  {selectedBot.style}
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="lr-bevel-card space-y-3 rounded-xl p-3.5" data-testid="custom-elo-panel">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                role="switch"
                aria-checked={picker.humanLikeMaia3}
                data-testid="human-like-switch"
                onClick={toggleHumanLike}
                className={`lr-press inline-flex min-h-[34px] items-center gap-2 rounded-md border px-3 text-xs font-medium ${
                  picker.humanLikeMaia3
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                    : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    picker.humanLikeMaia3
                      ? 'bg-[var(--color-brass)]'
                      : 'bg-[var(--color-ivory-subtle)]'
                  }`}
                />
                Human-like (Maia-3)
              </button>

              {!picker.humanLikeMaia3 && (
                <button
                  type="button"
                  data-testid="sf-max-toggle"
                  aria-pressed={picker.strength.kind === 'max'}
                  onClick={() =>
                    onChange({
                      ...picker,
                      strength:
                        picker.strength.kind === 'max'
                          ? { kind: 'elo', elo: 2000 }
                          : { kind: 'max' },
                    })
                  }
                  className={`lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium ${
                    picker.strength.kind === 'max'
                      ? 'border-[var(--color-brass)] bg-[var(--color-brass)] font-semibold text-[var(--color-brass-ink)]'
                      : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Max
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Decrease target Elo by 10"
                disabled={picker.strength.kind === 'max'}
                onClick={() => setElo(currentEloValue - 10)}
                className="lr-press flex h-8 w-8 items-center justify-center rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span
                data-testid="custom-elo-readout"
                className="font-mono-tabular min-w-[68px] text-center text-base font-semibold text-[var(--color-brass-text)]"
              >
                {picker.strength.kind === 'max' ? 'Max' : currentEloValue}
              </span>
              <button
                type="button"
                aria-label="Increase target Elo by 10"
                disabled={picker.strength.kind === 'max'}
                onClick={() => setElo(currentEloValue + 10)}
                className="lr-press flex h-8 w-8 items-center justify-center rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {picker.strength.kind === 'max' ? (
            <div className="rounded-md border border-[var(--color-brass)]/40 bg-[var(--color-parlor-bg)] px-3 py-2 text-xs text-[var(--color-ivory-muted)]">
              Uncapped Stockfish 19 runs at full Skill Level 20.
            </div>
          ) : (
            <>
              <input
                ref={sliderRef}
                type="range"
                min={sliderMin}
                max={sliderMax}
                step={10}
                value={currentEloValue}
                onChange={(e) => setElo(Number(e.target.value))}
                aria-label="Custom Elo strength"
                style={{ '--slider-pct': `${sliderPct}%` } as React.CSSProperties}
                className="lr-slider"
              />
              <div className="flex flex-wrap gap-1.5">
                {presets.map((elo) => {
                  const active = picker.strength.kind === 'elo' && currentEloValue === elo;
                  return (
                    <button
                      key={elo}
                      type="button"
                      onClick={() => setElo(elo)}
                      aria-pressed={active}
                      className={`lr-press font-mono-tabular min-h-[32px] rounded-md border px-2.5 text-[11px] font-medium ${
                        active
                          ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                          : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      {elo}
                    </button>
                  );
                })}
                {!picker.humanLikeMaia3 && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...picker, strength: { kind: 'max' } })}
                    className="lr-press font-mono-tabular min-h-[32px] rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-[11px] font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                  >
                    Max
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {isMaiaBlocked && (
        <div
          role="status"
          data-testid="maia3-locked-notice"
          className="rounded-lg border border-[var(--color-brass)]/50 bg-[var(--color-parlor-surface)] p-3 text-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-semibold text-[var(--color-ivory)]">
                  Maia-3 model pack is currently locked
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--color-ivory-muted)]">
                  Weights for {maia3.filename} are awaiting verified checksum and license approval.
                  Play with Stockfish 19 immediately or check Pack Manager.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...picker,
                    tab: 'custom',
                    humanLikeMaia3: false,
                    strength: {
                      kind: 'elo',
                      elo: picker.tab === 'roster' ? selectedBot.elo : currentEloValue,
                    },
                  })
                }
                className="lr-press min-h-[32px] rounded-md bg-[var(--color-brass)] px-2.5 text-[11px] font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
              >
                Use Stockfish 19
              </button>
              <button
                type="button"
                onClick={onOpenPackManager}
                className="lr-press min-h-[32px] rounded-md border border-[var(--color-parlor-border-strong)] px-2.5 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                Pack Manager
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Play side + Time Control */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="lr-bevel-card rounded-xl p-3">
          <span className="mb-2 block text-xs font-medium text-[var(--color-ivory-muted)]">
            Play as
          </span>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Play as color">
            {(
              [
                { id: 'w', label: 'White' },
                { id: 'random', label: 'Random' },
                { id: 'b', label: 'Black' },
              ] as ReadonlyArray<{ id: ColorChoice; label: string }>
            ).map((opt) => {
              const active = picker.colorChoice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...picker, colorChoice: opt.id })}
                  className={`lr-press min-h-[36px] rounded-md border text-xs font-medium ${
                    active
                      ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                      : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lr-bevel-card rounded-xl p-3">
          <span className="mb-2 block text-xs font-medium text-[var(--color-ivory-muted)]">
            Time control
          </span>
          <div className="flex flex-wrap gap-1">
            {TIME_CONTROL_PRESETS.slice(0, 5).map((tc) => {
              const active = picker.timeControlId === tc.id;
              return (
                <button
                  key={tc.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...picker, timeControlId: tc.id })}
                  className={`lr-press min-h-[32px] rounded-md border px-2 text-[11px] font-medium ${
                    active
                      ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                      : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                  }`}
                >
                  {tc.label}
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={picker.timeControlId === 'rapid_10_0'}
              onClick={() => onChange({ ...picker, timeControlId: 'rapid_10_0' })}
              className={`lr-press min-h-[32px] rounded-md border px-2 text-[11px] font-medium ${
                picker.timeControlId === 'rapid_10_0'
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              10+0 Rapid
            </button>
            <button
              type="button"
              aria-pressed={picker.timeControlId === 'custom'}
              onClick={() => onChange({ ...picker, timeControlId: 'custom' })}
              className={`lr-press min-h-[32px] rounded-md border px-2 text-[11px] font-medium ${
                picker.timeControlId === 'custom'
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              Custom
            </button>
          </div>
          {picker.timeControlId === 'custom' && (
            <div className="mt-2 flex items-center gap-2 text-xs">
              <label className="flex items-center gap-1 text-[var(--color-ivory-muted)]">
                Min
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={picker.customBaseMinutes}
                  onChange={(e) =>
                    onChange({
                      ...picker,
                      customBaseMinutes: Math.max(1, Math.min(180, Number(e.target.value) || 10)),
                    })
                  }
                  className="font-mono-tabular w-14 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-1.5 py-1 text-xs text-[var(--color-ivory)]"
                />
              </label>
              <label className="flex items-center gap-1 text-[var(--color-ivory-muted)]">
                Inc (s)
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={picker.customIncrementSeconds}
                  onChange={(e) =>
                    onChange({
                      ...picker,
                      customIncrementSeconds: Math.max(0, Math.min(60, Number(e.target.value) || 0)),
                    })
                  }
                  className="font-mono-tabular w-14 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-1.5 py-1 text-xs text-[var(--color-ivory)]"
                />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Primary Launch Buttons */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          data-testid="start-engine-game-btn"
          disabled={isMaiaBlocked}
          onClick={() => onStartEngineGame()}
          className="lr-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--color-brass)] px-5 text-sm font-semibold text-[var(--color-brass-ink)] shadow-sm hover:bg-[var(--color-brass-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Swords className="h-4 w-4" aria-hidden="true" />
          <span>{isMaiaBlocked ? 'Maia-3 model locked' : `Play ${badge.label}`}</span>
        </button>

        <button
          type="button"
          data-testid="start-pass-play-btn"
          onClick={onStartPassAndPlay}
          className="lr-press inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-4 text-sm font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
        >
          <Users className="h-4 w-4 text-[var(--color-brass-text)]" aria-hidden="true" />
          <span>Pass and play</span>
        </button>
      </div>

      <p className="text-[11px] leading-relaxed text-[var(--color-ivory-subtle)]">
        {EU_AI_ACT_DISCLOSURE}
      </p>
    </div>
  );
}
