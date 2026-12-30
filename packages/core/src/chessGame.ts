import {Chess, type Color, type Move, type PieceSymbol, type Square} from 'chess.js';
import type {GameResult, PlayerColor} from '../../contracts/src/index.ts';

export interface BoardSquare {
  readonly square: Square;
  readonly piece: {
    readonly type: PieceSymbol;
    readonly color: Color;
  } | null;
}

export interface MoveRecord {
  readonly san: string;
  readonly uci: string;
  readonly from: Square;
  readonly to: Square;
  readonly color: Color;
  readonly piece: PieceSymbol;
  readonly captured?: PieceSymbol;
  readonly promotion?: PieceSymbol;
  readonly fenAfter: string;
}

export interface MovePair {
  readonly moveNumber: number;
  readonly white: MoveRecord | null;
  readonly black: MoveRecord | null;
}

export interface CapturedMaterial {
  readonly whiteCaptured: readonly PieceSymbol[];
  readonly blackCaptured: readonly PieceSymbol[];
  readonly whiteAdvantage: number;
}

export type OutcomeReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient_material'
  | 'threefold_repetition'
  | 'fifty_move_rule'
  | 'draw'
  | 'ongoing';

export interface GameOutcome {
  readonly isOver: boolean;
  readonly result: GameResult;
  readonly reason: OutcomeReason;
}

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const STARTING_COUNTS: Record<Exclude<PieceSymbol, 'k'>, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const PIECE_SORT_ORDER: readonly Exclude<PieceSymbol, 'k'>[] = ['q', 'r', 'b', 'n', 'p'];

export function colorToPlayerColor(color: Color): PlayerColor {
  return color === 'w' ? 'white' : 'black';
}

export function playerColorToColor(color: PlayerColor): Color {
  return color === 'white' ? 'w' : 'b';
}

export function moveToUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function parseUci(uci: string): {from: Square; to: Square; promotion?: PieceSymbol} | null {
  const trimmed = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(trimmed)) {
    return null;
  }
  const from = trimmed.slice(0, 2) as Square;
  const to = trimmed.slice(2, 4) as Square;
  const promotion = trimmed.length === 5 ? (trimmed[4] as PieceSymbol) : undefined;
  return promotion ? {from, to, promotion} : {from, to};
}

export function extractBoardMatrix(fen: string): readonly (readonly BoardSquare[])[] {
  const chess = new Chess(fen);
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
  const raw = chess.board();
  return raw.map((row, rankIdx) => {
    const rank = 8 - rankIdx;
    return row.map((cell, fileIdx) => {
      const square = `${files[fileIdx]}${rank}` as Square;
      return {
        square,
        piece: cell ? {type: cell.type, color: cell.color} : null,
      };
    });
  });
}

export function getLegalMovesFrom(fen: string, from: Square): readonly Move[] {
  const chess = new Chess(fen);
  return chess.moves({square: from, verbose: true});
}

export function getLegalTargetSquares(fen: string, from: Square): readonly Square[] {
  return getLegalMovesFrom(fen, from).map((m) => m.to);
}

export function isPromotionMove(fen: string, from: Square, to: Square): boolean {
  return getLegalMovesFrom(fen, from).some((m) => m.to === to && Boolean(m.promotion));
}

export function getKingInCheckSquare(fen: string): Square | null {
  const chess = new Chess(fen);
  if (!chess.inCheck()) {
    return null;
  }
  const turn = chess.turn();
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const cell = board[r][f];
      if (cell && cell.type === 'k' && cell.color === turn) {
        return `${files[f]}${8 - r}` as Square;
      }
    }
  }
  return null;
}

export function getGameOutcome(fen: string, historyPgn?: string): GameOutcome {
  const chess = new Chess();
  if (historyPgn && historyPgn.trim().length > 0) {
    try {
      chess.loadPgn(historyPgn);
    } catch {
      chess.load(fen);
    }
  } else {
    chess.load(fen);
  }

  if (chess.isCheckmate()) {
    // The side to move has been checkmated, so the opponent won.
    return {
      isOver: true,
      result: chess.turn() === 'w' ? 'black' : 'white',
      reason: 'checkmate',
    };
  }
  if (chess.isStalemate()) {
    return {isOver: true, result: 'draw', reason: 'stalemate'};
  }
  if (chess.isInsufficientMaterial()) {
    return {isOver: true, result: 'draw', reason: 'insufficient_material'};
  }
  if (chess.isThreefoldRepetition()) {
    return {isOver: true, result: 'draw', reason: 'threefold_repetition'};
  }
  if (chess.isDraw()) {
    return {isOver: true, result: 'draw', reason: 'fifty_move_rule'};
  }
  return {isOver: false, result: 'none', reason: 'ongoing'};
}

