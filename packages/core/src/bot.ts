import {Chess, type Move, type PieceSymbol} from 'chess.js';
import type {BotDifficulty} from '../../contracts/src/index.ts';
import {moveToUci} from './chessGame.ts';
import {
  PLAYSTYLE_WEIGHTS,
  type BotSearchTuning,
  type ExtendedBotProfile,
  type PlaystyleWeights,
} from './botProfiles.ts';

export interface BotMoveChoice {
  readonly uci: string;
  readonly san: string;
  readonly from: string;
  readonly to: string;
  readonly promotion?: PieceSymbol;
  readonly evaluation: number;
  readonly completedDepth?: number;
  readonly nodesVisited?: number;
  readonly budgetHit?: boolean;
}

export interface BotSearchConfig {
  readonly depth: number;
  readonly quiesceDepth: number;
  readonly maxCheckExtensions: number;
  readonly noise: number;
  readonly topCandidateWindow: number;
  readonly maxNodes: number;
  readonly timeBudgetMs: number;
  readonly blunderChance?: number;
}

export interface BotProfileMeta {
  readonly id: BotDifficulty;
  readonly name: string;
  readonly tierLabel: string;
  readonly ratingLabel: string;
  readonly ratingDisclaimer: string;
  readonly tagline: string;
}

export interface BotSearchOptions {
  /** Optional game PGN carrying prior move history for threefold-repetition & 50-move awareness. */
  readonly historyPgn?: string;
  /** Optional node cap override (used for bounded search & tests). */
  readonly maxNodes?: number;
  /** Optional wall-clock budget in milliseconds (checked inside search). */
  readonly timeBudgetMs?: number;
  /** Optional playstyle evaluation weights (balanced when omitted). */
  readonly weights?: PlaystyleWeights;
}

export const BOT_PROFILES: readonly BotProfileMeta[] = [
  {
    id: 'beginner',
    name: 'Pip',
    tierLabel: 'Beginner',
    ratingLabel: '~500 est.',
    ratingDisclaimer: 'Estimated strength (pure-TS engine — unbenchmarked, not FIDE or Stockfish)',
    tagline: 'Learns openings, misses some tactics',
  },
  {
    id: 'casual',
    name: 'Rowan',
    tierLabel: 'Casual',
    ratingLabel: '~1050 est.',
    ratingDisclaimer: 'Estimated strength (pure-TS engine — unbenchmarked, not FIDE or Stockfish)',
    tagline: 'Flat depth-2 search; develops cleanly, misses long captures',
  },
  {
    id: 'club',
    name: 'Marlowe',
    tierLabel: 'Club',
    ratingLabel: '~1450 est.',
    ratingDisclaimer: 'Estimated strength (pure-TS engine — unbenchmarked, not FIDE or Stockfish)',
    tagline: 'Quiescence + check extensions for sharper tactical play',
  },
  {
    id: 'master',
    name: 'Vesper',
    tierLabel: 'Expert',
    ratingLabel: '~1800 est.',
    ratingDisclaimer: 'Estimated strength (pure-TS engine — unbenchmarked, not FIDE or Stockfish)',
    tagline: 'Deeper tactical search with full quiescence & zero noise',
  },
];

export const BOT_SEARCH_CONFIG: Record<BotDifficulty, BotSearchConfig> = {
  beginner: {
    depth: 1,
    quiesceDepth: 0,
    maxCheckExtensions: 0,
    noise: 220,
    blunderChance: 0.18,
    topCandidateWindow: 4,
    maxNodes: 4_000,
    timeBudgetMs: 400,
  },
  casual: {
    depth: 2,
    quiesceDepth: 0,
    maxCheckExtensions: 0,
    noise: 105,
    blunderChance: 0.02,
    topCandidateWindow: 3,
    maxNodes: 8_500,
    timeBudgetMs: 600,
  },
  club: {
    depth: 2,
    quiesceDepth: 3,
    maxCheckExtensions: 1,
    noise: 25,
    blunderChance: 0,
    topCandidateWindow: 2,
    maxNodes: 16_000,
    timeBudgetMs: 900,
  },
  master: {
    depth: 3,
    quiesceDepth: 4,
    maxCheckExtensions: 2,
    noise: 0,
    blunderChance: 0,
    topCandidateWindow: 1,
    maxNodes: 30_000,
    timeBudgetMs: 1_500,
  },
};

