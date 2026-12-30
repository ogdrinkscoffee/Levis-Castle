import {Chess, type Color, type PieceSymbol, type Square} from 'chess.js';
import {
  err,
  makeAppError,
  ok,
  type AppError,
  type PlayerColor,
  type Result,
} from '../../contracts/src/index.ts';

export const MAX_FEN_LENGTH = 160;
export const EMPTY_BOARD_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';
export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface CastlingRights {
  readonly K: boolean;
  readonly Q: boolean;
  readonly k: boolean;
  readonly q: boolean;
}

export interface EditableBoardState {
  readonly grid: readonly (readonly ({readonly type: PieceSymbol; readonly color: Color} | null)[])[];
  readonly turn: PlayerColor;
  readonly castling: CastlingRights;
  readonly enPassant: Square | null;
  readonly halfmove: number;
  readonly fullmove: number;
}

const VALID_PIECE_CHARS = new Set(['p', 'n', 'b', 'r', 'q', 'k', 'P', 'N', 'B', 'R', 'Q', 'K']);
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function parseFenIntoEditableState(rawFen: string): Result<EditableBoardState, AppError> {
  if (typeof rawFen !== 'string') {
    return err(makeAppError('VALIDATION_ERROR', 'FEN must be a text string.', false));
  }
  const trimmed = rawFen.trim();
  if (trimmed.length === 0) {
    return err(makeAppError('VALIDATION_ERROR', 'Please enter a FEN string.', false));
  }
  if (trimmed.length > MAX_FEN_LENGTH) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        `FEN exceeds the maximum allowed length (${MAX_FEN_LENGTH} characters).`,
        false,
      ),
    );
  }
  if (/[\x00-\x1f\x7f<>]/.test(trimmed)) {
    return err(makeAppError('VALIDATION_ERROR', 'FEN contains invalid characters.', false));
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length < 2 || parts.length > 6) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        'FEN must contain 2 to 6 space-separated fields (placement, turn, castling, en passant, halfmove, fullmove).',
        false,
      ),
    );
  }

  const placement = parts[0];
  const turnField = parts[1];
  const castlingField = parts[2] ?? '-';
  const epField = parts[3] ?? '-';
  const halfmoveStr = parts[4] ?? '0';
  const fullmoveStr = parts[5] ?? '1';

  const ranks = placement.split('/');
  if (ranks.length !== 8) {
    return err(makeAppError('VALIDATION_ERROR', 'FEN board placement must have exactly 8 ranks separated by "/".', false));
  }

  const grid: ({type: PieceSymbol; color: Color} | null)[][] = [];
  let whiteKings = 0;
  let blackKings = 0;
  let whiteKingPos: [number, number] | null = null;
  let blackKingPos: [number, number] | null = null;

  for (let r = 0; r < 8; r += 1) {
    const rankStr = ranks[r];
    const row: ({type: PieceSymbol; color: Color} | null)[] = [];
    for (const ch of rankStr) {
      if (ch >= '1' && ch <= '8') {
        const count = Number(ch);
        for (let k = 0; k < count; k += 1) {
          row.push(null);
        }
      } else if (VALID_PIECE_CHARS.has(ch)) {
        const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
        const type = ch.toLowerCase() as PieceSymbol;
        if (type === 'p' && (r === 0 || r === 7)) {
          return err(
            makeAppError(
              'VALIDATION_ERROR',
              'Pawns cannot be placed on the 1st or 8th rank.',
              false,
            ),
          );
        }
        if (type === 'k') {
          if (color === 'w') {
            whiteKings += 1;
            whiteKingPos = [r, row.length];
          } else {
            blackKings += 1;
            blackKingPos = [r, row.length];
          }
        }
        row.push({type, color});
      } else {
        return err(
          makeAppError(
            'VALIDATION_ERROR',
            `Unexpected character "${ch}" in FEN rank ${8 - r}.`,
            false,
          ),
        );
      }
    }
    if (row.length !== 8) {
      return err(
        makeAppError(
          'VALIDATION_ERROR',
          `Rank ${8 - r} has ${row.length} squares instead of 8.`,
          false,
        ),
      );
    }
    grid.push(row);
  }

  if (whiteKings !== 1 || blackKings !== 1) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        `Each side must have exactly 1 king (found ${whiteKings} White, ${blackKings} Black).`,
        false,
      ),
    );
  }

  if (whiteKingPos && blackKingPos) {
    const dr = Math.abs(whiteKingPos[0] - blackKingPos[0]);
    const df = Math.abs(whiteKingPos[1] - blackKingPos[1]);
    if (dr <= 1 && df <= 1) {
      return err(
        makeAppError('VALIDATION_ERROR', 'Kings cannot occupy adjacent squares.', false),
      );
    }
  }

  if (turnField !== 'w' && turnField !== 'b') {
    return err(makeAppError('VALIDATION_ERROR', 'Active turn must be "w" or "b".', false));
  }

  if (castlingField !== '-' && !/^[KQkq]{1,4}$/.test(castlingField)) {
    return err(makeAppError('VALIDATION_ERROR', 'Invalid castling rights field.', false));
  }
  const castling: CastlingRights = {
    K: castlingField.includes('K'),
    Q: castlingField.includes('Q'),
    k: castlingField.includes('k'),
    q: castlingField.includes('q'),
  };

  let enPassant: Square | null = null;
  if (epField !== '-') {
    if (!/^[a-h][36]$/.test(epField)) {
      return err(
        makeAppError('VALIDATION_ERROR', 'En passant target must be "-" or a square on rank 3 or 6.', false),
      );
    }
    enPassant = epField as Square;
  }

  const halfmove = /^\d+$/.test(halfmoveStr) ? Math.min(200, Number(halfmoveStr)) : NaN;
  const fullmove = /^\d+$/.test(fullmoveStr) ? Number(fullmoveStr) : NaN;
  if (Number.isNaN(halfmove) || Number.isNaN(fullmove) || fullmove < 1) {
    return err(makeAppError('VALIDATION_ERROR', 'Halfmove and fullmove counters must be valid integers.', false));
  }

  // Verify legality with chess.js AND confirm side to move cannot capture opponent king.
  const canonical = serializeEditableState({
    grid,
    turn: turnField === 'w' ? 'white' : 'black',
    castling,
    enPassant,
    halfmove,
    fullmove,
  });

  try {
    const chess = new Chess(canonical);
    // Flip turn temporarily in placement check: verify opponent king is NOT already attacked by side-to-move.
    const opponentColor: Color = turnField === 'w' ? 'b' : 'w';
    const oppKingSquare = (opponentColor === 'w' ? whiteKingPos : blackKingPos);
    if (oppKingSquare) {
      const sq = `${FILES[oppKingSquare[1]]}${8 - oppKingSquare[0]}` as Square;
      if (chess.isAttacked(sq, turnField as Color)) {
        return err(
          makeAppError(
            'VALIDATION_ERROR',
            'Illegal position: the side to move could immediately capture the opponent king.',
            false,
          ),
        );
      }
    }
  } catch (cause) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        'Position is not a legal chess FEN.',
        false,
        cause instanceof Error ? cause.message : String(cause),
      ),
    );
  }

  return ok({
    grid,
    turn: turnField === 'w' ? 'white' : 'black',
    castling,
    enPassant,
    halfmove,
    fullmove,
  });
}

