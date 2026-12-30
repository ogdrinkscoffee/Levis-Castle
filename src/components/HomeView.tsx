import {useState} from 'react';
import {Chess, type PieceSymbol, type Square} from 'chess.js';
import {
  ArrowRight,
  Award,
  BookOpen,
  ChevronRight,
  Cpu,
  Grid2X2,
  Play,
  Puzzle,
  RotateCcw,
  Shuffle,
  Users,
} from 'lucide-react';
import type {EngineKind, PackRuntimeState, PlayerColor} from '../../packages/contracts/src/index.ts';
import {
  EXTENDED_BOT_PROFILES,
  buildCustomBotProfile,
  getBuiltInBotProfile,
  type BotSelectionId,
  type BuiltInBotId,
  type ExtendedBotStatsRow,
  type SliderPlaystyle,
} from '../../packages/core/src/index.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {BotPicker} from './BotPicker.tsx';
import {ChessBoard} from './ChessBoard.tsx';
import {CountUpNumber, SpotlightCard} from './ParlorMotion.tsx';

export type SidePreference = PlayerColor | 'random';

const RUY_LOPEZ_PREVIEW_FEN = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';

export interface HomeViewProps {
  readonly theme: ExtendedBoardTheme;
  readonly puzzleRating: number;
  readonly bestPuzzleStreak: number;
  readonly savedGamesCount: number;
  readonly selectedBotId: BotSelectionId;
  readonly customElo: number;
  readonly customPlaystyle: SliderPlaystyle;
  readonly engineMode: EngineKind;
  readonly stockfishElo: number;
  readonly stockfishUncapped: boolean;
  readonly maiaElo: number;
  readonly stockfishInstalled: boolean;
  readonly maiaInstalled: boolean;
  readonly stockfishState?: PackRuntimeState;
  readonly maiaState?: PackRuntimeState;
  readonly stockfishEloMin: number;
  readonly stockfishEloMax: number;
  readonly selectedSide: SidePreference;
  readonly botStats?: readonly ExtendedBotStatsRow[];
  readonly resumeGameSummary?: {
    readonly opponentLabel: string;
    readonly moveCount: number;
    readonly turnLabel: string;
  } | null;
  readonly onSelectBuiltInBot: (botId: BuiltInBotId) => void;
  readonly onSelectCustomBot: () => void;
  readonly onCustomEloChange: (elo: number) => void;
  readonly onCustomPlaystyleChange: (style: SliderPlaystyle) => void;
  readonly onEngineModeChange: (mode: EngineKind) => void;
  readonly onStockfishEloChange: (elo: number) => void;
  readonly onStockfishUncappedChange: (uncapped: boolean) => void;
  readonly onMaiaEloChange: (elo: number) => void;
  readonly onSelectSide: (side: SidePreference) => void;
  readonly onStartBotGame: () => void;
  readonly onStartPassAndPlay: () => void;
  readonly onOpenPuzzles: () => void;
  readonly onOpenTraining: () => void;
  readonly onOpenEditor: () => void;
  readonly onOpenStats: () => void;
  readonly onOpenHistory?: () => void;
  readonly onOpenAnalyzeFen?: (fen: string, title?: string) => void;
  readonly onOpenPacks: () => void;
  readonly onOpenLicenses: () => void;
  readonly onRetryStockfish?: () => void;
  readonly onRetryMaia?: () => void;
  readonly onCancelMaia?: () => void;
  readonly onImportMaiaFile?: (file: File) => void;
  readonly onResumeLatest?: (() => void) | null;
}

