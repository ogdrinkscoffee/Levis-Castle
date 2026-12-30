import {Chess} from 'chess.js';
import type {PlayerColor} from '../../contracts/src/index.ts';
import {
  REVIEW_SEARCH_CONFIG,
  evaluatePosition,
  isMateScore,
  type BotSearchConfig,
} from './bot.ts';
import {extractMovesFromPgn, INITIAL_FEN} from './chessGame.ts';
import {explainMoveDeterministically, type CoachExplanation} from './coach.ts';

export type MoveClassification =
  | 'Best'
  | 'Good'
  | 'Inaccuracy'
  | 'Mistake'
  | 'Blunder'
  | 'Missed Win';

export type ExtendedMoveQuality =
  | 'Brilliant'
  | 'Great'
  | 'Best'
  | 'Excellent'
  | 'Good'
  | 'Inaccuracy'
  | 'Mistake'
  | 'Blunder'
  | 'Missed Win';

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface PhaseAccuracySummary {
  readonly phase: GamePhase;
  readonly whiteAccuracyPct: number | null;
  readonly blackAccuracyPct: number | null;
  readonly whitePlies: number;
  readonly blackPlies: number;
}

export interface ReviewedPly {
  readonly ply: number;
  readonly moveNumber: number;
  readonly color: PlayerColor;
  readonly san: string;
  readonly uci: string;
  readonly fenBefore: string;
  readonly fenAfter: string;
  readonly evalBeforeCp: number;
  readonly evalAfterCp: number;
  readonly bestMoveUci: string | null;
  readonly bestMoveSan: string | null;
  /** Centipawn loss from the mover's perspective (>= 0). */
  readonly centipawnLoss: number;
  readonly classification: MoveClassification;
  readonly qualityTier?: ExtendedMoveQuality;
  readonly phase?: GamePhase;
  readonly coach?: CoachExplanation | null;
  readonly isRetryCandidate: boolean;
}

export interface SideReviewSummary {
  readonly accuracyPct: number;
  readonly avgCpLoss: number;
  readonly counts: Readonly<Record<MoveClassification, number>>;
  readonly qualityCounts?: Readonly<Record<ExtendedMoveQuality, number>>;
  readonly estimatedPerfRating?: number;
}

export interface GameReviewReport {
  readonly totalPlies: number;
  readonly analyzedPlies: number;
  readonly cancelled: boolean;
  readonly engineLabel: string;
  readonly plies: readonly ReviewedPly[];
  readonly white: SideReviewSummary;
  readonly black: SideReviewSummary;
  readonly phases?: readonly PhaseAccuracySummary[];
  /** Estimated eval series starting from ply 0 (initial position) through last analyzed ply. */
  readonly evalSeriesCp: readonly number[];
  readonly retryCandidates: readonly ReviewedPly[];
}

export interface ReviewGameOptions {
  readonly config?: BotSearchConfig;
  readonly maxPlies?: number;
  readonly onProgress?: (done: number, total: number) => void;
  readonly shouldCancel?: () => boolean;
}

export const REVIEW_ENGINE_DISCLAIMER =
  'Estimated using built-in pure-TS engine (not Stockfish).';

export const EMPTY_EXTENDED_QUALITY_COUNTS: Readonly<Record<ExtendedMoveQuality, number>> = {
  Brilliant: 0,
  Great: 0,
  Best: 0,
  Excellent: 0,
  Good: 0,
  Inaccuracy: 0,
  Mistake: 0,
  Blunder: 0,
  'Missed Win': 0,
};

const EMPTY_COUNTS: Record<MoveClassification, number> = {
  Best: 0,
  Good: 0,
  Inaccuracy: 0,
  Mistake: 0,
  Blunder: 0,
  'Missed Win': 0,
};

/**
 * Classifies a position's phase deterministically from ply number and remaining non-king material.
 */
export function detectGamePhase(fen: string, ply: number): GamePhase {
  let queens = 0;
  let nonKingPoints = 0;
  try {
    const chess = new Chess(fen);
    for (const row of chess.board()) {
      for (const cell of row) {
        if (!cell || cell.type === 'k') continue;
        if (cell.type === 'q') {
          queens += 1;
          nonKingPoints += 9;
        } else if (cell.type === 'r') nonKingPoints += 5;
        else if (cell.type === 'b' || cell.type === 'n') nonKingPoints += 3;
        else if (cell.type === 'p') nonKingPoints += 1;
      }
    }
  } catch {
    return ply <= 16 ? 'opening' : 'middlegame';
  }
  if (nonKingPoints <= 26 || (queens === 0 && nonKingPoints <= 34)) {
    return 'endgame';
  }
  if (ply <= 18 && nonKingPoints >= 58) {
    return 'opening';
  }
  return 'middlegame';
}

