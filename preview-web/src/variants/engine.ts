import { Chess, DEFAULT_POSITION, type Color, type PieceSymbol, type Square } from 'chess.js';
import type { PlayedMoveRecord, ValidationResult } from '../core/chessEngine';
import {
  emptyPocket,
  getVariantConfig,
  HILL_SQUARES,
  isDroppablePiece,
  parseVariantIdFromPgnTag,
  type DroppablePiece,
  type VariantCastlingFiles,
  type VariantId,
  type VariantRuntimeState,
} from './registry';

export const RACING_KINGS_START_FEN = '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ w - - 0 1';
export const HORDE_START_FEN =
  'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP w kq - 0 1';

export interface VariantPiece {
  readonly color: Color;
  readonly type: PieceSymbol;
}

export type VariantBoard = Array<Array<VariantPiece | null>>;

export interface VariantMove {
  readonly from: Square;
  readonly to: Square;
  readonly promotion?: PieceSymbol;
  readonly dropPiece?: DroppablePiece;
  readonly captured?: PieceSymbol;
  readonly isEnPassant?: boolean;
  readonly isCastle?: 'kingside' | 'queenside';
  readonly castleRookFrom?: Square;
  readonly castleRookTo?: Square;
  readonly uci: string;
  readonly san: string;
  readonly blastSquares?: Square[];
}

export type VariantOutcome =
  | { status: 'ongoing' }
  | { status: 'checkmate'; winner: Color; reason: string }
  | { status: 'draw'; reason: string }
  | { status: 'variant_win'; winner: Color; reason: string };

export interface ParsedVariantPosition {
  board: VariantBoard;
  turn: Color;
  castlingFiles: VariantCastlingFiles;
  enPassantSquare: Square | null;
  halfmoveClock: number;
  fullmoveNumber: number;
}

export interface VariantMoveResult {
  readonly nextState: VariantRuntimeState;
  readonly move: VariantMove;
  readonly outcome: VariantOutcome;
  readonly givesCheck: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const PROMO_STD: readonly PieceSymbol[] = ['q', 'r', 'b', 'n'];
const PROMO_ANTI: readonly PieceSymbol[] = ['q', 'r', 'b', 'n', 'k'];

const KNIGHT_DELTAS: readonly [number, number][] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const BISHOP_DIRS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const ROOK_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const KING_DELTAS: readonly [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

export function squareToRC(sq: Square): [number, number] {
  const f = sq.charCodeAt(0) - 97;
  const r = 8 - Number(sq[1]);
  return [r, f];
}

export function rcToSquare(r: number, f: number): Square {
  return `${FILES[f]}${8 - r}` as Square;
}

export function inBounds(r: number, f: number): boolean {
  return r >= 0 && r < 8 && f >= 0 && f < 8;
}

export function oppositeColor(c: Color): Color {
  return c === 'w' ? 'b' : 'w';
}

export function cloneBoard(board: VariantBoard): VariantBoard {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

/**
 * Generates the exact Chess960 / Fischer Random starting position using
 * Reinhard Scharnagl's SP numbering (0–959). SP #518 === standard chess.
 */
export function generateChess960BackRank(index: number): string {
  const sp = ((Math.floor(index) % 960) + 960) % 960;
  const rank: (string | null)[] = Array(8).fill(null);

  const n1 = Math.floor(sp / 4);
  const b1 = sp % 4;
  rank[b1 * 2 + 1] = 'b'; // dark-squared bishop (files 1,3,5,7 on rank 8)

  const n2 = Math.floor(n1 / 4);
  const b2 = n1 % 4;
  rank[b2 * 2] = 'b'; // light-squared bishop (files 0,2,4,6 on rank 8)

  const n3 = Math.floor(n2 / 6);
  const q = n2 % 6;
  let emptyIdx = 0;
  for (let i = 0; i < 8; i += 1) {
    if (rank[i] === null) {
      if (emptyIdx === q) {
        rank[i] = 'q';
        break;
      }
      emptyIdx += 1;
    }
  }

  const knightTable: readonly [number, number][] = [
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
    [1, 2],
    [1, 3],
    [1, 4],
    [2, 3],
    [2, 4],
    [3, 4],
  ];
  const [kn1, kn2] = knightTable[n3 % 10];
  const emptiesForKnights: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    if (rank[i] === null) emptiesForKnights.push(i);
  }
  rank[emptiesForKnights[kn1]] = 'n';
  rank[emptiesForKnights[kn2]] = 'n';

  const remaining: number[] = [];
  for (let i = 0; i < 8; i += 1) {
    if (rank[i] === null) remaining.push(i);
  }
  rank[remaining[0]] = 'r';
  rank[remaining[1]] = 'k';
  rank[remaining[2]] = 'r';

  return rank.join('');
}

export function randomChess960Index(): number {
  return Math.floor(Math.random() * 960);
}

export function buildChess960Position(index: number): {
  index: number;
  fen: string;
  castlingFiles: VariantCastlingFiles;
} {
  const sp = ((Math.floor(index) % 960) + 960) % 960;
  const blackBack = generateChess960BackRank(sp);
  const whiteBack = blackBack.toUpperCase();
  const r1 = blackBack.indexOf('r');
  const r2 = blackBack.lastIndexOf('r');
  const castlingLetters =
    `${FILES[r2].toUpperCase()}${FILES[r1].toUpperCase()}${FILES[r2]}${FILES[r1]}`;
  return {
    index: sp,
    fen: `${blackBack}/pppppppp/8/8/8/8/PPPPPPPP/${whiteBack} w ${castlingLetters} - 0 1`,
    castlingFiles: {
      whiteQ: r1,
      whiteK: r2,
      blackQ: r1,
      blackK: r2,
    },
  };
}

/**
 * Safely parses any 8x8 variant FEN (including kingless Atomic/Antichess
 * positions and Chess960 shredder castling letters like HAha / AHah).
 */
export function parseVariantFen(
  fen: string,
  overrideCastlingFiles?: VariantCastlingFiles
): ParsedVariantPosition | null {
  if (typeof fen !== 'string') return null;
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 2) return null;

  const ranks = parts[0].split('/');
  if (ranks.length !== 8) return null;

  const board: VariantBoard = [];
  for (let r = 0; r < 8; r += 1) {
    const row: Array<VariantPiece | null> = [];
    for (const ch of ranks[r]) {
      if (ch >= '1' && ch <= '8') {
        const count = Number(ch);
        for (let k = 0; k < count; k += 1) row.push(null);
      } else if ('pnbrqkPNBRQK'.includes(ch)) {
        row.push({
          color: ch === ch.toUpperCase() ? 'w' : 'b',
          type: ch.toLowerCase() as PieceSymbol,
        });
      } else {
        return null;
      }
    }
    if (row.length !== 8) return null;
    board.push(row);
  }

  const turn: Color = parts[1] === 'b' ? 'b' : 'w';
  const castlingStr = parts[2] ?? '-';
  const epStr = parts[3] ?? '-';
  const enPassantSquare = /^[a-h][2367]$/.test(epStr) ? (epStr as Square) : null;
  const halfmoveClock = Math.max(0, Math.floor(Number(parts[4] ?? 0) || 0));
  const fullmoveNumber = Math.max(1, Math.floor(Number(parts[5] ?? 1) || 1));

  let castlingFiles: VariantCastlingFiles;
  if (overrideCastlingFiles) {
    castlingFiles = { ...overrideCastlingFiles };
  } else {
    castlingFiles = { whiteK: null, whiteQ: null, blackK: null, blackQ: null };
    if (castlingStr !== '-') {
      const findKingFile = (rowIdx: number, color: Color): number => {
        for (let f = 0; f < 8; f += 1) {
          const cell = board[rowIdx][f];
          if (cell && cell.color === color && cell.type === 'k') return f;
        }
        return -1;
      };
      const wkFile = findKingFile(7, 'w');
      const bkFile = findKingFile(0, 'b');
      for (const ch of castlingStr) {
        if (ch === 'K') {
          for (let f = 7; f > wkFile && f >= 0; f -= 1) {
            const p = board[7][f];
            if (p && p.color === 'w' && p.type === 'r') {
              castlingFiles.whiteK = f;
              break;
            }
          }
        } else if (ch === 'Q') {
          for (let f = 0; f < wkFile; f += 1) {
            const p = board[7][f];
            if (p && p.color === 'w' && p.type === 'r') {
              castlingFiles.whiteQ = f;
              break;
            }
          }
        } else if (ch === 'k') {
          for (let f = 7; f > bkFile && f >= 0; f -= 1) {
            const p = board[0][f];
            if (p && p.color === 'b' && p.type === 'r') {
              castlingFiles.blackK = f;
              break;
            }
          }
        } else if (ch === 'q') {
          for (let f = 0; f < bkFile; f += 1) {
            const p = board[0][f];
            if (p && p.color === 'b' && p.type === 'r') {
              castlingFiles.blackQ = f;
              break;
            }
          }
        } else if (ch >= 'A' && ch <= 'H' && wkFile >= 0) {
          const f = ch.charCodeAt(0) - 65;
          if (f > wkFile) castlingFiles.whiteK = f;
          else if (f < wkFile) castlingFiles.whiteQ = f;
        } else if (ch >= 'a' && ch <= 'h' && bkFile >= 0) {
          const f = ch.charCodeAt(0) - 97;
          if (f > bkFile) castlingFiles.blackK = f;
          else if (f < bkFile) castlingFiles.blackQ = f;
        }
      }
    }
  }

  return {
    board,
    turn,
    castlingFiles,
    enPassantSquare,
    halfmoveClock,
    fullmoveNumber,
  };
}

export function serializeVariantFen(
  pos: ParsedVariantPosition,
  variantId: VariantId
): string {
  const ranks: string[] = [];
  for (let r = 0; r < 8; r += 1) {
    let line = '';
    let empties = 0;
    for (let f = 0; f < 8; f += 1) {
      const cell = pos.board[r][f];
      if (!cell) {
        empties += 1;
      } else {
        if (empties > 0) {
          line += String(empties);
          empties = 0;
        }
        line += cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
      }
    }
    if (empties > 0) line += String(empties);
    ranks.push(line);
  }

  let castlingStr = '';
  const cf = pos.castlingFiles;
  if (variantId === 'chess960') {
    if (cf.whiteK !== null) castlingStr += FILES[cf.whiteK].toUpperCase();
    if (cf.whiteQ !== null) castlingStr += FILES[cf.whiteQ].toUpperCase();
    if (cf.blackK !== null) castlingStr += FILES[cf.blackK];
    if (cf.blackQ !== null) castlingStr += FILES[cf.blackQ];
  } else if (variantId !== 'antichess' && variantId !== 'racingKings') {
    if (cf.whiteK !== null) castlingStr += 'K';
    if (cf.whiteQ !== null) castlingStr += 'Q';
    if (cf.blackK !== null) castlingStr += 'k';
    if (cf.blackQ !== null) castlingStr += 'q';
  }
  if (!castlingStr) castlingStr = '-';

  const ep = pos.enPassantSquare ?? '-';
  return `${ranks.join('/')} ${pos.turn} ${castlingStr} ${ep} ${pos.halfmoveClock} ${pos.fullmoveNumber}`;
}

export function isValidVariantFen(fen: string): boolean {
  return parseVariantFen(fen) !== null;
}

export function findKingSquare(board: VariantBoard, color: Color): Square | null {
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const cell = board[r][f];
      if (cell && cell.color === color && cell.type === 'k') {
        return rcToSquare(r, f);
      }
    }
  }
  return null;
}

