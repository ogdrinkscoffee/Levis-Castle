import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Flame,
  Grid,
  History,
  Play,
  Puzzle,
  ShieldCheck,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { BotPicker, resolveMatchConfig, type StartMatchConfig } from '../components/BotPicker';
import {
  AmbientParlorMotes,
  ParlorAstrolabe,
  TiltHardwareCard,
} from '../components/ParlorHardware';
import { CountUpNumber } from '../components/ParlorMotion';
import { formatClockMs } from '../core/parlorData';
import { effectiveStreak, localEpochDay } from '../core/reviewAndTraining';
import type { ActiveGameRecord, PersistedWorkspace, PickerPreferences } from '../core/storage';
import { resolveEffectiveBoardPalette } from '../core/themeTriads';
import { VariantBadge } from '../components/VariantBadge';
import {
  computeFogVisibleSquares,
  createInitialVariantState,
  getVariantTurn,
  redactFogFenForViewer,
} from '../variants/engine';
import { HILL_SQUARES, isStandardVariant, sanitizeVariantId } from '../variants/registry';

export type NavRoute =
  | 'home'
  | 'play'
  | 'review'
  | 'history'
  | 'training'
  | 'studies'
  | 'editor'
  | 'stats'
  | 'settings';

export interface HomeScreenProps {
  workspace: PersistedWorkspace;
  onChangePickerPrefs: (next: PickerPreferences) => void;
  onStartMatch: (cfg: StartMatchConfig) => void;
  onResumeActive: () => void;
  onNavigate: (route: NavRoute) => void;
  onAnalyzeFen: (fen: string) => void;
}

interface ClassicOpeningDef {
  id: string;
  name: string;
  eco: string;
  movesSan: readonly string[];
  summary: string;
}

const CLASSIC_OPENINGS: readonly ClassicOpeningDef[] = [
  {
    id: 'ruy-lopez',
    name: 'Ruy Lopez',
    eco: 'C60',
    movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'],
    summary:
      'The Spanish Game, one of chess’s oldest tests of central control and long-term pressure against Black’s knight.',
  },
  {
    id: 'italian-game',
    name: 'Italian Game',
    eco: 'C50',
    movesSan: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'],
    summary:
      'Classical rapid development aiming the bishop straight at the vulnerable f7 square while fighting for the center.',
  },
  {
    id: 'queens-gambit',
    name: "Queen's Gambit",
    eco: 'D06',
    movesSan: ['d4', 'd5', 'c4', 'e6', 'Nc3'],
    summary:
      'Offers the c-pawn to deflect Black’s center, leading to rich positional battles and harmonious piece play.',
  },
  {
    id: 'sicilian-defense',
    name: 'Sicilian',
    eco: 'B20',
    movesSan: ['e4', 'c5', 'Nf3', 'd6', 'd4'],
    summary:
      'Black’s sharpest asymmetrical reply to 1. e4, trading a flank pawn for fighting counterplay down the c-file.',
  },
];

interface BuiltOpeningPosition {
  fen: string;
  lastMoveUci?: string;
}

function buildOpeningLine(movesSan: readonly string[]): BuiltOpeningPosition[] {
  const chess = new Chess();
  const positions: BuiltOpeningPosition[] = [{ fen: chess.fen() }];
  for (const san of movesSan) {
    const move = chess.move(san);
    if (!move) break;
    positions.push({ fen: chess.fen(), lastMoveUci: `${move.from}${move.to}` });
  }
  return positions;
}

const WORKBENCH_ITEMS: ReadonlyArray<{
  route: Exclude<NavRoute, 'home' | 'play'>;
  category: string;
  title: string;
  description: string;
  icon: typeof Cpu;
}> = [
  {
    route: 'review',
    category: 'Analysis',
    title: 'Game Review and Eval Bar',
    description: 'Move-by-move accuracy and evaluation for your games.',
    icon: Cpu,
  },
  {
    route: 'training',
    category: 'Training',
    title: 'Puzzles and Openings',
    description: 'Tactical puzzles, daily streaks, and spaced opening practice.',
    icon: Puzzle,
  },
  {
    route: 'editor',
    category: 'Studio',
    title: 'Board Editor',
    description: 'Set up custom positions and share them easily.',
    icon: Grid,
  },
  {
    route: 'history',
    category: 'Archive',
    title: 'Game Archive',
    description: 'Browse saved matches, import games, and export clean PGN files.',
    icon: History,
  },
  {
    route: 'stats',
    category: 'Insights',
    title: 'Stats Dashboard',
    description: 'Track win rates, average accuracy, streaks, and rating history.',
    icon: Trophy,
  },
  {
    route: 'settings',
    category: 'Preferences',
    title: 'Settings',
    description: 'Themes, board styles, sound, and preferences.',
    icon: ShieldCheck,
  },
];

