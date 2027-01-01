import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Dices,
  Lock,
  Minus,
  Plus,
  Swords,
  Users,
} from 'lucide-react';
import {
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
import { randomChess960Index } from '../variants/engine';
import {
  VARIANT_BOT_TIERS,
  VARIANT_LIST,
  getVariantConfig,
  isStandardVariant,
  sanitizeVariantBotTier,
  sanitizeVariantId,
  type VariantBotTier,
  type VariantId,
} from '../variants/registry';
import { BotProfileEmblem, getBotAccentTheme, resolveBotStyle } from './BotProfileEmblem';
import { EloArcGauge } from './ParlorHardware';
import { VariantIcon } from './VariantBadge';

type OpenPopover = 'variant' | 'roster' | 'time' | null;

const QUICK_TIME_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  ariaLabel: string;
}> = [
  { id: 'bullet_1_0', label: '1+0', ariaLabel: '1+0 Bullet' },
  { id: 'blitz_3_0', label: '3+0', ariaLabel: '3+0 Blitz' },
  { id: 'blitz_5_0', label: '5+0', ariaLabel: '5+0 Blitz' },
  { id: 'rapid_10_0', label: '10+0', ariaLabel: '10+0 Rapid' },
  { id: 'untimed', label: '∞', ariaLabel: 'Untimed' },
];

const MORE_TIME_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  category: string;
}> = [
  { id: 'bullet_2_1', label: '2+1', category: 'Bullet' },
  { id: 'blitz_3_2', label: '3+2', category: 'Blitz' },
  { id: 'rapid_15_10', label: '15+10', category: 'Rapid' },
  { id: 'classical_30_0', label: '30+0', category: 'Classical' },
  { id: 'custom', label: 'Custom', category: 'Set' },
];

const VARIANT_TIER_ELO: Record<VariantBotTier, number> = {
  easy: 900,
  club: 1400,
  strong: 1850,
};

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
  readonly compact?: boolean;
}

export interface StartMatchConfig {
  mode: 'maia3' | 'stockfish19' | 'pass_and_play' | 'variant_bot';
  playerColor: ColorChoice;
  strength: StrengthSelection;
  opponentLabel: string;
  timeControl: TimeControlPreset;
  variantId?: VariantId;
  variantBotTier?: VariantBotTier;
  chess960Index?: number;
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
  const variantId = sanitizeVariantId(picker.variantId);
  if (!isStandardVariant(variantId)) {
    const cfg = getVariantConfig(variantId);
    const tier = sanitizeVariantBotTier(picker.variantBotTier);
    const tierMeta = VARIANT_BOT_TIERS.find((t) => t.id === tier) ?? VARIANT_BOT_TIERS[1];
    return {
      mode: 'variant_bot',
      playerColor: picker.colorChoice,
      strength: { kind: 'elo', elo: VARIANT_TIER_ELO[tier] },
      opponentLabel: `${cfg.name} Bot (${tierMeta.label})`,
      timeControl: tc,
      variantId,
      variantBotTier: tier,
      ...(variantId === 'chess960' ? { chess960Index: picker.chess960Index } : {}),
    };
  }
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
      variantId: 'standard',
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
    variantId: 'standard',
  };
}