export const HINT_SEARCH_CONFIG: BotSearchConfig = {
  depth: 3,
  quiesceDepth: 4,
  maxCheckExtensions: 2,
  noise: 0,
  topCandidateWindow: 1,
  maxNodes: 30_000,
  timeBudgetMs: 1_500,
};

const MATE_SCORE = 90_000;

const PIECE_SCORE: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};

// Piece-square tables from White's perspective (index 0 = a8, index 63 = h1).
const PAWN_PST: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5, 5, 10, 27, 27, 10, 5, 5,
  0, 0, 0, 24, 24, 0, 0, 0,
  5, -5, -10, 0, 0, -10, -5, 5,
  5, 10, 10, -20, -20, 10, 10, 5,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const KNIGHT_PST: readonly number[] = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 0, 0, 0, -20, -40,
  -30, 0, 10, 15, 15, 10, 0, -30,
  -30, 5, 15, 20, 20, 15, 5, -30,
  -30, 0, 15, 20, 20, 15, 0, -30,
  -30, 5, 10, 15, 15, 10, 5, -30,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const BISHOP_PST: readonly number[] = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 10, 10, 5, 0, -10,
  -10, 5, 5, 10, 10, 5, 5, -10,
  -10, 0, 10, 10, 10, 10, 0, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 5, 0, 0, 0, 0, 5, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const ROOK_PST: readonly number[] = [
  0, 0, 0, 0, 0, 0, 0, 0,
  5, 10, 10, 10, 10, 10, 10, 5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 0, 5, 5, 0, 0, 0,
];

const QUEEN_PST: readonly number[] = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 5, 5, 5, 5, 0, -10,
  -5, 0, 5, 5, 5, 5, 0, -5,
  0, 0, 5, 5, 5, 5, 0, -5,
  -10, 5, 5, 5, 5, 5, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const KING_MID_PST: readonly number[] = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 30, 10, 0, 0, 10, 30, 20,
];

const KING_END_PST: readonly number[] = [
  -40, -20, -15, -10, -10, -15, -20, -40,
  -20, 0, 10, 15, 15, 10, 0, -20,
  -15, 10, 22, 28, 28, 22, 10, -15,
  -10, 15, 28, 35, 35, 28, 15, -10,
  -10, 15, 28, 35, 35, 28, 15, -10,
  -15, 10, 22, 28, 28, 22, 10, -15,
  -20, 0, 10, 15, 15, 10, 0, -20,
  -40, -20, -15, -10, -10, -15, -20, -40,
];

const PST_BY_PIECE: Record<PieceSymbol, readonly number[]> = {
  p: PAWN_PST,
  n: KNIGHT_PST,
  b: BISHOP_PST,
  r: ROOK_PST,
  q: QUEEN_PST,
  k: KING_MID_PST,
};