export function HomeView({
  theme,
  puzzleRating,
  bestPuzzleStreak,
  savedGamesCount,
  selectedBotId,
  customElo,
  customPlaystyle,
  engineMode,
  stockfishElo,
  stockfishUncapped,
  maiaElo,
  stockfishInstalled,
  maiaInstalled,
  stockfishState,
  maiaState,
  stockfishEloMin,
  stockfishEloMax,
  selectedSide,
  botStats,
  resumeGameSummary = null,
  onSelectBuiltInBot,
  onSelectCustomBot,
  onCustomEloChange,
  onCustomPlaystyleChange,
  onEngineModeChange,
  onStockfishEloChange,
  onStockfishUncappedChange,
  onMaiaEloChange,
  onSelectSide,
  onStartBotGame,
  onStartPassAndPlay,
  onOpenPuzzles,
  onOpenTraining,
  onOpenEditor,
  onOpenStats,
  onOpenHistory,
  onOpenAnalyzeFen,
  onOpenPacks,
  onRetryStockfish,
  onRetryMaia,
  onCancelMaia,
  onImportMaiaFile,
  onResumeLatest = null,
}: HomeViewProps) {
  const [previewFen, setPreviewFen] = useState(RUY_LOPEZ_PREVIEW_FEN);
  const [previewLastMove, setPreviewLastMove] = useState<string>('f1b5');
  const previewModified = previewFen !== RUY_LOPEZ_PREVIEW_FEN;

  const activeBot =
    selectedBotId === 'custom'
      ? buildCustomBotProfile(customElo, customPlaystyle)
      : getBuiltInBotProfile(selectedBotId) ?? EXTENDED_BOT_PROFILES[4];

  const primaryLabel = (() => {
    if (engineMode === 'stockfish-19') {
      return 'Play vs Stockfish 19';
    }
    if (engineMode === 'maia-2') {
      return maiaInstalled ? 'Play vs Maia-2' : 'Load Maia-2 Model';
    }
    return `Play vs ${activeBot.name}`;
  })();

  const primarySubLabel = (() => {
    if (engineMode === 'stockfish-19') {
      return stockfishUncapped ? 'Max' : `${stockfishElo}`;
    }
    if (engineMode === 'maia-2') {
      return maiaInstalled ? `${maiaElo}` : '.onnx';
    }
    return `~${activeBot.estimatedElo}`;
  })();

  function handlePrimaryPlayClick() {
    if (engineMode === 'maia-2' && !maiaInstalled) {
      if (maiaState?.status === 'not_installed' && onRetryMaia) {
        onRetryMaia();
        return;
      }
      onOpenPacks();
      return;
    }
    onStartBotGame();
  }

  function handlePreviewMove(from: Square, to: Square, promotion?: PieceSymbol) {
    try {
      const chess = new Chess(previewFen);
      const moved = chess.move({from, to, ...(promotion ? {promotion} : {})});
      if (moved) {
        setPreviewFen(chess.fen());
        setPreviewLastMove(`${moved.from}${moved.to}`);
      }
    } catch {
      // Ignore illegal preview moves safely.
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-[1440px] flex-col justify-center px-4 pb-6 pt-5 sm:px-6 lg:min-h-[calc(var(--lr-full-vh)-var(--lr-desktop-header-h))] lg:px-8 lg:py-6">
      <div className="my-auto grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Left column: Hero Headline + Engine/Bot Picker + Resume Card + Primary CTA + Bento */}
        <section className="flex flex-col items-start lg:col-span-7">
          <h1 className="lr-heading-hero font-semibold text-[var(--color-ivory)]">
            Quiet focus.
            <br />
            Sharp chess.
          </h1>

          {/* Engine Selector + Uniform 5x2 Bot Roster */}
          <div className="mt-5 w-full max-w-[620px]">
            <BotPicker
              selectedBotId={selectedBotId}
              customElo={customElo}
              customPlaystyle={customPlaystyle}
              engineMode={engineMode}
              stockfishElo={stockfishElo}
              stockfishUncapped={stockfishUncapped}
              maiaElo={maiaElo}
              stockfishInstalled={stockfishInstalled}
              maiaInstalled={maiaInstalled}
              stockfishState={stockfishState}
              maiaState={maiaState}
              stockfishEloMin={stockfishEloMin}
              stockfishEloMax={stockfishEloMax}
              botStats={botStats}
              onSelectBuiltIn={onSelectBuiltInBot}
              onSelectCustom={onSelectCustomBot}
              onCustomEloChange={onCustomEloChange}
              onCustomPlaystyleChange={onCustomPlaystyleChange}
              onEngineModeChange={onEngineModeChange}
              onStockfishEloChange={onStockfishEloChange}
              onStockfishUncappedChange={onStockfishUncappedChange}
              onMaiaEloChange={onMaiaEloChange}
              onOpenPacks={onOpenPacks}
              onRetryStockfish={onRetryStockfish}
              onRetryMaia={onRetryMaia}
              onCancelMaia={onCancelMaia}
              onImportMaiaFile={onImportMaiaFile}
            />

            {/* Side selector: White / Black / Random */}
            <div
              className="mt-2.5 grid grid-cols-3 gap-1.5"
              role="group"
              aria-label="Choose your side"
            >
              {(
                [
                  {id: 'white', label: 'White'},
                  {id: 'black', label: 'Black'},
                  {id: 'random', label: 'Random'},
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectSide(opt.id)}
                  aria-pressed={selectedSide === opt.id}
                  className={`lr-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-md border text-xs font-medium lg:min-h-[38px] ${
                    selectedSide === opt.id
                      ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                      : 'lr-bevel-card text-[var(--color-ivory-muted)] hover:border-[var(--color-parlor-border-strong)] hover:text-[var(--color-ivory)]'
                  }`}
                >
                  {opt.id === 'random' ? (
                    <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        opt.id === 'white'
                          ? 'bg-[#F5EFE4]'
                          : 'border border-[#C8B9A6] bg-[#221F1D]'
                      }`}
                    />
                  )}
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Primary Play Action + Compact Resume Card */}
          <div className="mt-3.5 flex w-full max-w-[620px] flex-col gap-2.5">
            <button
              type="button"
              data-start="true"
              onClick={handlePrimaryPlayClick}
              className="lr-border-beam lr-press group flex min-h-[50px] w-full items-center justify-between rounded-lg bg-[var(--color-brass)] px-5 text-sm font-semibold text-[#171412] shadow-[0_8px_24px_rgba(200,155,75,0.22)] hover:bg-[var(--color-brass-hover)]"
            >
              <span className="relative z-10 flex items-center gap-2.5">
                <Cpu className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{primaryLabel}</span>
                <span className="font-mono-tabular rounded bg-[#171412]/12 px-1.5 py-0.5 text-xs font-semibold">
                  {primarySubLabel}
                </span>
              </span>
              <ChevronRight
                className="relative z-10 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>

            {onResumeLatest && (
              <SpotlightCard className="border-[var(--color-brass)]/40 bg-[var(--color-brass-dim)]/45">
                <button
                  type="button"
                  data-testid="resume-game-card"
                  onClick={onResumeLatest}
                  className="lr-press relative z-10 flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-2 text-left"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--color-brass)]/20 text-[var(--color-brass)]">
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[var(--color-ivory)]">
                        Resume {resumeGameSummary ? `vs ${resumeGameSummary.opponentLabel}` : 'game in progress'}
                      </p>
                      {resumeGameSummary && (
                        <p className="font-mono-tabular text-[11px] text-[var(--color-ivory-muted)]">
                          Move {Math.max(1, Math.ceil(resumeGameSummary.moveCount / 2))} ·{' '}
                          {resumeGameSummary.turnLabel}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--color-brass)]">
                    Continue
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </button>
              </SpotlightCard>
            )}

            {/* Compact 2-Row Bento Secondary Mode Tiles */}
            <div className="grid grid-cols-2 gap-2">
              <SpotlightCard className="hover:border-[var(--color-brass)]/60">
                <button
                  type="button"
                  onClick={onStartPassAndPlay}
                  className="lr-press relative z-10 flex min-h-[58px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--color-parlor-elevated)] text-[var(--color-brass)]">
                    <Users className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-[var(--color-ivory)]">
                      Pass &amp; Play
                    </span>
                    <span className="block truncate text-[11px] text-[var(--color-ivory-subtle)]">
                      Local 2P clock
                    </span>
                  </span>
                </button>
              </SpotlightCard>

              <SpotlightCard className="hover:border-[var(--color-brass)]/60">
                <button
                  type="button"
                  onClick={onOpenPuzzles}
                  className="lr-press relative z-10 flex min-h-[58px] w-full items-center gap-3 px-3.5 py-2.5 text-left"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--color-parlor-elevated)] text-[var(--color-brass)]">
                    <Puzzle className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-[var(--color-ivory)]">
                      Rated Puzzles
                    </span>
                    <span className="block truncate text-[11px] text-[var(--color-ivory-subtle)]">
                      Daily tactics
                    </span>
                  </span>
                </button>
              </SpotlightCard>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <SpotlightCard className="hover:border-[var(--color-brass)]/50">
                <button
                  type="button"
                  onClick={onOpenTraining}
                  className="lr-press relative z-10 flex min-h-[50px] w-full items-center gap-2.5 px-3 py-2 text-left"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-[var(--color-ivory-muted)]" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-[var(--color-ivory)]">
                      Training
                    </span>
                    <span className="hidden truncate text-[10px] text-[var(--color-ivory-subtle)] sm:block">
                      Openings
                    </span>
                  </span>
                </button>
              </SpotlightCard>

              <SpotlightCard className="hover:border-[var(--color-brass)]/50">
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="lr-press relative z-10 flex min-h-[50px] w-full items-center gap-2.5 px-3 py-2 text-left"
                >
                  <Grid2X2 className="h-4 w-4 shrink-0 text-[var(--color-ivory-muted)]" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-[var(--color-ivory)]">
                      Board Editor
                    </span>
                    <span className="hidden truncate text-[10px] text-[var(--color-ivory-subtle)] sm:block">
                      Setup FEN
                    </span>
                  </span>
                </button>
              </SpotlightCard>

              <SpotlightCard className="hover:border-[var(--color-brass)]/50">
                <button
                  type="button"
                  onClick={onOpenStats}
                  className="lr-press relative z-10 flex min-h-[50px] w-full items-center gap-2.5 px-3 py-2 text-left"
                >
                  <Award className="h-4 w-4 shrink-0 text-[var(--color-ivory-muted)]" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-[var(--color-ivory)]">
                      Stats
                    </span>
                    <span className="hidden truncate text-[10px] text-[var(--color-ivory-subtle)] sm:block">
                      Bot ladder
                    </span>
                  </span>
                </button>
              </SpotlightCard>
            </div>
          </div>

          {/* 3-Column Bento Metric Card Row */}
          <dl className="mt-4 grid w-full max-w-[620px] grid-cols-3 gap-2">
            <SpotlightCard className="hover:border-[var(--color-brass)]/45">
              <button
                type="button"
                onClick={onOpenPuzzles}
                className="lr-press relative z-10 block w-full px-3.5 py-3 text-left"
              >
                <dt className="text-[11px] font-medium text-[var(--color-ivory-subtle)]">
                  Puzzle rating
                </dt>
                <dd className="mt-0.5 text-xl font-semibold text-[var(--color-ivory)] sm:text-2xl">
                  <CountUpNumber value={puzzleRating} />
                </dd>
              </button>
            </SpotlightCard>

            <SpotlightCard className="hover:border-[var(--color-brass)]/45">
              <button
                type="button"
                onClick={onOpenStats}
                className="lr-press relative z-10 block w-full px-3.5 py-3 text-left"
              >
                <dt className="text-[11px] font-medium text-[var(--color-ivory-subtle)]">
                  Best streak
                </dt>
                <dd className="mt-0.5 text-xl font-semibold text-[var(--color-ivory)] sm:text-2xl">
                  <CountUpNumber value={bestPuzzleStreak} />
                </dd>
              </button>
            </SpotlightCard>

            <SpotlightCard className="hover:border-[var(--color-brass)]/45">
              <button
                type="button"
                onClick={onOpenHistory ?? onOpenStats}
                className="lr-press relative z-10 block w-full px-3.5 py-3 text-left"
              >
                <dt className="text-[11px] font-medium text-[var(--color-ivory-subtle)]">
                  Saved games
                </dt>
                <dd className="mt-0.5 text-xl font-semibold text-[var(--color-ivory)] sm:text-2xl">
                  <CountUpNumber value={savedGamesCount} />
                </dd>
              </button>
            </SpotlightCard>
          </dl>
        </section>

        {/* Right column: Mini-Interactive Ruy Lopez Preview Board with Warm Lamp Halo (hidden below lg) */}
        <section className="hidden justify-center lg:col-span-5 lg:flex lg:justify-end">
          <div className="lr-board-lamp w-full max-w-[440px] xl:max-w-[500px]">
            <div className="relative z-10">
              <ChessBoard
                fen={previewFen}
                orientation="white"
                theme={theme}
                showCoordinates
                showLegalMoves
                interactive
                allowedColor="both"
                lastMoveUci={previewLastMove}
                onMove={handlePreviewMove}
                label="Interactive preview chessboard showing the Ruy Lopez opening"
              />

              {/* Caption Strip Below Board Frame */}
              <div className="lr-bevel-card mt-3 flex items-center justify-between gap-2 rounded-lg px-3.5 py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium text-[var(--color-ivory)]">
                    Ruy Lopez
                  </span>
                  <span className="text-[var(--color-ivory-subtle)]" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono-tabular shrink-0 text-[var(--color-ivory-muted)]">
                    3. Bb5
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {previewModified && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewFen(RUY_LOPEZ_PREVIEW_FEN);
                        setPreviewLastMove('f1b5');
                      }}
                      aria-label="Reset preview board"
                      className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {onOpenAnalyzeFen && (
                    <button
                      type="button"
                      data-testid="home-preview-analyze-btn"
                      onClick={() => onOpenAnalyzeFen(previewFen, 'Ruy Lopez Preview')}
                      className="lr-press inline-flex min-h-[30px] items-center gap-1 rounded px-2 text-xs font-semibold text-[var(--color-brass)] hover:bg-[var(--color-brass-dim)]"
                    >
                      Open in Analyze
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
