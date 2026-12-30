import type {PlayerColor} from '../../contracts/src/index.ts';
import {BUILT_IN_OPENINGS} from './openings.ts';

export interface OpeningTrainerLine {
  readonly id: string;
  readonly eco: string;
  readonly name: string;
  readonly sans: readonly string[];
}

export interface OpeningMasteryEntry {
  readonly attempts: number;
  readonly cleanRuns: number;
  readonly bestStreak: number;
  readonly currentStreak: number;
}

export type OpeningMasteryMap = Readonly<Record<string, OpeningMasteryEntry>>;

export const OPENING_TRAINER_LINES: readonly OpeningTrainerLine[] = BUILT_IN_OPENINGS.map(
  (entry, idx) => ({
    id: `op-${String(idx + 1).padStart(2, '0')}-${entry.eco.toLowerCase()}`,
    eco: entry.eco,
    name: entry.name,
    sans: entry.sans,
  }),
);

export type EndgameGoal = 'checkmate' | 'win_or_draw';

export interface EndgameDrill {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly fen: string;
  readonly playerColor: PlayerColor;
  readonly goal: EndgameGoal;
  readonly targetMoves: number;
  readonly difficultyLabel: 'Beginner' | 'Club' | 'Advanced';
}

/**
 * 8 classic verified endgame drills playable against the off-thread engine.
 * Every starting FEN is validated in `packages/core/src/training.test.ts`.
 */
export const ENDGAME_DRILLS: readonly EndgameDrill[] = [
  {
    id: 'eg-kq-vs-k',
    title: 'Queen & King vs King',
    description: 'Box the lone king toward the edge without allowing stalemate.',
    fen: '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1',
    playerColor: 'white',
    goal: 'checkmate',
    targetMoves: 12,
    difficultyLabel: 'Beginner',
  },
  {
    id: 'eg-kr-vs-k',
    title: 'Rook & King vs King',
    description: 'Use the rook to slice off ranks while marching your king into opposition.',
    fen: '4k3/8/8/8/8/8/R7/4K3 w - - 0 1',
    playerColor: 'white',
    goal: 'checkmate',
    targetMoves: 20,
    difficultyLabel: 'Beginner',
  },
  {
    id: 'eg-ladder-mate',
    title: 'Two-Rook Ladder Mate',
    description: 'Alternate rook checks up the board to drive the enemy king off the edge.',
    fen: '4k3/8/8/8/8/8/R7/1R4K1 w - - 0 1',
    playerColor: 'white',
    goal: 'checkmate',
    targetMoves: 8,
    difficultyLabel: 'Beginner',
  },
  {
    id: 'eg-opposition',
    title: 'King & Pawn Opposition',
    description: 'Escort your passed pawn safely to the promotion square.',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    playerColor: 'white',
    goal: 'checkmate',
    targetMoves: 18,
    difficultyLabel: 'Club',
  },
  {
    id: 'eg-promotion-race',
    title: 'Pawn Promotion Race',
    description: 'White moves first — push your a-pawn and convert the resulting queen endgame.',
    fen: '8/p7/1k6/8/8/P7/1K6/8 w - - 0 1',
    playerColor: 'white',
    goal: 'win_or_draw',
    targetMoves: 20,
    difficultyLabel: 'Club',
  },
  {
    id: 'eg-rook-stop',
    title: 'Rook vs Passed Pawn',
    description: 'Catch the advancing pawn with your rook and convert the win.',
    fen: '8/8/8/8/3k4/3p4/8/R3K3 w - - 0 1',
    playerColor: 'white',
    goal: 'win_or_draw',
    targetMoves: 18,
    difficultyLabel: 'Club',
  },
  {
    id: 'eg-philidor-basic',
    title: 'Philidor Defense Basics',
    description: 'Hold the draw by keeping your rook active on the 6th rank against pawn + king.',
    fen: '4k3/8/3r4/4PK2/8/8/8/4R3 b - - 0 1',
    playerColor: 'black',
    goal: 'win_or_draw',
    targetMoves: 16,
    difficultyLabel: 'Advanced',
  },
  {
    id: 'eg-lucena-setup',
    title: 'Lucena Bridge Concept',
    description: 'Advance your pawn and coordinate rook shelter to convert a winning rook endgame.',
    fen: '3K4/3P1k2/8/8/8/8/4r3/3R4 w - - 0 1',
    playerColor: 'white',
    goal: 'win_or_draw',
    targetMoves: 22,
    difficultyLabel: 'Advanced',
  },
];

export function updateOpeningMastery(
  current: OpeningMasteryMap,
  lineId: string,
  cleanRun: boolean,
): OpeningMasteryMap {
  const existing = current[lineId] ?? {
    attempts: 0,
    cleanRuns: 0,
    bestStreak: 0,
    currentStreak: 0,
  };
  const nextStreak = cleanRun ? existing.currentStreak + 1 : 0;
  return {
    ...current,
    [lineId]: {
      attempts: existing.attempts + 1,
      cleanRuns: existing.cleanRuns + (cleanRun ? 1 : 0),
      currentStreak: nextStreak,
      bestStreak: Math.max(existing.bestStreak, nextStreak),
    },
  };
}
