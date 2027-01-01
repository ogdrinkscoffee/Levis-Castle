import { CountUpNumber, ParlorSkeleton, SpotlightCard } from '../components/ParlorMotion';
import { effectiveStreak, localEpochDay } from '../core/reviewAndTraining';
import type { PersistedWorkspace } from '../core/storage';

export function StatsScreen({
  workspace,
  loading,
}: {
  workspace: PersistedWorkspace;
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4" aria-busy="true">
        {Array.from({ length: 8 }).map((_, i) => (
          <ParlorSkeleton key={i} className="h-[92px] rounded-xl" />
        ))}
      </div>
    );
  }

  const games = workspace.completedGames;
  const whiteWins = games.filter((g) => g.resultToken === '1-0').length;
  const blackWins = games.filter((g) => g.resultToken === '0-1').length;
  const draws = games.filter((g) => g.resultToken === '1/2-1/2').length;
  const totalDecisive = whiteWins + blackWins + draws;

  const reviewed = games.filter((g) => Boolean(g.review));
  const avgPlayerAcc =
    reviewed.length > 0
      ? (
          reviewed.reduce((sum, g) => {
            if (!g.review) return sum;
            const acc =
              g.playerColor === 'w' ? g.review.whiteAccuracy : g.review.blackAccuracy;
            return sum + acc;
          }, 0) / reviewed.length
        ).toFixed(1)
      : null;

  const today = localEpochDay();
  const currentStreak = effectiveStreak(workspace.puzzles.streak, today);
  const dueOpenings = Object.values(workspace.openings.cards).filter(
    (c) => c.dueEpochDay <= today
  ).length;

  const cards = [
    { label: 'Completed / archived games', value: games.length, isNum: true },
    { label: 'Reviewed games count', value: reviewed.length, isNum: true },
    { label: 'Average reviewed accuracy', text: avgPlayerAcc ? `${avgPlayerAcc}%` : 'No reviews yet' },
    { label: 'Puzzle rating', value: Math.round(workspace.puzzles.rating.rating), isNum: true },
    { label: 'Rating certainty', text: `±${Math.round(workspace.puzzles.rating.rd)}` },
    { label: 'Current streak', value: currentStreak, suffix: currentStreak === 1 ? ' day' : ' days', isNum: true },
    { label: 'Longest streak', value: workspace.puzzles.streak.longest, suffix: workspace.puzzles.streak.longest === 1 ? ' day' : ' days', isNum: true },
    { label: 'Openings due today', text: `${dueOpenings} of ${workspace.openings.lines.length}` },
  ];

  return (
    <div className="flex flex-col gap-5" data-testid="stats-screen">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
          Statistics
        </h1>
        <p className="text-sm text-[var(--color-ivory-muted)]">
          Based on your saved games, reviews, puzzles, and opening practice.
        </p>
      </div>

      {/* Outcome Distribution Bar */}
      {totalDecisive > 0 && (
        <div className="lr-bevel-card flex flex-col gap-2 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--color-ivory)]">Match outcomes</span>
            <span className="font-mono-tabular text-[var(--color-ivory-subtle)]">
              {whiteWins} White · {draws} Draw · {blackWins} Black
            </span>
          </div>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--color-parlor-bg)]">
            <div
              style={{ width: `${(whiteWins / totalDecisive) * 100}%` }}
              className="bg-[var(--color-ivory)] transition-all"
              title={`White wins: ${whiteWins}`}
            />
            <div
              style={{ width: `${(draws / totalDecisive) * 100}%` }}
              className="bg-[var(--color-brass)] transition-all"
              title={`Draws: ${draws}`}
            />
            <div
              style={{ width: `${(blackWins / totalDecisive) * 100}%` }}
              className="bg-[var(--color-parlor-elevated)] ring-1 ring-inset ring-[var(--color-parlor-border-strong)] transition-all"
              title={`Black wins: ${blackWins}`}
            />
          </div>
        </div>
      )}

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <SpotlightCard key={c.label} className="rounded-xl p-4">
            <p className="text-xs text-[var(--color-ivory-subtle)]">{c.label}</p>
            <p className="font-mono-tabular mt-1.5 text-2xl font-bold text-[var(--color-ivory)]">
              {c.isNum ? (
                <CountUpNumber value={c.value as number} suffix={c.suffix} />
              ) : (
                c.text
              )}
            </p>
          </SpotlightCard>
        ))}
      </div>
    </div>
  );
}
