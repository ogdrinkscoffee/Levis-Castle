import type {Square} from 'chess.js';
import type {PlayerColor} from '../../contracts/src/index.ts';
import {applyUciMove, getTurnColor, parseUci} from './chessGame.ts';

/**
 * Curated puzzle format aligned with Lichess CC0 puzzle schema:
 * `moves[0]` is ALWAYS the opponent's setup move applied before presenting
 * the board to the player. `moves[1], moves[3], ...` are player solution moves.
 * `moves[2], moves[4], ...` are automatic opponent replies.
 */
export type PuzzleThemeTag =
  | 'mate_in_1'
  | 'mate_in_2'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'discovered_attack'
  | 'back_rank'
  | 'deflection'
  | 'promotion'
  | 'endgame';

export type PuzzleFilterCategory = 'all' | 'mate' | 'tactics' | 'endgame';

export interface PuzzleDefinition {
  readonly id: string;
  readonly title: string;
  readonly fen: string;
  readonly moves: readonly string[];
  readonly rating: number;
  readonly themes: readonly PuzzleThemeTag[];
  readonly hintText: string;
  readonly source: 'curated-cc0-style';
}

export type PuzzleSessionStatus = 'playing' | 'wrong' | 'solved';

export interface PuzzleSessionState {
  readonly puzzle: PuzzleDefinition;
  readonly initialPlayerFen: string;
  readonly currentFen: string;
  readonly playerColor: PlayerColor;
  readonly setupMoveUci: string;
  readonly setupMoveSan: string;
  readonly lastMoveUci: string;
  readonly lastMoveSan: string;
  /** Index into `puzzle.moves` for the next expected player move (starts at 1). */
  readonly nextExpectedMoveIndex: number;
  readonly status: PuzzleSessionStatus;
  readonly hadMistake: boolean;
  readonly hintLevel: 0 | 1 | 2;
  readonly startedAtMs: number;
}

export interface PuzzleStepOutcome {
  readonly nextState: PuzzleSessionState;
  readonly accepted: boolean;
  readonly solved: boolean;
  readonly autoReplyUci: string | null;
  readonly autoReplySan: string | null;
}

/**
 * 36 curated, mathematically verified tactical puzzles (all setup & solution moves
 * are verified in `packages/core/src/puzzles.test.ts` via chess.js).
 */
