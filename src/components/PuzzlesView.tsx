import {useMemo, useState} from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  Flame,
  History,
  Lightbulb,
  Microscope,
  Pause,
  Play,
  RotateCcw,
  Timer,
  XCircle,
} from 'lucide-react';
import type {PieceSymbol, Square} from 'chess.js';
import type {PuzzleAttempt} from '../../packages/contracts/src/index.ts';
import {
  STARTER_PUZZLES,
  filterPuzzlesByCategory,
  formatClockMs,
  getDailyPuzzle,
  getPuzzleHintSquare,
  getUtcDateKey,
  type PuzzleFilterCategory,
  type PuzzleRushMode,
  type PuzzleRushState,
  type PuzzleSessionState,
} from '../../packages/core/src/index.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {ChessBoard} from './ChessBoard.tsx';

export interface PuzzlesViewProps {
  readonly session: PuzzleSessionState;
  readonly theme: ExtendedBoardTheme;
  readonly showCoordinates: boolean;
  readonly showLegalMoves: boolean;
  readonly rating: number;
  readonly streak: number;
  readonly bestStreak: number;
  readonly lastRatingDelta: number | null;
  readonly solvedPuzzleIds: readonly string[];
  readonly dailyPuzzleStreak: number;
  readonly dailyLastCompletedDate: string | null;
  readonly rushState: PuzzleRushState | null;
  readonly rushBestTimed: number;
  readonly rushBestSurvival: number;
  readonly onStartRush: (mode: PuzzleRushMode) => void;
  readonly onToggleRushPause: () => void;
  readonly onStopRush: () => void;
  readonly onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  readonly onHint: () => void;
  readonly onRetry: () => void;
  readonly onNextPuzzle: () => void;
  readonly onSelectPuzzle: (puzzleId: string) => void;
  readonly puzzleAttempts?: readonly PuzzleAttempt[];
  readonly onOpenInAnalyze?: (fen: string, title: string) => void;
}

const FILTER_CHIPS: readonly {id: PuzzleFilterCategory; label: string}[] = [
  {id: 'all', label: 'All'},
  {id: 'mate', label: 'Mate'},
  {id: 'tactics', label: 'Tactics'},
  {id: 'endgame', label: 'Endgame'},
];