function seededRandom(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeFenCore(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(' ');
}

function createChessWithHistory(fen: string, historyPgn?: string): Chess {
  if (historyPgn && historyPgn.trim().length > 0) {
    try {
      const withHistory = new Chess();
      withHistory.loadPgn(historyPgn);
      if (normalizeFenCore(withHistory.fen()) === normalizeFenCore(fen)) {
        return withHistory;
      }
    } catch {
      // Fall back to direct FEN if provided PGN cannot be parsed cleanly.
    }
  }
  return new Chess(fen);
}

/** Static material + PST + playstyle-weighted positional evaluation from White's perspective. */
export function evaluateBoard(
  chess: Chess,
  weights: PlaystyleWeights = PLAYSTYLE_WEIGHTS.balanced,
): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
  }
  if (chess.isDraw()) {
    return 0;
  }

  let score = 0;
  let nonPawnMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;
  let wKingR = -1;
  let wKingF = -1;
  let bKingR = -1;
  let bKingF = -1;

  const wPawnFiles = [0, 0, 0, 0, 0, 0, 0, 0];
  const bPawnFiles = [0, 0, 0, 0, 0, 0, 0, 0];
  const wRookFiles: number[] = [];
  const bRookFiles: number[] = [];
  const wNonKingPieces: {r: number; f: number; type: PieceSymbol}[] = [];
  const bNonKingPieces: {r: number; f: number; type: PieceSymbol}[] = [];

  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const cell = board[r][f];
      if (!cell) {
        continue;
      }
      if (cell.type !== 'p' && cell.type !== 'k') {
        nonPawnMaterial += PIECE_SCORE[cell.type];
      }
      if (cell.type === 'k') {
        if (cell.color === 'w') {
          wKingR = r;
          wKingF = f;
        } else {
          bKingR = r;
          bKingF = f;
        }
      } else if (cell.type === 'p') {
        if (cell.color === 'w') {
          wPawnFiles[f] += 1;
        } else {
          bPawnFiles[f] += 1;
        }
      } else {
        if (cell.color === 'w') {
          if (cell.type === 'b') whiteBishops += 1;
          if (cell.type === 'r') wRookFiles.push(f);
          wNonKingPieces.push({r, f, type: cell.type});
        } else {
          if (cell.type === 'b') blackBishops += 1;
          if (cell.type === 'r') bRookFiles.push(f);
          bNonKingPieces.push({r, f, type: cell.type});
        }
      }
    }
  }

  const isEndgame = nonPawnMaterial <= 2600;
  const centerBonusScalar = (weights.centerControl - 1) * 10;

  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const cell = board[r][f];
      if (!cell) {
        continue;
      }
      const idx = cell.color === 'w' ? r * 8 + f : (7 - r) * 8 + f;
      let pstVal =
        cell.type === 'k' && isEndgame
          ? Math.round(KING_END_PST[idx] * weights.endgameKingActivity)
          : PST_BY_PIECE[cell.type][idx];

      if (cell.type === 'k' && !isEndgame) {
        pstVal = Math.round(pstVal * weights.kingSafety);
      }

      // Center control adjustment on central 4x4 squares (c3..f6)
      if (cell.type !== 'k' && r >= 2 && r <= 5 && f >= 2 && f <= 5) {
        const inner = r >= 3 && r <= 4 && f >= 3 && f <= 4 ? 1.5 : 0.8;
        pstVal += Math.round(centerBonusScalar * inner);
      }

      // Aggression bias rewards advancing pieces past the center line toward enemy camp.
      if (weights.aggression !== 0 && cell.type !== 'k') {
        const advancement = cell.color === 'w' ? Math.max(0, 4 - r) : Math.max(0, r - 3);
        pstVal += Math.round(advancement * 4.5 * weights.aggression);
      }

      const val = PIECE_SCORE[cell.type] + pstVal;
      score += cell.color === 'w' ? val : -val;
    }
  }

  // Bishop pair bonus
  if (whiteBishops >= 2) score += weights.bishopPairCp;
  if (blackBishops >= 2) score -= weights.bishopPairCp;

  // Rook open & semi-open file bonuses
  for (const rf of wRookFiles) {
    if (wPawnFiles[rf] === 0) {
      score += bPawnFiles[rf] === 0 ? weights.rookOpenFileCp : Math.round(weights.rookOpenFileCp * 0.55);
    }
  }
  for (const rf of bRookFiles) {
    if (bPawnFiles[rf] === 0) {
      score -= wPawnFiles[rf] === 0 ? weights.rookOpenFileCp : Math.round(weights.rookOpenFileCp * 0.55);
    }
  }

  // Doubled & isolated pawn structure (scaled by playstyle pawnStructure weight)
  for (let f = 0; f < 8; f += 1) {
    if (wPawnFiles[f] > 1) {
      score -= Math.round((wPawnFiles[f] - 1) * 14 * weights.pawnStructure);
    }
    if (bPawnFiles[f] > 1) {
      score += Math.round((bPawnFiles[f] - 1) * 14 * weights.pawnStructure);
    }
    const wAdj = (f > 0 ? wPawnFiles[f - 1] : 0) + (f < 7 ? wPawnFiles[f + 1] : 0);
    if (wPawnFiles[f] > 0 && wAdj === 0) {
      score -= Math.round(12 * weights.pawnStructure);
    }
    const bAdj = (f > 0 ? bPawnFiles[f - 1] : 0) + (f < 7 ? bPawnFiles[f + 1] : 0);
    if (bPawnFiles[f] > 0 && bAdj === 0) {
      score += Math.round(12 * weights.pawnStructure);
    }
  }

  // King safety shield in middlegame
  if (!isEndgame && weights.kingSafety !== 1.0) {
    const shieldScale = (weights.kingSafety - 1.0) * 10;
    if (wKingR >= 6) {
      let shield = 0;
      for (let df = -1; df <= 1; df += 1) {
        const nf = wKingF + df;
        if (nf >= 0 && nf <= 7 && board[wKingR - 1]?.[nf]?.type === 'p' && board[wKingR - 1]?.[nf]?.color === 'w') {
          shield += 1;
        }
      }
      score += Math.round(shield * shieldScale);
    }
    if (bKingR <= 1) {
      let shield = 0;
      for (let df = -1; df <= 1; df += 1) {
        const nf = bKingF + df;
        if (nf >= 0 && nf <= 7 && board[bKingR + 1]?.[nf]?.type === 'p' && board[bKingR + 1]?.[nf]?.color === 'b') {
          shield += 1;
        }
      }
      score -= Math.round(shield * shieldScale);
    }
  }

  // Enemy king pressure (aggressive/tactical bots value pieces converging near opponent king)
  if (weights.enemyKingPressure > 0.25 && wKingR >= 0 && bKingR >= 0) {
    const pressureScalar = weights.enemyKingPressure * 2.2;
    for (const piece of wNonKingPieces) {
      const dist = Math.abs(piece.r - bKingR) + Math.abs(piece.f - bKingF);
      if (dist <= 4) {
        score += Math.round((5 - dist) * pressureScalar);
      }
    }
    for (const piece of bNonKingPieces) {
      const dist = Math.abs(piece.r - wKingR) + Math.abs(piece.f - wKingF);
      if (dist <= 4) {
        score -= Math.round((5 - dist) * pressureScalar);
      }
    }
  }

  return score;
}