function countPieces(board: VariantBoard, color: Color): number {
  let count = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      if (board[r][f]?.color === color) count += 1;
    }
  }
  return count;
}

function kingsAreAdjacent(board: VariantBoard): boolean {
  const wk = findKingSquare(board, 'w');
  const bk = findKingSquare(board, 'b');
  if (!wk || !bk) return false;
  const [wr, wf] = squareToRC(wk);
  const [br, bf] = squareToRC(bk);
  return Math.abs(wr - br) <= 1 && Math.abs(wf - bf) <= 1;
}

/**
 * Returns true if square (tr, tf) is attacked by `attacker`.
 * In Atomic, adjacent kings neutralize direct check so kings may touch safely.
 */
export function isSquareAttacked(
  board: VariantBoard,
  target: Square,
  attacker: Color,
  variantId: VariantId
): boolean {
  const [tr, tf] = squareToRC(target);

  // Pawns
  const pawnDir = attacker === 'w' ? 1 : -1;
  const pr = tr + pawnDir;
  if (inBounds(pr, tf - 1)) {
    const p = board[pr][tf - 1];
    if (p && p.color === attacker && p.type === 'p') return true;
  }
  if (inBounds(pr, tf + 1)) {
    const p = board[pr][tf + 1];
    if (p && p.color === attacker && p.type === 'p') return true;
  }

  // Knights
  for (const [dr, df] of KNIGHT_DELTAS) {
    const nr = tr + dr;
    const nf = tf + df;
    if (!inBounds(nr, nf)) continue;
    const p = board[nr][nf];
    if (p && p.color === attacker && p.type === 'n') return true;
  }

  // Bishops / Queens
  for (const [dr, df] of BISHOP_DIRS) {
    let nr = tr + dr;
    let nf = tf + df;
    while (inBounds(nr, nf)) {
      const p = board[nr][nf];
      if (p) {
        if (p.color === attacker && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nf += df;
    }
  }

  // Rooks / Queens
  for (const [dr, df] of ROOK_DIRS) {
    let nr = tr + dr;
    let nf = tf + df;
    while (inBounds(nr, nf)) {
      const p = board[nr][nf];
      if (p) {
        if (p.color === attacker && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nf += df;
    }
  }

  // Kings (in Atomic, kings cannot directly capture each other)
  if (variantId !== 'atomic') {
    for (const [dr, df] of KING_DELTAS) {
      const nr = tr + dr;
      const nf = tf + df;
      if (!inBounds(nr, nf)) continue;
      const p = board[nr][nf];
      if (p && p.color === attacker && p.type === 'k') return true;
    }
  }

  return false;
}

export function isSideInCheck(
  board: VariantBoard,
  side: Color,
  variantId: VariantId
): boolean {
  const cfg = getVariantConfig(variantId);
  if (cfg.checksDisabled) return false;
  const kingSq = findKingSquare(board, side);
  if (!kingSq) return false;
  if (variantId === 'atomic' && kingsAreAdjacent(board)) return false;
  return isSquareAttacked(board, kingSq, oppositeColor(side), variantId);
}

interface RawCandidateMove {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  dropPiece?: DroppablePiece;
  captured?: PieceSymbol;
  isEnPassant?: boolean;
  isCastle?: 'kingside' | 'queenside';
  castleRookFrom?: Square;
  castleRookTo?: Square;
}

function generatePseudoMoves(
  pos: ParsedVariantPosition,
  variantId: VariantId
): RawCandidateMove[] {
  const cfg = getVariantConfig(variantId);
  const side = pos.turn;
  const enemy = oppositeColor(side);
  const moves: RawCandidateMove[] = [];
  const promoList = cfg.allowsKingPromotion ? PROMO_ANTI : PROMO_STD;

  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const piece = pos.board[r][f];
      if (!piece || piece.color !== side) continue;
      const from = rcToSquare(r, f);

      if (piece.type === 'p') {
        const dir = side === 'w' ? -1 : 1;
        const startRank = side === 'w' ? 6 : 1;
        const promoRank = side === 'w' ? 0 : 7;

        const r1 = r + dir;
        if (inBounds(r1, f) && !pos.board[r1][f]) {
          if (r1 === promoRank) {
            for (const promo of promoList) {
              moves.push({ from, to: rcToSquare(r1, f), promotion: promo });
            }
          } else {
            moves.push({ from, to: rcToSquare(r1, f) });
            const r2 = r + dir * 2;
            const canDoubleStep =
              r === startRank || (variantId === 'horde' && side === 'w' && r === 7);
            if (canDoubleStep && inBounds(r2, f) && !pos.board[r2][f]) {
              moves.push({ from, to: rcToSquare(r2, f) });
            }
          }
        }

        for (const df of [-1, 1]) {
          const cf = f + df;
          if (!inBounds(r1, cf)) continue;
          const target = pos.board[r1][cf];
          const to = rcToSquare(r1, cf);
          if (target && target.color === enemy) {
            if (variantId === 'atomic' && target.type === 'k') continue;
            if (!cfg.allowsKingCapture && target.type === 'k') continue;
            if (r1 === promoRank) {
              for (const promo of promoList) {
                moves.push({ from, to, captured: target.type, promotion: promo });
              }
            } else {
              moves.push({ from, to, captured: target.type });
            }
          } else if (pos.enPassantSquare && to === pos.enPassantSquare) {
            moves.push({ from, to, captured: 'p', isEnPassant: true });
          }
        }
      } else if (piece.type === 'n') {
        for (const [dr, df] of KNIGHT_DELTAS) {
          const nr = r + dr;
          const nf = f + df;
          if (!inBounds(nr, nf)) continue;
          const target = pos.board[nr][nf];
          if (target && target.color === side) continue;
          if (target && target.type === 'k' && !cfg.allowsKingCapture) continue;
          moves.push({ from, to: rcToSquare(nr, nf), captured: target?.type });
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs =
          piece.type === 'b'
            ? BISHOP_DIRS
            : piece.type === 'r'
            ? ROOK_DIRS
            : [...BISHOP_DIRS, ...ROOK_DIRS];
        for (const [dr, df] of dirs) {
          let nr = r + dr;
          let nf = f + df;
          while (inBounds(nr, nf)) {
            const target = pos.board[nr][nf];
            if (!target) {
              moves.push({ from, to: rcToSquare(nr, nf) });
            } else {
              if (target.color === enemy && (cfg.allowsKingCapture || target.type !== 'k')) {
                moves.push({ from, to: rcToSquare(nr, nf), captured: target.type });
              }
              break;
            }
            nr += dr;
            nf += df;
          }
        }
      } else if (piece.type === 'k') {
        for (const [dr, df] of KING_DELTAS) {
          const nr = r + dr;
          const nf = f + df;
          if (!inBounds(nr, nf)) continue;
          const target = pos.board[nr][nf];
          if (target && target.color === side) continue;
          if (target && variantId === 'atomic') continue; // King cannot capture in Atomic
          if (target && target.type === 'k' && !cfg.allowsKingCapture) continue;
          moves.push({ from, to: rcToSquare(nr, nf), captured: target?.type });
        }

        // Castling (Standard, Chess960, KotH, Three-Check, Atomic, Crazyhouse, Fog of War)
        if (cfg.castlingMode !== 'none') {
          const homeRank = side === 'w' ? 7 : 0;
          if (r === homeRank) {
            const ksRookFile = side === 'w' ? pos.castlingFiles.whiteK : pos.castlingFiles.blackK;
            const qsRookFile = side === 'w' ? pos.castlingFiles.whiteQ : pos.castlingFiles.blackQ;

            const tryCastle = (sideKind: 'kingside' | 'queenside', rookFile: number | null) => {
              if (rookFile === null) return;
              const rookCell = pos.board[homeRank][rookFile];
              if (!rookCell || rookCell.color !== side || rookCell.type !== 'r') return;
              const kingDestFile = sideKind === 'kingside' ? 6 : 2;
              const rookDestFile = sideKind === 'kingside' ? 5 : 3;

              // Ensure every square traveled by king and rook (excluding their own start squares) is empty
              const minK = Math.min(f, kingDestFile);
              const maxK = Math.max(f, kingDestFile);
              const minR = Math.min(rookFile, rookDestFile);
              const maxR = Math.max(rookFile, rookDestFile);
              for (let cf = Math.min(minK, minR); cf <= Math.max(maxK, maxR); cf += 1) {
                if (cf === f || cf === rookFile) continue;
                if (pos.board[homeRank][cf] !== null) return;
              }

              // Check safety along king path (Fog of War omits check-blocking restriction)
              if (!cfg.checksDisabled) {
                for (let cf = minK; cf <= maxK; cf += 1) {
                  if (isSquareAttacked(pos.board, rcToSquare(homeRank, cf), enemy, variantId)) {
                    return;
                  }
                }
              }

              moves.push({
                from,
                to: rcToSquare(homeRank, kingDestFile),
                isCastle: sideKind,
                castleRookFrom: rcToSquare(homeRank, rookFile),
                castleRookTo: rcToSquare(homeRank, rookDestFile),
              });
            };

            tryCastle('kingside', ksRookFile);
            tryCastle('queenside', qsRookFile);
          }
        }
      }
    }
  }

  return moves;
}

function applyRawToPosition(
  pos: ParsedVariantPosition,
  mv: RawCandidateMove,
  state: VariantRuntimeState
): {
  nextPos: ParsedVariantPosition;
  blastSquares: Square[];
  capturedPiece?: PieceSymbol;
  nextPromoted: Set<Square>;
  nextPockets: { w: VariantRuntimeState['pockets']['w']; b: VariantRuntimeState['pockets']['b'] };
  winnerFromBlast?: Color;
} {
  const board = cloneBoard(pos.board);
  const side = pos.turn;
  const enemy = oppositeColor(side);
  const nextCastling = { ...pos.castlingFiles };
  const nextPromoted = new Set<Square>(state.promotedSquares);
  const nextPockets = {
    w: { ...state.pockets.w },
    b: { ...state.pockets.b },
  };
  const blastSquares: Square[] = [];
  let winnerFromBlast: Color | undefined;
  let epNext: Square | null = null;
  let halfmove = pos.halfmoveClock + 1;
  let capturedPiece = mv.captured;

  const [tr, tf] = squareToRC(mv.to);

  if (mv.dropPiece) {
    board[tr][tf] = { color: side, type: mv.dropPiece };
    nextPockets[side][mv.dropPiece] = Math.max(0, nextPockets[side][mv.dropPiece] - 1);
    if (mv.dropPiece === 'p') halfmove = 0;
    return {
      nextPos: {
        board,
        turn: enemy,
        castlingFiles: nextCastling,
        enPassantSquare: null,
        halfmoveClock: halfmove,
        fullmoveNumber: side === 'b' ? pos.fullmoveNumber + 1 : pos.fullmoveNumber,
      },
      blastSquares,
      nextPromoted,
      nextPockets,
    };
  }

  const [fr, ff] = squareToRC(mv.from);
  const moving = board[fr][ff];
  if (!moving) {
    return {
      nextPos: pos,
      blastSquares,
      nextPromoted,
      nextPockets,
    };
  }

  // Update castling rights when king or rook moves or is captured
  const revokeRookAt = (sq: Square) => {
    const [rr, rf] = squareToRC(sq);
    if (rr === 7) {
      if (nextCastling.whiteK === rf) nextCastling.whiteK = null;
      if (nextCastling.whiteQ === rf) nextCastling.whiteQ = null;
    } else if (rr === 0) {
      if (nextCastling.blackK === rf) nextCastling.blackK = null;
      if (nextCastling.blackQ === rf) nextCastling.blackQ = null;
    }
  };

  if (moving.type === 'k') {
    if (side === 'w') {
      nextCastling.whiteK = null;
      nextCastling.whiteQ = null;
    } else {
      nextCastling.blackK = null;
      nextCastling.blackQ = null;
    }
  } else if (moving.type === 'r') {
    revokeRookAt(mv.from);
  }
  if (capturedPiece) revokeRookAt(mv.to);

  if (moving.type === 'p' || capturedPiece) {
    halfmove = 0;
  }

  if (mv.isCastle && mv.castleRookFrom && mv.castleRookTo) {
    const [rfr, rff] = squareToRC(mv.castleRookFrom);
    const [rtr, rtf] = squareToRC(mv.castleRookTo);
    const rook = board[rfr][rff];
    board[fr][ff] = null;
    board[rfr][rff] = null;
    board[tr][tf] = moving;
    board[rtr][rtf] = rook;
  } else {
    board[fr][ff] = null;

    if (mv.isEnPassant) {
      const capRow = side === 'w' ? tr + 1 : tr - 1;
      board[capRow][tf] = null;
      capturedPiece = 'p';
      nextPromoted.delete(rcToSquare(capRow, tf));
    }

    const wasPromotedMoved = nextPromoted.delete(mv.from);
    const wasTargetPromoted = nextPromoted.delete(mv.to);

    if (capturedPiece && state.variantId === 'crazyhouse') {
      const pocketType: PieceSymbol = wasTargetPromoted ? 'p' : capturedPiece;
      if (isDroppablePiece(pocketType)) {
        nextPockets[side][pocketType] += 1;
      }
    }

    if (mv.promotion) {
      board[tr][tf] = { color: side, type: mv.promotion };
      nextPromoted.add(mv.to);
    } else {
      board[tr][tf] = moving;
      if (wasPromotedMoved) nextPromoted.add(mv.to);
    }

    // Atomic blast on any capture
    if (capturedPiece && state.variantId === 'atomic') {
      blastSquares.push(mv.to);
      board[tr][tf] = null;
      for (const [dr, df] of KING_DELTAS) {
        const nr = tr + dr;
        const nf = tf + df;
        if (!inBounds(nr, nf)) continue;
        const adj = board[nr][nf];
        if (!adj || adj.type === 'p') continue;
        const adjSq = rcToSquare(nr, nf);
        blastSquares.push(adjSq);
        board[nr][nf] = null;
        nextPromoted.delete(adjSq);
        revokeRookAt(adjSq);
      }
      const whiteKingAlive = findKingSquare(board, 'w') !== null;
      const blackKingAlive = findKingSquare(board, 'b') !== null;
      if (!blackKingAlive && whiteKingAlive) winnerFromBlast = 'w';
      else if (!whiteKingAlive && blackKingAlive) winnerFromBlast = 'b';
    }

    // Set en passant square on pawn double push
    if (moving.type === 'p' && Math.abs(tr - fr) === 2) {
      const epRow = (tr + fr) / 2;
      epNext = rcToSquare(epRow, ff);
    }
  }

  return {
    nextPos: {
      board,
      turn: enemy,
      castlingFiles: nextCastling,
      enPassantSquare: epNext,
      halfmoveClock: halfmove,
      fullmoveNumber: side === 'b' ? pos.fullmoveNumber + 1 : pos.fullmoveNumber,
    },
    blastSquares,
    capturedPiece,
    nextPromoted,
    nextPockets,
    winnerFromBlast,
  };
}

function buildMoveSan(
  mv: RawCandidateMove,
  piece: PieceSymbol | null,
  givesCheck: boolean,
  isMate: boolean,
  allLegalRaw?: readonly RawCandidateMove[],
  board?: VariantBoard
): string {
  const suffix = isMate ? '#' : givesCheck ? '+' : '';
  if (mv.dropPiece) {
    return `${mv.dropPiece === 'p' ? '' : mv.dropPiece.toUpperCase()}@${mv.to}${suffix}`;
  }
  if (mv.isCastle === 'kingside') return `O-O${suffix}`;
  if (mv.isCastle === 'queenside') return `O-O-O${suffix}`;
  const pieceLetter = piece && piece !== 'p' ? piece.toUpperCase() : '';
  let disambig = '';
  if (piece && piece !== 'p' && allLegalRaw && board) {
    const conflicts = allLegalRaw.filter((other) => {
      if (other.dropPiece || other.isCastle) return false;
      if (other.to !== mv.to || other.from === mv.from) return false;
      const [or, of] = squareToRC(other.from);
      return board[or][of]?.type === piece;
    });
    if (conflicts.length > 0) {
      const sameFile = conflicts.some((o) => o.from[0] === mv.from[0]);
      const sameRank = conflicts.some((o) => o.from[1] === mv.from[1]);
      if (!sameFile) disambig = mv.from[0];
      else if (!sameRank) disambig = mv.from[1];
      else disambig = mv.from;
    }
  }
  const capturePart = mv.captured ? (piece === 'p' ? `${mv.from[0]}x` : 'x') : '';
  const promoPart = mv.promotion ? `=${mv.promotion.toUpperCase()}` : '';
  return `${pieceLetter}${disambig}${capturePart}${mv.to}${promoPart}${suffix}`;
}

function buildMoveUci(mv: RawCandidateMove): string {
  if (mv.dropPiece) return `${mv.dropPiece.toUpperCase()}@${mv.to}`;
  if (mv.isCastle && mv.castleRookFrom) {
    return `${mv.from}${mv.to}`;
  }
  return `${mv.from}${mv.to}${mv.promotion ?? ''}`;
}

export function createInitialVariantState(
  variantId: VariantId,
  options?: { chess960Index?: number; fen?: string }
): VariantRuntimeState {
  if (options?.fen) {
    const parsed = parseVariantFen(options.fen);
    if (parsed) {
      if (variantId === 'antichess' || variantId === 'racingKings') {
        parsed.castlingFiles = { whiteK: null, whiteQ: null, blackK: null, blackQ: null };
      }
      return {
        variantId,
        fen: serializeVariantFen(parsed, variantId),
        castlingFiles: parsed.castlingFiles,
        pockets: { w: emptyPocket(), b: emptyPocket() },
        checksGiven: { w: 0, b: 0 },
        promotedSquares: [],
        chess960Index: options.chess960Index,
      };
    }
  }

  if (variantId === 'chess960') {
    const sp = options?.chess960Index ?? randomChess960Index();
    const built = buildChess960Position(sp);
    return {
      variantId,
      fen: built.fen,
      castlingFiles: built.castlingFiles,
      pockets: { w: emptyPocket(), b: emptyPocket() },
      checksGiven: { w: 0, b: 0 },
      promotedSquares: [],
      chess960Index: built.index,
    };
  }

  const startFen =
    variantId === 'racingKings'
      ? RACING_KINGS_START_FEN
      : variantId === 'horde'
      ? HORDE_START_FEN
      : DEFAULT_POSITION;
  const parsed = parseVariantFen(startFen)!;
  if (variantId === 'antichess' || variantId === 'racingKings') {
    parsed.castlingFiles = { whiteK: null, whiteQ: null, blackK: null, blackQ: null };
  }
  return {
    variantId,
    fen: serializeVariantFen(parsed, variantId),
    castlingFiles: parsed.castlingFiles,
    pockets: { w: emptyPocket(), b: emptyPocket() },
    checksGiven: { w: 0, b: 0 },
    promotedSquares: [],
  };
}

function computeLegalRawMoves(
  pos: ParsedVariantPosition,
  state: VariantRuntimeState
): RawCandidateMove[] {
  const cfg = getVariantConfig(state.variantId);
  const side = pos.turn;
  const enemy = oppositeColor(side);
  const candidates = generatePseudoMoves(pos, state.variantId);

  // Add Crazyhouse pocket drop candidates onto empty squares
  if (cfg.pocketEnabled) {
    const pocket = state.pockets[side];
    for (const dp of ['q', 'r', 'b', 'n', 'p'] as const) {
      if (pocket[dp] <= 0) continue;
      for (let r = 0; r < 8; r += 1) {
        if (dp === 'p' && (r === 0 || r === 7)) continue;
        for (let f = 0; f < 8; f += 1) {
          if (!pos.board[r][f]) {
            const sq = rcToSquare(r, f);
            candidates.push({ from: sq, to: sq, dropPiece: dp });
          }
        }
      }
    }
  }

  let legalRaw: RawCandidateMove[] = [];
  for (const mv of candidates) {
    const sim = applyRawToPosition(pos, mv, state);
    if (state.variantId === 'atomic') {
      // Cannot blow up your own king
      if (!findKingSquare(sim.nextPos.board, side)) continue;
      // Blowing up enemy king is legal even if own king was in check
      if (!findKingSquare(sim.nextPos.board, enemy)) {
        legalRaw.push(mv);
        continue;
      }
    }
    if (!cfg.checksDisabled && isSideInCheck(sim.nextPos.board, side, state.variantId)) {
      continue;
    }
    if (cfg.forbidsChecking && isSideInCheck(sim.nextPos.board, enemy, state.variantId)) {
      continue;
    }
    legalRaw.push(mv);
  }

  // Antichess: captures are mandatory if any capture exists
  if (cfg.forcedCaptures) {
    const captures = legalRaw.filter((m) => Boolean(m.captured));
    if (captures.length > 0) legalRaw = captures;
  }

  return legalRaw;
}

function hasBlackRank8KingReply(
  pos: ParsedVariantPosition,
  legalRaw: readonly RawCandidateMove[]
): boolean {
  return legalRaw.some((mv) => {
    if (mv.dropPiece || mv.to[1] !== '8') return false;
    const [fr, ff] = squareToRC(mv.from);
    const piece = pos.board[fr][ff];
    return piece?.color === 'b' && piece.type === 'k';
  });
}

export function getLegalVariantMoves(state: VariantRuntimeState): VariantMove[] {
  if (state.variantId === 'standard') {
    const chess = new Chess(state.fen);
    return chess.moves({ verbose: true }).map((m) => ({
      from: m.from,
      to: m.to,
      promotion: m.promotion,
      captured: m.captured,
      isEnPassant: m.flags.includes('e'),
      isCastle: m.flags.includes('k')
        ? 'kingside'
        : m.flags.includes('q')
        ? 'queenside'
        : undefined,
      uci: `${m.from}${m.to}${m.promotion ?? ''}`,
      san: m.san,
    }));
  }

  const pos = parseVariantFen(state.fen, state.castlingFiles);
  if (!pos) return [];
  const cfg = getVariantConfig(state.variantId);
  const side = pos.turn;

  // Already terminal?
  if (state.variantId === 'atomic' || state.variantId === 'fogOfWar') {
    if (!findKingSquare(pos.board, 'w') || !findKingSquare(pos.board, 'b')) return [];
  }
  if (state.variantId === 'antichess') {
    if (countPieces(pos.board, 'w') === 0 || countPieces(pos.board, 'b') === 0) return [];
  }
  if (state.variantId === 'horde') {
    if (countPieces(pos.board, 'w') === 0 || !findKingSquare(pos.board, 'b')) return [];
  }
  if (state.variantId === 'threeCheck') {
    if (state.checksGiven.w >= 3 || state.checksGiven.b >= 3) return [];
  }
  if (state.variantId === 'koth') {
    const wk = findKingSquare(pos.board, 'w');
    const bk = findKingSquare(pos.board, 'b');
    if ((wk && HILL_SQUARES.includes(wk)) || (bk && HILL_SQUARES.includes(bk))) return [];
  }

  let precomputedLegalRaw: RawCandidateMove[] | null = null;
  if (state.variantId === 'racingKings') {
    const wk = findKingSquare(pos.board, 'w');
    const bk = findKingSquare(pos.board, 'b');
    if (!wk || !bk) return [];
    if (wk[1] === '8' && bk[1] === '8') return [];
    if (bk[1] === '8') return [];
    if (wk[1] === '8') {
      if (side === 'w') return [];
      precomputedLegalRaw = computeLegalRawMoves(pos, state);
      if (!hasBlackRank8KingReply(pos, precomputedLegalRaw)) return [];
    }
  }

  const legalRaw = precomputedLegalRaw ?? computeLegalRawMoves(pos, state);

  return legalRaw.map((mv) => {
    const [fr, ff] = squareToRC(mv.from);
    const movingPiece = mv.dropPiece ?? pos.board[fr][ff]?.type ?? null;
    const sim = applyRawToPosition(pos, mv, state);
    const givesCheck =
      !cfg.checksDisabled &&
      !cfg.forbidsChecking &&
      isSideInCheck(sim.nextPos.board, oppositeColor(side), state.variantId);
    return {
      from: mv.from,
      to: mv.to,
      promotion: mv.promotion,
      dropPiece: mv.dropPiece,
      captured: sim.capturedPiece,
      isEnPassant: mv.isEnPassant,
      isCastle: mv.isCastle,
      castleRookFrom: mv.castleRookFrom,
      castleRookTo: mv.castleRookTo,
      uci: buildMoveUci(mv),
      san: buildMoveSan(mv, movingPiece, givesCheck, false, legalRaw, pos.board),
      blastSquares: sim.blastSquares.length > 0 ? sim.blastSquares : undefined,
    };
  });
}

export function getLegalVariantMovesFrom(
  state: VariantRuntimeState,
  square: Square
): VariantMove[] {
  return getLegalVariantMoves(state).filter((m) => !m.dropPiece && m.from === square);
}

export function getLegalDropSquares(
  state: VariantRuntimeState,
  piece: DroppablePiece
): Square[] {
  return getLegalVariantMoves(state)
    .filter((m) => m.dropPiece === piece)
    .map((m) => m.to);
}

export function evaluateVariantOutcome(state: VariantRuntimeState): VariantOutcome {
  if (state.variantId === 'standard') {
    const c = new Chess(state.fen);
    if (c.isCheckmate()) {
      return {
        status: 'checkmate',
        winner: oppositeColor(c.turn()),
        reason: 'Checkmate',
      };
    }
    if (c.isStalemate()) return { status: 'draw', reason: 'Stalemate' };
    if (c.isInsufficientMaterial()) return { status: 'draw', reason: 'Insufficient material' };
    if (c.isDraw()) return { status: 'draw', reason: 'Draw' };
    return { status: 'ongoing' };
  }

  const pos = parseVariantFen(state.fen, state.castlingFiles);
  if (!pos) return { status: 'draw', reason: 'Invalid position' };

  const wk = findKingSquare(pos.board, 'w');
  const bk = findKingSquare(pos.board, 'b');

  if (state.variantId === 'atomic') {
    if (!bk && wk) return { status: 'variant_win', winner: 'w', reason: 'King exploded' };
    if (!wk && bk) return { status: 'variant_win', winner: 'b', reason: 'King exploded' };
  }

  if (state.variantId === 'fogOfWar') {
    if (!bk && wk) return { status: 'variant_win', winner: 'w', reason: 'King captured' };
    if (!wk && bk) return { status: 'variant_win', winner: 'b', reason: 'King captured' };
  }

  if (state.variantId === 'koth') {
    if (wk && HILL_SQUARES.includes(wk)) {
      return { status: 'variant_win', winner: 'w', reason: 'King reached the hill' };
    }
    if (bk && HILL_SQUARES.includes(bk)) {
      return { status: 'variant_win', winner: 'b', reason: 'King reached the hill' };
    }
  }

  if (state.variantId === 'threeCheck') {
    if (state.checksGiven.w >= 3) {
      return { status: 'variant_win', winner: 'w', reason: '3 checks delivered' };
    }
    if (state.checksGiven.b >= 3) {
      return { status: 'variant_win', winner: 'b', reason: '3 checks delivered' };
    }
  }

  if (state.variantId === 'antichess') {
    const wc = countPieces(pos.board, 'w');
    const bc = countPieces(pos.board, 'b');
    if (wc === 0) return { status: 'variant_win', winner: 'w', reason: 'All pieces lost' };
    if (bc === 0) return { status: 'variant_win', winner: 'b', reason: 'All pieces lost' };
  }

  if (state.variantId === 'horde') {
    if (countPieces(pos.board, 'w') === 0) {
      return { status: 'variant_win', winner: 'b', reason: 'Horde eliminated' };
    }
    if (!bk) {
      return { status: 'variant_win', winner: 'w', reason: 'King captured' };
    }
  }

  if (state.variantId === 'racingKings') {
    if (!bk && wk) return { status: 'variant_win', winner: 'w', reason: 'King reached rank 8' };
    if (!wk && bk) return { status: 'variant_win', winner: 'b', reason: 'King reached rank 8' };
    if (wk && bk) {
      const wOn8 = wk[1] === '8';
      const bOn8 = bk[1] === '8';
      if (wOn8 && bOn8) {
        return { status: 'draw', reason: 'Both kings reached rank 8' };
      }
      if (wOn8) {
        if (pos.turn === 'w') {
          return { status: 'variant_win', winner: 'w', reason: 'King reached rank 8' };
        }
        const blackLegal = computeLegalRawMoves(pos, state);
        if (!hasBlackRank8KingReply(pos, blackLegal)) {
          return { status: 'variant_win', winner: 'w', reason: 'King reached rank 8' };
        }
      } else if (bOn8) {
        return { status: 'variant_win', winner: 'b', reason: 'King reached rank 8' };
      }
    }
  }

  const legal = getLegalVariantMoves(state);
  if (legal.length === 0) {
    if (state.variantId === 'antichess') {
      return { status: 'variant_win', winner: pos.turn, reason: 'Stalemate win' };
    }
    if (state.variantId === 'fogOfWar') {
      return { status: 'draw', reason: 'No legal moves' };
    }
    if (isSideInCheck(pos.board, pos.turn, state.variantId)) {
      return {
        status: 'checkmate',
        winner: oppositeColor(pos.turn),
        reason: 'Checkmate',
      };
    }
    return { status: 'draw', reason: 'Stalemate' };
  }

  if (pos.halfmoveClock >= 150) {
    return { status: 'draw', reason: '75-move rule' };
  }

  return { status: 'ongoing' };
}

export function applyVariantMove(
  state: VariantRuntimeState,
  attempt: {
    from: Square;
    to: Square;
    promotion?: PieceSymbol;
    dropPiece?: DroppablePiece;
  }
): VariantMoveResult | null {
  if (state.variantId === 'standard') {
    try {
      const c = new Chess(state.fen);
      const moved = c.move({
        from: attempt.from,
        to: attempt.to,
        promotion: attempt.promotion,
      });
      if (!moved) return null;
      const nextState: VariantRuntimeState = {
        ...state,
        fen: c.fen(),
      };
      return {
        nextState,
        move: {
          from: moved.from,
          to: moved.to,
          promotion: moved.promotion,
          captured: moved.captured,
          isEnPassant: moved.flags.includes('e'),
          isCastle: moved.flags.includes('k')
            ? 'kingside'
            : moved.flags.includes('q')
            ? 'queenside'
            : undefined,
          uci: `${moved.from}${moved.to}${moved.promotion ?? ''}`,
          san: moved.san,
        },
        outcome: evaluateVariantOutcome(nextState),
        givesCheck: c.inCheck(),
      };
    } catch {
      return null;
    }
  }

  const pos = parseVariantFen(state.fen, state.castlingFiles);
  if (!pos) return null;
  const legal = getLegalVariantMoves(state);
  const cfg = getVariantConfig(state.variantId);

  let matched: VariantMove | undefined;
  if (attempt.dropPiece) {
    matched = legal.find(
      (m) => m.dropPiece === attempt.dropPiece && m.to === attempt.to
    );
  } else {
    matched = legal.find((m) => {
      if (m.dropPiece) return false;
      if (m.from !== attempt.from) return false;
      // In Chess960, allow clicking/dragging King directly onto its own castling Rook
      const toMatches =
        m.to === attempt.to ||
        (state.variantId === 'chess960' && m.isCastle && m.castleRookFrom === attempt.to);
      if (!toMatches) return false;
      if (m.promotion) {
        return attempt.promotion ? m.promotion === attempt.promotion : m.promotion === 'q';
      }
      return true;
    });
  }

  if (!matched) return null;

  const raw: RawCandidateMove = {
    from: matched.from,
    to: matched.to,
    promotion: matched.promotion,
    dropPiece: matched.dropPiece,
    captured: matched.captured,
    isEnPassant: matched.isEnPassant,
    isCastle: matched.isCastle,
    castleRookFrom: matched.castleRookFrom,
    castleRookTo: matched.castleRookTo,
  };

  const sim = applyRawToPosition(pos, raw, state);
  const nextFen = serializeVariantFen(sim.nextPos, state.variantId);
  const givesCheck =
    !cfg.checksDisabled &&
    !cfg.forbidsChecking &&
    isSideInCheck(sim.nextPos.board, oppositeColor(pos.turn), state.variantId);
  const checksGiven = { ...state.checksGiven };
  if (state.variantId === 'threeCheck' && givesCheck) {
    checksGiven[pos.turn] += 1;
  }

  const nextState: VariantRuntimeState = {
    variantId: state.variantId,
    fen: nextFen,
    castlingFiles: sim.nextPos.castlingFiles,
    pockets: sim.nextPockets,
    checksGiven,
    promotedSquares: Array.from(sim.nextPromoted),
    chess960Index: state.chess960Index,
    lastBlastSquares: sim.blastSquares.length > 0 ? sim.blastSquares : undefined,
  };

  const outcome = evaluateVariantOutcome(nextState);
  const isMate = outcome.status === 'checkmate';
  const legalRawAll = computeLegalRawMoves(pos, state);
  const [fr, ff] = squareToRC(matched.from);
  const pieceType = matched.dropPiece ?? pos.board[fr][ff]?.type ?? null;
  const finalMove: VariantMove = {
    ...matched,
    san: buildMoveSan(raw, pieceType, givesCheck, isMate, legalRawAll, pos.board),
    blastSquares: sim.blastSquares.length > 0 ? sim.blastSquares : undefined,
  };

  return { nextState, move: finalMove, outcome, givesCheck };
}

/**
 * Computes the flat 2D visibility mask for Fog of War.
 * A player sees every square containing their own piece plus every square
 * their pieces can legally move to or capture/attack (including own king).
 */
export function computeFogVisibleSquares(
  state: VariantRuntimeState,
  viewerColor: Color
): Set<Square> {
  const visible = new Set<Square>();
  const pos = parseVariantFen(state.fen, state.castlingFiles);
  if (!pos) return visible;

  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const piece = pos.board[r][f];
      if (!piece || piece.color !== viewerColor) continue;
      visible.add(rcToSquare(r, f));

      if (piece.type === 'p') {
        const dir = viewerColor === 'w' ? -1 : 1;
        const startRank = viewerColor === 'w' ? 6 : 1;
        const r1 = r + dir;
        if (inBounds(r1, f)) {
          visible.add(rcToSquare(r1, f));
          const canDoubleStep =
            r === startRank || (state.variantId === 'horde' && viewerColor === 'w' && r === 7);
          if (canDoubleStep && !pos.board[r1][f]) {
            const r2 = r + dir * 2;
            if (inBounds(r2, f)) visible.add(rcToSquare(r2, f));
          }
        }
        for (const df of [-1, 1]) {
          if (!inBounds(r1, f + df)) continue;
          const sq = rcToSquare(r1, f + df);
          if (pos.board[r1][f + df]?.color === oppositeColor(viewerColor) || pos.enPassantSquare === sq) {
            visible.add(sq);
          }
        }
      } else if (piece.type === 'n') {
        for (const [dr, df] of KNIGHT_DELTAS) {
          if (inBounds(r + dr, f + df)) visible.add(rcToSquare(r + dr, f + df));
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs =
          piece.type === 'b'
            ? BISHOP_DIRS
            : piece.type === 'r'
            ? ROOK_DIRS
            : [...BISHOP_DIRS, ...ROOK_DIRS];
        for (const [dr, df] of dirs) {
          let nr = r + dr;
          let nf = f + df;
          while (inBounds(nr, nf)) {
            visible.add(rcToSquare(nr, nf));
            if (pos.board[nr][nf]) break;
            nr += dr;
            nf += df;
          }
        }
      } else if (piece.type === 'k') {
        for (const [dr, df] of KING_DELTAS) {
          if (inBounds(r + dr, f + df)) visible.add(rcToSquare(r + dr, f + df));
        }
      }
    }
  }

  return visible;
}

export function getVariantKingInCheckSquare(state: VariantRuntimeState): Square | null {
  const pos = parseVariantFen(state.fen, state.castlingFiles);
  if (!pos) return null;
  if (!isSideInCheck(pos.board, pos.turn, state.variantId)) return null;
  return findKingSquare(pos.board, pos.turn);
}

/**
 * Replays a variant move list from `initialState` so Game Review, Archive, and
 * Studies reconstruct exact pockets, check counters, blast squares, and FENs.
 */
export function replayVariantMoves(
  initialState: VariantRuntimeState,
  moves: readonly PlayedMoveRecord[]
): VariantRuntimeState[] {
  const states: VariantRuntimeState[] = [initialState];
  let current = initialState;
  for (const mv of moves) {
    const res = applyVariantMove(current, {
      from: mv.from,
      to: mv.to,
      promotion: mv.promotion,
      dropPiece: mv.dropPiece && isDroppablePiece(mv.dropPiece) ? mv.dropPiece : undefined,
    });
    if (!res) break;
    states.push(res.nextState);
    current = res.nextState;
  }
  return states;
}

export function formatVariantPgnTags(params: {
  variantId: VariantId;
  initialFen: string;
  whiteName: string;
  blackName: string;
  resultToken: string;
  dateIso?: string;
  chess960Index?: number;
}): string[] {
  const cfg = getVariantConfig(params.variantId);
  const dateStr = (params.dateIso ?? new Date().toISOString()).slice(0, 10).replace(/-/g, '.');
  const tags: string[] = [
    `[Event "Levi's Castle — ${cfg.name}"]`,
    `[Site "Local"]`,
    `[Date "${dateStr}"]`,
    `[Round "-"]`,
    `[White "${params.whiteName.replace(/"/g, '')}"]`,
    `[Black "${params.blackName.replace(/"/g, '')}"]`,
    `[Result "${params.resultToken}"]`,
  ];
  if (params.variantId !== 'standard') {
    tags.push(`[Variant "${cfg.pgnName}"]`);
  }
  if (params.variantId === 'chess960' && params.chess960Index !== undefined) {
    tags.push(`[Chess960Position "${params.chess960Index}"]`);
  }
  if (params.initialFen !== DEFAULT_POSITION) {
    tags.push(`[SetUp "1"]`);
    tags.push(`[FEN "${params.initialFen}"]`);
  }
  return tags;
}

export function getVariantTurn(state: VariantRuntimeState): Color {
  const side = state.fen.trim().split(/\s+/)[1];
  return side === 'b' ? 'b' : 'w';
}

/**
 * Strips any enemy pieces located outside `visibleSquares` so ongoing Fog of War
 * snapshots (Home preview, Review, Study bookmarks) cannot leak hidden board state.
 */
export function redactFogFenForViewer(
  fen: string,
  visibleSquares: ReadonlySet<Square>,
  viewerColor: Color
): string {
  const pos = parseVariantFen(fen);
  if (!pos) return fen;
  const board = cloneBoard(pos.board);
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const piece = board[r][f];
      if (!piece || piece.color === viewerColor) continue;
      const sq = rcToSquare(r, f);
      if (!visibleSquares.has(sq)) {
        board[r][f] = null;
      }
    }
  }
  return serializeVariantFen({ ...pos, board, enPassantSquare: null }, 'fogOfWar');
}

