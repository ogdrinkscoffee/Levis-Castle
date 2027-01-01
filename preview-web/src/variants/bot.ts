import type { Color, PieceSymbol } from 'chess.js';
import type { VariantBotTier, VariantRuntimeState } from './registry';
import {
  applyVariantMove,
  computeFogVisibleSquares,
  evaluateVariantOutcome,
  findKingSquare,
  getLegalVariantMoves,
  getVariantTurn,
  oppositeColor,
  parseVariantFen,
  squareToRC,
  type VariantMove,
} from './engine';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

function centerDistance(sq: string): number {
  const f = sq.charCodeAt(0) - 97;
  const r = 8 - Number(sq[1]);
  return Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5)) - 0.5;
}

/**
 * Rule-aware static evaluation from `perspective`'s point of view.
 * Handles all 7 variants without calling standard Stockfish.
 */
function evaluateVariantPosition(state: VariantRuntimeState, perspective: Color): number {
  const outcome = evaluateVariantOutcome(state);
  if (outcome.status === 'checkmate' || outcome.status === 'variant_win') {
    return outcome.winner === perspective ? 100_000 : -100_000;
  }
  if (outcome.status === 'draw') return 0;

  const pos = parseVariantFen(state.fen, state.castlingFiles);
  if (!pos) return 0;

  const enemy = oppositeColor(perspective);
  let score = 0;

  const visible =
    state.variantId === 'fogOfWar' ? computeFogVisibleSquares(state, perspective) : null;

  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const piece = pos.board[r][f];
      if (!piece) continue;
      const sq = `${String.fromCharCode(97 + f)}${8 - r}`;
      if (visible && piece.color === enemy && !visible.has(sq as never)) {
        continue;
      }

      const val = PIECE_VALUES[piece.type];
      const sign = piece.color === perspective ? 1 : -1;

      if (state.variantId === 'antichess') {
        // In Antichess, fewer pieces and lower value are strongly preferred.
        const antiVal = piece.type === 'k' ? 240 : val;
        score -= sign * antiVal;
      } else {
        score += sign * val;
        if (state.variantId === 'horde' && piece.color === 'w' && piece.type === 'p') {
          const rankFromWhite = 7 - r; // 0 on rank 1, 6 on rank 7
          score += sign * rankFromWhite * 18;
          if (rankFromWhite >= 5) score += sign * 75;
        } else if (piece.type === 'p' || piece.type === 'n' || piece.type === 'b') {
          const centerBonus = Math.max(0, 3 - centerDistance(sq)) * 12;
          score += sign * centerBonus;
        }
      }
    }
  }

  // Crazyhouse pocket value (pieces in hand are worth slightly more for drop initiative)
  if (state.variantId === 'crazyhouse') {
    for (const p of ['p', 'n', 'b', 'r', 'q'] as const) {
      score += state.pockets[perspective][p] * PIECE_VALUES[p] * 1.15;
      score -= state.pockets[enemy][p] * PIECE_VALUES[p] * 1.15;
    }
  }

  // Three-Check: strong reward for checks delivered and penalty for checks suffered
  if (state.variantId === 'threeCheck') {
    score += state.checksGiven[perspective] * 480;
    score -= state.checksGiven[enemy] * 480;
  }

  // King of the Hill: reward king proximity to d4/e4/d5/e5
  if (state.variantId === 'koth') {
    const myK = findKingSquare(pos.board, perspective);
    const oppK = findKingSquare(pos.board, enemy);
    if (myK) {
      const [mr, mf] = squareToRC(myK);
      const dist = Math.min(
        Math.max(Math.abs(mr - 3), Math.abs(mf - 3)),
        Math.max(Math.abs(mr - 3), Math.abs(mf - 4)),
        Math.max(Math.abs(mr - 4), Math.abs(mf - 3)),
        Math.max(Math.abs(mr - 4), Math.abs(mf - 4))
      );
      score += (4 - dist) * 160;
    }
    if (oppK) {
      const [or, of] = squareToRC(oppK);
      const dist = Math.min(
        Math.max(Math.abs(or - 3), Math.abs(of - 3)),
        Math.max(Math.abs(or - 3), Math.abs(of - 4)),
        Math.max(Math.abs(or - 4), Math.abs(of - 3)),
        Math.max(Math.abs(or - 4), Math.abs(of - 4))
      );
      score -= (4 - dist) * 160;
    }
  }

  // Atomic: incentivize king proximity attacks & keeping own king surrounded by pawns/clear
  if (state.variantId === 'atomic') {
    const oppK = findKingSquare(pos.board, enemy);
    if (oppK) {
      const [kr, kf] = squareToRC(oppK);
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let df = -2; df <= 2; df += 1) {
          const rr = kr + dr;
          const ff = kf + df;
          if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue;
          const p = pos.board[rr][ff];
          if (p && p.color === perspective && p.type !== 'p') {
            score += 40;
          }
        }
      }
    }
  }

  // Racing Kings: strongly reward advancing own king toward rank 8 and holding back enemy king
  if (state.variantId === 'racingKings') {
    const myK = findKingSquare(pos.board, perspective);
    const oppK = findKingSquare(pos.board, enemy);
    if (myK) {
      const [mr] = squareToRC(myK);
      const rankProgress = 7 - mr; // 0..7
      score += rankProgress * 280 + rankProgress * rankProgress * 35;
    }
    if (oppK) {
      const [or] = squareToRC(oppK);
      const oppProgress = 7 - or;
      score -= oppProgress * 280 + oppProgress * oppProgress * 35;
    }
  }

  // Horde: reward reducing White's piece count when playing Black
  if (state.variantId === 'horde') {
    let whiteCount = 0;
    for (let r = 0; r < 8; r += 1) {
      for (let f = 0; f < 8; f += 1) {
        if (pos.board[r][f]?.color === 'w') whiteCount += 1;
      }
    }
    const hordeScore = (36 - whiteCount) * 45;
    score += perspective === 'b' ? hordeScore : -hordeScore;
  }

  return score;
}