/** MVV-LVA ordering plus promotion & check bonuses for sharper alpha-beta pruning. */
function moveOrderScore(
  move: Move,
  preferredUci?: string,
  checkOrderBias = 0,
): number {
  let score = 0;
  if (preferredUci && moveToUci(move) === preferredUci) {
    score += 100_000;
  }
  if (move.captured) {
    score += 10 * PIECE_SCORE[move.captured] - PIECE_SCORE[move.piece] + 1_000;
  }
  if (move.promotion) {
    score += PIECE_SCORE[move.promotion] + 900;
  }
  if (move.san.endsWith('#')) {
    score += 50_000;
  } else if (move.san.endsWith('+')) {
    score += 80 + checkOrderBias;
  }
  return score;
}

interface SearchContext {
  nodesVisited: number;
  readonly maxNodes: number;
  readonly deadlineMs: number;
  readonly weights: PlaystyleWeights;
  aborted: boolean;
}

function checkBudget(ctx: SearchContext): boolean {
  ctx.nodesVisited += 1;
  if (ctx.nodesVisited >= ctx.maxNodes) {
    ctx.aborted = true;
    return false;
  }
  if ((ctx.nodesVisited & 63) === 0 && Date.now() >= ctx.deadlineMs) {
    ctx.aborted = true;
    return false;
  }
  return true;
}