export function applyMoveFromFen(
  fen: string,
  from: Square,
  to: Square,
  promotion?: PieceSymbol,
): {move: Move; fenAfter: string} | null {
  const chess = new Chess(fen);
  try {
    const move = chess.move({from, to, promotion});
    return {move, fenAfter: chess.fen()};
  } catch {
    return null;
  }
}

export function applyUciMove(fen: string, uci: string): {move: Move; fenAfter: string} | null {
  const parsed = parseUci(uci);
  if (!parsed) {
    return null;
  }
  return applyMoveFromFen(fen, parsed.from, parsed.to, parsed.promotion);
}

export function buildPgnAndRecords(moves: readonly string[], startFen?: string): {
  pgn: string;
  fen: string;
  records: readonly MoveRecord[];
} {
  const chess = startFen ? new Chess(startFen) : new Chess();
  const records: MoveRecord[] = [];
  for (const uci of moves) {
    const parsed = parseUci(uci);
    if (!parsed) {
      break;
    }
    const move = chess.move({
      from: parsed.from,
      to: parsed.to,
      promotion: parsed.promotion,
    });
    records.push({
      san: move.san,
      uci: moveToUci(move),
      from: move.from,
      to: move.to,
      color: move.color,
      piece: move.piece,
      ...(move.captured ? {captured: move.captured} : {}),
      ...(move.promotion ? {promotion: move.promotion} : {}),
      fenAfter: chess.fen(),
    });
  }
  return {
    pgn: chess.pgn(),
    fen: chess.fen(),
    records,
  };
}

export function extractMovesFromPgn(pgn: string): {
  records: readonly MoveRecord[];
  fen: string;
  startFen: string;
} {
  const chess = new Chess();
  if (pgn.trim().length > 0) {
    chess.loadPgn(pgn);
  }
  const headers = chess.getHeaders();
  const startFen = headers.FEN && headers.FEN.trim().length > 0 ? headers.FEN.trim() : INITIAL_FEN;
  const verboseMoves = chess.history({verbose: true});
  const replay = new Chess(startFen);
  const records: MoveRecord[] = [];
  for (const move of verboseMoves) {
    replay.move(move.san);
    records.push({
      san: move.san,
      uci: moveToUci(move),
      from: move.from,
      to: move.to,
      color: move.color,
      piece: move.piece,
      ...(move.captured ? {captured: move.captured} : {}),
      ...(move.promotion ? {promotion: move.promotion} : {}),
      fenAfter: replay.fen(),
    });
  }
  return {records, fen: replay.fen(), startFen};
}

export function formatMovePairs(records: readonly MoveRecord[]): readonly MovePair[] {
  const pairs: MovePair[] = [];
  for (let i = 0; i < records.length; i += 2) {
    pairs.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: records[i] ?? null,
      black: records[i + 1] ?? null,
    });
  }
  return pairs;
}

export function computeCapturedMaterial(fen: string): CapturedMaterial {
  const chess = new Chess(fen);
  const counts: Record<Color, Record<Exclude<PieceSymbol, 'k'>, number>> = {
    w: {q: 0, r: 0, b: 0, n: 0, p: 0},
    b: {q: 0, r: 0, b: 0, n: 0, p: 0},
  };
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.type !== 'k') {
        counts[cell.color][cell.type] += 1;
      }
    }
  }

  const whiteCaptured: PieceSymbol[] = [];
  const blackCaptured: PieceSymbol[] = [];
  let whiteMaterial = 0;
  let blackMaterial = 0;

  for (const piece of PIECE_SORT_ORDER) {
    whiteMaterial += counts.w[piece] * PIECE_VALUES[piece];
    blackMaterial += counts.b[piece] * PIECE_VALUES[piece];
    const missingBlack = Math.max(0, STARTING_COUNTS[piece] - counts.b[piece]);
    const missingWhite = Math.max(0, STARTING_COUNTS[piece] - counts.w[piece]);
    for (let i = 0; i < missingBlack; i += 1) {
      whiteCaptured.push(piece);
    }
    for (let i = 0; i < missingWhite; i += 1) {
      blackCaptured.push(piece);
    }
  }

  return {
    whiteCaptured,
    blackCaptured,
    whiteAdvantage: whiteMaterial - blackMaterial,
  };
}

export function getTurnColor(fen: string): PlayerColor {
  const parts = fen.split(' ');
  return parts[1] === 'b' ? 'black' : 'white';
}

export const INITIAL_FEN = new Chess().fen();
