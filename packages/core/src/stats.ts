import type {BotDifficulty, EngineKind, PuzzleAttempt, SavedGame} from '../../contracts/src/index.ts';
import {BOT_PROFILES} from './bot.ts';
import {
  EXTENDED_BOT_PROFILES,
  LEGACY_BOT_DEFAULT_ID,
  type BotPlaystyle,
  type BuiltInBotId,
} from './botProfiles.ts';
import {identifyOpeningFromPgn} from './openings.ts';
import {STARTER_PUZZLES} from './puzzles.ts';
import type {OpeningMasteryMap} from './training.ts';

export interface RecordBreakdown {
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
  readonly total: number;
  readonly winRatePct: number;
}

export interface BotStatsRow extends RecordBreakdown {
  readonly difficulty: BotDifficulty;
  readonly name: string;
  readonly tierLabel: string;
}

export interface ExtendedBotStatsRow extends RecordBreakdown {
  readonly botId: BuiltInBotId | 'custom';
  readonly name: string;
  readonly estimatedElo: number | null;
  readonly tierLabel: string;
  readonly playstyleLabel: string;
}

export interface GameBotMeta {
  readonly botProfileId: BuiltInBotId | 'custom';
  readonly botName: string;
  readonly targetElo: number;
  readonly playstyle: BotPlaystyle;
  readonly engineKind?: EngineKind;
  readonly uncapped?: boolean;
}

export interface OpeningStatRow {
  readonly eco: string;
  readonly name: string;
  readonly games: number;
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
}

export interface MotifAccuracyRow {
  readonly motif: string;
  readonly solved: number;
  readonly total: number;
  readonly accuracyPct: number;
}

export interface RatingCurvePoint {
  readonly index: number;
  readonly rating: number;
  readonly attemptedAtMs: number;
}

export interface AchievementItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly unlocked: boolean;
  readonly unlockedAtMs: number | null;
}

export interface WorkspaceStats {
  readonly totalCompletedGames: number;
  readonly overallVsBot: RecordBreakdown;
  readonly byColor: {
    readonly white: RecordBreakdown;
    readonly black: RecordBreakdown;
  };
  readonly byBot: readonly BotStatsRow[];
  readonly byExtendedBot: readonly ExtendedBotStatsRow[];
  readonly topOpenings: readonly OpeningStatRow[];
  readonly puzzleSummary: {
    readonly totalAttempts: number;
    readonly solvedCount: number;
    readonly accuracyPct: number;
  };
  readonly motifAccuracy: readonly MotifAccuracyRow[];
  readonly ratingCurve: readonly RatingCurvePoint[];
  readonly achievements: readonly AchievementItem[];
}

export interface StatsExtraSignals {
  readonly hintsByGame: Readonly<Record<string, number>>;
  readonly openingMastery: OpeningMasteryMap;
  readonly endgameCompletions: Readonly<Record<string, number>>;
  readonly bestPuzzleStreak: number;
  readonly hasExportedPgn: boolean;
  readonly gameMetaById?: Readonly<Record<string, GameBotMeta>>;
}

function makeBreakdown(wins: number, draws: number, losses: number): RecordBreakdown {
  const total = wins + draws + losses;
  return {
    wins,
    draws,
    losses,
    total,
    winRatePct: total === 0 ? 0 : Math.round((wins / total) * 1000) / 10,
  };
}

function playerOutcome(game: SavedGame): 'win' | 'draw' | 'loss' | null {
  if (game.status === 'in_progress' || game.result === 'none') {
    return null;
  }
  if (game.result === 'draw') {
    return 'draw';
  }
  return game.result === game.playerColor ? 'win' : 'loss';
}

/**
 * Computes 100% deterministic statistics strictly from real saved records.
 * Zero mock, dummy, or placeholder stats (RULE-03).
 */