export function redactFogMoveSanForViewer(
  move: PlayedMoveRecord,
  moverColor: Color,
  viewerColor: Color,
  visibleSquares: ReadonlySet<Square>
): string {
  if (moverColor === viewerColor) return move.san;
  if (visibleSquares.has(move.to)) {
    return move.captured ? `x${move.to}` : `→ ${move.to}`;
  }
  return 'Hidden';
}

/**
 * Variant-safe captured material calculation that never instantiates `new Chess(fen)`
 * on non-standard setups (Horde, Chess960, kingless Atomic/Antichess, Racing Kings).
 * Returns empty material during ongoing Fog of War so enemy losses are not leaked.
 */
export function computeVariantCapturedMaterial(
  fen: string,
  variantId: VariantId,
  options?: { isOngoing?: boolean }
): {
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  advantageWhite: number;
} {
  if (variantId === 'fogOfWar' && options?.isOngoing) {
    return { capturedByWhite: [], capturedByBlack: [], advantageWhite: 0 };
  }
  const pos = parseVariantFen(fen);
  if (!pos) {
    return { capturedByWhite: [], capturedByBlack: [], advantageWhite: 0 };
  }

  const startCounts: Record<Color, Record<Exclude<PieceSymbol, 'k'>, number>> =
    variantId === 'horde'
      ? {
          w: { q: 0, r: 0, b: 0, n: 0, p: 36 },
          b: { q: 1, r: 2, b: 2, n: 2, p: 8 },
        }
      : {
          w: { q: 1, r: 2, b: 2, n: 2, p: 8 },
          b: { q: 1, r: 2, b: 2, n: 2, p: 8 },
        };

  const boardCounts: Record<Color, Record<Exclude<PieceSymbol, 'k'>, number>> = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 },
  };
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const piece = pos.board[r][f];
      if (!piece || piece.type === 'k') continue;
      boardCounts[piece.color][piece.type] += 1;
    }
  }

  const order: Exclude<PieceSymbol, 'k'>[] = ['q', 'r', 'b', 'n', 'p'];
  const values: Record<Exclude<PieceSymbol, 'k'>, number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };
  const capturedByWhite: PieceSymbol[] = [];
  const capturedByBlack: PieceSymbol[] = [];
  let whitePts = 0;
  let blackPts = 0;

  for (const type of order) {
    whitePts += boardCounts.w[type] * values[type];
    blackPts += boardCounts.b[type] * values[type];
    if (variantId !== 'crazyhouse') {
      const missingBlack = Math.max(0, startCounts.b[type] - boardCounts.b[type]);
      for (let i = 0; i < missingBlack; i += 1) capturedByWhite.push(type);
      const missingWhite = Math.max(0, startCounts.w[type] - boardCounts.w[type]);
      for (let i = 0; i < missingWhite; i += 1) capturedByBlack.push(type);
    }
  }

  return {
    capturedByWhite,
    capturedByBlack,
    advantageWhite: whitePts - blackPts,
  };
}

