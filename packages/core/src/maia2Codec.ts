import {Chess, type PieceSymbol} from 'chess.js';

const FILES = 'abcdefgh';

/**
 * Generates the canonical 1,880-entry UCI move vocabulary used by CSSLab/maia2
 * (after board mirroring to side-to-move perspective).
 */
export function buildMaia2MoveVocabulary(): readonly string[] {
  const moves: string[] = [];
  const seen = new Set<string>();
  const add = (uci: string) => {
    if (!seen.has(uci)) {
      seen.add(uci);
      moves.push(uci);
    }
  };

  for (let fromRank = 0; fromRank < 8; fromRank += 1) {
    for (let fromFile = 0; fromFile < 8; fromFile += 1) {
      const fromSq = `${FILES[fromFile]}${fromRank + 1}`;
      // Orthogonal + diagonal queen rays
      for (let df = -1; df <= 1; df += 1) {
        for (let dr = -1; dr <= 1; dr += 1) {
          if (df === 0 && dr === 0) continue;
          for (let dist = 1; dist < 8; dist += 1) {
            const tf = fromFile + df * dist;
            const tr = fromRank + dr * dist;
            if (tf < 0 || tf >= 8 || tr < 0 || tr >= 8) break;
            const toSq = `${FILES[tf]}${tr + 1}`;
            add(`${fromSq}${toSq}`);
          }
        }
      }
      // Knight jumps
      const knightDeltas = [
        [-2, -1],
        [-2, 1],
        [-1, -2],
        [-1, 2],
        [1, -2],
        [1, 2],
        [2, -1],
        [2, 1],
      ] as const;
      for (const [df, dr] of knightDeltas) {
        const tf = fromFile + df;
        const tr = fromRank + dr;
        if (tf >= 0 && tf < 8 && tr >= 0 && tr < 8) {
          add(`${fromSq}${FILES[tf]}${tr + 1}`);
        }
      }
    }
  }

  // Promotions (only rank 7 -> rank 8 after mirroring to active side perspective)
  const promoPieces = ['q', 'r', 'b', 'n'] as const;
  for (let fromFile = 0; fromFile < 8; fromFile += 1) {
    for (const df of [-1, 0, 1]) {
      const tf = fromFile + df;
      if (tf < 0 || tf >= 8) continue;
      for (const promo of promoPieces) {
        add(`${FILES[fromFile]}7${FILES[tf]}8${promo}`);
      }
    }
  }

  return moves;
}

export const MAIA2_MOVE_VOCAB: readonly string[] = buildMaia2MoveVocabulary();
export const MAIA2_MOVE_INDEX: ReadonlyMap<string, number> = new Map(
  MAIA2_MOVE_VOCAB.map((uci, idx) => [uci, idx]),
);

const PIECE_PLANE_OFFSET: Record<PieceSymbol, number> = {
  p: 0,
  n: 1,
  b: 2,
  r: 3,
  q: 4,
  k: 5,
};

/**
 * Mirrors a square vertically (rank r -> 9 - r) so Black-to-move boards adopt
 * side-to-move perspective identical to python-chess `board.mirror()`.
 */
export function mirrorSquare(sq: string): string {
  const file = sq[0];
  const rank = Number.parseInt(sq[1], 10);
  return `${file}${9 - rank}`;
}

export function mirrorUciMove(uci: string): string {
  const from = mirrorSquare(uci.slice(0, 2));
  const to = mirrorSquare(uci.slice(2, 4));
  const promo = uci.slice(4);
  return `${from}${to}${promo}`;
}

/**
 * Maps a raw Elo rating to Maia-2's 11 discrete strength buckets [0..10].
 */
export function mapEloToMaia2Bin(elo: number): number {
  if (!Number.isFinite(elo) || elo < 1100) return 0;
  if (elo >= 2000) return 10;
  return Math.min(10, Math.max(0, Math.floor((elo - 1000) / 100)));
}

/**
 * Encodes a chess position into Maia-2's [1, 18, 8, 8] float32 CHW tensor
 * (side-to-move mirrored perspective).
 */
