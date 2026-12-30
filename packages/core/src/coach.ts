import {Chess, type Color, type PieceSymbol, type Square} from 'chess.js';
import type {PlayerColor} from '../../contracts/src/index.ts';
import {isMateScore} from './bot.ts';

export type CoachMotif =
  | 'missed_mate'
  | 'back_rank'
  | 'material_blunder'
  | 'hanging_piece'
  | 'fork'
  | 'pin'
  | 'skewer'
  | 'promotion_race'
  | 'king_exposure'
  | 'bishop_pair'
  | 'better_recapture'
  | 'inaccuracy';

export interface CoachExplanation {
  readonly motif: CoachMotif;
  readonly summary: string;
}

const PIECE_VALUE: Readonly<Record<PieceSymbol, number>> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const PIECE_NAME: Readonly<Record<PieceSymbol, string>> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

function materialSum(chess: Chess, color: Color): number {
  let sum = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color && cell.type !== 'k') {
        sum += PIECE_VALUE[cell.type];
      }
    }
  }
  return sum;
}

function bishopCount(chess: Chess, color: Color): number {
  let count = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color && cell.type === 'b') count += 1;
    }
  }
  return count;
}

function findKingSquare(chess: Chess, color: Color): Square | null {
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color && cell.type === 'k') {
        return cell.square;
      }
    }
  }
  return null;
}

function isSquareAttackedBy(chess: Chess, sq: Square, byColor: Color): boolean {
  return chess.isAttacked(sq, byColor);
}

function countAttackedValuables(chess: Chess, fromSq: Square, oppColor: Color): readonly {square: Square; type: PieceSymbol}[] {
  const piece = chess.get(fromSq);
  if (!piece) return [];
  const temp = new Chess(chess.fen());
  const parts = temp.fen().split(' ');
  parts[1] = piece.color;
  parts[3] = '-';
  let probe: Chess;
  try {
    probe = new Chess(parts.join(' '));
  } catch {
    return [];
  }
  const results: {square: Square; type: PieceSymbol}[] = [];
  for (const row of probe.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== oppColor) continue;
      if (cell.type === 'p') continue;
      if (probe.isAttacked(cell.square, piece.color)) {
        // Check specifically if a move from `fromSq` attacks `cell.square`
        const legal = probe.moves({square: fromSq, verbose: true});
        if (legal.some((m) => m.to === cell.square)) {
          results.push({square: cell.square, type: cell.type});
        }
      }
    }
  }
  return results;
}

/**
 * Detects whether a sliding piece on `attackerSq` pins or skewers opponent pieces along a ray.
 */
function detectPinOrSkewer(
  chess: Chess,
  attackerColor: Color,
  targetColor: Color,
): 'pin' | 'skewer' | null {
  const kingSq = findKingSquare(chess, targetColor);
  if (!kingSq) return null;
  const dirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ] as const;

  const files = 'abcdefgh';
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== attackerColor) continue;
      if (cell.type !== 'b' && cell.type !== 'r' && cell.type !== 'q') continue;
      const af = files.indexOf(cell.square[0]);
      const ar = Number.parseInt(cell.square[1], 10) - 1;
      for (const [df, dr] of dirs) {
        const isDiag = df !== 0 && dr !== 0;
        if (cell.type === 'r' && isDiag) continue;
        if (cell.type === 'b' && !isDiag) continue;
        const hits: {type: PieceSymbol; color: Color}[] = [];
        for (let step = 1; step < 8; step += 1) {
          const nf = af + df * step;
          const nr = ar + dr * step;
          if (nf < 0 || nf >= 8 || nr < 0 || nr >= 8) break;
          const sq = `${files[nf]}${nr + 1}` as Square;
          const p = chess.get(sq);
          if (p) {
            hits.push({type: p.type, color: p.color});
            if (hits.length === 2) break;
          }
        }
        if (hits.length === 2 && hits[0].color === targetColor && hits[1].color === targetColor) {
          if (hits[1].type === 'k' || PIECE_VALUE[hits[1].type] > PIECE_VALUE[hits[0].type]) {
            if (hits[0].type !== 'p') return 'pin';
          }
          if (PIECE_VALUE[hits[0].type] > PIECE_VALUE[hits[1].type] && PIECE_VALUE[hits[0].type] >= 5) {
            return 'skewer';
          }
        }
      }
    }
  }
  return null;
}

