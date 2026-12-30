import {useState} from 'react';
import {Archive, ArchiveRestore, Check, Copy, Download, Play, Sparkles, Trash2, Upload} from 'lucide-react';
import type {PuzzleAttempt, SavedGame} from '../../packages/contracts/src/index.ts';
import {
  STARTER_PUZZLES,
  buildExportPgn,
  resolveOpponentProfile,
  type GameBotMeta,
} from '../../packages/core/src/index.ts';

type FilterTab = 'all' | 'vs_bot' | 'pass_and_play' | 'in_progress';

export interface HistoryViewProps {
  readonly games: readonly SavedGame[];
  readonly puzzleAttempts: readonly PuzzleAttempt[];
  readonly archivedGameIds: readonly string[];
  readonly gameMetaById?: Readonly<Record<string, GameBotMeta>>;
  readonly onToggleArchiveGame: (gameId: string) => void;
  readonly onResumeGame: (gameId: string) => void;
  readonly onReviewGame: (gameId: string) => void;
  readonly onDeleteGame: (gameId: string) => void;
  readonly onMarkExported?: () => void;
  readonly onOpenImportPgn: () => void;
  readonly onStartFirstGame: () => void;
}

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function HistoryView({
  games,
  puzzleAttempts,
  archivedGameIds,
  gameMetaById,
  onToggleArchiveGame,
  onResumeGame,
  onReviewGame,
  onDeleteGame,
  onMarkExported,
  onOpenImportPgn,
  onStartFirstGame,
}: HistoryViewProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [showArchived, setShowArchived] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const archivedSet = new Set(archivedGameIds);
  const archivedCount = games.filter((g) => archivedSet.has(g.id)).length;

  const filtered = [...games]
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    .filter((game) => {
      const isArchived = archivedSet.has(game.id);
      if (isArchived && !showArchived) return false;
      if (filter === 'vs_bot') return game.mode === 'vs_bot';
      if (filter === 'pass_and_play') return game.mode === 'pass_and_play';
      if (filter === 'in_progress') return game.status === 'in_progress';
      return true;
    });

  const sortedAttempts = [...puzzleAttempts]
    .sort((a, b) => b.attemptedAtMs - a.attemptedAtMs)
    .slice(0, 20);

  async function handleCopyPgn(game: SavedGame) {
    try {
      await navigator.clipboard.writeText(game.pgn || '');
      setCopiedId(game.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === game.id ? null : prev)), 1500);
    } catch {
      // Clipboard API unavailable in restricted contexts; fail quietly.
    }
  }

  function handleDownloadPgn(game: SavedGame) {
    const content = buildExportPgn(game);
    const blob = new Blob([content], {type: 'application/x-chess-pgn;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `levis-rook-${game.id}.pgn`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onMarkExported?.();
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-3 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--color-parlor-border)] pb-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="lr-heading-page font-semibold text-[var(--color-ivory)]">Match History</h1>
          <p className="mt-1 text-sm text-[var(--color-ivory-muted)]">
            Saved locally on this device and queued automatically when cloud sync is enabled.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter saved games">
          {(
            [
              {id: 'all', label: 'All'},
              {id: 'in_progress', label: 'In Progress'},
              {id: 'vs_bot', label: 'vs Bot'},
              {id: 'pass_and_play', label: 'Pass & Play'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`min-h-[40px] rounded border px-3 text-xs font-medium lg:min-h-[32px] ${
                filter === tab.id
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              aria-pressed={showArchived}
              className={`inline-flex min-h-[40px] items-center gap-1 rounded border px-2.5 text-xs font-medium lg:min-h-[32px] ${
                showArchived
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                  : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              <Archive className="h-3 w-3" aria-hidden="true" />
              {showArchived ? 'Hide Archived' : `Archived (${archivedCount})`}
            </button>
          )}
          <button
            type="button"
            onClick={onOpenImportPgn}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[32px]"
          >
            <Upload className="h-3 w-3" aria-hidden="true" />
            Import PGN
          </button>
        </div>
      </div>

      {/* Saved Games List */}
      <section aria-label="Saved games">
        {filtered.length === 0 ? (
          <div className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-6 py-12 text-center">
            <p className="text-sm text-[var(--color-ivory-muted)]">
              No games match this filter yet.
            </p>
            <button
              type="button"
              onClick={onStartFirstGame}
              className="mt-4 min-h-[44px] rounded bg-[var(--color-brass)] px-4 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
            >
              Start a Game
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[var(--color-parlor-border)] overflow-hidden rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)]">
            {filtered.map((game) => {
              const meta = gameMetaById?.[game.id];
              const bot = resolveOpponentProfile({
                botProfileId: meta?.botProfileId,
                difficulty: game.botDifficulty,
                targetElo: meta?.targetElo,
                playstyle: meta?.playstyle,
              });
              const isArchived = archivedSet.has(game.id);
              const modeLabel =
                game.mode === 'vs_bot'
                  ? `vs ${bot.name} (${bot.ratingLabel})`
                  : 'Pass & Play';
              const resultLabel =
                game.status === 'in_progress'
                  ? 'In progress'
                  : game.result === 'draw'
                    ? 'Draw'
                    : game.result === 'white'
                      ? 'White won'
                      : game.result === 'black'
                        ? 'Black won'
                        : 'Abandoned';

              return (
                <article
                  key={game.id}
                  className={`flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center ${
                    isArchived ? 'opacity-70' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="text-sm font-semibold text-[var(--color-ivory)]">
                        {modeLabel}
                      </span>
                      <span
                        className={`font-mono-tabular text-[11px] font-medium uppercase tracking-[0.1em] ${
                          game.status === 'in_progress'
                            ? 'text-[var(--color-brass)]'
                            : 'text-[var(--color-ivory-muted)]'
                        }`}
                      >
                        {resultLabel}
                      </span>
                      <span className="font-mono-tabular text-xs text-[var(--color-ivory-subtle)]">
                        {game.moveCount} plies
                      </span>
                      {isArchived && (
                        <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-ivory-subtle)]">
                          Archived locally
                        </span>
                      )}
                    </div>
                    <p className="font-mono-tabular mt-1 truncate text-xs text-[var(--color-ivory-subtle)]">
                      {(game.pgn || '')
                        .replace(/\[[^\]]*\]/g, '')
                        .replace(/\s+/g, ' ')
                        .trim() || 'Opening position'}{' '}
                      ({formatDate(game.updatedAtMs)})
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onResumeGame(game.id)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[34px]"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      {game.status === 'in_progress' ? 'Resume' : 'Open'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onReviewGame(game.id)}
                      disabled={game.moveCount === 0}
                      title="Analyze moves with built-in engine review"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] px-3 text-xs font-medium text-[var(--color-brass)] hover:border-[var(--color-brass)] disabled:opacity-40 lg:min-h-[34px]"
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      Review
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyPgn(game)}
                      disabled={!game.pgn}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border)] px-2 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-40 lg:min-h-[34px] lg:min-w-[34px]"
                      aria-label="Copy PGN"
                      title="Copy PGN"
                    >
                      {copiedId === game.id ? (
                        <Check className="h-3.5 w-3.5 text-[var(--color-emerald-accent)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPgn(game)}
                      disabled={!game.pgn}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border)] px-2 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-40 lg:min-h-[34px] lg:min-w-[34px]"
                      aria-label="Download PGN file"
                      title="Download PGN"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleArchiveGame(game.id)}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border)] px-2 text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px] lg:min-w-[34px]"
                      aria-label={isArchived ? 'Restore archived game' : 'Archive game locally'}
                      title={
                        isArchived
                          ? 'Restore from local archive'
                          : 'Archive/hide locally (cross-device cloud hard-deletion awaits a future firestore.rules update)'
                      }
                    >
                      {isArchived ? (
                        <ArchiveRestore className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGame(game.id)}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-[var(--color-parlor-border)] px-2 text-[var(--color-ivory-subtle)] hover:border-[var(--color-crimson-accent)] hover:text-[var(--color-crimson-accent)] lg:min-h-[34px] lg:min-w-[34px]"
                      aria-label="Remove game from this device"
                      title="Remove from this device (cloud copy stays until firestore.rules adds game delete)"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <p className="mt-2 text-[11px] text-[var(--color-ivory-subtle)]">
          Archive and Remove act locally on this device; cross-device cloud hard-deletion awaits a future Firestore rules update.
        </p>
      </section>

      {/* Puzzle Attempts Log */}
      <section className="mt-10" aria-label="Recent puzzle attempts">
        <h2 className="font-display mb-3 text-xl font-semibold text-[var(--color-ivory)]">
          Recent Puzzle Attempts
        </h2>
        {sortedAttempts.length === 0 ? (
          <p className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-4 py-6 text-xs text-[var(--color-ivory-subtle)]">
            Solve a puzzle to track your rating progression here.
          </p>
        ) : (
          <div className="divide-y divide-[var(--color-parlor-border)] rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)]">
            {sortedAttempts.map((att) => {
              const pz = STARTER_PUZZLES.find((p) => p.id === att.puzzleId);
              const delta = att.ratingAfter - att.ratingBefore;
              return (
                <div
                  key={att.id}
                  className="flex items-center justify-between gap-4 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[var(--color-ivory)]">
                      {pz?.title ?? att.puzzleId}
                    </span>
                    <span className="ml-2 text-[var(--color-ivory-subtle)]">
                      {formatDate(att.attemptedAtMs)}
                    </span>
                  </div>
                  <div className="font-mono-tabular flex shrink-0 items-center gap-3">
                    <span
                      className={
                        att.solved
                          ? 'text-[var(--color-emerald-accent)]'
                          : 'text-[var(--color-crimson-accent)]'
                      }
                    >
                      {att.solved ? 'Solved' : 'Missed'}
                    </span>
                    <span className="w-16 text-right text-[var(--color-ivory-muted)]">
                      {att.ratingAfter} ({delta >= 0 ? `+${delta}` : delta})
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