export function HomeScreen({
  workspace,
  onChangePickerPrefs,
  onStartMatch,
  onResumeActive,
  onNavigate,
  onAnalyzeFen,
}: HomeScreenProps) {
  const active: ActiveGameRecord | null = workspace.activeGame;
  const streakNow = effectiveStreak(workspace.puzzles.streak, localEpochDay());
  const streakUnit = streakNow === 1 ? 'day' : 'days';
  const boardPalette = resolveEffectiveBoardPalette(
    workspace.settings.themeFamily ?? workspace.settings.theme,
    workspace.settings.boardPalette,
    workspace.settings.colorMode
  );

  const [openingId, setOpeningId] = useState<string>(CLASSIC_OPENINGS[0].id);
  const openingMap = useMemo(() => {
    const map = new Map<string, BuiltOpeningPosition[]>();
    for (const def of CLASSIC_OPENINGS) {
      map.set(def.id, buildOpeningLine(def.movesSan));
    }
    return map;
  }, []);

  const currentOpening =
    CLASSIC_OPENINGS.find((o) => o.id === openingId) ?? CLASSIC_OPENINGS[0];
  const currentPositions = openingMap.get(currentOpening.id) ?? [{ fen: new Chess().fen() }];
  const [plyIndex, setPlyIndex] = useState<number>(currentPositions.length - 1);
  const clampedPly = Math.max(0, Math.min(currentPositions.length - 1, plyIndex));
  const activePos = currentPositions[clampedPly];

  const handleSelectOpening = (nextId: string) => {
    setOpeningId(nextId);
    const line = openingMap.get(nextId);
    setPlyIndex(line ? line.length - 1 : 0);
  };

  const handleStartEngine = (override?: Partial<PickerPreferences>) => {
    const effective = override
      ? { ...workspace.settings.picker, ...override }
      : workspace.settings.picker;
    onStartMatch(resolveMatchConfig(effective));
  };

  const handleStartPassAndPlay = () => {
    const cfg = resolveMatchConfig(workspace.settings.picker);
    const variantSuffix =
      cfg.variantId && cfg.variantId !== 'standard' ? ` · ${cfg.opponentLabel.replace(/ Bot \(.+\)$/, '')}` : '';
    onStartMatch({
      ...cfg,
      mode: 'pass_and_play',
      opponentLabel: `Pass and play${variantSuffix}`,
    });
  };

  const lastSanLabel =
    clampedPly > 0
      ? `${Math.ceil(clampedPly / 2)}.${clampedPly % 2 === 0 ? '..' : ''} ${
          currentOpening.movesSan[clampedPly - 1]
        }`
      : 'Start position';

  return (
    <div className="flex flex-col gap-7" data-testid="home-screen">
      {/* 1. Upgraded Hero Stage: Copy Left + 3D Brass Astrolabe Right */}
      <section
        aria-label="Parlor hero"
        className="lr-stage-in relative rounded-2xl px-1 py-2 sm:py-3"
      >
        <AmbientParlorMotes />

        <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col items-start gap-4 lg:col-span-7">
            <h1 className="lr-heading-hero font-bold tracking-tight text-[var(--color-ivory)]">
              Quiet focus. <span className="text-[var(--color-brass-text)]">Sharp chess.</span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-[var(--color-ivory-muted)] sm:text-[15px]">
              Classical chess with live play, move-by-move review, rated puzzles, and opening
              practice.
            </p>

            {/* Compact Tactile Quick-Action Chips */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {active && active.outcome.status === 'ongoing' && (
                <button
                  type="button"
                  onClick={onResumeActive}
                  className="lr-keycap-primary inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-bold"
                >
                  <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Resume match
                </button>
              )}

              <button
                type="button"
                onClick={() => handleStartEngine({ timeControlId: 'blitz_5_0' })}
                className="lr-keycap-secondary inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-semibold"
              >
                <Zap className="h-3.5 w-3.5 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
                Quick 5+0
              </button>

              <button
                type="button"
                onClick={() => onNavigate('editor')}
                className="lr-keycap-secondary inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl px-4 text-xs font-semibold"
              >
                <Grid className="h-3.5 w-3.5 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
                Open Board Editor
              </button>
            </div>
          </div>

          {/* Right: Animated 3D Brass Chronometer / Astrolabe Centerpiece */}
          <div className="flex items-center justify-center lg:col-span-5">
            <ParlorAstrolabe />
          </div>
        </div>
      </section>

      {/* 2. Upgraded 4-Column 3D Recessed-Pedestal Stat Strip */}
      <section
        aria-label="Player snapshot"
        className="lr-stage-in lr-delay-1 grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        <TiltHardwareCard className="group flex min-w-0 flex-col justify-between gap-3 rounded-2xl p-4 sm:p-5">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[var(--color-ivory-muted)]">Puzzle rating</p>
            <span className="lr-medallion-3d flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
              <Puzzle className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="relative z-10">
            <p className="text-2xl font-bold leading-none text-[var(--color-ivory)] sm:text-[26px]">
              <CountUpNumber value={Math.round(workspace.puzzles.rating.rating)} animateFromZero />
            </p>
            <p className="mt-1.5 text-[11px] text-[var(--color-ivory-subtle)]">Current rating</p>
          </div>
        </TiltHardwareCard>

        <TiltHardwareCard className="group flex min-w-0 flex-col justify-between gap-3 rounded-2xl p-4 sm:p-5">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[var(--color-ivory-muted)]">Daily streak</p>
            <span className="lr-medallion-3d flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
              <Flame className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="relative z-10">
            <p className="text-2xl font-bold leading-none text-[var(--color-brass-text)] sm:text-[26px]">
              <CountUpNumber
                value={streakNow}
                unit={streakUnit}
                unitClassName="ml-1.5 text-sm font-medium text-[var(--color-ivory-subtle)]"
              />
            </p>
            <p className="mt-1.5 text-[11px] text-[var(--color-ivory-subtle)]">Current streak</p>
          </div>
        </TiltHardwareCard>

        <TiltHardwareCard className="group flex min-w-0 flex-col justify-between gap-3 rounded-2xl p-4 sm:p-5">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[var(--color-ivory-muted)]">Saved games</p>
            <span className="lr-medallion-3d flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
              <History className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="relative z-10">
            <p className="text-2xl font-bold leading-none text-[var(--color-ivory)] sm:text-[26px]">
              <CountUpNumber value={workspace.completedGames.length} />
            </p>
            <p className="mt-1.5 text-[11px] text-[var(--color-ivory-subtle)]">In archive</p>
          </div>
        </TiltHardwareCard>

        <TiltHardwareCard className="group flex min-w-0 flex-col justify-between gap-3 rounded-2xl p-4 sm:p-5">
          <div className="relative z-10 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[var(--color-ivory-muted)]">Repertoire lines</p>
            <span className="lr-medallion-3d flex h-8 w-8 shrink-0 items-center justify-center rounded-lg">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>
          <div className="relative z-10">
            <p className="text-2xl font-bold leading-none text-[var(--color-ivory)] sm:text-[26px]">
              <CountUpNumber value={workspace.openings.lines.length} />
            </p>
            <p className="mt-1.5 text-[11px] text-[var(--color-ivory-subtle)]">Saved lines</p>
          </div>
        </TiltHardwareCard>
      </section>

      {/* 3. Balanced 2-Column Main Row (Flush Equal-Height Bottoms!) */}
      <div
        className="lr-stage-in lr-delay-2 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12"
        data-testid="main-balanced-row"
      >
        {/* Left: Active Match Resume (if any) + Merged Engine Picker (NO tilt!) */}
        <div
          className="flex min-w-0 flex-col gap-5 lg:col-span-7"
          data-testid="sit-down-column"
        >
          {active && (
            <section
              aria-label="Resume active match"
              className="lr-chassis-3d lr-border-beam relative flex flex-col items-center gap-4 overflow-hidden rounded-2xl p-4 sm:flex-row sm:p-5"
            >
              <div className="w-[128px] shrink-0">
                {(() => {
                  const aVariantId = sanitizeVariantId(active.variantId);
                  const isActiveVariant = !isStandardVariant(aVariantId);
                  const isFogOngoing = aVariantId === 'fogOfWar' && active.outcome.status === 'ongoing';
                  let fogVisible: ReturnType<typeof computeFogVisibleSquares> | undefined;
                  let previewFen = active.currentFen;
                  if (isFogOngoing) {
                    const vState =
                      active.variantState ??
                      createInitialVariantState('fogOfWar', { fen: active.initialFen });
                    const viewerColor =
                      active.mode === 'pass_and_play'
                        ? getVariantTurn(vState)
                        : active.playerColor;
                    fogVisible = computeFogVisibleSquares(vState, viewerColor);
                    previewFen = redactFogFenForViewer(active.currentFen, fogVisible, viewerColor);
                  }
                  return (
                    <ChessBoard
                      fen={previewFen}
                      orientation={active.playerColor === 'w' ? 'white' : 'black'}
                      theme={boardPalette}
                      interactive={false}
                      showCoordinates={false}
                      variantMode={isActiveVariant}
                      hillSquares={aVariantId === 'koth' ? HILL_SQUARES : undefined}
                      fogVisibleSquares={fogVisible}
                      label="Active game preview"
                    />
                  );
                })()}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:justify-start">
                  <span className="font-semibold text-[var(--color-brass-text)]">
                    {active.outcome.status === 'ongoing' ? 'Active match' : 'Finished match'}
                  </span>
                  {active.variantId && active.variantId !== 'standard' && (
                    <VariantBadge
                      variantId={active.variantId}
                      chess960Index={active.initialVariantState?.chess960Index}
                      compact
                    />
                  )}
                  <span aria-hidden="true" className="text-[var(--color-ivory-subtle)]">·</span>
                  <span className="font-mono-tabular text-[var(--color-ivory-subtle)]">
                    {active.moves.length} moves · {active.timeControl.label}
                  </span>
                </div>
                <h2 className="truncate font-display text-xl font-bold text-[var(--color-ivory)]">
                  vs {active.opponentLabel}
                </h2>
                {active.timeControl.category !== 'untimed' && (
                  <p className="font-mono-tabular text-xs text-[var(--color-ivory-muted)]">
                    White {formatClockMs(active.whiteMs)} / Black {formatClockMs(active.blackMs)}
                  </p>
                )}
                <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
                  <button
                    type="button"
                    onClick={onResumeActive}
                    className="lr-keycap-primary inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-4 text-xs font-bold"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Resume match
                  </button>
                  {active.moves.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('review')}
                      className="lr-keycap-secondary inline-flex h-10 items-center whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold"
                    >
                      Review position
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          <section
            className="lr-chassis-3d flex flex-1 min-w-0 flex-col gap-3 rounded-2xl p-4 sm:p-5"
            data-testid="sit-down-card"
          >
            <BotPicker
              picker={workspace.settings.picker}
              onChange={onChangePickerPrefs}
              onStartEngineGame={handleStartEngine}
              onStartPassAndPlay={handleStartPassAndPlay}
            />
          </section>
        </div>

        {/* Right: Balanced Full-Height Opening Showcase (STRICTLY FLAT 2D BOARD!) */}
        <aside
          className="flex min-w-0 flex-col lg:col-span-5"
          data-testid="opening-showcase-column"
        >
          <div
            className="lr-chassis-3d flex flex-1 flex-col gap-4 overflow-hidden rounded-2xl p-5 sm:p-6"
            data-testid="opening-showcase-card"
          >
            {/* Header */}
            <div className="relative z-10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--color-brass-text)]">
                  Opening showcase · {currentOpening.eco}
                </p>
                <h2 className="truncate font-display text-lg font-bold text-[var(--color-ivory)]">
                  {currentOpening.name} · {lastSanLabel}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onAnalyzeFen(activePos.fen)}
                className="lr-keycap-secondary shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                Analyze
              </button>
            </div>

            {/* Strictly Flat 2D Chessboard (Zero perspective / tilt / 3D transforms!) */}
            <div className="relative z-10 mx-auto my-auto aspect-square w-full max-w-[390px]">
              <ChessBoard
                fen={activePos.fen}
                orientation="white"
                theme={boardPalette}
                interactive={false}
                lastMoveUci={activePos.lastMoveUci}
                showCoordinates={workspace.settings.showCoordinates}
                label={`${currentOpening.name} opening showcase`}
              />
            </div>

            {/* Interactive Opening Controls Pinned Cleanly to Bottom */}
            <div className="relative z-10 mt-auto flex flex-col gap-3.5">
              {/* Classic Opening Switcher */}
              <div
                className="grid grid-cols-2 gap-1.5"
                role="group"
                aria-label="Classic opening switcher"
                data-testid="opening-switcher"
              >
                {CLASSIC_OPENINGS.map((op) => {
                  const selected = op.id === currentOpening.id;
                  return (
                    <button
                      key={op.id}
                      type="button"
                      aria-pressed={selected}
                      data-active={selected ? 'true' : 'false'}
                      onClick={() => handleSelectOpening(op.id)}
                      className="lr-keycap-chip flex min-h-9 items-center justify-between gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold"
                    >
                      <span className="truncate">{op.name}</span>
                      <span className="font-mono-tabular shrink-0 text-[10px] opacity-70">
                        {op.eco}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Clickable Step-by-Step Ply Strip */}
              <div className="lr-recessed-well flex flex-wrap items-center gap-1.5 rounded-xl p-2">
                {currentOpening.movesSan.map((san, idx) => {
                  const plyNum = idx + 1;
                  const moveNo = Math.ceil(plyNum / 2);
                  const isWhite = plyNum % 2 === 1;
                  const activePly = clampedPly === plyNum;
                  return (
                    <button
                      key={`${currentOpening.id}-${plyNum}`}
                      type="button"
                      aria-pressed={activePly}
                      data-active={activePly ? 'true' : 'false'}
                      onClick={() => setPlyIndex(plyNum)}
                      className="lr-keycap-chip font-mono-tabular min-h-8 whitespace-nowrap rounded-md px-2 text-xs font-semibold"
                    >
                      {isWhite ? `${moveNo}. ${san}` : san}
                    </button>
                  );
                })}
              </div>

              <p className="text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                {currentOpening.summary}
              </p>

              {/* Compact Hardware Controls: Prev / Next / Analyze */}
              <div className="flex items-center justify-between gap-2 border-t border-[var(--color-parlor-border)] pt-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous opening move"
                    disabled={clampedPly <= 0}
                    onClick={() => setPlyIndex((p) => Math.max(0, p - 1))}
                    className="lr-keycap-secondary inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg px-3 text-xs font-semibold disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Prev
                  </button>
                  <button
                    type="button"
                    aria-label="Next opening move"
                    disabled={clampedPly >= currentPositions.length - 1}
                    onClick={() => setPlyIndex((p) => Math.min(currentPositions.length - 1, p + 1))}
                    className="lr-keycap-secondary inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg px-3 text-xs font-semibold disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <span className="font-mono-tabular text-[11px] font-medium text-[var(--color-ivory-subtle)]">
                  Move {clampedPly} / {currentPositions.length - 1}
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* 4. Upgraded 3D Bento Parlor Workbench Grid */}
      <section
        className="lr-stage-in lr-delay-3 flex flex-col gap-4"
        aria-labelledby="workbench-heading"
        data-testid="parlor-workbench"
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="workbench-heading" className="font-display text-xl font-bold text-[var(--color-ivory)]">
              Parlor workbench
            </h2>
            <p className="text-sm text-[var(--color-ivory-muted)]">
              Review games, practice tactics, and customize your board.
            </p>
          </div>
          <p className="hidden items-center gap-1.5 text-xs text-[var(--color-ivory-subtle)] sm:inline-flex">
            Press{' '}
            <kbd className="lr-recessed-well font-mono-tabular rounded-md px-1.5 py-0.5 text-[11px] text-[var(--color-ivory)]">
              Ctrl+K
            </kbd>{' '}
            for quick search
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {WORKBENCH_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <TiltHardwareCard
                key={item.route}
                as="button"
                onClick={() => onNavigate(item.route)}
                className="group flex h-full min-h-[124px] min-w-0 flex-col justify-between gap-3 rounded-2xl p-5"
              >
                <div className="relative z-10 flex w-full items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="lr-medallion-3d flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-medium text-[var(--color-ivory-subtle)]">
                      {item.category}
                    </span>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-[var(--color-ivory-subtle)] transition-transform duration-150 group-hover:translate-x-[3px] group-hover:text-[var(--color-brass-text)]"
                    aria-hidden="true"
                  />
                </div>
                <div className="relative z-10 min-w-0">
                  <p className="text-sm font-semibold text-[var(--color-ivory)]">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                    {item.description}
                  </p>
                </div>
              </TiltHardwareCard>
            );
          })}
        </div>
      </section>
    </div>
  );
}