function isBackRankThreat(chess: Chess, defenderColor: Color): boolean {
  const kingSq = findKingSquare(chess, defenderColor);
  if (!kingSq) return false;
  const backRank = defenderColor === 'w' ? '1' : '8';
  if (kingSq[1] !== backRank) return false;
  const oppColor: Color = defenderColor === 'w' ? 'b' : 'w';
  // Check pawn shield blocking escape rank
  const escapeRank = defenderColor === 'w' ? 2 : 7;
  const files = 'abcdefgh';
  const kf = files.indexOf(kingSq[0]);
  let blockedCount = 0;
  for (let df = -1; df <= 1; df += 1) {
    const f = kf + df;
    if (f < 0 || f >= 8) {
      blockedCount += 1;
      continue;
    }
    const escPiece = chess.get(`${files[f]}${escapeRank}` as Square);
    if (escPiece && escPiece.color === defenderColor && escPiece.type === 'p') {
      blockedCount += 1;
    }
  }
  if (blockedCount < 2) return false;

  // Check if opponent rook or queen can check on the back rank
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.color !== oppColor) continue;
      if (cell.type !== 'r' && cell.type !== 'q') continue;
      const moves = chess.moves({square: cell.square, verbose: true});
      if (moves.some((m) => m.to[1] === backRank && m.san.includes('#'))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deterministic, offline tactical "Why?" coach explanation derived strictly from
 * real board positions, played move, engine evals, and best-move line (RULE-03).
 */
export function explainMoveDeterministically(params: {
  readonly fenBefore: string;
  readonly fenAfter: string;
  readonly playedUci: string;
  readonly playedSan: string;
  readonly color: PlayerColor;
  readonly evalBeforeCp: number;
  readonly evalAfterCp: number;
  readonly bestMoveSan: string | null;
  readonly centipawnLoss: number;
  readonly mateBefore?: number | null;
}): CoachExplanation | null {
  const {
    fenBefore,
    fenAfter,
    playedUci,
    playedSan,
    color,
    evalBeforeCp,
    evalAfterCp,
    bestMoveSan,
    centipawnLoss,
  } = params;

  if (centipawnLoss < 90 && !(isMateScore(evalBeforeCp) && !isMateScore(evalAfterCp))) {
    return null;
  }

  let before: Chess;
  let after: Chess;
  try {
    before = new Chess(fenBefore);
    after = new Chess(fenAfter);
  } catch {
    return null;
  }

  const mover: Color = color === 'white' ? 'w' : 'b';
  const opp: Color = mover === 'w' ? 'b' : 'w';
  const sideSign = mover === 'w' ? 1 : -1;
  const moverBefore = sideSign * evalBeforeCp;
  const moverAfter = sideSign * evalAfterCp;

  // 1. Missed forced mate
  if (isMateScore(moverBefore) && moverBefore > 0 && !isMateScore(moverAfter)) {
    const ply = Math.max(1, 90_000 - Math.abs(moverBefore));
    const mateIn = Math.max(1, Math.ceil(ply / 2));
    return {
      motif: 'missed_mate',
      summary: bestMoveSan
        ? `Missed forced mate in ${mateIn}; ${bestMoveSan} wins immediately.`
        : `Missed a forced checkmate sequence (mate in ${mateIn}).`,
    };
  }

  // 2. Back-rank mate threat allowed
  if (isBackRankThreat(after, mover)) {
    return {
      motif: 'back_rank',
      summary: `Exposes a back-rank checkmate threat against your king${bestMoveSan ? ` (${bestMoveSan} was safer)` : ''}.`,
    };
  }

  // 3. Hanging piece left undefended after move
  const destSq = playedUci.slice(2, 4) as Square;
  const movedPiece = after.get(destSq);
  if (movedPiece && movedPiece.color === mover && movedPiece.type !== 'k') {
    const attacked = isSquareAttackedBy(after, destSq, opp);
    const defended = isSquareAttackedBy(after, destSq, mover);
    if (attacked && !defended) {
      return {
        motif: 'hanging_piece',
        summary: `Leaves your ${PIECE_NAME[movedPiece.type]} on ${destSq} undefended.`,
      };
    }
  }

  // 4. Check immediate opponent replies for material blunder / fork
  const oppReplies = after.moves({verbose: true});
  let biggestLoss = 0;
  let lostPieceName: string | null = null;
  let forkFound: {sq: Square; piece: PieceSymbol; targets: number} | null = null;

  const matBefore = materialSum(after, mover) - materialSum(after, opp);
  for (const reply of oppReplies.slice(0, 60)) {
    if (reply.captured && reply.captured !== 'p') {
      const targetVal = PIECE_VALUE[reply.captured];
      const attackerVal = PIECE_VALUE[reply.piece];
      const probe = new Chess(after.fen());
      probe.move(reply);
      const recaptured = isSquareAttackedBy(probe, reply.to as Square, mover);
      const netLoss = recaptured ? Math.max(0, targetVal - attackerVal) : targetVal;
      if (netLoss > biggestLoss) {
        biggestLoss = netLoss;
        lostPieceName = PIECE_NAME[reply.captured];
      }
    }
    if (!forkFound && (reply.piece === 'n' || reply.piece === 'q' || reply.piece === 'p' || reply.piece === 'b')) {
      const probe = new Chess(after.fen());
      probe.move(reply);
      const hits = countAttackedValuables(probe, reply.to as Square, mover);
      if (hits.length >= 2) {
        forkFound = {sq: reply.to as Square, piece: reply.piece, targets: hits.length};
      }
    }
  }

  if (forkFound && centipawnLoss >= 140) {
    return {
      motif: 'fork',
      summary: `Allows a ${PIECE_NAME[forkFound.piece]} fork attacking ${forkFound.targets} pieces on ${forkFound.sq}.`,
    };
  }

  if (lostPieceName && biggestLoss >= 3) {
    return {
      motif: 'material_blunder',
      summary: `Drops a ${lostPieceName} (~${biggestLoss} pts) to a direct capture${bestMoveSan ? `; prefer ${bestMoveSan}` : ''}.`,
    };
  }

  // 5. Pin or skewer created against mover
  const pinOrSkewer = detectPinOrSkewer(after, opp, mover);
  if (pinOrSkewer === 'pin') {
    return {
      motif: 'pin',
      summary: `Allows a dangerous pin against a high-value piece or king${bestMoveSan ? ` (${bestMoveSan} avoids it)` : ''}.`,
    };
  }
  if (pinOrSkewer === 'skewer') {
    return {
      motif: 'skewer',
      summary: `Walks into a skewer along an open line${bestMoveSan ? ` (consider ${bestMoveSan})` : ''}.`,
    };
  }

  // 6. Pawn promotion race / opponent promotion threat
  const oppPromoThreat = oppReplies.some((r) => Boolean(r.promotion));
  if (oppPromoThreat) {
    return {
      motif: 'promotion_race',
      summary: `Lets the opponent push a pawn to promotion${bestMoveSan ? `; ${bestMoveSan} holds it` : ''}.`,
    };
  }

  // 7. Bishop pair surrendered
  if (bishopCount(before, mover) === 2 && bishopCount(after, mover) === 1 && centipawnLoss >= 90) {
    return {
      motif: 'bishop_pair',
      summary: `Gives up the bishop pair unnecessarily${bestMoveSan ? `; ${bestMoveSan} keeps more control` : ''}.`,
    };
  }

  // 8. King exposure near center or weakened pawn shield
  const playedWasCapture = playedSan.includes('x');
  if (!playedWasCapture && before.inCheck() === false && after.inCheck() === false) {
    const oppChecks = oppReplies.filter((r) => r.san.includes('+'));
    if (oppChecks.length >= 2) {
      return {
        motif: 'king_exposure',
        summary: `Opens lines around your king, allowing forcing checks${bestMoveSan ? ` (${bestMoveSan} is steadier)` : ''}.`,
      };
    }
  }

  // 9. Recapture / tactical alternative
  if (matBefore < 0 && bestMoveSan && bestMoveSan.includes('x')) {
    return {
      motif: 'better_recapture',
      summary: `Misses a stronger capture (${bestMoveSan}) that recovers key material or tempo.`,
    };
  }

  return {
    motif: 'inaccuracy',
    summary: bestMoveSan
      ? `Loses about ${(centipawnLoss / 100).toFixed(1)} pawns; ${bestMoveSan} keeps stronger coordination.`
      : `Weakens the position by roughly ${(centipawnLoss / 100).toFixed(1)} pawns.`,
  };
}