function quiesce(
  chess: Chess,
  alpha: number,
  beta: number,
  ply: number,
  quiesceLeft: number,
  ctx: SearchContext,
): number {
  if (!checkBudget(ctx)) {
    return 0;
  }

  const sideSign = chess.turn() === 'w' ? 1 : -1;
  if (chess.isDraw()) {
    return 0;
  }

  const inCheck = chess.inCheck();
  if (!inCheck) {
    const standPat = sideSign * evaluateBoard(chess, ctx.weights);
    if (standPat >= beta) {
      return beta;
    }
    if (standPat > alpha) {
      alpha = standPat;
    }
    if (quiesceLeft <= 0) {
      return alpha;
    }
  } else if (quiesceLeft <= -2) {
    // Hard safety cap even for deep check chains.
    return sideSign * evaluateBoard(chess, ctx.weights);
  }

  const legalMoves = chess.moves({verbose: true});
  if (legalMoves.length === 0) {
    return inCheck ? -(MATE_SCORE - ply) : 0;
  }

  const candidates = inCheck
    ? legalMoves
    : legalMoves.filter((m) => Boolean(m.captured || m.promotion));

  if (candidates.length === 0) {
    return alpha;
  }

  candidates.sort(
    (a, b) =>
      moveOrderScore(b, undefined, ctx.weights.checkOrderBias) -
      moveOrderScore(a, undefined, ctx.weights.checkOrderBias),
  );

  for (const move of candidates) {
    chess.move(move);
    const score = -quiesce(chess, -beta, -alpha, ply + 1, quiesceLeft - 1, ctx);
    chess.undo();
    if (ctx.aborted) {
      return 0;
    }
    if (score >= beta) {
      return beta;
    }
    if (score > alpha) {
      alpha = score;
    }
  }

  return alpha;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  extensionsLeft: number,
  quiesceDepth: number,
  ctx: SearchContext,
): number {
  if (!checkBudget(ctx)) {
    return 0;
  }

  if (chess.isDraw()) {
    return 0;
  }

  const moves = chess.moves({verbose: true});
  if (moves.length === 0) {
    return chess.inCheck() ? -(MATE_SCORE - ply) : 0;
  }

  if (depth <= 0) {
    if (quiesceDepth > 0) {
      return quiesce(chess, alpha, beta, ply, quiesceDepth, ctx);
    }
    const sideSign = chess.turn() === 'w' ? 1 : -1;
    return sideSign * evaluateBoard(chess, ctx.weights);
  }

  moves.sort(
    (a, b) =>
      moveOrderScore(b, undefined, ctx.weights.checkOrderBias) -
      moveOrderScore(a, undefined, ctx.weights.checkOrderBias),
  );

  let best = -Infinity;
  for (const move of moves) {
    const givesCheck = move.san.endsWith('+');
    const extend = givesCheck && extensionsLeft > 0 ? 1 : 0;

    chess.move(move);
    const score = -negamax(
      chess,
      depth - 1 + extend,
      -beta,
      -alpha,
      ply + 1,
      extensionsLeft - extend,
      quiesceDepth,
      ctx,
    );
    chess.undo();

    if (ctx.aborted) {
      return 0;
    }
    if (score > best) {
      best = score;
    }
    if (score > alpha) {
      alpha = score;
    }
    if (alpha >= beta) {
      break;
    }
  }

  return best;
}