/**
 * Computes an estimated performance rating label from average centipawn loss & accuracy.
 * Clearly labeled in UI as `est. (not FIDE)`.
 */
export function estimatePerformanceRating(avgCpLoss: number, accuracyPct: number): number {
  const clampedLoss = Math.max(0, Math.min(400, avgCpLoss));
  const raw = 2650 - clampedLoss * 6.4 + (accuracyPct - 75) * 4.5;
  return Math.max(400, Math.min(2900, Math.round(raw / 25) * 25));
}

function isSacrificialMove(fenBefore: string, uci: string): boolean {
  try {
    const chess = new Chess(fenBefore);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const piece = chess.get(from as Parameters<Chess['get']>[0]);
    if (!piece || piece.type === 'p' || piece.type === 'k') return false;
    const moved = chess.move({
      from,
      to,
      promotion: uci.length === 5 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
    });
    if (!moved) return false;
    const opp = piece.color === 'w' ? 'b' : 'w';
    const val: Record<string, number> = {p: 1, n: 3, b: 3, r: 5, q: 9};
    const capturedVal = moved.captured ? val[moved.captured] ?? 0 : 0;
    const movedVal = val[piece.type] ?? 0;
    return movedVal > capturedVal && chess.isAttacked(to as Parameters<Chess['isAttacked']>[0], opp);
  } catch {
    return false;
  }
}

/**
 * Maps a reviewed ply into a richer 9-tier chess quality category (deterministic, no fake claims).
 */
export function classifyMoveQuality9Tier(params: {
  readonly playedUci: string;
  readonly bestMoveUci: string | null;
  readonly fenBefore: string;
  readonly moverBeforeCp: number;
  readonly moverAfterCp: number;
  readonly baseClassification: MoveClassification;
  readonly centipawnLoss: number;
}): ExtendedMoveQuality {
  const {
    playedUci,
    bestMoveUci,
    fenBefore,
    moverBeforeCp,
    moverAfterCp,
    baseClassification,
    centipawnLoss,
  } = params;

  if (baseClassification === 'Missed Win') return 'Missed Win';
  if (baseClassification === 'Blunder') return 'Blunder';
  if (baseClassification === 'Mistake') return 'Mistake';
  if (baseClassification === 'Inaccuracy') return 'Inaccuracy';

  const isTopMove =
    Boolean(bestMoveUci) && playedUci.toLowerCase() === bestMoveUci!.toLowerCase();

  if (isTopMove) {
    if (
      moverAfterCp >= 120 &&
      isSacrificialMove(fenBefore, playedUci) &&
      moverBeforeCp > -200
    ) {
      return 'Brilliant';
    }
    if (moverBeforeCp < 80 && moverAfterCp >= 180) {
      return 'Great';
    }
    return 'Best';
  }

  if (centipawnLoss <= 18) return 'Best';
  if (centipawnLoss <= 38) return 'Excellent';
  return 'Good';
}

export function computePhaseAccuracies(
  plies: readonly ReviewedPly[],
): readonly PhaseAccuracySummary[] {
  const phases: readonly GamePhase[] = ['opening', 'middlegame', 'endgame'];
  return phases.map((phase) => {
    const phasePlies = plies.filter((p) => (p.phase ?? detectGamePhase(p.fenBefore, p.ply)) === phase);
    const w = phasePlies.filter((p) => p.color === 'white');
    const b = phasePlies.filter((p) => p.color === 'black');
    const avg = (arr: readonly ReviewedPly[]) =>
      arr.length === 0
        ? null
        : computeAccuracyFromCpLoss(
            arr.reduce((sum, p) => sum + Math.min(600, p.centipawnLoss), 0) / arr.length,
          );
    return {
      phase,
      whiteAccuracyPct: avg(w),
      blackAccuracyPct: avg(b),
      whitePlies: w.length,
      blackPlies: b.length,
    };
  });
}

/**
 * Classifies a move strictly from the mover's perspective using before/after centipawn evals.
 */