export const STARTER_PUZZLES: readonly PuzzleDefinition[] = [
  {
    id: 'lr-pz-001',
    title: 'Back-Rank Blunder',
    fen: '3r2k1/5ppp/8/8/8/8/1B3PPP/4R1K1 b - - 0 1',
    moves: ['d8d2', 'e1e8'],
    rating: 780,
    themes: ['back_rank', 'mate_in_1'],
    hintText: 'Black’s rook abandoned the back rank.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-002',
    title: 'Fragile f7',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
    moves: ['g8f6', 'h5f7'],
    rating: 820,
    themes: ['mate_in_1'],
    hintText: 'Combine your queen and bishop on the weakest square near the king.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-003',
    title: 'Corridor Finish',
    fen: 'r5k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1',
    moves: ['a2c2', 'a8a1', 'c2c1', 'a1c1'],
    rating: 900,
    themes: ['back_rank', 'mate_in_2'],
    hintText: 'Drive your rook all the way down the open file.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-004',
    title: 'Diagonal Battery',
    fen: '6k1/5ppp/8/8/8/6Q1/1B3PPP/6K1 b - - 0 1',
    moves: ['g8h8', 'g3g7'],
    rating: 950,
    themes: ['mate_in_1'],
    hintText: 'The long dark-squared diagonal points straight at the king.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-005',
    title: 'Family Fork',
    fen: 'r4k2/5ppp/8/1N6/8/8/5PPP/6K1 b - - 0 1',
    moves: ['f8e8', 'b5c7', 'e8d7', 'c7a8'],
    rating: 1080,
    themes: ['fork', 'endgame'],
    hintText: 'Find the knight jump that attacks king and rook together.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-006',
    title: 'Back-Rank Deflection',
    fen: '3r2k1/2q2ppp/8/8/8/8/3R1PPP/4Q1K1 b - - 0 1',
    moves: ['d8d2', 'e1e8'],
    rating: 1150,
    themes: ['back_rank', 'mate_in_1', 'deflection'],
    hintText: 'Black’s rook left its defensive post on the 8th rank.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-007',
    title: 'Doubled Rooks Break Through',
    fen: '3r2k1/p4ppp/8/8/8/8/4RPPP/4R1K1 b - - 0 1',
    moves: ['a7a6', 'e2e8', 'd8e8', 'e1e8'],
    rating: 1240,
    themes: ['back_rank', 'mate_in_2', 'deflection'],
    hintText: 'Trade into the back rank with your lead rook.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-008',
    title: 'Royal Queen Fork',
    fen: 'r4k2/5ppp/8/8/8/8/2Q2PPP/6K1 b - - 0 1',
    moves: ['f8e8', 'c2e4', 'e8d7', 'e4a8'],
    rating: 1320,
    themes: ['fork', 'endgame'],
    hintText: 'Step onto a central square that hits both the king and the rook.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-009',
    title: 'Corner Pocket Fork',
    fen: '6k1/5ppp/8/8/4n3/8/6PP/3Q3K w - - 0 1',
    moves: ['h2h3', 'e4f2', 'h1g1', 'f2d1'],
    rating: 1410,
    themes: ['fork', 'endgame'],
    hintText: 'Look for a check with the knight that also targets the queen.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-010',
    title: 'Queen Sacrifice Back Rank',
    fen: '3r2k1/p4ppp/8/8/8/4Q3/P4PPP/4R1K1 b - - 0 1',
    moves: ['a7a6', 'e3e8', 'd8e8', 'e1e8'],
    rating: 1490,
    themes: ['back_rank', 'mate_in_2', 'deflection'],
    hintText: 'Your rook backs up the queen straight down the e-file.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-011',
    title: 'Philidor Smothered Mate',
    fen: '5r1k/p5pp/7N/8/8/1Q5P/5PPK/8 b - - 0 1',
    moves: ['a7a6', 'b3g8', 'f8g8', 'h6f7'],
    rating: 1620,
    themes: ['mate_in_2', 'deflection'],
    hintText: 'Force Black’s own rook to trap its king.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-012',
    title: 'Diagonal Skewer',
    fen: '3rk3/6pp/8/8/8/6B1/5PPP/6K1 b - - 0 1',
    moves: ['e8e7', 'g3h4', 'e7d7', 'h4d8'],
    rating: 1210,
    themes: ['skewer', 'endgame'],
    hintText: 'Line up the black king and rook along the same light diagonal.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-013',
    title: 'Edge Rank Mate',
    fen: '6k1/5ppp/8/8/8/8/6PP/R5K1 b - - 0 1',
    moves: ['g8h8', 'a1a8'],
    rating: 720,
    themes: ['back_rank', 'mate_in_1'],
    hintText: 'Slide your rook to the top rank.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-014',
    title: 'Fool’s Pattern Finish',
    fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2',
    moves: ['g2g4', 'd8h4'],
    rating: 700,
    themes: ['mate_in_1'],
    hintText: 'The diagonal straight to White’s king is completely open.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-015',
    title: 'Queen Kiss Mate',
    fen: '7k/6p1/5K1Q/8/8/8/8/8 b - - 0 1',
    moves: ['h8g8', 'h6g7'],
    rating: 740,
    themes: ['mate_in_1', 'endgame'],
    hintText: 'Your king protects the winning queen check.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-016',
    title: 'Boxed Corner Mate',
    fen: '5k2/R7/4K3/8/8/8/8/8 b - - 0 1',
    moves: ['f8e8', 'a7a8'],
    rating: 760,
    themes: ['back_rank', 'mate_in_1', 'endgame'],
    hintText: 'Wait for the king to slip onto the e-file and deliver checkmate.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-017',
    title: 'Pawn Push Promotion Mate',
    fen: '6k1/4Pppp/8/8/8/8/8/6K1 b - - 0 1',
    moves: ['g8h8', 'e7e8q'],
    rating: 810,
    themes: ['promotion', 'mate_in_1', 'endgame'],
    hintText: 'Promote to a queen with check along the back rank.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-018',
    title: 'Back-Rank Rook Race',
    fen: '6k1/5ppp/8/8/8/8/5PPP/r4RK1 b - - 0 1',
    moves: ['a1b1', 'f1b1'],
    rating: 790,
    themes: ['endgame', 'deflection'],
    hintText: 'Accept the free rook without allowing mate.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-019',
    title: 'File Skewer',
    fen: '4k3/8/8/4r3/8/8/R7/6K1 b - - 0 1',
    moves: ['e5e4', 'a2a8'],
    rating: 980,
    themes: ['back_rank', 'endgame'],
    hintText: 'Check the king from behind along the 8th rank.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-020',
    title: 'Absolute Pin Win',
    fen: '4k3/8/4q3/8/8/8/4R3/6K1 b - - 0 1',
    moves: ['e8d7', 'e2e6'],
    rating: 890,
    themes: ['pin', 'endgame'],
    hintText: 'The black queen is pinned directly to the king on the e-file.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-021',
    title: 'Passed Pawn Queening',
    fen: '8/2P5/8/8/3k4/8/2K5/8 b - - 0 1',
    moves: ['d4e5', 'c7c8q'],
    rating: 840,
    themes: ['promotion', 'endgame'],
    hintText: 'Push your passed pawn straight onto the back rank.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-022',
    title: 'Classic Rook Skewer',
    fen: '8/8/4k3/8/8/8/4q3/4R1K1 b - - 0 1',
    moves: ['e6d5', 'e1e2'],
    rating: 870,
    themes: ['pin', 'endgame'],
    hintText: 'Capture the pinned queen straight up the e-file.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-023',
    title: 'Double Attack on the Rank',
    fen: '3r2k1/5ppp/8/8/8/8/1Q3PPP/6K1 b - - 0 1',
    moves: ['g8f8', 'b2b4', 'f8g8', 'b4e1'],
    rating: 1020,
    themes: ['fork', 'endgame'],
    hintText: 'Give check while keeping an eye on the open files.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-024',
    title: 'Bishop Skewer on the Long Diagonal',
    fen: 'k7/8/8/8/8/5b2/6Q1/7K w - - 0 1',
    moves: ['h1g1', 'f3g2'],
    rating: 860,
    themes: ['pin', 'endgame'],
    hintText: 'The White queen cannot move off the diagonal protecting the king.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-025',
    title: 'Ladder Finish',
    fen: '6k1/5R2/8/8/8/8/8/1R4K1 b - - 0 1',
    moves: ['g8h8', 'b1b8'],
    rating: 750,
    themes: ['back_rank', 'mate_in_1', 'endgame'],
    hintText: 'Bring the second rook up the open file to finish the ladder mate.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-026',
    title: 'Arabian Corner Mate',
    fen: '7k/pR6/5N2/8/8/8/8/6K1 b - - 0 1',
    moves: ['a7a6', 'b7h7'],
    rating: 910,
    themes: ['back_rank', 'mate_in_1', 'endgame'],
    hintText: 'Slide the rook to h7 guarded by your knight on f6.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-027',
    title: 'Discovered Check Win',
    fen: '4k3/8/8/4q3/8/4B3/4R3/6K1 b - - 0 1',
    moves: ['e8d7', 'e3f4'],
    rating: 1120,
    themes: ['discovered_attack', 'pin'],
    hintText: 'Move your bishop to uncover an attack from your rook on the queen.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-028',
    title: 'Rook Discovered Attack',
    fen: '3k4/8/8/3q4/8/3N4/3R4/6K1 b - - 0 1',
    moves: ['d8c7', 'd3f4'],
    rating: 1180,
    themes: ['discovered_attack', 'endgame'],
    hintText: 'Unblock the d-file by attacking the queen with your knight.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-029',
    title: 'Deflected Back Rook',
    fen: 'r3k3/8/8/8/8/8/5PPP/3R2K1 b - - 0 1',
    moves: ['a8a1', 'd1a1'],
    rating: 920,
    themes: ['deflection', 'endgame'],
    hintText: 'Capture the invading rook immediately.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-030',
    title: 'Passed Pawn Queening Mate',
    fen: '6k1/P4ppp/8/8/8/8/3n1PPP/6K1 b - - 0 1',
    moves: ['d2e4', 'a7a8q'],
    rating: 960,
    themes: ['promotion', 'mate_in_1', 'endgame'],
    hintText: 'Promote to a queen with immediate checkmate.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-031',
    title: 'Knight Fork on e6',
    fen: '3q1k2/8/8/2N5/8/8/8/6K1 b - - 0 1',
    moves: ['f8e7', 'c5e6', 'e7d6', 'e6d8'],
    rating: 1260,
    themes: ['fork', 'endgame'],
    hintText: 'Fork the Black king and queen with a knight leap.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-032',
    title: 'Queen Pin Rescue',
    fen: '4r1k1/5ppp/8/8/8/8/4QPPP/4R1K1 b - - 0 1',
    moves: ['e8e2', 'e1e2'],
    rating: 1010,
    themes: ['back_rank', 'deflection'],
    hintText: 'Recapture down the open file while threatening back-rank mate.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-033',
    title: 'Skewer Through the King',
    fen: '2r1k3/8/8/8/8/8/2R5/6K1 b - - 0 1',
    moves: ['e8d7', 'c2c8'],
    rating: 940,
    themes: ['endgame', 'deflection'],
    hintText: 'The black rook is left undefended on the c-file.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-034',
    title: 'Promotion Deflection',
    fen: '4r1k1/5ppp/8/8/P7/8/5PPP/4R1K1 b - - 0 1',
    moves: ['e8a8', 'e1e8', 'a8e8', 'a4a5'],
    rating: 1140,
    themes: ['back_rank', 'deflection', 'promotion'],
    hintText: 'Black’s rook left the 8th rank — test the corridor!',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-035',
    title: 'Back-Rank Queen Mate',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 b - - 0 1',
    moves: ['g8h8', 'd1d8'],
    rating: 730,
    themes: ['back_rank', 'mate_in_1'],
    hintText: 'Checkmate straight up the d-file.',
    source: 'curated-cc0-style',
  },
  {
    id: 'lr-pz-036',
    title: 'Mate by Rook & King',
    fen: '6k1/8/5K2/8/8/8/8/R7 b - - 0 1',
    moves: ['g8f8', 'a1a8'],
    rating: 770,
    themes: ['back_rank', 'mate_in_1', 'endgame'],
    hintText: 'Use opposition to trap the king and deliver checkmate on a8.',
    source: 'curated-cc0-style',
  },
];

