import { BookOpen, Cpu, Grid, History, Play, Puzzle, ShieldCheck, Trophy } from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import { BotPicker, resolveMatchConfig, type StartMatchConfig } from '../components/BotPicker';
import { CountUpNumber, SpotlightCard } from '../components/ParlorMotion';
import { formatClockMs } from '../core/parlorData';
import { effectiveStreak, localEpochDay } from '../core/reviewAndTraining';
import type { ActiveGameRecord, PersistedWorkspace, PickerPreferences } from '../core/storage';

export type NavRoute =
  | 'home'
  | 'play'
  | 'review'
  | 'history'
  | 'training'
  | 'editor'
  | 'stats'
  | 'settings';

export interface HomeScreenProps {
  workspace: PersistedWorkspace;
  onChangePickerPrefs: (next: PickerPreferences) => void;
  onStartMatch: (cfg: StartMatchConfig) => void;
  onResumeActive: () => void;
  onNavigate: (route: NavRoute) => void;
}

const RUY_LOPEZ_FEN = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';

export function HomeScreen({
  workspace,
  onChangePickerPrefs,
  onStartMatch,
  onResumeActive,
  onNavigate,
}: HomeScreenProps) {
  const active: ActiveGameRecord | null = workspace.activeGame;
  const streakNow = effectiveStreak(workspace.puzzles.streak, localEpochDay());
  const boardPalette = workspace.settings.boardPalette;

  const handleStartEngine = (override?: Partial<PickerPreferences>) => {
    const effective = override ? { ...workspace.settings.picker, ...override } : workspace.settings.picker;
    const cfg = resolveMatchConfig(effective);
    onStartMatch(cfg);
  };

  const handleStartPassAndPlay = () => {
    const cfg = resolveMatchConfig(workspace.settings.picker);
    onStartMatch({
      ...cfg,
      mode: 'pass_and_play',
      opponentLabel: 'Pass and play',
    });
  };

  return (
    <div className="flex flex-col gap-6" data-testid="home-screen">
      {/* Hero Header */}
      <div className="flex flex-col gap-1">
        <h1 className="lr-heading-hero font-bold tracking-tight text-[var(--color-ivory)]">
          Quiet focus. <span className="text-[var(--color-brass-text)]">Sharp chess.</span>
        </h1>
        <p className="max-w-xl text-sm leading-relaxed text-[var(--color-ivory-muted)]">
          Classical offline parlor chess workbench with local Stockfish 19 WASM, game analysis, rated puzzles, and opening drills.
        </p>
      </div>

      {/* Metric Counters Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SpotlightCard className="rounded-xl p-3.5">
          <p className="text-xs text-[var(--color-ivory-subtle)]">Puzzle rating</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[var(--color-ivory)]">
            <CountUpNumber value={Math.round(workspace.puzzles.rating.rating)} />
          </p>
        </SpotlightCard>

        <SpotlightCard className="rounded-xl p-3.5">
          <p className="text-xs text-[var(--color-ivory-subtle)]">Daily streak</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[var(--color-brass-text)]">
            <CountUpNumber value={streakNow} suffix=" d" />
          </p>
        </SpotlightCard>

        <SpotlightCard className="rounded-xl p-3.5">
          <p className="text-xs text-[var(--color-ivory-subtle)]">Saved games</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[var(--color-ivory)]">
            <CountUpNumber value={workspace.completedGames.length} />
          </p>
        </SpotlightCard>

        <SpotlightCard className="rounded-xl p-3.5">
          <p className="text-xs text-[var(--color-ivory-subtle)]">Repertoire lines</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[var(--color-ivory)]">
            <CountUpNumber value={workspace.openings.lines.length} />
          </p>
        </SpotlightCard>
      </div>

      {/* Main Split: Left Column (Engine Picker + Resume) & Right Column (Showcase Board & Shortcuts) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-7">
          {active && (
            <section
              aria-label="Resume active match"
              className="lr-bevel-card lr-border-beam relative flex flex-col items-center gap-4 overflow-hidden rounded-xl p-4 sm:flex-row sm:p-5"
            >
              <div className="w-[140px] shrink-0">
                <ChessBoard
                  fen={active.currentFen}
                  orientation={active.playerColor === 'w' ? 'white' : 'black'}
                  theme={boardPalette}
                  interactive={false}
                  showCoordinates={false}
                  label="Active game preview"
                />
              </div>
              <div className="flex flex-1 flex-col gap-2 text-center sm:text-left">
                <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  <span className="rounded-full bg-[var(--color-brass)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-brass-ink)]">
                    {active.outcome.status === 'ongoing' ? 'Active match' : 'Finished match'}
                  </span>
                  <span className="font-mono-tabular text-xs text-[var(--color-ivory-subtle)]">
                    {active.moves.length} plies · {active.timeControl.label}
                  </span>
                </div>
                <h2 className="font-display text-xl font-bold text-[var(--color-ivory)]">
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
                    className="lr-press inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Resume match
                  </button>
                  {active.moves.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('review')}
                      className="lr-press inline-flex min-h-[42px] items-center rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3.5 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                    >
                      Review position
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* Merged Engine Picker */}
          <div className="lr-bevel-card rounded-xl p-4 sm:p-5">
            <h2 className="mb-3 font-display text-lg font-bold text-[var(--color-ivory)]">
              Sit down at the board
            </h2>
            <BotPicker
              picker={workspace.settings.picker}
              onChange={onChangePickerPrefs}
              onStartEngineGame={handleStartEngine}
              onStartPassAndPlay={handleStartPassAndPlay}
              onOpenPackManager={() => onNavigate('settings')}
            />
          </div>
        </div>

        {/* Right Column: Ruy Lopez Showcase & Bento Workbench */}
        <aside className="flex flex-col gap-4 lg:col-span-5">
          {/* Classical Showcase Board */}
          <div className="lr-bevel-card lr-board-lamp overflow-hidden rounded-xl p-4">
            <div className="flex items-center justify-between pb-3">
              <div>
                <p className="text-xs font-semibold text-[var(--color-brass-text)]">Opening showcase</p>
                <h3 className="font-display text-base font-bold text-[var(--color-ivory)]">
                  Ruy Lopez · 3. Bb5
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('review')}
                className="lr-press rounded-md border border-[var(--color-parlor-border)] px-2.5 py-1 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
              >
                Analyze
              </button>
            </div>

            <div className="mx-auto max-w-[340px]">
              <ChessBoard
                fen={RUY_LOPEZ_FEN}
                orientation="white"
                theme={boardPalette}
                interactive={false}
                lastMoveUci="f1b5"
                showCoordinates={workspace.settings.showCoordinates}
                label="Ruy Lopez classical opening showcase"
              />
            </div>
            <p className="mt-2.5 text-center text-[11px] text-[var(--color-ivory-subtle)]">
              1. e4 e5 2. Nf3 Nc6 3. Bb5 (Spanish Game)
            </p>
          </div>

          {/* Workbench Bento Shortcuts */}
          <div className="lr-bevel-card flex flex-col gap-2.5 rounded-xl p-4">
            <h3 className="font-display text-base font-bold text-[var(--color-ivory)]">
              Parlor workbench
            </h3>
            <p className="text-xs leading-relaxed text-[var(--color-ivory-muted)]">
              All tools run locally in your browser with persistent IndexedDB storage and real Stockfish 19 WASM.
            </p>

            <div className="mt-1 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onNavigate('review')}
                className="lr-press lr-spotlight-card group flex min-h-[48px] items-center gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-3.5 py-2.5 text-left hover:border-[var(--color-brass)] hover:bg-[var(--color-parlor-elevated)]"
              >
                <Cpu className="h-4 w-4 shrink-0 text-[var(--color-brass-text)] transition-transform group-hover:scale-110" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[var(--color-ivory)]">Game Review and Eval Bar</p>
                  <p className="text-[11px] text-[var(--color-ivory-muted)]">9-tier move classifier powered locally by Stockfish 19</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('training')}
                className="lr-press lr-spotlight-card group flex min-h-[48px] items-center gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-3.5 py-2.5 text-left hover:border-[var(--color-brass)] hover:bg-[var(--color-parlor-elevated)]"
              >
                <Puzzle className="h-4 w-4 shrink-0 text-[var(--color-brass-text)] transition-transform group-hover:scale-110" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[var(--color-ivory)]">Rated Puzzles and Openings</p>
                  <p className="text-[11px] text-[var(--color-ivory-muted)]">Glicko-2 ratings and SM-2 spaced repetition</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('editor')}
                className="lr-press lr-spotlight-card group flex min-h-[48px] items-center gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-3.5 py-2.5 text-left hover:border-[var(--color-brass)] hover:bg-[var(--color-parlor-elevated)]"
              >
                <Grid className="h-4 w-4 shrink-0 text-[var(--color-brass-text)] transition-transform group-hover:scale-110" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[var(--color-ivory)]">Board Editor (FEN Setup)</p>
                  <p className="text-[11px] text-[var(--color-ivory-muted)]">Compose legal positions with inline rule validation</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="lr-press lr-spotlight-card group flex min-h-[48px] items-center gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-3.5 py-2.5 text-left hover:border-[var(--color-brass)] hover:bg-[var(--color-parlor-elevated)]"
              >
                <History className="h-4 w-4 shrink-0 text-[var(--color-brass-text)] transition-transform group-hover:scale-110" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[var(--color-ivory)]">Game Archive and PGN Import</p>
                  <p className="text-[11px] text-[var(--color-ivory-muted)]">Import PGN files and export Seven-Tag Roster games</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('stats')}
                className="lr-press lr-spotlight-card group flex min-h-[48px] items-center gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-3.5 py-2.5 text-left hover:border-[var(--color-brass)] hover:bg-[var(--color-parlor-elevated)]"
              >
                <Trophy className="h-4 w-4 shrink-0 text-[var(--color-brass-text)] transition-transform group-hover:scale-110" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[var(--color-ivory)]">Local Stats Dashboard</p>
                  <p className="text-[11px] text-[var(--color-ivory-muted)]">Accuracy averages, win rates, and rating history</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="lr-press lr-spotlight-card group flex min-h-[48px] items-center gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-3.5 py-2.5 text-left hover:border-[var(--color-brass)] hover:bg-[var(--color-parlor-elevated)]"
              >
                <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--color-brass-text)] transition-transform group-hover:scale-110" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[var(--color-ivory)]">Pack Manager, Legal and Backup</p>
                  <p className="text-[11px] text-[var(--color-ivory-muted)]">Engine verification, diagnostics, and local storage wipe</p>
                </div>
              </button>
            </div>
          </div>

          <div className="lr-bevel-card flex items-start gap-2.5 rounded-xl p-3.5 text-xs text-[var(--color-ivory-muted)]">
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-brass-text)]" aria-hidden="true" />
            <p className="leading-relaxed">
              Press <kbd className="font-mono-tabular rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-1.5 py-0.5 text-[11px] text-[var(--color-ivory)]">Ctrl+K</kbd> anywhere to search screens, toggle board themes, or trigger actions.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