export function classifyMove(params: {
  readonly playedUci: string;
  readonly bestMoveUci: string | null;
  readonly moverBeforeCp: number;
  readonly moverAfterCp: number;
}): {readonly classification: MoveClassification; readonly centipawnLoss: number} {
  const {playedUci, bestMoveUci, moverBeforeCp, moverAfterCp} = params;
  const clampedBefore = Math.max(-1500, Math.min(1500, moverBeforeCp));
  const clampedAfter = Math.max(-1500, Math.min(1500, moverAfterCp));
  const rawLoss = Math.max(0, clampedBefore - clampedAfter);

  const hadForcedWin = moverBeforeCp >= 450 || (isMateScore(moverBeforeCp) && moverBeforeCp > 0);
  const droppedWin = moverAfterCp < 150 && !isMateScore(moverAfterCp);

  if (bestMoveUci && playedUci.toLowerCase() === bestMoveUci.toLowerCase()) {
    return {classification: 'Best', centipawnLoss: 0};
  }
  if (hadForcedWin && droppedWin) {
    return {classification: 'Missed Win', centipawnLoss: Math.round(rawLoss)};
  }
  if (rawLoss <= 20) {
    return {classification: 'Best', centipawnLoss: Math.round(rawLoss)};
  }
  if (rawLoss <= 65) {
    return {classification: 'Good', centipawnLoss: Math.round(rawLoss)};
  }
  if (rawLoss <= 140) {
    return {classification: 'Inaccuracy', centipawnLoss: Math.round(rawLoss)};
  }
  if (rawLoss <= 280) {
    return {classification: 'Mistake', centipawnLoss: Math.round(rawLoss)};
  }
  return {classification: 'Blunder', centipawnLoss: Math.round(rawLoss)};
}

/**
 * Smooth, honest Lichess-style accuracy approximation mapped from average centipawn loss.
 */
export function computeAccuracyFromCpLoss(avgCpLoss: number): number {
  const clamped = Math.max(0, Math.min(1200, avgCpLoss));
  const raw = 103.1668 * Math.exp(-0.004354 * clamped) - 3.1669;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

function summarizeSide(plies: readonly ReviewedPly[], color: PlayerColor): SideReviewSummary {
  const counts: Record<MoveClassification, number> = {...EMPTY_COUNTS};
  const qualityCounts: Record<ExtendedMoveQuality, number> = {...EMPTY_EXTENDED_QUALITY_COUNTS};
  const sidePlies = plies.filter((p) => p.color === color);
  if (sidePlies.length === 0) {
    return {accuracyPct: 100, avgCpLoss: 0, counts, qualityCounts, estimatedPerfRating: 1500};
  }
  let totalLoss = 0;
  for (const ply of sidePlies) {
    counts[ply.classification] += 1;
    const tier: ExtendedMoveQuality = ply.qualityTier ?? ply.classification;
    qualityCounts[tier] += 1;
    totalLoss += Math.min(600, ply.centipawnLoss);
  }
  const avgCpLoss = Math.round((totalLoss / sidePlies.length) * 10) / 10;
  const accuracyPct = computeAccuracyFromCpLoss(avgCpLoss);
  return {
    accuracyPct,
    avgCpLoss,
    counts,
    qualityCounts,
    estimatedPerfRating: estimatePerformanceRating(avgCpLoss, accuracyPct),
  };
}

/**
 * Analyzes a completed or in-progress PGN strictly with the pure-TS engine.
 * Emits progressive updates via `onProgress` and supports instant cancellation via `shouldCancel`.
 */
export function reviewGame(pgn: string, options?: ReviewGameOptions): GameReviewReport {
  const extracted = extractMovesFromPgn(pgn);
  const allRecords = extracted.records;
  const maxPlies = options?.maxPlies ?? 140;
  const records = allRecords.slice(0, maxPlies);
  const totalPlies = records.length;
  const config = options?.config ?? REVIEW_SEARCH_CONFIG;

  const evalSeriesCp: number[] = [];
  const plies: ReviewedPly[] = [];

  if (totalPlies === 0) {
    return {
      totalPlies: 0,
      analyzedPlies: 0,
      cancelled: false,
      engineLabel: REVIEW_ENGINE_DISCLAIMER,
      plies,
      white: summarizeSide(plies, 'white'),
      black: summarizeSide(plies, 'black'),
      phases: computePhaseAccuracies(plies),
      evalSeriesCp: [0],
      retryCandidates: [],
    };
  }

  // Evaluate initial position (ply 0) and each resulting ply cleanly with running PGN history.
  const chess = new Chess();
  const initialEval = evaluatePosition(INITIAL_FEN, {config});
  let prevEval = initialEval;
  evalSeriesCp.push(initialEval.scoreCp);

  for (let i = 0; i < totalPlies; i += 1) {
    if (options?.shouldCancel?.()) {
      return {
        totalPlies,
        analyzedPlies: plies.length,
        cancelled: true,
        engineLabel: REVIEW_ENGINE_DISCLAIMER,
        plies,
        white: summarizeSide(plies, 'white'),
        black: summarizeSide(plies, 'black'),
        phases: computePhaseAccuracies(plies),
        evalSeriesCp,
        retryCandidates: plies.filter((p) => p.isRetryCandidate),
      };
    }

    const rec = records[i];
    const fenBefore = chess.fen();
    chess.move(rec.san);
    const fenAfter = chess.fen();
    const afterPgn = chess.pgn();

    const afterEval = evaluatePosition(fenAfter, {
      config,
      historyPgn: afterPgn,
    });

    const color: PlayerColor = rec.color === 'w' ? 'white' : 'black';
    const sideSign = color === 'white' ? 1 : -1;
    const moverBeforeCp = sideSign * prevEval.scoreCp;
    const moverAfterCp = sideSign * afterEval.scoreCp;

    const bestMoveUci = prevEval.bestMove?.uci ?? null;
    const bestMoveSan = prevEval.bestMove?.san ?? null;

    const {classification, centipawnLoss} = classifyMove({
      playedUci: rec.uci,
      bestMoveUci,
      moverBeforeCp,
      moverAfterCp,
    });

    const qualityTier = classifyMoveQuality9Tier({
      playedUci: rec.uci,
      bestMoveUci,
      fenBefore,
      moverBeforeCp,
      moverAfterCp,
      baseClassification: classification,
      centipawnLoss,
    });

    const phase = detectGamePhase(fenBefore, i + 1);
    const coach =
      classification === 'Inaccuracy' ||
      classification === 'Mistake' ||
      classification === 'Blunder' ||
      classification === 'Missed Win'
        ? explainMoveDeterministically({
            fenBefore,
            fenAfter,
            playedUci: rec.uci,
            playedSan: rec.san,
            color,
            evalBeforeCp: prevEval.scoreCp,
            evalAfterCp: afterEval.scoreCp,
            bestMoveSan,
            centipawnLoss,
          })
        : null;

    const isRetryCandidate =
      classification === 'Mistake' ||
      classification === 'Blunder' ||
      classification === 'Missed Win';

    plies.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color,
      san: rec.san,
      uci: rec.uci,
      fenBefore,
      fenAfter,
      evalBeforeCp: prevEval.scoreCp,
      evalAfterCp: afterEval.scoreCp,
      bestMoveUci,
      bestMoveSan,
      centipawnLoss,
      classification,
      qualityTier,
      phase,
      coach,
      isRetryCandidate,
    });

    evalSeriesCp.push(afterEval.scoreCp);
    prevEval = afterEval;
    options?.onProgress?.(i + 1, totalPlies);
  }

  return {
    totalPlies,
    analyzedPlies: plies.length,
    cancelled: false,
    engineLabel: REVIEW_ENGINE_DISCLAIMER,
    plies,
    white: summarizeSide(plies, 'white'),
    black: summarizeSide(plies, 'black'),
    phases: computePhaseAccuracies(plies),
    evalSeriesCp,
    retryCandidates: plies.filter((p) => p.isRetryCandidate),
  };
}