function getStrengthTierLabel(elo: number, isMax: boolean, isMaia3: boolean): string {
  if (isMax) return 'Full strength';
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
  compact = false,
}: BotPickerProps) {
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const variantTriggerRef = useRef<HTMLButtonElement | null>(null);
  const variantItemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rosterTriggerRef = useRef<HTMLButtonElement | null>(null);
  const timeTriggerRef = useRef<HTMLButtonElement | null>(null);
  const sliderRef = useRef<HTMLInputElement | null>(null);

  const maia3 = useMemo(() => getMaia3PackStatus(), []);

  // Single outside-click & Escape handler for all floating popovers
  useEffect(() => {
    if (!openPopover) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      const anchorAttr =
        openPopover === 'variant'
          ? '[data-popover-zone="variant"]'
          : openPopover === 'roster'
          ? '[data-popover-zone="roster"]'
          : '[data-popover-zone="time"]';
      const activeZone = rootRef.current?.querySelector(anchorAttr);
      if (activeZone && activeZone.contains(target)) return;
      // Also keep roster open when clicking the header Bot Roster button itself
      if (openPopover === 'roster' && rosterTriggerRef.current?.contains(target)) return;
      setOpenPopover(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        const prev = openPopover;
        setOpenPopover(null);
        if (prev === 'variant') variantTriggerRef.current?.focus();
        else if (prev === 'roster') rosterTriggerRef.current?.focus();
        else if (prev === 'time') timeTriggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openPopover]);

  const selectedBot: ParlorBot = useMemo(
    () => PARLOR_BOTS.find((b) => b.id === picker.selectedBotId) ?? PARLOR_BOTS[PARLOR_BOTS.length - 1],
    [picker.selectedBotId]
  );

  const activeVariantId = sanitizeVariantId(picker.variantId);
  const activeVariantConfig = getVariantConfig(activeVariantId);
  const isVariantMode = !isStandardVariant(activeVariantId);
  const activeVariantBotTier = sanitizeVariantBotTier(picker.variantBotTier);
  const activeVariantBotMeta =
    VARIANT_BOT_TIERS.find((t) => t.id === activeVariantBotTier) ?? VARIANT_BOT_TIERS[1];

  const activeEngine =
    picker.tab === 'roster'
      ? selectedBot.engine
      : picker.humanLikeMaia3
      ? 'maia3'
      : 'stockfish19';

  const isMaiaBlocked = !isVariantMode && activeEngine === 'maia3' && !maia3.enabled;
  const badge = formatEngineBadge(activeEngine);

  const sliderMin = picker.humanLikeMaia3 ? MAIA3_ELO_MIN : STOCKFISH_ELO_MIN;
  const sliderMax = picker.humanLikeMaia3 ? MAIA3_ELO_MAX : STOCKFISH_ELO_MAX;
  const currentEloValue =
    picker.strength.kind === 'max'
      ? sliderMax
      : picker.humanLikeMaia3
      ? clampMaia3Elo(picker.strength.elo)
      : clampStockfishElo(picker.strength.elo);

  const isMaxActive =
    !picker.humanLikeMaia3 &&
    (picker.strength.kind === 'max' || currentEloValue >= STOCKFISH_ELO_MAX);

  const sliderPct = isMaxActive
    ? 100
    : Math.round(((currentEloValue - sliderMin) / Math.max(1, sliderMax - sliderMin)) * 100);

  const presets = eloPresets(picker.humanLikeMaia3);
  const tierLabel = getStrengthTierLabel(currentEloValue, isMaxActive, picker.humanLikeMaia3);

  const isMoreTimeActive = MORE_TIME_PRESETS.some((p) => p.id === picker.timeControlId);
  const moreTimeLabel = useMemo(() => {
    if (picker.timeControlId === 'custom') {
      const mins = Math.max(1, Math.min(180, Math.round(picker.customBaseMinutes || 10)));
      const inc = Math.max(0, Math.min(60, Math.round(picker.customIncrementSeconds || 0)));
      return `${mins}+${inc}`;
    }
    const found = MORE_TIME_PRESETS.find((p) => p.id === picker.timeControlId);
    return found ? found.label : 'More';
  }, [picker.timeControlId, picker.customBaseMinutes, picker.customIncrementSeconds]);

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
    if (isVariantMode) return;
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
    if (isVariantMode || !maia3.enabled) return;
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

  const handleSelectVariant = (variantId: VariantId) => {
    onChange({
      ...picker,
      variantId,
      ...(variantId === 'chess960' && picker.chess960Index === undefined
        ? { chess960Index: randomChess960Index() }
        : {}),
    });
    setOpenPopover(null);
    variantTriggerRef.current?.focus();
  };

  const handleVariantTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpenPopover('variant');
      const activeIdx = Math.max(
        0,
        VARIANT_LIST.findIndex((v) => v.id === activeVariantId)
      );
      window.requestAnimationFrame(() => {
        variantItemRefs.current[activeIdx]?.focus();
      });
    }
  };

  const handleVariantMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = variantItemRefs.current.findIndex((el) => el === document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (idx + 1) % VARIANT_LIST.length;
      variantItemRefs.current[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = idx <= 0 ? VARIANT_LIST.length - 1 : idx - 1;
      variantItemRefs.current[prev]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      variantItemRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      variantItemRefs.current[VARIANT_LIST.length - 1]?.focus();
    }
  };

  const handleHeaderRosterClick = () => {
    if (isVariantMode) {
      onChange({ ...picker, variantId: 'standard', tab: 'roster' });
      setOpenPopover('roster');
      return;
    }
    if (picker.tab !== 'roster') {
      onChange({ ...picker, tab: 'roster' });
      setOpenPopover('roster');
      return;
    }
    setOpenPopover((cur) => (cur === 'roster' ? null : 'roster'));
  };

  const handleHeaderCustomClick = () => {
    setOpenPopover(null);
    onChange({
      ...picker,
      ...(isVariantMode ? { variantId: 'standard' } : {}),
      tab: 'custom',
    });
  };

  return (
    <div
      ref={rootRef}
      className="flex w-full min-w-0 flex-1 flex-col gap-3 @container"
      data-testid="merged-engine-picker"
    >
      {/* 1. Compact Header Row: Title left · Bot Roster / Custom Elo pill toggle right */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold leading-tight text-[var(--color-ivory)] whitespace-nowrap">
          Sit down at the board
        </h2>

        <div
          role="group"
          aria-label="Opponent selection mode"
          className="lr-recessed-well inline-flex shrink-0 items-center gap-0.5 rounded-lg p-0.5"
        >
          <button
            ref={rosterTriggerRef}
            type="button"
            data-testid="mode-toggle-roster"
            aria-haspopup="dialog"
            aria-expanded={openPopover === 'roster'}
            data-active={!isVariantMode && picker.tab === 'roster' ? 'true' : 'false'}
            onClick={handleHeaderRosterClick}
            className={`lr-keycap-chip inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[11.5px] font-semibold ${
              !isVariantMode && picker.tab === 'roster' ? '!text-[var(--color-brass-text)]' : ''
            }`}
          >
            <span>Bot Roster</span>
          </button>
          <button
            type="button"
            data-testid="mode-toggle-custom"
            aria-pressed={!isVariantMode && picker.tab === 'custom'}
            data-active={!isVariantMode && picker.tab === 'custom' ? 'true' : 'false'}
            onClick={handleHeaderCustomClick}
            className={`lr-keycap-chip inline-flex h-8 items-center whitespace-nowrap rounded-md px-2.5 text-[11.5px] font-semibold ${
              !isVariantMode && picker.tab === 'custom' ? '!text-[var(--color-brass-text)]' : ''
            }`}
          >
            Custom Elo
          </button>
        </div>
      </div>

      {/* 2. Single-Row Inline Setup Strip: Variant ▾ | W / ? / B | Stockfish 19 | Maia-3 */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Variant Dropdown Trigger & Floating Menu */}
        <div className="relative shrink-0" data-popover-zone="variant" data-testid="variant-selector">
          <button
            ref={variantTriggerRef}
            type="button"
            data-testid="variant-dropdown-trigger"
            aria-haspopup="menu"
            aria-expanded={openPopover === 'variant'}
            title={activeVariantConfig.ruleSummary}
            onClick={() => {
              const nextOpen = openPopover === 'variant' ? null : 'variant';
              setOpenPopover(nextOpen);
              if (nextOpen === 'variant') {
                const activeIdx = Math.max(
                  0,
                  VARIANT_LIST.findIndex((v) => v.id === activeVariantId)
                );
                window.requestAnimationFrame(() => {
                  variantItemRefs.current[activeIdx]?.focus();
                });
              }
            }}
            onKeyDown={handleVariantTriggerKeyDown}
            className={`lr-keycap-chip inline-flex h-10 sm:h-9 min-w-[112px] items-center justify-between gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold ${
              isVariantMode ? '!text-[var(--color-brass-text)]' : ''
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <VariantIcon variantId={activeVariantId} className="h-3.5 w-3.5 shrink-0 text-[var(--color-brass-text)]" />
              <span>{activeVariantConfig.shortLabel}</span>
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-[var(--color-ivory-muted)] transition-transform duration-150 ${
                openPopover === 'variant' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {openPopover === 'variant' && (
            <div
              role="menu"
              aria-label="Chess variants"
              data-testid="variant-dropdown-menu"
              onKeyDown={handleVariantMenuKeyDown}
              className="lr-setup-popover lr-scroll absolute left-0 top-full z-40 mt-1.5 max-h-[340px] w-[min(300px,calc(100vw-2.5rem))] overflow-y-auto rounded-xl p-1.5"
            >
              {VARIANT_LIST.map((variant, idx) => {
                const active = activeVariantId === variant.id;
                return (
                  <button
                    key={variant.id}
                    ref={(el) => {
                      variantItemRefs.current[idx] = el;
                    }}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    data-testid={`variant-option-${variant.id}`}
                    onClick={() => handleSelectVariant(variant.id)}
                    className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-brass)] focus-visible:outline-offset-[-2px] ${
                      active
                        ? 'bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    <VariantIcon
                      variantId={variant.id}
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-[var(--color-brass-text)]' : 'text-[var(--color-ivory-subtle)]'
                      }`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--color-ivory)]">
                        <span>{variant.shortLabel}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-[var(--color-ivory-subtle)]">
                        {variant.ruleSummary}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Compact 3-Segment Side Switcher (W / ? / B) */}
        <div
          role="group"
          aria-label="Play as color"
          className="lr-recessed-well inline-flex shrink-0 items-center gap-0.5 rounded-lg p-0.5"
        >
          {(
            [
              { id: 'w', symbol: 'W', label: 'Play as White' },
              { id: 'random', symbol: '?', label: 'Random side' },
              { id: 'b', symbol: 'B', label: 'Play as Black' },
            ] as const
          ).map((side) => {
            const active = picker.colorChoice === side.id;
            return (
              <button
                key={side.id}
                type="button"
                aria-label={side.label}
                title={side.label}
                aria-pressed={active}
                data-active={active ? 'true' : 'false'}
                data-testid={`side-pill-${side.id}`}
                onClick={() => onChange({ ...picker, colorChoice: side.id })}
                className={`lr-keycap-chip font-mono-tabular inline-flex h-9 sm:h-8 w-8 items-center justify-center rounded-md text-xs font-bold ${
                  active ? '!text-[var(--color-brass-text)]' : ''
                }`}
              >
                {side.symbol}
              </button>
            );
          })}
        </div>

        {/* Compact Opponent Segmented Toggle (Stockfish 19 | Maia-3) */}
        <div
          role="group"
          aria-label="Chess engine selector"
          data-testid="engine-selector-row"
          className={`lr-recessed-well grid min-w-0 flex-1 grid-cols-2 gap-0.5 rounded-lg p-0.5 ${
            isVariantMode ? 'opacity-50' : ''
          }`}
          title={
            isVariantMode
              ? 'Variants use the built-in heuristic variant bot'
              : undefined
          }
        >
          <button
            type="button"
            disabled={isVariantMode}
            data-testid="engine-pill-stockfish19"
            data-active={!isVariantMode && activeEngine === 'stockfish19' ? 'true' : 'false'}
            aria-pressed={!isVariantMode && activeEngine === 'stockfish19'}
            onClick={selectStockfishEngine}
            className={`lr-keycap-chip inline-flex h-9 sm:h-8 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[11.5px] font-semibold disabled:cursor-not-allowed ${
              !isVariantMode && activeEngine === 'stockfish19' ? '!text-[var(--color-brass-text)]' : ''
            }`}
          >
            <span className="truncate">Stockfish 19</span>
          </button>

          <button
            type="button"
            disabled={isVariantMode}
            data-testid="engine-pill-maia3"
            data-active={!isVariantMode && activeEngine === 'maia3' ? 'true' : 'false'}
            aria-pressed={!isVariantMode && activeEngine === 'maia3'}
            onClick={handleMaia3EngineClick}
            title={
              isVariantMode
                ? 'Variants use the built-in heuristic variant bot'
                : maia3.enabled
                ? 'Play human-style moves with Maia-3'
                : 'Maia-3 is unavailable right now'
            }
            className={`lr-keycap-chip inline-flex h-9 sm:h-8 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] font-semibold disabled:cursor-not-allowed ${
              !isVariantMode && activeEngine === 'maia3' ? '!text-[var(--color-brass-text)]' : ''
            }`}
          >
            {!maia3.enabled && (
              <Lock className="h-3 w-3 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
            )}
            <span className="truncate">Maia-3</span>
          </button>
        </div>
      </div>

      {/* 3. Centerpiece Well (Elo + Speedometer Gauge) + Floating Bot Roster Popover */}
      <div className="relative" data-popover-zone="roster">
        {isVariantMode ? (
          <div
            className="lr-recessed-well flex flex-col gap-3 rounded-xl p-3 sm:p-4"
            data-testid="variant-bot-panel"
          >
            <div className="flex min-w-0 items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-tabular text-2xl font-bold leading-none text-[var(--color-brass-text)]">
                    {activeVariantBotMeta.eloHint}
                  </span>
                  <span className="text-xs font-semibold text-[var(--color-ivory)]">
                    {activeVariantConfig.name}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[var(--color-ivory-muted)]">
                  {activeVariantBotMeta.label} heuristic bot
                  {activeVariantId === 'chess960' && (
                    <>
                      {' · '}
                      <span className="font-mono-tabular text-[var(--color-ivory)]">
                        #{picker.chess960Index ?? '—'}
                      </span>
                    </>
                  )}
                </p>
              </div>
              <EloArcGauge
                min={600}
                max={2200}
                value={VARIANT_TIER_ELO[activeVariantBotTier]}
                isMax={false}
                engineLabel="stockfish19"
                compact={compact}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="grid flex-1 grid-cols-3 gap-1.5"
                role="radiogroup"
                aria-label="Variant bot difficulty"
              >
                {VARIANT_BOT_TIERS.map((tier) => {
                  const active = activeVariantBotTier === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-active={active ? 'true' : 'false'}
                      data-testid={`variant-tier-${tier.id}`}
                      onClick={() => onChange({ ...picker, variantBotTier: tier.id })}
                      className={`lr-keycap-chip inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-semibold ${
                        active ? '!text-[var(--color-brass-text)]' : ''
                      }`}
                    >
                      <span>{tier.label}</span>
                      <span className="font-mono-tabular hidden text-[10px] text-[var(--color-ivory-subtle)] sm:inline">
                        {tier.eloHint}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeVariantId === 'chess960' && (
                <button
                  type="button"
                  data-testid="chess960-reroll-btn"
                  onClick={() =>
                    onChange({
                      ...picker,
                      chess960Index: randomChess960Index(),
                    })
                  }
                  className="lr-keycap-chip inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold"
                >
                  <Dices className="h-3.5 w-3.5 text-[var(--color-brass-text)]" aria-hidden="true" />
                  <span>Shuffle</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="lr-recessed-well flex flex-col gap-3 rounded-xl p-3 sm:p-4" data-testid="custom-elo-panel">
            {picker.tab === 'roster' ? (
              <div className="flex min-w-0 flex-col gap-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <BotProfileEmblem botId={selectedBot.id} className="h-10 w-10 shrink-0" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-bold text-[var(--color-ivory)]">
                          {selectedBot.name}
                        </span>
                        <span className="font-mono-tabular text-xs font-bold text-[var(--color-brass-text)]">
                          {selectedBot.engine === 'stockfish19' ? 'Max' : `${selectedBot.elo} Elo`}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[var(--color-ivory-muted)]">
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
                    compact={compact}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-[var(--color-parlor-border)] pt-2.5 text-[11px]">
                  <span className="text-[var(--color-ivory-subtle)]">
                    {selectedBot.engine === 'stockfish19' ? 'Stockfish 19' : 'Maia-3'} · Named parlor opponent
                  </span>
                  <button
                    type="button"
                    data-testid="open-roster-popover-btn"
                    onClick={() => setOpenPopover('roster')}
                    className="lr-keycap-chip inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold text-[var(--color-brass-text)]"
                  >
                    <span>Change bot</span>
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <>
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
                    <div className="min-w-[82px] text-center sm:min-w-[104px]">
                      <span
                        data-testid="custom-elo-readout"
                        className="font-mono-tabular block text-xl font-bold leading-none text-[var(--color-brass-text)] sm:text-[26px]"
                      >
                        {isMaxActive ? 'Max' : currentEloValue}
                      </span>
                      <span
                        data-testid="custom-elo-tier"
                        className="mt-1 block truncate text-[10.5px] font-medium text-[var(--color-ivory-muted)] sm:text-[11px]"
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
                    compact={compact}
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
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((elo) => {
                    const active = !isMaxActive && currentEloValue === elo;
                    return (
                      <button
                        key={elo}
                        type="button"
                        onClick={() => setEloFromControl(elo)}
                        aria-pressed={active}
                        data-active={active ? 'true' : 'false'}
                        className="lr-keycap-chip font-mono-tabular h-8 min-w-0 whitespace-nowrap rounded-md px-2 text-[11.5px] font-semibold"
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
                      className="lr-keycap-chip font-mono-tabular h-8 min-w-0 whitespace-nowrap rounded-md px-2.5 text-[11.5px] font-bold"
                    >
                      Max
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Floating Bot Roster Popover anchored over the centerpiece well */}
        {openPopover === 'roster' && !isVariantMode && (
          <div
            role="dialog"
            aria-label="Choose a parlor bot"
            data-testid="bot-roster-popover"
            className="lr-setup-popover absolute inset-x-0 top-0 z-30 mt-[5px] flex h-[375px] flex-col rounded-xl p-3"
          >
            <div
              className="lr-scroll grid min-h-0 flex-1 grid-cols-3 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-5 sm:auto-rows-fr"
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
                    onClick={() => {
                      onChange({
                        ...picker,
                        tab: 'roster',
                        selectedBotId: bot.id,
                        humanLikeMaia3: bot.engine === 'maia3',
                      });
                      setOpenPopover(null);
                      rosterTriggerRef.current?.focus();
                    }}
                    onPointerMove={handleCardSpotlight}
                    title={`${bot.name} (${bot.elo}) - ${bot.style}`}
                    className={`lr-keycap-chip lr-spotlight-3d group relative flex aspect-square flex-col items-center justify-center overflow-hidden rounded-xl px-1.5 py-2 text-center sm:aspect-auto ${
                      active ? 'lr-border-beam lr-border-beam-soft' : ''
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-x-2 top-0 h-[2px] rounded-full transition-opacity duration-150 ${
                        active ? 'opacity-100' : 'opacity-50 group-hover:opacity-95'
                      }`}
                      style={{
                        background: `linear-gradient(90deg, transparent, ${accent.stroke}, transparent)`,
                      }}
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-20 transition-opacity duration-150 group-hover:opacity-35"
                      style={{
                        background: `radial-gradient(circle at 50% 34%, ${accent.stroke} 0%, transparent 62%)`,
                      }}
                    />
                    <span className="pointer-events-none absolute right-1.5 top-1.5 z-10 inline-flex items-center gap-0.5 text-[8.5px] font-bold uppercase tracking-wider text-[var(--color-ivory-subtle)] opacity-85">
                      {botLocked && <Lock className="h-2.5 w-2.5" aria-hidden="true" />}
                      {bot.engine === 'stockfish19' ? 'SF' : 'Maia'}
                    </span>

                    <div className="relative z-10 flex w-full flex-col items-center gap-1.5">
                      <BotProfileEmblem
                        botId={bot.id}
                        playstyle={style}
                        className="h-12 w-12 shrink-0 transition-transform duration-150 group-hover:scale-105"
                      />
                      <div className="flex w-full flex-col items-center gap-0.5 min-w-0">
                        <span className="max-w-full truncate text-[12px] font-bold leading-tight tracking-tight text-[var(--color-ivory)]">
                          {bot.name}
                        </span>
                        <span className="font-mono-tabular text-[10.5px] font-semibold leading-none text-[var(--color-brass-text)]">
                          {bot.engine === 'stockfish19' ? 'Max' : bot.elo}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Compact Maia-3 unavailable recovery notice */}
      {isMaiaBlocked && (
        <div
          role="status"
          data-testid="maia3-locked-notice"
          className="lr-recessed-well flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--color-brass)]/50 px-3 py-2 text-xs"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
            <span className="truncate text-[11.5px] font-medium text-[var(--color-ivory)]">
              Maia-3 is unavailable right now.
            </span>
          </div>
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
            className="lr-keycap-primary min-h-[28px] whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold"
          >
            Use Stockfish
          </button>
        </div>
      )}

      {/* 4. Single-Row Time Control Strip: 1+0 · 3+0 · 5+0 · 10+0 · ∞ · More ▾ */}
      <div
        className="relative flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Time control presets"
        data-testid="time-control-grid"
        data-popover-zone="time"
      >
        {QUICK_TIME_PRESETS.map((tc) => {
          const active = picker.timeControlId === tc.id;
          return (
            <button
              key={tc.id}
              type="button"
              aria-label={tc.ariaLabel}
              title={tc.ariaLabel}
              aria-pressed={active}
              data-active={active ? 'true' : 'false'}
              data-testid={`time-chip-${tc.id}`}
              onClick={() => {
                onChange({ ...picker, timeControlId: tc.id });
                if (openPopover === 'time') setOpenPopover(null);
              }}
              className={`lr-keycap-chip font-mono-tabular h-10 sm:h-9 min-w-[46px] flex-1 whitespace-nowrap rounded-lg px-2 text-xs font-semibold ${
                tc.id === 'untimed' ? 'text-sm' : ''
              } ${active ? '!text-[var(--color-brass-text)]' : ''}`}
            >
              {tc.label}
            </button>
          );
        })}

        <div className="relative shrink-0">
          <button
            ref={timeTriggerRef}
            type="button"
            data-testid="time-more-trigger"
            aria-haspopup="dialog"
            aria-expanded={openPopover === 'time'}
            data-active={isMoreTimeActive ? 'true' : 'false'}
            onClick={() => setOpenPopover((cur) => (cur === 'time' ? null : 'time'))}
            className={`lr-keycap-chip inline-flex h-10 sm:h-9 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold ${
              isMoreTimeActive ? '!text-[var(--color-brass-text)] font-mono-tabular' : ''
            }`}
          >
            <span>{moreTimeLabel}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-[var(--color-ivory-muted)] transition-transform duration-150 ${
                openPopover === 'time' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {openPopover === 'time' && (
            <div
              role="dialog"
              aria-label="More time controls"
              data-testid="time-more-popover"
              className="lr-setup-popover absolute bottom-full right-0 z-40 mb-2 w-[256px] rounded-xl p-2.5"
            >
              <div className="grid grid-cols-2 gap-1.5">
                {MORE_TIME_PRESETS.map((tc) => {
                  const active = picker.timeControlId === tc.id;
                  return (
                    <button
                      key={tc.id}
                      type="button"
                      aria-pressed={active}
                      data-active={active ? 'true' : 'false'}
                      data-testid={`time-more-option-${tc.id}`}
                      onClick={() => {
                        onChange({ ...picker, timeControlId: tc.id });
                        if (tc.id !== 'custom') setOpenPopover(null);
                      }}
                      className={`lr-keycap-chip flex h-9 items-center justify-between gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold ${
                        tc.id === 'custom' ? 'col-span-2' : ''
                      } ${active ? '!text-[var(--color-brass-text)]' : ''}`}
                    >
                      <span className="font-mono-tabular">{tc.label}</span>
                      <span className="text-[10px] font-normal text-[var(--color-ivory-subtle)]">
                        {tc.category}
                      </span>
                    </button>
                  );
                })}
              </div>

              {picker.timeControlId === 'custom' && (
                <div className="mt-2.5 flex items-center gap-2 border-t border-[var(--color-parlor-border)] pt-2.5 text-[11px]">
                  <label className="flex flex-1 flex-col gap-1 text-[var(--color-ivory-muted)]">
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
                      className="lr-recessed-well font-mono-tabular h-8 w-full rounded-md px-2 text-xs text-[var(--color-ivory)]"
                    />
                  </label>
                  <label className="flex flex-1 flex-col gap-1 text-[var(--color-ivory-muted)]">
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
                      className="lr-recessed-well font-mono-tabular h-8 w-full rounded-md px-2 text-xs text-[var(--color-ivory)]"
                    />
                  </label>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 5. Bottom-Pinned Action Footer: Full-width Play CTA + compact Pass & play */}
      <div className="mt-auto flex flex-col gap-2.5 pt-0.5 sm:flex-row">
        <button
          type="button"
          data-testid="start-engine-game-btn"
          disabled={isMaiaBlocked}
          onClick={() => onStartEngineGame()}
          className="lr-keycap-primary inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Swords className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isMaiaBlocked
              ? 'Unavailable'
              : isVariantMode
              ? `Play ${activeVariantConfig.shortLabel} Bot`
              : `Play ${badge.label}`}
          </span>
        </button>

        <button
          type="button"
          data-testid="start-pass-play-btn"
          onClick={onStartPassAndPlay}
          className="lr-keycap-secondary inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm font-semibold sm:shrink-0"
        >
          <Users className="h-4 w-4 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
          <span>Pass and play</span>
        </button>
      </div>
    </div>
  );
}