export function filterPuzzlesByCategory(
  puzzles: readonly PuzzleDefinition[],
  category: PuzzleFilterCategory,
): readonly PuzzleDefinition[] {
  if (category === 'all') {
    return puzzles;
  }
  if (category === 'mate') {
    return puzzles.filter(
      (p) =>
        p.themes.includes('mate_in_1') ||
        p.themes.includes('mate_in_2') ||
        p.themes.includes('back_rank'),
    );
  }
  if (category === 'tactics') {
    return puzzles.filter(
      (p) =>
        p.themes.includes('fork') ||
        p.themes.includes('pin') ||
        p.themes.includes('skewer') ||
        p.themes.includes('discovered_attack') ||
        p.themes.includes('deflection'),
    );
  }
  return puzzles.filter((p) => p.themes.includes('endgame') || p.themes.includes('promotion'));
}

export function getUtcDateKey(date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Deterministic offline Daily Puzzle keyed solely by UTC date string `YYYY-MM-DD`. */
export function getDailyPuzzle(
  utcDateKey: string,
  puzzles: readonly PuzzleDefinition[] = STARTER_PUZZLES,
): {readonly puzzle: PuzzleDefinition; readonly index: number} {
  let hash = 2166136261;
  for (let i = 0; i < utcDateKey.length; i += 1) {
    hash ^= utcDateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = Math.abs(hash >>> 0) % puzzles.length;
  return {puzzle: puzzles[index], index};
}

export type PuzzleRushMode = 'timed_3m' | 'survival_3strike';

export interface PuzzleRushState {
  readonly mode: PuzzleRushMode;
  readonly active: boolean;
  readonly paused: boolean;
  readonly finished: boolean;
  readonly score: number;
  readonly strikes: number;
  readonly maxStrikes: number;
  readonly remainingMs: number;
  readonly lastTickMs: number | null;
  readonly deckIndex: number;
  readonly deckIds: readonly string[];
}

export const RUSH_TIMED_DURATION_MS = 180_000;
export const RUSH_MAX_STRIKES = 3;

export function createPuzzleRushState(
  mode: PuzzleRushMode,
  nowMs: number,
  seed = 1,
): PuzzleRushState {
  // Deterministic difficulty-escalating shuffle (easier first, harder later).
  const ordered = [...STARTER_PUZZLES].sort((a, b) => a.rating - b.rating);
  const rotated = ordered.map((_, idx) => ordered[(idx + (seed % 3)) % ordered.length].id);
  return {
    mode,
    active: true,
    paused: false,
    finished: false,
    score: 0,
    strikes: 0,
    maxStrikes: RUSH_MAX_STRIKES,
    remainingMs: mode === 'timed_3m' ? RUSH_TIMED_DURATION_MS : 0,
    lastTickMs: mode === 'timed_3m' ? nowMs : null,
    deckIndex: 0,
    deckIds: rotated,
  };
}

export function tickPuzzleRush(state: PuzzleRushState, nowMs: number): PuzzleRushState {
  if (!state.active || state.paused || state.finished || state.mode !== 'timed_3m') {
    return state;
  }
  if (state.lastTickMs === null) {
    return {...state, lastTickMs: nowMs};
  }
  const delta = Math.max(0, nowMs - state.lastTickMs);
  const nextRemaining = Math.max(0, state.remainingMs - delta);
  if (nextRemaining === 0) {
    return {
      ...state,
      remainingMs: 0,
      lastTickMs: null,
      active: false,
      finished: true,
    };
  }
  return {
    ...state,
    remainingMs: nextRemaining,
    lastTickMs: nowMs,
  };
}

export function togglePuzzleRushPause(state: PuzzleRushState, nowMs: number): PuzzleRushState {
  if (!state.active || state.finished) {
    return state;
  }
  if (state.paused) {
    return {
      ...state,
      paused: false,
      lastTickMs: state.mode === 'timed_3m' ? nowMs : null,
    };
  }
  const ticked = tickPuzzleRush(state, nowMs);
  return {
    ...ticked,
    paused: true,
    lastTickMs: null,
  };
}

export function recordPuzzleRushOutcome(
  state: PuzzleRushState,
  solved: boolean,
): PuzzleRushState {
  if (!state.active || state.finished) {
    return state;
  }
  const nextScore = solved ? state.score + 1 : state.score;
  const nextStrikes = solved ? state.strikes : state.strikes + 1;
  const outOfStrikes = nextStrikes >= state.maxStrikes;
  const nextDeckIndex = (state.deckIndex + 1) % state.deckIds.length;
  return {
    ...state,
    score: nextScore,
    strikes: nextStrikes,
    deckIndex: nextDeckIndex,
    active: !outOfStrikes,
    finished: outOfStrikes,
    lastTickMs: outOfStrikes ? null : state.lastTickMs,
  };
}

export function startPuzzleSession(
  puzzle: PuzzleDefinition,
  nowMs: number,
): PuzzleSessionState {
  if (puzzle.moves.length < 2) {
    throw new Error(`Puzzle ${puzzle.id} must include a setup move and at least one solution move.`);
  }
  const setupMoveUci = puzzle.moves[0];
  const applied = applyUciMove(puzzle.fen, setupMoveUci);
  if (!applied) {
    throw new Error(`Puzzle ${puzzle.id} has illegal setup move ${setupMoveUci}.`);
  }

  return {
    puzzle,
    initialPlayerFen: applied.fenAfter,
    currentFen: applied.fenAfter,
    playerColor: getTurnColor(applied.fenAfter),
    setupMoveUci,
    setupMoveSan: applied.move.san,
    lastMoveUci: setupMoveUci,
    lastMoveSan: applied.move.san,
    nextExpectedMoveIndex: 1,
    status: 'playing',
    hadMistake: false,
    hintLevel: 0,
    startedAtMs: nowMs,
  };
}

export function getPuzzleHintSquare(session: PuzzleSessionState): Square | null {
  if (session.status === 'solved' || session.hintLevel < 2) {
    return null;
  }
  const expectedUci = session.puzzle.moves[session.nextExpectedMoveIndex];
  const parsed = expectedUci ? parseUci(expectedUci) : null;
  return parsed ? parsed.from : null;
}

export function submitPuzzleMove(
  session: PuzzleSessionState,
  candidateUci: string,
): PuzzleStepOutcome {
  if (session.status === 'solved') {
    return {
      nextState: session,
      accepted: false,
      solved: true,
      autoReplyUci: null,
      autoReplySan: null,
    };
  }

  const normalized = candidateUci.trim().toLowerCase();
  const expected = session.puzzle.moves[session.nextExpectedMoveIndex]?.toLowerCase();
  if (!expected || normalized !== expected) {
    return {
      nextState: {
        ...session,
        status: 'wrong',
        hadMistake: true,
      },
      accepted: false,
      solved: false,
      autoReplyUci: null,
      autoReplySan: null,
    };
  }

  const playerApplied = applyUciMove(session.currentFen, normalized);
  if (!playerApplied) {
    return {
      nextState: {...session, status: 'wrong', hadMistake: true},
      accepted: false,
      solved: false,
      autoReplyUci: null,
      autoReplySan: null,
    };
  }

  const nextIndex = session.nextExpectedMoveIndex + 1;
  if (nextIndex >= session.puzzle.moves.length) {
    return {
      nextState: {
        ...session,
        currentFen: playerApplied.fenAfter,
        lastMoveUci: normalized,
        lastMoveSan: playerApplied.move.san,
        nextExpectedMoveIndex: nextIndex,
        status: 'solved',
      },
      accepted: true,
      solved: true,
      autoReplyUci: null,
      autoReplySan: null,
    };
  }

  // Apply opponent's automatic reply.
  const replyUci = session.puzzle.moves[nextIndex];
  const replyApplied = applyUciMove(playerApplied.fenAfter, replyUci);
  if (!replyApplied) {
    throw new Error(`Puzzle ${session.puzzle.id} has illegal reply move ${replyUci}.`);
  }

  const afterReplyIndex = nextIndex + 1;
  const done = afterReplyIndex >= session.puzzle.moves.length;

  return {
    nextState: {
      ...session,
      currentFen: replyApplied.fenAfter,
      lastMoveUci: replyUci,
      lastMoveSan: replyApplied.move.san,
      nextExpectedMoveIndex: afterReplyIndex,
      status: done ? 'solved' : 'playing',
    },
    accepted: true,
    solved: done,
    autoReplyUci: replyUci,
    autoReplySan: replyApplied.move.san,
  };
}

export function retryPuzzleAfterMistake(session: PuzzleSessionState): PuzzleSessionState {
  if (session.status !== 'wrong') {
    return session;
  }
  return {
    ...session,
    status: 'playing',
  };
}

export function advancePuzzleHint(session: PuzzleSessionState): PuzzleSessionState {
  const nextLevel = Math.min(2, session.hintLevel + 1) as 0 | 1 | 2;
  return {
    ...session,
    hintLevel: nextLevel,
  };
}

/** Integer Elo-like rating update clamped strictly to 100..4000 (matching firestore.rules). */
export function computePuzzleRatingUpdate(
  currentRating: number,
  puzzleRating: number,
  solvedCleanly: boolean,
  currentStreak: number,
  bestStreak: number,
): {
  readonly ratingBefore: number;
  readonly ratingAfter: number;
  readonly delta: number;
  readonly nextStreak: number;
  readonly nextBestStreak: number;
} {
  const clampedBefore = Math.max(100, Math.min(4000, Math.round(currentRating)));
  const expected = 1 / (1 + 10 ** ((puzzleRating - clampedBefore) / 400));
  const kFactor = 32;
  const score = solvedCleanly ? 1 : 0;
  const rawDelta = Math.round(kFactor * (score - expected));
  const minStep = solvedCleanly ? Math.max(4, rawDelta) : Math.min(-4, rawDelta);
  const ratingAfter = Math.max(100, Math.min(4000, clampedBefore + minStep));
  const nextStreak = solvedCleanly ? currentStreak + 1 : 0;
  const nextBestStreak = Math.max(bestStreak, nextStreak);

  return {
    ratingBefore: clampedBefore,
    ratingAfter,
    delta: ratingAfter - clampedBefore,
    nextStreak,
    nextBestStreak,
  };
}
