import { useMemo, useRef } from 'react';
import { Lock, Minus, Plus, Swords, Users } from 'lucide-react';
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
import { EloArcGauge } from './ParlorHardware';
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
  mode: 'maia3' | 'stockfish19' | 'pass_and_play';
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
      mode: bot.engine,
      playerColor: picker.colorChoice,
      strength:
        bot.engine === 'stockfish19' ? { kind: 'max' } : { kind: 'elo', elo: bot.elo },
      opponentLabel: bot.name,
      timeControl: tc,
    };
  }
  const isMaia = picker.humanLikeMaia3;
  const label =
    picker.strength.kind === 'max'
      ? 'Stockfish 19 Max'
      : isMaia
      ? `Maia-3 (${clampMaia3Elo(picker.strength.elo)})`
      : `Stockfish 19 (${clampStockfishElo(picker.strength.elo)})`;
  return {
    mode: isMaia ? 'maia3' : 'stockfish19',
    playerColor: picker.colorChoice,
    strength: isMaia
      ? { kind: 'elo', elo: clampMaia3Elo(picker.strength.kind === 'max' ? 2000 : picker.strength.elo) }
      : picker.strength,
    opponentLabel: label,
    timeControl: tc,
  };
}

function getStrengthTierLabel(elo: number, isMax: boolean, isMaia3: boolean): string {
  if (isMax) return 'Uncapped SF19';
  if (isMaia3) {
    if (elo < 1000) return 'Beginner';
    if (elo < 1300) return 'Casual';
    if (elo < 1600) return 'Intermediate';
    if (elo < 1900) return 'Club Player';
    if (elo < 2200) return 'Strong Club';
    if (elo < 2500) return 'Master';
    return 'Grandmaster';
  }
  if (elo < 900) return 'Beginner';
  if (elo < 1200) return 'Casual';
  if (elo < 1500) return 'Intermediate';
  if (elo < 1800) return 'Club Player';
  if (elo < 2100) return 'Strong Club';
  if (elo < 2400) return 'Master';
  if (elo < 2750) return 'Grandmaster';
  return 'Superhuman';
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

  // Keep slider value and Max preset pill cleanly synchronized at all times.
  const isMaxActive =
    !picker.humanLikeMaia3 &&
    (picker.strength.kind === 'max' || currentEloValue >= STOCKFISH_ELO_MAX);

  const sliderPct = isMaxActive
    ? 100
    : Math.round(((currentEloValue - sliderMin) / Math.max(1, sliderMax - sliderMin)) * 100);

  const presets = eloPresets(picker.humanLikeMaia3);

  const setEloFromControl = (rawElo: number) => {
    if (!picker.humanLikeMaia3 && rawElo >= STOCKFISH_ELO_MAX) {
      onChange({ ...picker, strength: { kind: 'max' } });
      return;
    }
    const clamped = picker.humanLikeMaia3 ? clampMaia3Elo(rawElo) : clampStockfishElo(rawElo);
    onChange({
      ...picker,
      strength: { kind: 'elo', elo: clamped },
    });
  };

  const selectStockfishEngine = () => {
    if (picker.tab === 'roster') {
      if (selectedBot.engine === 'stockfish19') return;
      const sfBot = PARLOR_BOTS.find((b) => b.engine === 'stockfish19') ?? PARLOR_BOTS[PARLOR_BOTS.length - 1];
      onChange({ ...picker, selectedBotId: sfBot.id, humanLikeMaia3: false });
      return;
    }
    const nextElo =
      picker.strength.kind === 'max'
        ? STOCKFISH_ELO_MAX
        : clampStockfishElo(picker.strength.elo);
    onChange({
      ...picker,
      humanLikeMaia3: false,
      strength: picker.strength.kind === 'max' ? { kind: 'max' } : { kind: 'elo', elo: nextElo },
    });
  };

  const handleMaia3EngineClick = () => {
    if (!maia3.enabled) {
      onOpenPackManager();
      return;
    }
    if (picker.tab === 'roster') {
      const maiaBot = PARLOR_BOTS.find((b) => b.engine === 'maia3');
      onChange({
        ...picker,
        humanLikeMaia3: true,
        ...(maiaBot && selectedBot.engine !== 'maia3' ? { selectedBotId: maiaBot.id } : {}),
      });
      return;
    }
    const baseElo = picker.strength.kind === 'max' ? 2000 : picker.strength.elo;
    onChange({
      ...picker,
      humanLikeMaia3: true,
      strength: { kind: 'elo', elo: clampMaia3Elo(baseElo) },
    });
  };

  const tierLabel = getStrengthTierLabel(currentEloValue, isMaxActive, picker.humanLikeMaia3);

  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-4 @container" data-testid="merged-engine-picker">
      {/* Row 1: Mode toggle + info popover */}
      <div className="flex min-w-0 items-center justify-between gap-3">
        <SlidingTabs<'roster' | 'custom'>
          tabs={[
            { id: 'roster', label: 'Bot Roster' },
            { id: 'custom', label: 'Custom Elo' },
          ]}
          value={picker.tab}
          onChange={(tab) => onChange({ ...picker, tab })}
          className="w-[240px] max-w-[calc(100%-48px)] shrink-0"
        />

        <InfoPopover
          label="Engine licensing and architecture details"
          title="Offline Engines"
          body="Both engines run privately in your browser. Stockfish 19 delivers full-strength analysis and custom ratings (250–3190 + Max). Maia-3 (5M) runs a verified local neural network (600–2600 Elo) trained on human games."
          align="right"
        />
      </div>

      {/* Row 2: Sibling Engine Selector (Stockfish 19 | Maia-3 · Human-like) */}
      <div
        role="group"
        aria-label="Chess engine selector"
        data-testid="engine-selector-row"
        className="grid grid-cols-2 gap-2"
      >
        <button
          type="button"
          data-testid="engine-pill-stockfish19"
          data-active={activeEngine === 'stockfish19' ? 'true' : 'false'}
          aria-pressed={activeEngine === 'stockfish19'}
          onClick={selectStockfishEngine}
          className={`lr-keycap-chip inline-flex h-10 min-w-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-3 text-xs font-semibold ${
            activeEngine === 'stockfish19' ? '!text-[var(--color-brass-text)]' : ''
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              activeEngine === 'stockfish19'
                ? 'lr-turn-dot bg-[var(--color-emerald-accent)]'
                : 'bg-[var(--color-ivory-subtle)]/55'
            }`}
          />
          <span className="truncate">Stockfish 19</span>
        </button>

        <button
          type="button"
          data-testid="engine-pill-maia3"
          data-active={activeEngine === 'maia3' ? 'true' : 'false'}
          aria-pressed={activeEngine === 'maia3'}
          onClick={handleMaia3EngineClick}
          title={
            maia3.enabled
              ? 'Switch to Maia-3 human-like neural engine'
              : 'Maia-3 is locked — click to open Settings → Pack Manager'
          }
          className={`lr-keycap-chip inline-flex h-10 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-semibold ${
            activeEngine === 'maia3' ? '!text-[var(--color-brass-text)]' : ''
          }`}
        >
          {maia3.enabled ? (
            <span
              aria-hidden="true"
              className={`h-2 w-2 shrink-0 rounded-full ${
                activeEngine === 'maia3'
                  ? 'lr-turn-dot bg-[var(--color-emerald-accent)]'
                  : 'bg-[var(--color-ivory-subtle)]/55'
              }`}
            />
          ) : (
            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
          )}
          <span className="truncate">
            Maia-3<span className="hidden sm:inline"> · Human-like</span>
          </span>
        </button>
      </div>

      {picker.tab === 'roster' ? (
        <div className="space-y-3">
          <div
            className={`grid gap-2 ${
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
                  data-active={active ? 'true' : 'false'}
                  onClick={() => onChange({ ...picker, selectedBotId: bot.id })}
                  onPointerMove={handleCardSpotlight}
                  title={`${bot.name} (${bot.elo}) - ${bot.style}`}
                  className={`lr-keycap-chip lr-spotlight-3d group relative flex min-h-[70px] flex-col justify-between overflow-hidden rounded-xl px-2.5 py-2 text-left ${
                    active ? 'lr-border-beam lr-border-beam-soft' : ''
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

          <div className="lr-recessed-well flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2.5">
              <BotProfileEmblem botId={selectedBot.id} className="h-8 w-8 shrink-0" />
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
            <EloArcGauge
              min={selectedBot.engine === 'maia3' ? MAIA3_ELO_MIN : STOCKFISH_ELO_MIN}
              max={selectedBot.engine === 'maia3' ? MAIA3_ELO_MAX : STOCKFISH_ELO_MAX}
              value={selectedBot.elo}
              isMax={selectedBot.engine === 'stockfish19'}
              engineLabel={selectedBot.engine}
              compact
            />
          </div>
        </div>
      ) : (
        <div className="lr-recessed-well flex flex-col gap-3.5 rounded-xl p-3.5 sm:p-5" data-testid="custom-elo-panel">
          <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-4">
            {/* Left: Tight horizontal stepper + large Elo readout + live strength tier */}
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
              <button
                type="button"
                aria-label="Decrease target Elo by 10"
                onClick={() =>
                  setEloFromControl(
                    isMaxActive ? STOCKFISH_ELO_MAX - 10 : currentEloValue - 10
                  )
                }
                className="lr-keycap-secondary flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <div className="min-w-[82px] text-center sm:min-w-[112px]">
                <span
                  data-testid="custom-elo-readout"
                  className="font-mono-tabular block text-xl font-bold leading-none text-[var(--color-brass-text)] sm:text-[26px]"
                >
                  {isMaxActive ? 'Max' : currentEloValue}
                </span>
                <span
                  data-testid="custom-elo-tier"
                  className="mt-1.5 block truncate text-[10.5px] font-medium text-[var(--color-ivory-muted)] sm:text-[11px]"
                >
                  {tierLabel}
                </span>
              </div>
              <button
                type="button"
                aria-label="Increase target Elo by 10"
                disabled={isMaxActive || (picker.humanLikeMaia3 && currentEloValue >= sliderMax)}
                onClick={() => setEloFromControl(currentEloValue + 10)}
                className="lr-keycap-secondary flex h-9 w-9 shrink-0 items-center justify-center rounded-lg disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Right: Live calibrated radial brass Elo arc gauge */}
            <EloArcGauge
              min={sliderMin}
              max={sliderMax}
              value={currentEloValue}
              isMax={isMaxActive}
              engineLabel={picker.humanLikeMaia3 ? 'maia3' : 'stockfish19'}
            />
          </div>

          <input
            ref={sliderRef}
            type="range"
            min={sliderMin}
            max={sliderMax}
            step={10}
            value={isMaxActive ? sliderMax : currentEloValue}
            onChange={(e) => setEloFromControl(Number(e.target.value))}
            aria-label="Custom Elo strength"
            style={{ '--slider-pct': `${sliderPct}%` } as React.CSSProperties}
            className="lr-slider"
          />

          {/* Single synchronized preset strip with ONE Max pill at the end */}
          <div className="flex flex-wrap gap-2">
            {presets.map((elo) => {
              const active = !isMaxActive && currentEloValue === elo;
              return (
                <button
                  key={elo}
                  type="button"
                  onClick={() => setEloFromControl(elo)}
                  aria-pressed={active}
                  data-active={active ? 'true' : 'false'}
                  className="lr-keycap-chip font-mono-tabular min-h-9 min-w-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold"
                >
                  {elo}
                </button>
              );
            })}
            {!picker.humanLikeMaia3 && (
              <button
                type="button"
                data-testid="sf-max-toggle"
                aria-pressed={isMaxActive}
                data-solid={isMaxActive ? 'true' : 'false'}
                onClick={() =>
                  onChange({
                    ...picker,
                    strength: isMaxActive ? { kind: 'elo', elo: 2000 } : { kind: 'max' },
                  })
                }
                className="lr-keycap-chip font-mono-tabular min-h-9 min-w-0 whitespace-nowrap rounded-lg px-3 text-xs font-bold"
              >
                Max
              </button>
            )}
          </div>
        </div>
      )}

      {isMaiaBlocked && (
        <div
          role="status"
          data-testid="maia3-locked-notice"
          className="lr-recessed-well rounded-xl border border-[var(--color-brass)]/50 p-3 text-xs"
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
                className="lr-keycap-primary min-h-[32px] rounded-md px-2.5 text-[11px] font-semibold"
              >
                Use Stockfish 19
              </button>
              <button
                type="button"
                onClick={onOpenPackManager}
                className="lr-keycap-secondary min-h-[32px] rounded-md px-2.5 text-[11px] font-medium"
              >
                Pack Manager
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Play side (sliding recessed well) stacked cleanly above 2x4 Time control grid */}
      <div className="min-w-0">
        <span className="mb-2 block text-xs font-medium text-[var(--color-ivory-muted)]">
          Play as
        </span>
        <SlidingTabs<ColorChoice>
          tabs={[
            { id: 'w', label: 'White' },
            { id: 'random', label: 'Random' },
            { id: 'b', label: 'Black' },
          ]}
          value={picker.colorChoice}
          onChange={(colorChoice) => onChange({ ...picker, colorChoice })}
          className="w-full"
        />
      </div>

      <div className="lr-recessed-well min-w-0 rounded-xl p-3.5 sm:p-4">
        <span className="mb-2 block text-xs font-medium text-[var(--color-ivory-muted)]">
          Time control
        </span>
          <div
            className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            role="group"
            aria-label="Time control presets"
            data-testid="time-control-grid"
          >
            {[...TIME_CONTROL_PRESETS.slice(0, 7), { id: 'custom', label: 'Custom' }].map((tc) => {
              const active = picker.timeControlId === tc.id;
              return (
                <button
                  key={tc.id}
                  type="button"
                  aria-pressed={active}
                  data-active={active ? 'true' : 'false'}
                  onClick={() => onChange({ ...picker, timeControlId: tc.id })}
                  className="lr-keycap-chip min-h-10 min-w-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold"
                >
                  {tc.label}
                </button>
              );
            })}
          </div>
          {picker.timeControlId === 'custom' && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
              <label className="flex items-center gap-1.5 text-[var(--color-ivory-muted)]">
                Minutes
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
                  className="lr-recessed-well font-mono-tabular h-9 w-16 rounded-lg px-2 text-xs text-[var(--color-ivory)]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[var(--color-ivory-muted)]">
                Increment (s)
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
                  className="lr-recessed-well font-mono-tabular h-9 w-16 rounded-lg px-2 text-xs text-[var(--color-ivory)]"
                />
              </label>
            </div>
          )}
      </div>

      {/* Bottom-pinned 3D Hardware Keycap Launch Buttons + EU AI Act Notice */}
      <div className="mt-auto flex flex-col gap-3 pt-1">
        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            data-testid="start-engine-game-btn"
            disabled={isMaiaBlocked}
            onClick={() => onStartEngineGame()}
            className="lr-keycap-primary inline-flex h-12 min-h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Swords className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isMaiaBlocked ? 'Maia-3 model locked' : `Play ${badge.label}`}</span>
          </button>

          <button
            type="button"
            data-testid="start-pass-play-btn"
            onClick={onStartPassAndPlay}
            className="lr-keycap-secondary inline-flex h-12 min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 text-sm font-semibold sm:shrink-0"
          >
            <Users className="h-4 w-4 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
            <span>Pass and play</span>
          </button>
        </div>

        <p className="text-[11px] leading-relaxed text-[var(--color-ivory-subtle)]">
          {EU_AI_ACT_DISCLOSURE}
        </p>
      </div>
    </div>
  );
}