function runSearch(
  fen: string,
  config: BotSearchConfig | BotSearchTuning,
  seed: number,
  options?: BotSearchOptions,
): BotMoveChoice | null {
  const chess = createChessWithHistory(fen, options?.historyPgn);
  const rootMoves = chess.moves({verbose: true});
  if (rootMoves.length === 0) {
    return null;
  }

  const maxNodes = options?.maxNodes ?? config.maxNodes;
  const timeBudgetMs = options?.timeBudgetMs ?? config.timeBudgetMs;
  const weights = options?.weights ?? PLAYSTYLE_WEIGHTS.balanced;
  const ctx: SearchContext = {
    nodesVisited: 0,
    maxNodes,
    deadlineMs: Date.now() + timeBudgetMs,
    weights,
    aborted: false,
  };

  const isWhite = chess.turn() === 'w';
  const rng = seededRandom(seed + rootMoves.length * 31);

  let bestIterationMoves: {move: Move; score: number}[] = [];
  let completedDepth = 0;
  let pvUci: string | undefined;

  for (let currentDepth = 1; currentDepth <= config.depth; currentDepth += 1) {
    const orderedMoves = [...rootMoves].sort(
      (a, b) =>
        moveOrderScore(b, pvUci, weights.checkOrderBias) -
        moveOrderScore(a, pvUci, weights.checkOrderBias),
    );
    const iterationScores: {move: Move; score: number}[] = [];
    let alpha = -Infinity;
    let iterationAborted = false;

    for (const move of orderedMoves) {
      const givesCheck = move.san.endsWith('+');
      const extend = givesCheck && config.maxCheckExtensions > 0 ? 1 : 0;

      chess.move(move);
      const rootAlpha = config.noise === 0 ? alpha : -Infinity;
      const score = -negamax(
        chess,
        currentDepth - 1 + extend,
        -Infinity,
        -rootAlpha,
        1,
        config.maxCheckExtensions - extend,
        config.quiesceDepth,
        ctx,
      );
      chess.undo();

      if (ctx.aborted) {
        iterationAborted = true;
        break;
      }

      if (config.noise === 0 && score > alpha) {
        alpha = score;
      }
      iterationScores.push({move, score});
    }

    if (iterationAborted) {
      // Keep the best completed iteration; if depth 1 itself aborted, use partial moves if any.
      if (bestIterationMoves.length === 0 && iterationScores.length > 0) {
        bestIterationMoves = iterationScores;
        completedDepth = currentDepth;
      }
      break;
    }

    iterationScores.sort((a, b) => b.score - a.score);
    bestIterationMoves = iterationScores;
    completedDepth = currentDepth;
    pvUci = moveToUci(iterationScores[0].move);

    // Stop early once a forced mate is found within the current completed iteration.
    if (iterationScores[0].score >= MATE_SCORE - 100) {
      break;
    }
  }

  // Absolute failsafe if node budget was hit before evaluating a single root move.
  if (bestIterationMoves.length === 0) {
    const fallbackMove = rootMoves[0];
    return {
      uci: moveToUci(fallbackMove),
      san: fallbackMove.san,
      from: fallbackMove.from,
      to: fallbackMove.to,
      ...(fallbackMove.promotion ? {promotion: fallbackMove.promotion} : {}),
      evaluation: 0,
      completedDepth: 0,
      nodesVisited: ctx.nodesVisited,
      budgetHit: ctx.aborted,
    };
  }

  const scored = bestIterationMoves.map((entry) => ({
    move: entry.move,
    rawScore: entry.score,
    orientedScore:
      entry.score + (config.noise > 0 ? (rng() - 0.5) * config.noise : 0),
  }));
  scored.sort((a, b) => b.orientedScore - a.orientedScore);

  const blunderChance = config.blunderChance ?? 0;
  let chosen = scored[0];
  if (
    blunderChance > 0 &&
    scored.length > 2 &&
    scored[0].rawScore < MATE_SCORE - 100 &&
    rng() < blunderChance
  ) {
    const blunderWindow = Math.min(scored.length, Math.max(config.topCandidateWindow + 3, 6));
    const offset = 1 + Math.floor(rng() * (blunderWindow - 1));
    chosen = scored[offset] ?? scored[0];
  } else {
    const poolSize = Math.min(config.topCandidateWindow, scored.length);
    const chosenIndex = poolSize > 1 ? Math.floor(rng() * poolSize) : 0;
    chosen = scored[chosenIndex];
  }

  return {
    uci: moveToUci(chosen.move),
    san: chosen.move.san,
    from: chosen.move.from,
    to: chosen.move.to,
    ...(chosen.move.promotion ? {promotion: chosen.move.promotion} : {}),
    evaluation: Math.round(isWhite ? chosen.rawScore : -chosen.rawScore),
    completedDepth,
    nodesVisited: ctx.nodesVisited,
    budgetHit: ctx.aborted,
  };
}

/**
 * Pure deterministic TypeScript chess bot (iterative-deepening negamax + alpha-beta
 * + quiescence search + bounded check extensions + PST + playstyle weights).
 * Zero DOM, Worker, Firebase, or GPL/Stockfish dependencies.
 */
export function chooseBotMove(
  fen: string,
  difficulty: BotDifficulty,
  seed = 1,
  options?: BotSearchOptions,
): BotMoveChoice | null {
  return runSearch(fen, BOT_SEARCH_CONFIG[difficulty], seed, options);
}