export interface ParsedVariantPgnGame {
  variantId: VariantId;
  tags: Record<string, string>;
  initialFen: string;
  initialState: VariantRuntimeState;
  finalState: VariantRuntimeState;
  moves: PlayedMoveRecord[];
  result: string;
  comments: string[];
  maxRavDepthObserved: number;
}

function findVariantPgnMove(
  state: VariantRuntimeState,
  rawToken: string
): VariantMove | undefined {
  const clean = rawToken.replace(/[+#!?]+$/g, '').trim();
  if (!clean) return undefined;

  const legal = getLegalVariantMoves(state);
  const direct = legal.find(
    (m) =>
      m.san.replace(/[+#!?]+$/g, '') === clean ||
      m.uci.toLowerCase() === clean.toLowerCase()
  );
  if (direct) return direct;

  if (clean === 'O-O' || clean === '0-0') {
    return legal.find((m) => m.isCastle === 'kingside');
  }
  if (clean === 'O-O-O' || clean === '0-0-0') {
    return legal.find((m) => m.isCastle === 'queenside');
  }

  const dropMatch = /^([PNBRQpnbrq])?@([a-h][1-8])$/.exec(clean);
  if (dropMatch) {
    const dp = (dropMatch[1]?.toLowerCase() || 'p') as DroppablePiece;
    const to = dropMatch[2] as Square;
    return legal.find((m) => m.dropPiece === dp && m.to === to);
  }

  const sanRe =
    /^([NBRQK])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBNK]))?$/;
  const m = sanRe.exec(clean);
  if (!m) return undefined;

  const pieceLetter = m[1]?.toLowerCase() as PieceSymbol | undefined;
  const disFile = m[2];
  const disRank = m[3];
  const isCapture = Boolean(m[4]);
  const toSq = m[5] as Square;
  const promo = m[6]?.toLowerCase() as PieceSymbol | undefined;

  const pos = parseVariantFen(state.fen, state.castlingFiles);
  if (!pos) return undefined;

  return legal.find((cand) => {
    if (cand.dropPiece || cand.to !== toSq) return false;
    if ((cand.promotion ?? undefined) !== (promo ?? undefined)) return false;
    if (isCapture && !cand.captured) return false;
    const [fr, ff] = squareToRC(cand.from);
    const mover = pos.board[fr][ff]?.type;
    const expectedPiece: PieceSymbol = pieceLetter ?? 'p';
    if (mover !== expectedPiece) return false;
    if (disFile && cand.from[0] !== disFile) return false;
    if (disRank && cand.from[1] !== disRank) return false;
    return true;
  });
}

/**
 * Parses and replays a single PGN game for any supported Levi's Castle variant
 * (Standard, Chess960, KotH, Three-Check, Atomic, Crazyhouse, Antichess, Fog of War, Racing Kings, Horde).
 */
export function parseVariantPgn(raw: string): ValidationResult<ParsedVariantPgnGame> {
  if (typeof raw !== 'string') {
    return {
      ok: false,
      error: {
        code: 'INVALID_PGN',
        message: 'PGN content must be a UTF-8 string.',
        fixHint: 'Provide a valid .pgn text file.',
      },
    };
  }

  const byteLen = new TextEncoder().encode(raw).length;
  if (byteLen > 5 * 1024 * 1024) {
    return {
      ok: false,
      error: {
        code: 'INPUT_TOO_LARGE',
        message: 'PGN file exceeds the 5 MB safety limit.',
        fixHint: 'Split large multi-game databases into smaller single-game PGNs.',
      },
    };
  }

  for (let idx = 0; idx < raw.length; idx += 1) {
    const code = raw.charCodeAt(idx);
    if (code === 0 || ((code < 0x20 || code === 0x7f) && code !== 0x09 && code !== 0x0a && code !== 0x0d)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_ENCODING',
          message: 'PGN text contains unsupported NUL or binary control characters.',
          fixHint: 'Export the PGN as plain UTF-8 text without binary metadata.',
        },
      };
    }
  }

  const trimmed = raw.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PGN',
        message: 'PGN input is empty.',
        fixHint: 'Paste PGN headers and/or moves before importing.',
      },
    };
  }

  const tags: Record<string, string> = {};
  const comments: string[] = [];
  const mainlineTokens: string[] = [];
  let i = 0;
  let ravDepth = 0;
  let maxRavDepth = 0;
  let inHeaderPhase = true;

  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }

    if (ch === '[' && ravDepth === 0) {
      if (!inHeaderPhase) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PGN',
            message: 'Unexpected header tag inside PGN move text.',
            fixHint: 'Import one single game per PGN import.',
          },
        };
      }
      let inQuotes = false;
      let escaped = false;
      let closeIdx = -1;
      for (let j = i + 1; j < trimmed.length; j += 1) {
        const c = trimmed[j];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (c === '\\' && inQuotes) {
          escaped = true;
          continue;
        }
        if (c === '"') {
          inQuotes = !inQuotes;
          continue;
        }
        if (c === '\n' || c === '\r') break;
        if (c === ']' && !inQuotes) {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx < 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PGN',
            message: 'Unclosed PGN header bracket.',
            fixHint: 'Ensure every [Tag "Value"] line ends with a closing bracket.',
          },
        };
      }
      const tagBody = trimmed.slice(i + 1, closeIdx).trim();
      const match = /^([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"$/.exec(tagBody);
      if (!match) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PGN',
            message: `Malformed PGN header: [${tagBody}]`,
            fixHint: 'Use standard format: [TagName "Tag Value"].',
          },
        };
      }
      if (Object.keys(tags).length >= 128) {
        return {
          ok: false,
          error: {
            code: 'INPUT_TOO_LARGE',
            message: 'PGN header exceeds 128 tags.',
            fixHint: 'Remove redundant non-standard PGN tags.',
          },
        };
      }
      tags[match[1]] = match[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      i = closeIdx + 1;
      continue;
    }

    inHeaderPhase = false;

    if (ch === '{') {
      const closeBrace = trimmed.indexOf('}', i + 1);
      if (closeBrace < 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PGN',
            message: 'Unclosed brace comment "{" in PGN.',
            fixHint: 'Add the missing closing "}" brace in the PGN text.',
          },
        };
      }
      const note = trimmed.slice(i + 1, closeBrace).trim();
      if (note && ravDepth === 0) comments.push(note);
      i = closeBrace + 1;
      continue;
    }

    if (ch === ';') {
      const nl = trimmed.indexOf('\n', i + 1);
      i = nl < 0 ? trimmed.length : nl + 1;
      continue;
    }

    if (ch === '(') {
      ravDepth += 1;
      if (ravDepth > maxRavDepth) maxRavDepth = ravDepth;
      if (ravDepth > 16) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PGN',
            message: 'PGN variation nesting exceeds maximum depth of 16.',
            fixHint: 'Flatten deeply nested sidelines to 16 levels or fewer.',
          },
        };
      }
      i += 1;
      continue;
    }

    if (ch === ')') {
      if (ravDepth === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PGN',
            message: 'Unmatched closing parenthesis ")" in PGN.',
            fixHint: 'Check variation parentheses balance.',
          },
        };
      }
      ravDepth -= 1;
      i += 1;
      continue;
    }

    let end = i;
    while (end < trimmed.length) {
      const c = trimmed[end];
      if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '{' || c === '}' || c === '(' || c === ')' || c === ';') {
        break;
      }
      end += 1;
    }
    const tok = trimmed.slice(i, end);
    i = end;

    if (ravDepth > 0) continue;
    if (/^\d+\.+(\.\.)?$/.test(tok) || /^\$\d+$/.test(tok)) continue;
    if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') {
      mainlineTokens.push(tok);
      break;
    }
    // Strip leading move number attached to move (e.g., "1.e4" or "1...e5")
    const cleanedTok = tok.replace(/^\d+\.(\.\.)?/, '');
    if (cleanedTok) mainlineTokens.push(cleanedTok);
  }

  if (ravDepth !== 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_PGN',
        message: 'Unclosed variation parenthesis "(" in PGN.',
        fixHint: 'Close every opened variation parenthesis before the result token.',
      },
    };
  }

  const variantId = parseVariantIdFromPgnTag(tags.Variant);
  const c960Raw = tags.Chess960Position ? Number(tags.Chess960Position) : undefined;
  const chess960Index =
    c960Raw !== undefined && Number.isInteger(c960Raw) && c960Raw >= 0 && c960Raw <= 959
      ? c960Raw
      : undefined;

  if (tags.FEN && !parseVariantFen(tags.FEN)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_FEN',
        message: 'The [FEN "..."] header in this PGN is invalid.',
        fixHint: 'Check all 6 FEN fields and try again.',
      },
    };
  }

  const initialState = createInitialVariantState(variantId, {
    chess960Index,
    fen: tags.FEN?.trim(),
  });
  let current = initialState;
  const moves: PlayedMoveRecord[] = [];
  let result = tags.Result || '*';

  for (const rawTok of mainlineTokens) {
    if (rawTok === '1-0' || rawTok === '0-1' || rawTok === '1/2-1/2' || rawTok === '*') {
      result = rawTok;
      break;
    }
    if (moves.length >= 2000) {
      return {
        ok: false,
        error: {
          code: 'INPUT_TOO_LARGE',
          message: 'PGN exceeds the 1,000-move safety cap.',
          fixHint: 'Truncate games beyond 1,000 full moves before importing.',
        },
      };
    }
    const matched = findVariantPgnMove(current, rawTok);
    if (!matched) {
      return {
        ok: false,
        error: {
          code: 'INVALID_MOVE',
          message: `Illegal or malformed move "${rawTok}" at ply ${moves.length + 1}.`,
          fixHint: 'Verify that [Variant] and [FEN] headers match the move notation.',
        },
      };
    }
    const applied = applyVariantMove(current, {
      from: matched.from,
      to: matched.to,
      promotion: matched.promotion,
      dropPiece: matched.dropPiece,
    });
    if (!applied) {
      return {
        ok: false,
        error: {
          code: 'INVALID_MOVE',
          message: `Failed applying move "${rawTok}" at ply ${moves.length + 1}.`,
          fixHint: 'Verify the game moves and variant header.',
        },
      };
    }
    moves.push({
      from: applied.move.from,
      to: applied.move.to,
      san: applied.move.san,
      uci: applied.move.uci,
      promotion: applied.move.promotion,
      captured: applied.move.captured,
      ...(applied.move.dropPiece ? { dropPiece: applied.move.dropPiece } : {}),
      ...(applied.move.blastSquares ? { blastSquares: applied.move.blastSquares } : {}),
      beforeFen: current.fen,
      afterFen: applied.nextState.fen,
    });
    current = applied.nextState;
  }

  return {
    ok: true,
    value: {
      variantId,
      tags,
      initialFen: initialState.fen,
      initialState,
      finalState: current,
      moves,
      result,
      comments,
      maxRavDepthObserved: maxRavDepth,
    },
  };
}