export function PuzzlesView({
  session,
  theme,
  showCoordinates,
  showLegalMoves,
  rating,
  streak,
  bestStreak,
  lastRatingDelta,
  solvedPuzzleIds,
  dailyPuzzleStreak,
  dailyLastCompletedDate,
  rushState,
  rushBestTimed,
  rushBestSurvival,
  onStartRush,
  onToggleRushPause,
  onStopRush,
  onMove,
  onHint,
  onRetry,
  onNextPuzzle,
  onSelectPuzzle,
  puzzleAttempts = [],
  onOpenInAnalyze,
}: PuzzlesViewProps) {
  const [filterCategory, setFilterCategory] = useState<PuzzleFilterCategory>('all');
  const [listTab, setListTab] = useState<'pack' | 'history'>('pack');
  const todayUtc = useMemo(() => getUtcDateKey(), []);
  const daily = useMemo(() => getDailyPuzzle(todayUtc), [todayUtc]);
  const dailyCompleted = dailyLastCompletedDate === todayUtc;

  const filteredPuzzles = useMemo(
    () => filterPuzzlesByCategory(STARTER_PUZZLES, filterCategory),
    [filterCategory],
  );

  const hintSquare = getPuzzleHintSquare(session);
  const opponentSide = session.playerColor === 'white' ? 'Black' : 'White';
  const playerSide = session.playerColor === 'white' ? 'White' : 'Black';
  const rushActive = Boolean(rushState && rushState.active && !rushState.finished);

  return (
    <main className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-6 px-3 py-5 sm:px-6 lg:min-h-[calc(var(--lr-full-vh)-var(--safe-top)-var(--safe-bottom))] lg:grid-cols-12 lg:items-start lg:gap-8 lg:px-8 lg:py-6">
      {/* Puzzle Board */}
      <section className="flex flex-col items-center lg:col-span-7 xl:col-span-8">
        <div className="lr-board-stage mx-auto">
          {/* Active Rush HUD */}
          {rushState && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-md border border-[var(--color-brass)]/50 bg-[var(--color-parlor-surface)] px-3 py-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-mono-tabular font-semibold uppercase tracking-[0.12em] text-[var(--color-brass)]">
                  {rushState.mode === 'timed_3m' ? 'Rush 3m' : 'Survival'}
                </span>
                <span className="font-mono-tabular font-semibold text-[var(--color-ivory)]">
                  Score: {rushState.score}
                </span>
                <span className="font-mono-tabular text-[var(--color-crimson-accent)]">
                  Strikes: {rushState.strikes}/{rushState.maxStrikes}
                </span>
                {rushState.mode === 'timed_3m' && (
                  <span className="font-mono-tabular rounded border border-[var(--color-parlor-border-strong)] px-2 py-0.5 text-[var(--color-ivory)]">
                    {formatClockMs(rushState.remainingMs)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {rushActive && rushState.mode === 'timed_3m' && (
                  <button
                    type="button"
                    onClick={onToggleRushPause}
                    className="inline-flex h-7 items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2 text-[11px]"
                  >
                    {rushState.paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                    {rushState.paused ? 'Resume' : 'Pause'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onStopRush}
                  className="inline-flex h-7 items-center rounded border border-[var(--color-parlor-border)] px-2 text-[11px] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                >
                  {rushState.finished ? 'Close' : 'Stop'}
                </button>
              </div>
            </div>
          )}

          <div className="mb-2 flex h-10 items-center justify-between px-1">
            <div className="flex items-center gap-2 text-sm text-[var(--color-ivory-muted)]">
              <span
                className={`h-3 w-3 rounded-full border ${
                  session.playerColor === 'white'
                    ? 'border-[#3E3128] bg-[#F5EFE4]'
                    : 'border-[#C8B9A6] bg-[#221F1D]'
                }`}
                aria-hidden="true"
              />
              <span>
                {opponentSide} played{' '}
                <strong className="font-mono-tabular font-semibold text-[var(--color-ivory)]">
                  {session.setupMoveSan}
                </strong>{' '}
                — <span className="text-[var(--color-brass)]">{playerSide} to move</span>
              </span>
            </div>
            <span className="font-mono-tabular text-xs text-[var(--color-ivory-subtle)]">
              Puzzle {session.puzzle.rating}
            </span>
          </div>

          <ChessBoard
            fen={session.currentFen}
            orientation={session.playerColor}
            theme={theme}
            showCoordinates={showCoordinates}
            showLegalMoves={showLegalMoves}
            interactive={session.status === 'playing' && (!rushState || (rushActive && !rushState.paused))}
            allowedColor={session.playerColor}
            lastMoveUci={session.lastMoveUci}
            hintSquare={hintSquare}
            onMove={onMove}
            label={`Puzzle ${session.puzzle.title}`}
          />

          {rushState?.finished && (
            <div className="mt-3 rounded-md border border-[var(--color-brass)]/50 bg-[var(--color-parlor-surface)] px-4 py-3 text-center text-xs">
              <p className="font-display text-lg font-semibold text-[var(--color-ivory)]">
                Puzzle Rush Complete — Score {rushState.score}
              </p>
              <p className="mt-0.5 text-[var(--color-ivory-muted)]">
                Best 3-Min: {rushBestTimed} · Best Survival: {rushBestSurvival}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Puzzle Dock */}
      <aside className="flex flex-col gap-4 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4 lg:col-span-5 xl:col-span-4">
        {/* Rating & Streak Readout */}
        <dl className="grid grid-cols-3 gap-3 border-b border-[var(--color-parlor-border)] pb-3.5">
          <div>
            <dt className="text-[11px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
              Rating
            </dt>
            <dd className="font-mono-tabular mt-0.5 flex items-baseline gap-1.5 text-xl font-semibold text-[var(--color-ivory)]">
              <span>{rating}</span>
              {lastRatingDelta !== null && (
                <span
                  className={`text-xs font-medium ${
                    lastRatingDelta >= 0
                      ? 'text-[var(--color-emerald-accent)]'
                      : 'text-[var(--color-crimson-accent)]'
                  }`}
                >
                  {lastRatingDelta >= 0 ? `+${lastRatingDelta}` : lastRatingDelta}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
              Streak
            </dt>
            <dd className="font-mono-tabular mt-0.5 text-xl font-semibold text-[var(--color-brass)]">
              {streak}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
              Best
            </dt>
            <dd className="font-mono-tabular mt-0.5 text-xl font-semibold text-[var(--color-ivory)]">
              {bestStreak}
            </dd>
          </div>
        </dl>

        {/* Daily Puzzle & Rush Launcher */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => onSelectPuzzle(daily.puzzle.id)}
            className="flex w-full items-center justify-between rounded border border-[var(--color-brass)]/40 bg-[var(--color-brass-dim)] px-3 py-2 text-left text-xs hover:border-[var(--color-brass)]"
          >
            <span className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-[var(--color-ivory)]">Daily Puzzle</strong>
                <span className="ml-1.5 text-[var(--color-ivory-muted)]">({todayUtc})</span>
              </span>
            </span>
            <span className="font-mono-tabular text-[11px] text-[var(--color-brass)]">
              {dailyCompleted ? 'Done · ' : ''}🔥 {dailyPuzzleStreak}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onStartRush('timed_3m')}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[36px]"
            >
              <Timer className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
              Rush 3m ({rushBestTimed})
            </button>
            <button
              type="button"
              onClick={() => onStartRush('survival_3strike')}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[36px]"
            >
              <Flame className="h-3.5 w-3.5 text-[var(--color-crimson-accent)]" aria-hidden="true" />
              Survival ({rushBestSurvival})
            </button>
          </div>
        </div>

        {/* Active Puzzle Info & Status */}
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-semibold text-[var(--color-ivory)]">
                {session.puzzle.title}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--color-ivory-subtle)]">
                {session.puzzle.themes.map((t) => t.replace(/_/g, ' ')).join(' · ')}
              </p>
            </div>
            <span className="font-mono-tabular rounded border border-[var(--color-parlor-border)] px-2 py-0.5 text-xs text-[var(--color-ivory-muted)]">
              {session.puzzle.rating}
            </span>
          </div>

          {session.status === 'playing' && (
            <div className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 py-2.5 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
              Find the best move for <strong className="text-[var(--color-ivory)]">{playerSide}</strong>.
              {session.hintLevel >= 1 && (
                <p className="mt-1.5 text-[var(--color-brass)]">
                  Hint: {session.puzzle.hintText}
                </p>
              )}
              {session.hintLevel >= 2 && hintSquare && (
                <p className="mt-1 text-[var(--color-emerald-accent)]">
                  Look closely at the highlighted piece on{' '}
                  <strong className="font-mono-tabular">{hintSquare}</strong>.
                </p>
              )}
            </div>
          )}

          {session.status === 'wrong' && (
            <div className="flex items-start gap-2.5 rounded border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 px-3 py-2.5 text-xs text-[var(--color-ivory)]">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-crimson-accent)]" />
              <div>
                <p className="font-semibold">Not the best move</p>
                <p className="mt-0.5 text-[var(--color-ivory-muted)]">
                  Try another tactical candidate or take a hint.
                </p>
              </div>
            </div>
          )}

          {session.status === 'solved' && (
            <div className="flex items-start gap-2.5 rounded border border-[var(--color-emerald-accent)]/50 bg-[var(--color-emerald-accent)]/12 px-3 py-2.5 text-xs text-[var(--color-ivory)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-emerald-accent)]" />
              <div>
                <p className="font-semibold">Puzzle solved!</p>
                <p className="mt-0.5 text-[var(--color-ivory-muted)]">
                  {session.hadMistake
                    ? 'Completed after a retry.'
                    : 'Solved cleanly on the first attempt.'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Puzzle Actions */}
        <div className="flex gap-2">
          {session.status === 'playing' && (
            <button
              type="button"
              onClick={onHint}
              disabled={session.hintLevel >= 2}
              className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
            >
              <Lightbulb className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
              {session.hintLevel === 0 ? 'Hint' : session.hintLevel === 1 ? 'Show Piece' : 'Hint Shown'}
            </button>
          )}
          {session.status === 'wrong' && (
            <button
              type="button"
              onClick={onRetry}
              className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded bg-[var(--color-brass)] text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Try Again
            </button>
          )}
          <button
            type="button"
            onClick={onNextPuzzle}
            className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded text-xs font-semibold ${
              session.status === 'solved'
                ? 'bg-[var(--color-brass)] text-[#171412] hover:bg-[var(--color-brass-hover)]'
                : 'border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]'
            }`}
          >
            Next Puzzle
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Theme Filter & Curated Pack / Puzzle History */}
        <div className="border-t border-[var(--color-parlor-border)] pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="inline-flex rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-0.5 text-[11px]">
              <button
                type="button"
                aria-pressed={listTab === 'pack'}
                onClick={() => setListTab('pack')}
                className={`rounded-[3px] px-2.5 py-1 font-medium ${
                  listTab === 'pack'
                    ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                    : 'text-[var(--color-ivory-muted)]'
                }`}
              >
                Pack ({STARTER_PUZZLES.length})
              </button>
              <button
                type="button"
                data-testid="puzzles-history-tab"
                aria-pressed={listTab === 'history'}
                onClick={() => setListTab('history')}
                className={`inline-flex items-center gap-1 rounded-[3px] px-2.5 py-1 font-medium ${
                  listTab === 'history'
                    ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                    : 'text-[var(--color-ivory-muted)]'
                }`}
              >
                <History className="h-3 w-3" />
                History ({puzzleAttempts.length})
              </button>
            </div>
            <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
              {solvedPuzzleIds.length}/{STARTER_PUZZLES.length} solved
            </span>
          </div>

          {listTab === 'pack' ? (
            <>
              <div className="mb-2 grid grid-cols-4 gap-1.5" role="group" aria-label="Filter puzzles by theme">
                {FILTER_CHIPS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={filterCategory === chip.id}
                    onClick={() => setFilterCategory(chip.id)}
                    className={`min-h-[38px] rounded border text-[11px] font-medium lg:min-h-[30px] ${
                      filterCategory === chip.id
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="lr-scroll max-h-[190px] space-y-1 overflow-y-auto pr-1">
                {filteredPuzzles.map((pz, idx) => {
                  const isCurrent = pz.id === session.puzzle.id;
                  const isSolved = solvedPuzzleIds.includes(pz.id);
                  return (
                    <button
                      key={pz.id}
                      type="button"
                      onClick={() => onSelectPuzzle(pz.id)}
                      className={`flex w-full items-center justify-between rounded border px-2.5 py-2 text-left text-xs transition-colors ${
                        isCurrent
                          ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                          : 'border-transparent bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:border-[var(--color-parlor-border-strong)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="truncate font-medium">{pz.title}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        {isSolved && (
                          <CheckCircle2
                            className="h-3.5 w-3.5 text-[var(--color-emerald-accent)]"
                            aria-label="Solved"
                          />
                        )}
                        <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                          {pz.rating}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="lr-scroll max-h-[220px] space-y-1 overflow-y-auto pr-1">
              {puzzleAttempts.length === 0 ? (
                <p className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 py-4 text-center text-xs text-[var(--color-ivory-subtle)]">
                  No puzzle attempts recorded yet.
                </p>
              ) : (
                puzzleAttempts.slice(0, 40).map((att) => {
                  const pz = STARTER_PUZZLES.find((p) => p.id === att.puzzleId);
                  return (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[var(--color-ivory)]">
                          {pz?.title ?? att.puzzleId}
                        </p>
                        <p className="font-mono-tabular text-[10px] text-[var(--color-ivory-subtle)]">
                          <span
                            className={
                              att.solved
                                ? 'text-[var(--color-emerald-accent)]'
                                : 'text-[var(--color-crimson-accent)]'
                            }
                          >
                            {att.solved ? 'Solved' : 'Missed'}
                          </span>
                          {' · '}
                          {att.ratingAfter}
                        </p>
                      </div>
                      {onOpenInAnalyze && pz && (
                        <button
                          type="button"
                          onClick={() => onOpenInAnalyze(pz.fen, `Puzzle · ${pz.title}`)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--color-parlor-border-strong)] px-2 py-1 text-[10px] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                        >
                          <Microscope className="h-3 w-3 text-[var(--color-brass)]" />
                          Analyze
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </aside>
    </main>
  );
}