/**
 * Chooses a move using an explicit ExtendedBotProfile (any of the 10 named bots
 * or a Custom Elo 250-2000 profile with playstyle evaluation weights).
 */
export function chooseBotMoveForProfile(
  fen: string,
  profile: ExtendedBotProfile,
  seed = 1,
  options?: BotSearchOptions,
): BotMoveChoice | null {
  return runSearch(fen, profile.searchConfig, seed, {
    ...options,
    weights: options?.weights ?? profile.weights,
  });
}

/**
 * Engine suggestion helper sharing the same pure search core with zero noise.
 */
export function suggestHintMove(
  fen: string,
  options?: BotSearchOptions,
): BotMoveChoice | null {
  return runSearch(fen, HINT_SEARCH_CONFIG, 1, options);
}

export interface PositionEvaluation {
  /** Centipawn score from White's perspective (or +/-MATE_SCORE family). */
  readonly scoreCp: number;
  readonly isMate: boolean;
  /** Positive if White mates in N, negative if Black mates in N. */
  readonly mateIn: number | null;
  readonly bestMove: BotMoveChoice | null;
  readonly completedDepth: number;
  readonly nodesVisited: number;
  readonly budgetHit: boolean;
}

export const REVIEW_SEARCH_CONFIG: BotSearchConfig = {
  depth: 2,
  quiesceDepth: 2,
  maxCheckExtensions: 1,
  noise: 0,
  topCandidateWindow: 1,
  maxNodes: 7_500,
  timeBudgetMs: 180,
};

/**
 * Evaluates a position strictly from White's perspective using the pure-TS engine.
 * Safe for terminal positions (checkmate/stalemate/draw).
 */
export function evaluatePosition(
  fen: string,
  options?: BotSearchOptions & {readonly config?: BotSearchConfig},
): PositionEvaluation {
  const chess = createChessWithHistory(fen, options?.historyPgn);
  if (chess.isCheckmate()) {
    const whiteMated = chess.turn() === 'w';
    return {
      scoreCp: whiteMated ? -MATE_SCORE : MATE_SCORE,
      isMate: true,
      mateIn: whiteMated ? -0 : 0,
      bestMove: null,
      completedDepth: 0,
      nodesVisited: 1,
      budgetHit: false,
    };
  }
  if (chess.isDraw()) {
    return {
      scoreCp: 0,
      isMate: false,
      mateIn: null,
      bestMove: null,
      completedDepth: 0,
      nodesVisited: 1,
      budgetHit: false,
    };
  }

  const config = options?.config ?? REVIEW_SEARCH_CONFIG;
  const best = runSearch(fen, config, 1, options);
  if (!best) {
    return {
      scoreCp: 0,
      isMate: false,
      mateIn: null,
      bestMove: null,
      completedDepth: 0,
      nodesVisited: 1,
      budgetHit: false,
    };
  }

  const absScore = Math.abs(best.evaluation);
  const isMate = absScore >= MATE_SCORE - 200;
  let mateIn: number | null = null;
  if (isMate) {
    const pliesToMate = Math.max(1, MATE_SCORE - absScore);
    const fullMoves = Math.ceil(pliesToMate / 2);
    mateIn = best.evaluation > 0 ? fullMoves : -fullMoves;
  }

  return {
    scoreCp: best.evaluation,
    isMate,
    mateIn,
    bestMove: best,
    completedDepth: best.completedDepth ?? config.depth,
    nodesVisited: best.nodesVisited ?? 0,
    budgetHit: Boolean(best.budgetHit),
  };
}

export function isMateScore(scoreCp: number): boolean {
  return Math.abs(scoreCp) >= MATE_SCORE - 200;
}

export function formatEvalLabel(scoreCp: number): string {
  if (isMateScore(scoreCp)) {
    const plies = Math.max(0, MATE_SCORE - Math.abs(scoreCp));
    const moves = Math.max(1, Math.ceil(plies / 2));
    return scoreCp >= 0 ? `+M${moves}` : `-M${moves}`;
  }
  const pawns = scoreCp / 100;
  if (Math.abs(pawns) < 0.05) {
    return '0.0';
  }
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