function quickMovePriority(mv: VariantMove, variantId: VariantRuntimeState['variantId']): number {
  let p = 0;
  if (mv.san.includes('#')) return 10_000;
  if (variantId === 'racingKings' && mv.san.startsWith('K')) {
    const fromRank = Number(mv.from[1]);
    const toRank = Number(mv.to[1]);
    if (toRank === 8) return 9_500;
    p += (toRank - fromRank) * 260 + toRank * 40;
  }
  if (variantId === 'horde') {
    const toRank = Number(mv.to[1]);
    const fromRank = Number(mv.from[1]);
    if (toRank > fromRank) p += (toRank - fromRank) * 30;
  }
  if (mv.captured) {
    p += variantId === 'antichess' ? 200 : PIECE_VALUES[mv.captured];
  }
  if (mv.san.includes('+')) p += variantId === 'threeCheck' ? 800 : 180;
  if (mv.promotion) p += PIECE_VALUES[mv.promotion];
  if (mv.dropPiece) p += PIECE_VALUES[mv.dropPiece] * 0.4;
  if (mv.isCastle) p += 120;
  return p;
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Selects a legal move for the built-in heuristic variant bot.
 * Guaranteed fast & bounded so the main thread never stutters even on mobile.
 */
export function chooseVariantBotMove(
  state: VariantRuntimeState,
  tier: VariantBotTier = 'club',
  seedSalt = ''
): VariantMove | null {
  const legal = getLegalVariantMoves(state);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const myColor = getVariantTurn(state);

  // Sort candidates and cap branching factor for huge Crazyhouse/Chess960 nodes
  const sorted = [...legal].sort(
    (a, b) => quickMovePriority(b, state.variantId) - quickMovePriority(a, state.variantId)
  );
  const maxRootCandidates =
    tier === 'strong' ? 28 : tier === 'club' ? 24 : 20;
  const candidates = sorted.slice(0, maxRootCandidates);

  const scored: Array<{ move: VariantMove; score: number }> = [];

  for (const mv of candidates) {
    const res = applyVariantMove(state, {
      from: mv.from,
      to: mv.to,
      promotion: mv.promotion,
      dropPiece: mv.dropPiece,
    });
    if (!res) continue;

    // Immediate win shortcut
    if (
      (res.outcome.status === 'checkmate' || res.outcome.status === 'variant_win') &&
      res.outcome.winner === myColor
    ) {
      return mv;
    }

    let score = evaluateVariantPosition(res.nextState, myColor);

    // For 'strong' tier, evaluate opponent's best reply (bounded 2-ply search)
    if (tier === 'strong' && res.outcome.status === 'ongoing') {
      const oppLegal = getLegalVariantMoves(res.nextState)
        .sort(
          (a, b) =>
            quickMovePriority(b, state.variantId) - quickMovePriority(a, state.variantId)
        )
        .slice(0, 12);

      if (oppLegal.length > 0) {
        let worstReply = Infinity;
        for (const reply of oppLegal) {
          const r2 = applyVariantMove(res.nextState, {
            from: reply.from,
            to: reply.to,
            promotion: reply.promotion,
            dropPiece: reply.dropPiece,
          });
          if (!r2) continue;
          const replyScore = evaluateVariantPosition(r2.nextState, myColor);
          if (replyScore < worstReply) worstReply = replyScore;
        }
        if (Number.isFinite(worstReply)) {
          score = worstReply;
        }
      }
    }

    // Add gentle deterministic tie-breaker / variety jitter based on difficulty tier
    const noiseAmp = tier === 'easy' ? 420 : tier === 'club' ? 95 : 18;
    const jitter = (deterministicHash(`${state.fen}:${mv.uci}:${seedSalt}`) - 0.5) * noiseAmp;
    scored.push({ move: mv, score: score + jitter });
  }

  if (scored.length === 0) return legal[0];
  scored.sort((a, b) => b.score - a.score);

  if (tier === 'easy' && scored.length >= 3) {
    const pick = Math.floor(deterministicHash(`${state.fen}:pick:${seedSalt}`) * 3);
    return scored[Math.min(pick, scored.length - 1)].move;
  }

  return scored[0].move;
}
