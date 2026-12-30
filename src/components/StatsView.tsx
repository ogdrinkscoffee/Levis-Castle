import {useMemo, useRef, useState, type ChangeEvent} from 'react';
import {Award, Download, Lock, Upload} from 'lucide-react';
import type {LocalWorkspaceSnapshot} from '../../packages/contracts/src/index.ts';
import {
  buildWorkspaceBackupJson,
  computeWorkspaceStats,
  mergeBackupIntoWorkspace,
  parseWorkspaceBackupJson,
  type GameBotMeta,
  type OpeningMasteryMap,
} from '../../packages/core/src/index.ts';

export interface StatsViewProps {
  readonly snapshot: LocalWorkspaceSnapshot;
  readonly hintsByGame: Readonly<Record<string, number>>;
  readonly openingMastery: OpeningMasteryMap;
  readonly endgameCompletions: Readonly<Record<string, number>>;
  readonly hasExportedPgn: boolean;
  readonly puzzleRushBestTimed: number;
  readonly puzzleRushBestSurvival: number;
  readonly gameMetaById?: Readonly<Record<string, GameBotMeta>>;
  readonly onImportWorkspace: (merged: LocalWorkspaceSnapshot) => void;
  readonly onMarkExported: () => void;
}

function formatDate(ms: number | null): string {
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

export function StatsView({
  snapshot,
  hintsByGame,
  openingMastery,
  endgameCompletions,
  hasExportedPgn,
  puzzleRushBestTimed,
  puzzleRushBestSurvival,
  gameMetaById,
  onImportWorkspace,
  onMarkExported,
}: StatsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ok: boolean; text: string} | null>(null);

  const stats = useMemo(
    () =>
      computeWorkspaceStats(snapshot.games, snapshot.puzzleAttempts, {
        hintsByGame,
        openingMastery,
        endgameCompletions,
        bestPuzzleStreak: snapshot.bestPuzzleStreak,
        hasExportedPgn,
        gameMetaById,
      }),
    [snapshot, hintsByGame, openingMastery, endgameCompletions, hasExportedPgn, gameMetaById],
  );

  function handleExportBackup() {
    const json = buildWorkspaceBackupJson(snapshot);
    const blob = new Blob([json], {type: 'application/json;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `levis-rook-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onMarkExported();
    setBackupMessage({ok: true, text: 'Workspace backup JSON downloaded.'});
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseWorkspaceBackupJson(text);
      if (!parsed.ok) {
        setBackupMessage({ok: false, text: parsed.error.message});
        return;
      }
      const merged = mergeBackupIntoWorkspace(snapshot, parsed.value);
      onImportWorkspace(merged);
      setBackupMessage({
        ok: true,
        text: `Merged backup cleanly (${parsed.value.snapshot.games.length} games, ${parsed.value.snapshot.puzzleAttempts.length} puzzle attempts).`,
      });
    } catch {
      setBackupMessage({ok: false, text: 'Could not read the selected file.'});
    }
  }

  const chartW = 460;
  const chartH = 120;
  const curvePoints = useMemo(() => {
    const pts = stats.ratingCurve;
    if (pts.length < 2) return [];
    const minR = Math.min(...pts.map((p) => p.rating)) - 20;
    const maxR = Math.max(...pts.map((p) => p.rating)) + 20;
    const span = Math.max(40, maxR - minR);
    return pts.map((p, idx) => ({
      x: (idx / Math.max(1, pts.length - 1)) * chartW,
      y: chartH - 12 - ((p.rating - minR) / span) * (chartH - 24),
      rating: p.rating,
    }));
  }, [stats.ratingCurve]);

  return (
    <main className="mx-auto w-full max-w-[1440px] px-3 py-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-[var(--color-parlor-border)] pb-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="lr-heading-page font-semibold text-[var(--color-ivory)]">
            Stats &amp; Achievements
          </h1>
          <p className="mt-1 text-sm text-[var(--color-ivory-muted)]">
            Calculated directly from your saved games, puzzles, and training sessions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleFileSelected(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[36px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Backup JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded bg-[var(--color-brass)] px-3 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)] lg:min-h-[36px]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import Backup
          </button>
        </div>
      </div>

      {backupMessage && (
        <div
          role={backupMessage.ok ? 'status' : 'alert'}
          className={`mb-5 rounded border px-4 py-2.5 text-xs ${
            backupMessage.ok
              ? 'border-[var(--color-emerald-accent)]/50 bg-[var(--color-emerald-accent)]/12 text-[var(--color-ivory)]'
              : 'border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 text-[var(--color-ivory)]'
          }`}
        >
          {backupMessage.text}
        </div>
      )}

      {/* Headline Metrics */}
      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4">
          <dt className="text-xs font-medium text-[var(--color-ivory-subtle)]">
            Completed vs Bot
          </dt>
          <dd className="font-mono-tabular mt-1 text-2xl font-semibold text-[var(--color-ivory)]">
            {stats.overallVsBot.total}
          </dd>
          <p className="font-mono-tabular mt-0.5 text-[11px] text-[var(--color-ivory-subtle)]">
            {stats.overallVsBot.wins}W / {stats.overallVsBot.draws}D / {stats.overallVsBot.losses}L ({stats.overallVsBot.winRatePct}%)
          </p>
        </div>
        <div className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4">
          <dt className="text-xs font-medium text-[var(--color-ivory-subtle)]">Puzzle Rating</dt>
          <dd className="font-mono-tabular mt-1 text-2xl font-semibold text-[var(--color-brass)]">
            {snapshot.puzzleRating}
          </dd>
          <p className="font-mono-tabular mt-0.5 text-[11px] text-[var(--color-ivory-subtle)]">
            {stats.puzzleSummary.accuracyPct}% solved ({stats.puzzleSummary.totalAttempts} tries)
          </p>
        </div>
        <div className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4">
          <dt className="text-xs font-medium text-[var(--color-ivory-subtle)]">Rush Best (3m)</dt>
          <dd className="font-mono-tabular mt-1 text-2xl font-semibold text-[var(--color-ivory)]">
            {puzzleRushBestTimed}
          </dd>
          <p className="font-mono-tabular mt-0.5 text-[11px] text-[var(--color-ivory-subtle)]">
            Survival best: {puzzleRushBestSurvival}
          </p>
        </div>
        <div className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4">
          <dt className="text-xs font-medium text-[var(--color-ivory-subtle)]">By Color (W / B)</dt>
          <dd className="font-mono-tabular mt-1 text-lg font-semibold text-[var(--color-ivory)]">
            {stats.byColor.white.winRatePct}% / {stats.byColor.black.winRatePct}%
          </dd>
          <p className="font-mono-tabular mt-0.5 text-[11px] text-[var(--color-ivory-subtle)]">
            {stats.byColor.white.total} White, {stats.byColor.black.total} Black
          </p>
        </div>
      </dl>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Per-Bot Breakdown (all 10 bots + custom bucket) */}
        <section className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[var(--color-ivory)]">
              Record vs Bots
            </h2>
            <span className="text-[11px] text-[var(--color-ivory-subtle)]">
              Estimated Elo ladder
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[300px] text-left text-xs">
              <thead className="border-b border-[var(--color-parlor-border)] text-[11px] text-[var(--color-ivory-subtle)]">
                <tr>
                  <th className="py-1.5 pr-2 font-medium">Bot</th>
                  <th className="py-1.5 pr-2 font-medium">Est.</th>
                  <th className="py-1.5 pr-2 font-medium">W</th>
                  <th className="py-1.5 pr-2 font-medium">D</th>
                  <th className="py-1.5 pr-2 font-medium">L</th>
                  <th className="py-1.5 text-right font-medium">Win %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-parlor-border)]">
                {stats.byExtendedBot.map((row) => (
                  <tr key={row.botId}>
                    <td className="py-2 pr-2 font-medium text-[var(--color-ivory)]">
                      <span>{row.name}</span>
                      <span className="ml-1.5 text-[10px] text-[var(--color-ivory-subtle)]">
                        {row.playstyleLabel}
                      </span>
                    </td>
                    <td className="font-mono-tabular py-2 pr-2 text-[var(--color-brass)]">
                      {row.estimatedElo ? `~${row.estimatedElo}` : '250-2000'}
                    </td>
                    <td className="font-mono-tabular py-2 pr-2 text-[var(--color-emerald-accent)]">
                      {row.wins}
                    </td>
                    <td className="font-mono-tabular py-2 pr-2 text-[var(--color-ivory-muted)]">
                      {row.draws}
                    </td>
                    <td className="font-mono-tabular py-2 pr-2 text-[var(--color-crimson-accent)]">
                      {row.losses}
                    </td>
                    <td className="font-mono-tabular py-2 text-right text-[var(--color-ivory)]">
                      {row.total === 0 ? '—' : `${row.winRatePct}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Puzzle Rating Curve */}
        <section className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4">
          <h2 className="font-display mb-3 text-lg font-semibold text-[var(--color-ivory)]">
            Puzzle Rating Curve
          </h2>
          {curvePoints.length < 2 ? (
            <p className="py-8 text-center text-xs text-[var(--color-ivory-subtle)]">
              Complete at least 2 rated puzzles to plot your rating progression.
            </p>
          ) : (
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="h-[140px] w-full rounded border border-[var(--color-parlor-border)] bg-[#1A1613]"
              role="img"
              aria-label="Puzzle rating curve"
            >
              <polyline
                points={curvePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
                fill="none"
                stroke="#38B882"
                strokeWidth="2"
              />
              {curvePoints.map((p, idx) => (
                <circle key={idx} cx={p.x} cy={p.y} r="3" fill="#F4EDE1">
                  <title>{`#${idx + 1}: ${p.rating} Elo`}</title>
                </circle>
              ))}
            </svg>
          )}
        </section>

        {/* Most-Played Openings */}
        <section className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4">
          <h2 className="font-display mb-3 text-lg font-semibold text-[var(--color-ivory)]">
            Most-Played Openings
          </h2>
          {stats.topOpenings.length === 0 ? (
            <p className="py-4 text-xs text-[var(--color-ivory-subtle)]">
              No recognized openings recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--color-parlor-border)] text-xs">
              {stats.topOpenings.map((op) => (
                <li key={`${op.eco}-${op.name}`} className="flex items-center justify-between py-2">
                  <span className="truncate">
                    <span className="font-mono-tabular mr-2 text-[10px] text-[var(--color-brass)]">
                      {op.eco}
                    </span>
                    <span className="text-[var(--color-ivory)]">{op.name}</span>
                  </span>
                  <span className="font-mono-tabular shrink-0 pl-2 text-[var(--color-ivory-subtle)]">
                    {op.games} games
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Puzzle Motif Accuracy */}
        <section className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4">
          <h2 className="font-display mb-3 text-lg font-semibold text-[var(--color-ivory)]">
            Puzzle Accuracy by Motif
          </h2>
          {stats.motifAccuracy.length === 0 ? (
            <p className="py-4 text-xs text-[var(--color-ivory-subtle)]">
              Solve puzzles to populate motif accuracy.
            </p>
          ) : (
            <ul className="space-y-2 text-xs">
              {stats.motifAccuracy.slice(0, 6).map((m) => (
                <li key={m.motif}>
                  <div className="mb-1 flex justify-between">
                    <span className="capitalize text-[var(--color-ivory-muted)]">
                      {m.motif.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono-tabular text-[var(--color-ivory)]">
                      {m.accuracyPct}% ({m.solved}/{m.total})
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-parlor-bg)]">
                    <div
                      className="h-full origin-left bg-[var(--color-emerald-accent)]"
                      style={{transform: `scaleX(${m.accuracyPct / 100})`}}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Achievements */}
      <section className="mt-6">
        <h2 className="font-display mb-3 text-xl font-semibold text-[var(--color-ivory)]">
          Achievements
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stats.achievements.map((ach) => (
            <article
              key={ach.id}
              className={`flex items-start gap-3 rounded-md border p-3.5 ${
                ach.unlocked
                  ? 'border-[var(--color-brass)]/60 bg-[var(--color-brass-dim)]'
                  : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] opacity-75'
              }`}
            >
              {ach.unlocked ? (
                <Award className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-brass)]" aria-hidden="true" />
              ) : (
                <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-ivory-subtle)]" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-[var(--color-ivory)]">{ach.title}</h3>
                <p className="mt-0.5 text-xs text-[var(--color-ivory-muted)]">{ach.description}</p>
                {ach.unlocked && ach.unlockedAtMs && (
                  <p className="font-mono-tabular mt-1 text-[10px] text-[var(--color-brass)]">
                    Unlocked {formatDate(ach.unlockedAtMs)}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