export function serializeEditableState(state: EditableBoardState): string {
  const rankStrings: string[] = [];
  for (let r = 0; r < 8; r += 1) {
    let empty = 0;
    let line = '';
    for (let f = 0; f < 8; f += 1) {
      const cell = state.grid[r][f];
      if (!cell) {
        empty += 1;
      } else {
        if (empty > 0) {
          line += String(empty);
          empty = 0;
        }
        line += cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
      }
    }
    if (empty > 0) {
      line += String(empty);
    }
    rankStrings.push(line);
  }

  let castlingStr = '';
  if (state.castling.K) castlingStr += 'K';
  if (state.castling.Q) castlingStr += 'Q';
  if (state.castling.k) castlingStr += 'k';
  if (state.castling.q) castlingStr += 'q';
  if (!castlingStr) castlingStr = '-';

  return `${rankStrings.join('/')} ${state.turn === 'white' ? 'w' : 'b'} ${castlingStr} ${state.enPassant ?? '-'} ${state.halfmove} ${state.fullmove}`;
}

export function createEmptyEditableState(): EditableBoardState {
  return {
    grid: Array.from({length: 8}, () => Array.from({length: 8}, () => null)),
    turn: 'white',
    castling: {K: false, Q: false, k: false, q: false},
    enPassant: null,
    halfmove: 0,
    fullmove: 1,
  };
}

export function createStartingEditableState(): EditableBoardState {
  const parsed = parseFenIntoEditableState(STARTING_FEN);
  if (!parsed.ok) {
    throw new Error('Built-in starting FEN must be valid.');
  }
  return parsed.value;
}

export function setEditableSquare(
  state: EditableBoardState,
  square: Square,
  piece: {readonly type: PieceSymbol; readonly color: Color} | null,
): EditableBoardState {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = 8 - Number(square[1]);
  const nextGrid = state.grid.map((row, r) =>
    r === rankIdx ? row.map((cell, f) => (f === fileIdx ? piece : cell)) : row,
  );
  return {
    ...state,
    grid: nextGrid,
  };
}

export function getAttackedSquaresForColor(fen: string, attackerColor: PlayerColor): Set<Square> {
  const attacked = new Set<Square>();
  try {
    const chess = new Chess(fen);
    const color: Color = attackerColor === 'white' ? 'w' : 'b';
    for (let r = 0; r < 8; r += 1) {
      for (let f = 0; f < 8; f += 1) {
        const sq = `${FILES[f]}${8 - r}` as Square;
        if (chess.isAttacked(sq, color)) {
          attacked.add(sq);
        }
      }
    }
  } catch {
    return attacked;
  }
  return attacked;
}