export function encodeMaia2BoardTensor(fen: string): {
  readonly data: Float32Array;
  readonly mirrored: boolean;
  readonly legalMovePairs: readonly {readonly canonicalUci: string; readonly realUci: string; readonly san: string; readonly from: string; readonly to: string; readonly promotion?: PieceSymbol}[];
} {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const mirrored = turn === 'b';
  const data = new Float32Array(18 * 8 * 8);
  const board = chess.board(); // [rank8..rank1][fileA..fileH]

  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const piece = board[row]?.[col];
      if (!piece) continue;
      // Convert chess.js row (0 = rank 8, 7 = rank 1) to rank0 = 0..7 (rank 1..8)
      const rank0 = 7 - row;
      const outRank = mirrored ? 7 - rank0 : rank0;
      const isSelf = piece.color === turn;
      const plane = (isSelf ? 0 : 6) + PIECE_PLANE_OFFSET[piece.type];
      data[plane * 64 + outRank * 8 + col] = 1;
    }
  }

  // Plane 12: active-turn bitplane (1.0 in side-to-move mirrored encoding)
  data.fill(1, 12 * 64, 13 * 64);

  // Castling planes [13..16]: self-K, self-Q, opp-K, opp-Q
  const selfCastling = chess.getCastlingRights(turn);
  const oppTurn = turn === 'w' ? 'b' : 'w';
  const oppCastling = chess.getCastlingRights(oppTurn);
  if (selfCastling.k) data.fill(1, 13 * 64, 14 * 64);
  if (selfCastling.q) data.fill(1, 14 * 64, 15 * 64);
  if (oppCastling.k) data.fill(1, 15 * 64, 16 * 64);
  if (oppCastling.q) data.fill(1, 16 * 64, 17 * 64);

  // Plane 17: en passant target square if present
  const ep = fen.split(' ')[3];
  if (ep && ep !== '-' && /^[a-h][1-8]$/.test(ep)) {
    const fileIdx = FILES.indexOf(ep[0]);
    const rankIdx = Number.parseInt(ep[1], 10) - 1;
    const outRank = mirrored ? 7 - rankIdx : rankIdx;
    if (fileIdx >= 0 && outRank >= 0 && outRank < 8) {
      data[17 * 64 + outRank * 8 + fileIdx] = 1;
    }
  }

  const verboseMoves = chess.moves({verbose: true});
  const legalMovePairs = verboseMoves.map((m) => {
    const realUci = `${m.from}${m.to}${m.promotion ?? ''}`;
    const canonicalUci = mirrored ? mirrorUciMove(realUci) : realUci;
    return {
      canonicalUci,
      realUci,
      san: m.san,
      from: m.from,
      to: m.to,
      ...(m.promotion ? {promotion: m.promotion} : {}),
    };
  });

  return {data, mirrored, legalMovePairs};
}

/**
 * Masks raw policy logits over legal moves, computes softmax probabilities,
 * and returns ranked legal candidates (best first).
 */
export function selectLegalMaia2Moves(
  logits: Float32Array | readonly number[],
  legalMovePairs: ReturnType<typeof encodeMaia2BoardTensor>['legalMovePairs'],
): readonly {
  readonly uci: string;
  readonly san: string;
  readonly from: string;
  readonly to: string;
  readonly promotion?: PieceSymbol;
  readonly prob: number;
  readonly logit: number;
}[] {
  const scored = legalMovePairs.map((pair) => {
    const idx = MAIA2_MOVE_INDEX.get(pair.canonicalUci);
    const logit = idx !== undefined && idx < logits.length ? logits[idx] : -1e9;
    return {
      uci: pair.realUci,
      san: pair.san,
      from: pair.from,
      to: pair.to,
      ...(pair.promotion ? {promotion: pair.promotion} : {}),
      logit,
    };
  });

  if (scored.length === 0) {
    return [];
  }

  let maxLogit = -Infinity;
  for (const item of scored) {
    if (item.logit > maxLogit) maxLogit = item.logit;
  }

  let sumExp = 0;
  const exps = scored.map((item) => {
    const e = Math.exp(Math.max(-60, item.logit - maxLogit));
    sumExp += e;
    return e;
  });

  const denom = sumExp > 0 ? sumExp : 1;
  return scored
    .map((item, i) => ({
      uci: item.uci,
      san: item.san,
      from: item.from,
      to: item.to,
      ...(item.promotion ? {promotion: item.promotion} : {}),
      prob: exps[i] / denom,
      logit: item.logit,
    }))
    .sort((a, b) => b.prob - a.prob);
}