export function computeWorkspaceStats(
  games: readonly SavedGame[],
  puzzleAttempts: readonly PuzzleAttempt[],
  extras: StatsExtraSignals,
): WorkspaceStats {
  const completedBotGames = games.filter(
    (g) => g.mode === 'vs_bot' && g.status !== 'in_progress' && g.result !== 'none',
  );
  const completedAll = games.filter((g) => g.status !== 'in_progress' && g.result !== 'none');

  let botWins = 0;
  let botDraws = 0;
  let botLosses = 0;
  let whiteW = 0;
  let whiteD = 0;
  let whiteL = 0;
  let blackW = 0;
  let blackD = 0;
  let blackL = 0;

  const botBuckets: Record<BotDifficulty, {w: number; d: number; l: number}> = {
    beginner: {w: 0, d: 0, l: 0},
    casual: {w: 0, d: 0, l: 0},
    club: {w: 0, d: 0, l: 0},
    master: {w: 0, d: 0, l: 0},
  };

  const extendedBuckets = new Map<BuiltInBotId | 'custom', {w: number; d: number; l: number}>();
  for (const prof of EXTENDED_BOT_PROFILES) {
    extendedBuckets.set(prof.id, {w: 0, d: 0, l: 0});
  }
  extendedBuckets.set('custom', {w: 0, d: 0, l: 0});

  for (const g of completedBotGames) {
    const out = playerOutcome(g);
    if (!out) continue;
    if (out === 'win') botWins += 1;
    else if (out === 'draw') botDraws += 1;
    else botLosses += 1;

    if (g.playerColor === 'white') {
      if (out === 'win') whiteW += 1;
      else if (out === 'draw') whiteD += 1;
      else whiteL += 1;
    } else {
      if (out === 'win') blackW += 1;
      else if (out === 'draw') blackD += 1;
      else blackL += 1;
    }

    const diff = g.botDifficulty ?? 'casual';
    if (out === 'win') botBuckets[diff].w += 1;
    else if (out === 'draw') botBuckets[diff].d += 1;
    else botBuckets[diff].l += 1;

    const extId: BuiltInBotId | 'custom' =
      extras.gameMetaById?.[g.id]?.botProfileId ?? LEGACY_BOT_DEFAULT_ID[diff];
    const extBucket = extendedBuckets.get(extId) ?? extendedBuckets.get(LEGACY_BOT_DEFAULT_ID[diff]);
    if (extBucket) {
      if (out === 'win') extBucket.w += 1;
      else if (out === 'draw') extBucket.d += 1;
      else extBucket.l += 1;
    }
  }

  const byBot: BotStatsRow[] = BOT_PROFILES.map((profile) => ({
    difficulty: profile.id,
    name: profile.name,
    tierLabel: profile.tierLabel,
    ...makeBreakdown(
      botBuckets[profile.id].w,
      botBuckets[profile.id].d,
      botBuckets[profile.id].l,
    ),
  }));

  const byExtendedBot: ExtendedBotStatsRow[] = EXTENDED_BOT_PROFILES.map((profile) => {
    const b = extendedBuckets.get(profile.id) ?? {w: 0, d: 0, l: 0};
    return {
      botId: profile.id as BuiltInBotId,
      name: profile.name,
      estimatedElo: profile.estimatedElo,
      tierLabel: profile.tierLabel,
      playstyleLabel: profile.playstyleLabel,
      ...makeBreakdown(b.w, b.d, b.l),
    };
  });
  const customBucket = extendedBuckets.get('custom');
  if (customBucket && customBucket.w + customBucket.d + customBucket.l > 0) {
    byExtendedBot.push({
      botId: 'custom',
      name: 'Custom Elo',
      estimatedElo: null,
      tierLabel: 'Slider',
      playstyleLabel: 'Mixed',
      ...makeBreakdown(customBucket.w, customBucket.d, customBucket.l),
    });
  }

  // Most-played openings from real PGNs
  const openingMap = new Map<string, {eco: string; name: string; games: number; wins: number; draws: number; losses: number}>();
  for (const g of games) {
    if (!g.pgn.trim()) continue;
    const match = identifyOpeningFromPgn(g.pgn);
    if (!match) continue;
    const key = `${match.eco}:${match.name}`;
    const existing = openingMap.get(key) ?? {
      eco: match.eco,
      name: match.name,
      games: 0,
      wins: 0,
      draws: 0,
      losses: 0,
    };
    existing.games += 1;
    if (g.mode === 'vs_bot') {
      const out = playerOutcome(g);
      if (out === 'win') existing.wins += 1;
      else if (out === 'draw') existing.draws += 1;
      else if (out === 'loss') existing.losses += 1;
    }
    openingMap.set(key, existing);
  }
  const topOpenings = [...openingMap.values()]
    .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name))
    .slice(0, 6);

  // Puzzle accuracy by motif & rating curve
  const puzzleById = new Map(STARTER_PUZZLES.map((p) => [p.id, p]));
  const motifBuckets = new Map<string, {solved: number; total: number}>();
  let solvedTotal = 0;

  const sortedChronological = [...puzzleAttempts].sort((a, b) => a.attemptedAtMs - b.attemptedAtMs);
  const ratingCurve: RatingCurvePoint[] = sortedChronological.map((att, idx) => ({
    index: idx + 1,
    rating: att.ratingAfter,
    attemptedAtMs: att.attemptedAtMs,
  }));

  for (const att of puzzleAttempts) {
    if (att.solved) solvedTotal += 1;
    const pz = puzzleById.get(att.puzzleId);
    if (!pz) continue;
    for (const motif of pz.themes) {
      const bucket = motifBuckets.get(motif) ?? {solved: 0, total: 0};
      bucket.total += 1;
      if (att.solved) bucket.solved += 1;
      motifBuckets.set(motif, bucket);
    }
  }

  const motifAccuracy: MotifAccuracyRow[] = [...motifBuckets.entries()]
    .map(([motif, b]) => ({
      motif,
      solved: b.solved,
      total: b.total,
      accuracyPct: b.total === 0 ? 0 : Math.round((b.solved / b.total) * 100),
    }))
    .sort((a, b) => b.total - a.total || b.accuracyPct - a.accuracyPct);

  // Achievements derived strictly from actual records
  const firstCheckmateWin = completedBotGames
    .filter((g) => g.status === 'completed' && playerOutcome(g) === 'win')
    .sort((a, b) => a.updatedAtMs - b.updatedAtMs)[0];

  const zeroHintWin = completedBotGames
    .filter(
      (g) =>
        playerOutcome(g) === 'win' && (extras.hintsByGame[g.id] ?? 0) === 0,
    )
    .sort((a, b) => a.updatedAtMs - b.updatedAtMs)[0];

  const giantSlayerWin = completedBotGames
    .filter((g) => g.botDifficulty === 'master' && playerOutcome(g) === 'win')
    .sort((a, b) => a.updatedAtMs - b.updatedAtMs)[0];

  const cleanOpeningLines = Object.values(extras.openingMastery).filter(
    (entry) => entry.cleanRuns > 0,
  ).length;
  const endgameCount = Object.values(extras.endgameCompletions).filter((ts) => ts > 0).length;
  const firstEndgameTs = Object.values(extras.endgameCompletions)
    .filter((ts) => ts > 0)
    .sort((a, b) => a - b)[0];

  const achievements: AchievementItem[] = [
    {
      id: 'first_mate',
      title: 'First Victory',
      description: 'Win your first completed game against any bot.',
      unlocked: Boolean(firstCheckmateWin),
      unlockedAtMs: firstCheckmateWin?.updatedAtMs ?? null,
    },
    {
      id: 'zero_hint',
      title: 'Zero-Hint Victory',
      description: 'Defeat a bot without requesting an engine hint.',
      unlocked: Boolean(zeroHintWin),
      unlockedAtMs: zeroHintWin?.updatedAtMs ?? null,
    },
    {
      id: 'giant_slayer',
      title: 'Giant Slayer',
      description: 'Defeat Vesper or Aegis (Expert / Apex tier).',
      unlocked: Boolean(giantSlayerWin),
      unlockedAtMs: giantSlayerWin?.updatedAtMs ?? null,
    },
    {
      id: 'opening_scholar',
      title: 'Opening Scholar',
      description: 'Complete 5 clean runs in the Opening Trainer.',
      unlocked: cleanOpeningLines >= 5,
      unlockedAtMs: null,
    },
    {
      id: 'puzzle_streak_10',
      title: 'Puzzle Streak 10',
      description: 'Reach a clean puzzle streak of 10 or more.',
      unlocked: extras.bestPuzzleStreak >= 10,
      unlockedAtMs: null,
    },
    {
      id: 'endgame_finisher',
      title: 'Endgame Finisher',
      description: 'Complete your first classic endgame drill.',
      unlocked: endgameCount >= 1,
      unlockedAtMs: firstEndgameTs ?? null,
    },
    {
      id: 'pgn_archivist',
      title: 'PGN Archivist',
      description: 'Export or download a PGN game or workspace backup.',
      unlocked: extras.hasExportedPgn,
      unlockedAtMs: null,
    },
  ];

  return {
    totalCompletedGames: completedAll.length,
    overallVsBot: makeBreakdown(botWins, botDraws, botLosses),
    byColor: {
      white: makeBreakdown(whiteW, whiteD, whiteL),
      black: makeBreakdown(blackW, blackD, blackL),
    },
    byBot,
    byExtendedBot,
    topOpenings,
    puzzleSummary: {
      totalAttempts: puzzleAttempts.length,
      solvedCount: solvedTotal,
      accuracyPct:
        puzzleAttempts.length === 0
          ? 0
          : Math.round((solvedTotal / puzzleAttempts.length) * 1000) / 10,
    },
    motifAccuracy,
    ratingCurve,
    achievements,
  };
}