/**
 * Normalizes a White-perspective centipawn evaluation to a 0..1 bar fraction (0.5 = equal).
 */
export function evalCpToBarFraction(scoreCp: number): number {
  if (isMateScore(scoreCp)) {
    return scoreCp >= 0 ? 1 : 0;
  }
  // Smooth sigmoid-like mapping where +400cp ≈ 0.85, +800cp ≈ 0.95.
  const scaled = 1 / (1 + Math.exp(-scoreCp / 260));
  return Math.max(0.03, Math.min(0.97, scaled));
}

export interface DrawOfferVerdict {
  readonly accepted: boolean;
  readonly reason: string;
  readonly evalCp: number;
}

/**
 * Decides whether a bot accepts a draw offer based on real position evaluation.
 */
export function evaluateDrawOffer(
  fen: string,
  historyPgn: string,
  botColor: PlayerColor,
): DrawOfferVerdict {
  const chess = new Chess();
  if (historyPgn.trim().length > 0) {
    try {
      chess.loadPgn(historyPgn);
    } catch {
      chess.load(fen);
    }
  } else {
    chess.load(fen);
  }

  if (chess.isDraw()) {
    return {
      accepted: true,
      reason: 'The position is already drawn.',
      evalCp: 0,
    };
  }

  const evalRes = evaluatePosition(fen, {historyPgn});
  const botEvalCp = botColor === 'white' ? evalRes.scoreCp : -evalRes.scoreCp;

  if (botEvalCp <= -180) {
    return {
      accepted: true,
      reason: 'The bot evaluated itself behind and accepted your draw.',
      evalCp: botEvalCp,
    };
  }
  if (chess.isThreefoldRepetition()) {
    return {
      accepted: true,
      reason: 'Repeated position — draw accepted.',
      evalCp: botEvalCp,
    };
  }
  return {
    accepted: false,
    reason: 'The bot thinks it still has winning chances and declined.',
    evalCp: botEvalCp,
  };
}
