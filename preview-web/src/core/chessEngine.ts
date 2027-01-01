import { Chess, DEFAULT_POSITION, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';

export const MAX_FEN_LEN = 128;
export const MAX_PGN_BYTES = 5 * 1024 * 1024;
export const MAX_MOVES_PER_GAME = 1000;
export const MAX_PLIES_PER_GAME = MAX_MOVES_PER_GAME * 2;
export const MAX_RAV_DEPTH = 16;

export interface CoreError {
  code:
    | 'INVALID_ENCODING'
    | 'INPUT_TOO_LARGE'
    | 'INVALID_FEN'
    | 'INVALID_MOVE'
    | 'INVALID_PGN'
    | 'RULE_VIOLATION';
  message: string;
  fixHint: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: CoreError };

export type DrawReason =
  | 'stalemate'
  | 'insufficient_material'
  | 'threefold_repetition'
  | 'fivefold_repetition'
  | 'fifty_move_rule'
  | 'seventy_five_move_rule';

export type GameOutcome =
  | { kind: 'ongoing' }
  | { kind: 'checkmate'; winner: 'w' | 'b' }
  | { kind: 'draw'; reason: DrawReason };

export type ClockOutcome =
  | { kind: 'running' }
  | { kind: 'timeout_win'; winner: 'w' | 'b' }
  | { kind: 'timeout_draw_insufficient_material'; flagged: 'w' | 'b' };

export interface PlayedMoveRecord {
  from: Square;
  to: Square;
  san: string;
  uci: string;
  promotion?: PieceSymbol;
  captured?: PieceSymbol;
  dropPiece?: PieceSymbol;
  blastSquares?: Square[];
  beforeFen: string;
  afterFen: string;
}

export interface ParsedPgnGame {
  tags: Record<string, string>;
  initialFen: string;
  moves: PlayedMoveRecord[];
  result: string;
  maxRavDepthObserved: number;
  commentsCount: number;
}

function containsControlChars(raw: string, allowWhitespaceControls: boolean): boolean {
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 0) return true;
    if (code < 0x20 || code === 0x7f) {
      if (allowWhitespaceControls && (code === 0x09 || code === 0x0a || code === 0x0d)) {
        continue;
      }
      return true;
    }
  }
  return false;
}

/**
 * Strictly validates a FEN string for Board Editor and untrusted imports (`RULE-07`):
 * - No NUL or control characters
 * - Trimmed length <= 128 chars
 * - Exactly 1 White King and 1 Black King
 * - No pawns on rank 1 or rank 8
 * - Non-active side is NOT already in check
 * - Valid castling and en passant state via chess.js
 */
export function parseFenStrict(raw: string): ValidationResult<Chess> {
  if (typeof raw !== 'string' || containsControlChars(raw, false)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_ENCODING',
        message: 'FEN string contains unsupported control characters.',
        fixHint: 'Remove any hidden control characters or NUL bytes and try again.',
      },
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: {
        code: 'INVALID_FEN',
        message: 'Enter a FEN position before validating.',
        fixHint: 'Paste a standard 6-field FEN or load the starting position.',
      },
    };
  }

  if (trimmed.length > MAX_FEN_LEN) {
    return {
      ok: false,
      error: {
        code: 'INPUT_TOO_LARGE',
        message: 'FEN string exceeds the 128-character limit.',
        fixHint: 'Shorten the FEN to standard 6-field notation (128 characters max).',
      },
    };
  }

  const fields = trimmed.split(/\s+/);
  if (fields.length !== 6) {
    return {
      ok: false,
      error: {
        code: 'INVALID_FEN',
        message: 'FEN must include all 6 space-separated fields.',
        fixHint: 'Format: <pieces> <turn> <castling> <ep> <halfmove> <fullmove>.',
      },
    };
  }

  const [placement, turn] = fields;
  const ranks = placement.split('/');
  if (ranks.length !== 8) {
    return {
      ok: false,
      error: {
        code: 'INVALID_FEN',
        message: 'Board placement must contain 8 ranks separated by slashes.',
        fixHint: 'Ensure there are 7 slashes separating ranks 8 down to 1.',
      },
    };
  }

  let whiteKings = 0;
  let blackKings = 0;
  for (let r = 0; r < 8; r += 1) {
    let fileCount = 0;
    for (const ch of ranks[r]) {
      if (ch >= '1' && ch <= '8') {
        fileCount += Number(ch);
      } else if ('prnbqkPRNBQK'.includes(ch)) {
        fileCount += 1;
        if (ch === 'K') whiteKings += 1;
        if (ch === 'k') blackKings += 1;
        if ((r === 0 || r === 7) && (ch === 'p' || ch === 'P')) {
          return {
            ok: false,
            error: {
              code: 'INVALID_FEN',
              message: 'Pawns cannot occupy rank 1 or rank 8.',
              fixHint: 'Move or promote any pawns sitting on the top or bottom rank.',
            },
          };
        }
      } else {
        return {
          ok: false,
          error: {
            code: 'INVALID_FEN',
            message: `Unsupported FEN symbol "${ch}" on rank ${8 - r}.`,
            fixHint: 'Use standard piece letters (PNBRQKpnbrqk) and digits 1-8.',
          },
        };
      }
    }
    if (fileCount !== 8) {
      return {
        ok: false,
        error: {
          code: 'INVALID_FEN',
          message: `Rank ${8 - r} does not total 8 squares.`,
          fixHint: 'Adjust piece letters or empty-square digits so every rank equals 8.',
        },
      };
    }
  }

  if (whiteKings !== 1 || blackKings !== 1) {
    return {
      ok: false,
      error: {
        code: 'INVALID_FEN',
        message: 'Position must contain exactly one White King and one Black King.',
        fixHint: `Current kings: ${whiteKings} White, ${blackKings} Black.`,
      },
    };
  }

  try {
    const chess = new Chess(trimmed);
    // Check that the side NOT to move is not already in check.
    const opponentTurn: Color = chess.turn() === 'w' ? 'b' : 'w';
    const opponentKingSq = findKingSquare(chess, opponentTurn);
    if (opponentKingSq && chess.isAttacked(opponentKingSq, chess.turn())) {
      return {
        ok: false,
        error: {
          code: 'INVALID_FEN',
          message: 'The side not to move cannot already be in check.',
          fixHint: `Switch Side to Move to ${turn === 'w' ? 'Black' : 'White'} or move the checking piece.`,
        },
      };
    }
    return { ok: true, value: chess };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Invalid chess position.';
    let fixHint = 'Verify turn ("w"/"b"), castling rights matching king/rook squares, and en passant square.';
    if (/castl/i.test(detail)) {
      fixHint = 'Clear invalid castling flags where the King or Rook has moved.';
    } else if (/ep|passant/i.test(detail)) {
      fixHint = 'Reset the en passant square to "-" unless a pawn just double-stepped.';
    }
    return {
      ok: false,
      error: {
        code: 'INVALID_FEN',
        message: detail,
        fixHint,
      },
    };
  }
}

export function findKingSquare(chess: Chess, color: Color): Square | null {
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const piece = board[r][f];
      if (piece && piece.type === 'k' && piece.color === color) {
        return piece.square;
      }
    }
  }
  return null;
}

/**
 * Checks whether `side` holds theoretical mating material (`crates/chess-core/src/clock.rs` parity).
 * Returns false if board-wide insufficient material OR if `side` holds only K, K+N, K+B, or
 * same-color bishops (without pawns, rooks, queens, knights, or opposite-color bishops).
 */
export function hasSufficientMatingMaterial(chessOrFen: Chess | string, side: Color): boolean {
  const chess = typeof chessOrFen === 'string' ? new Chess(chessOrFen) : chessOrFen;
  if (chess.isInsufficientMaterial()) {
    return false;
  }

  let pawns = 0;
  let rooks = 0;
  let queens = 0;
  let knights = 0;
  let lightBishops = 0;
  let darkBishops = 0;

  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const cell = board[r][f];
      if (!cell || cell.color !== side) continue;
      switch (cell.type) {
        case 'p':
          pawns += 1;
          break;
        case 'r':
          rooks += 1;
          break;
        case 'q':
          queens += 1;
          break;
        case 'n':
          knights += 1;
          break;
        case 'b': {
          const isLight = (r + f) % 2 === 0;
          if (isLight) lightBishops += 1;
          else darkBishops += 1;
          break;
        }
        default:
          break;
      }
    }
  }

  if (pawns > 0 || rooks > 0 || queens > 0) return true;
  const totalMinors = knights + lightBishops + darkBishops;
  if (totalMinors < 2) return false;
  if (knights === 0) {
    return lightBishops > 0 && darkBishops > 0;
  }
  return true;
}

export function adjudicateFlag(chessOrFen: Chess | string, flaggedSide: Color): ClockOutcome {
  const winner: Color = flaggedSide === 'w' ? 'b' : 'w';
  if (hasSufficientMatingMaterial(chessOrFen, winner)) {
    return { kind: 'timeout_win', winner };
  }
  return { kind: 'timeout_draw_insufficient_material', flagged: flaggedSide };
}

export function canonicalPositionKey(fen: string): string {
  // First 4 FEN fields uniquely identify position + side + castling + en-passant target.
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

export function getHalfmoveClock(fen: string): number {
  const fields = fen.trim().split(/\s+/);
  const raw = Number(fields[4] ?? 0);
  return Number.isFinite(raw) ? raw : 0;
}

export function evaluateGameOutcome(
  chess: Chess,
  repetitionCounts?: Map<string, number>
): GameOutcome {
  if (chess.isCheckmate()) {
    return { kind: 'checkmate', winner: chess.turn() === 'w' ? 'b' : 'w' };
  }
  if (chess.isStalemate()) {
    return { kind: 'draw', reason: 'stalemate' };
  }
  if (chess.isInsufficientMaterial()) {
    return { kind: 'draw', reason: 'insufficient_material' };
  }
  if (repetitionCounts) {
    const count = repetitionCounts.get(canonicalPositionKey(chess.fen())) ?? 0;
    if (count >= 5) {
      return { kind: 'draw', reason: 'fivefold_repetition' };
    }
  }
  if (getHalfmoveClock(chess.fen()) >= 150) {
    return { kind: 'draw', reason: 'seventy_five_move_rule' };
  }
  return { kind: 'ongoing' };
}

export function claimableDrawReason(
  chess: Chess,
  repetitionCounts?: Map<string, number>
): DrawReason | null {
  if (repetitionCounts) {
    const count = repetitionCounts.get(canonicalPositionKey(chess.fen())) ?? 0;
    if (count >= 3) return 'threefold_repetition';
  } else if (chess.isThreefoldRepetition()) {
    return 'threefold_repetition';
  }
  if (getHalfmoveClock(chess.fen()) >= 100) {
    return 'fifty_move_rule';
  }
  return null;
}

export function formatMoveUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function computeCapturedMaterial(fen: string): {
  capturedByWhite: PieceSymbol[];
  capturedByBlack: PieceSymbol[];
  advantageWhite: number;
} {
  const startCounts: Record<'w' | 'b', Record<Exclude<PieceSymbol, 'k'>, number>> = {
    w: { q: 1, r: 2, b: 2, n: 2, p: 8 },
    b: { q: 1, r: 2, b: 2, n: 2, p: 8 },
  };
  const boardCounts: Record<'w' | 'b', Record<Exclude<PieceSymbol, 'k'>, number>> = {
    w: { q: 0, r: 0, b: 0, n: 0, p: 0 },
    b: { q: 0, r: 0, b: 0, n: 0, p: 0 },
  };

  try {
    const chess = new Chess(fen);
    const board = chess.board();
    for (let r = 0; r < 8; r += 1) {
      for (let f = 0; f < 8; f += 1) {
        const piece = board[r][f];
        if (!piece || piece.type === 'k') continue;
        boardCounts[piece.color][piece.type] += 1;
      }
    }
  } catch (err) {
    console.warn('[chessEngine] Failed to compute captured material from FEN:', err);
    return { capturedByWhite: [], capturedByBlack: [], advantageWhite: 0 };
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
    const missingBlack = Math.max(0, startCounts.b[type] - boardCounts.b[type]);
    for (let i = 0; i < missingBlack; i += 1) capturedByWhite.push(type);
    const missingWhite = Math.max(0, startCounts.w[type] - boardCounts.w[type]);
    for (let i = 0; i < missingWhite; i += 1) capturedByBlack.push(type);
  }

  return {
    capturedByWhite,
    capturedByBlack,
    advantageWhite: whitePts - blackPts,
  };
}

/**
 * Strictly parses a bounded single PGN game (`<= 5 MiB`, `<= 1000` full moves, `<= 16` RAV depth,
 * no NUL bytes, non-printable control chars rejected).
 */
export function parsePgnStrict(raw: string): ValidationResult<ParsedPgnGame> {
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
  if (byteLen > MAX_PGN_BYTES) {
    return {
      ok: false,
      error: {
        code: 'INPUT_TOO_LARGE',
        message: 'PGN file exceeds the 5 MB safety limit.',
        fixHint: 'Split large multi-game databases into smaller single-game PGNs.',
      },
    };
  }

  if (containsControlChars(raw, true)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_ENCODING',
        message: 'PGN text contains unsupported NUL or binary control characters.',
        fixHint: 'Export the PGN as plain UTF-8 text without binary metadata.',
      },
    };
  }

  const trimmed = raw.trim();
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

  // Iterative lexical scan to enforce RAV depth <= 16 and inspect tags/comments safely.
  const tags: Record<string, string> = {};
  let i = 0;
  let maxRavDepth = 0;
  let ravDepth = 0;
  let commentsCount = 0;
  let inHeaderPhase = true;
  const mainlineTokens: string[] = [];

  while (i < trimmed.length) {
    const ch = trimmed[i];

    // Skip whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }

    // Header tag [Key "Value"]
    if (ch === '[' && ravDepth === 0) {
      if (!inHeaderPhase) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PGN',
            message: 'Unexpected header tag inside PGN move text.',
            fixHint: 'Import one single game per PGN import or separate games cleanly.',
          },
        };
      }
      const closeIdx = findHeaderEnd(trimmed, i);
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

    // Brace comment {...}
    if (ch === '{') {
      commentsCount += 1;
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
      i = closeBrace + 1;
      continue;
    }

    // Semicolon line comment ;...
    if (ch === ';') {
      commentsCount += 1;
      const nl = trimmed.indexOf('\n', i + 1);
      i = nl < 0 ? trimmed.length : nl + 1;
      continue;
    }

    // RAV '(' start
    if (ch === '(') {
      ravDepth += 1;
      if (ravDepth > maxRavDepth) maxRavDepth = ravDepth;
      if (ravDepth > MAX_RAV_DEPTH) {
        return {
          ok: false,
          error: {
            code: 'INVALID_PGN',
            message: `PGN variation nesting exceeds maximum depth of ${MAX_RAV_DEPTH}.`,
            fixHint: 'Flatten deeply nested sidelines to 16 levels or fewer.',
          },
        };
      }
      i += 1;
      continue;
    }

    // RAV ')' end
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

    // Read token up to whitespace or delimiter
    let end = i;
    while (end < trimmed.length) {
      const c = trimmed[end];
      if (
        c === ' ' ||
        c === '\t' ||
        c === '\r' ||
        c === '\n' ||
        c === '{' ||
        c === '}' ||
        c === '(' ||
        c === ')' ||
        c === ';'
      ) {
        break;
      }
      end += 1;
    }

    const tok = trimmed.slice(i, end);
    i = end;

    if (ravDepth > 0) {
      continue;
    }

    // Ignore move numbers (e.g. 1., 1..., 12.) & NAG glyphs ($1)
    if (/^\d+\.+$/.test(tok) || /^\$\d+$/.test(tok)) {
      continue;
    }

    if (tok === '1-0' || tok === '0-1' || tok === '1/2-1/2' || tok === '*') {
      mainlineTokens.push(tok);
      break;
    }

    mainlineTokens.push(tok);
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

  let initialFen = DEFAULT_POSITION;
  if (tags.FEN) {
    const fenRes = parseFenStrict(tags.FEN);
    if (!fenRes.ok) return fenRes;
    initialFen = fenRes.value.fen();
  }

  const chess = new Chess(initialFen);
  const moves: PlayedMoveRecord[] = [];
  let result = tags.Result || '*';

  for (const rawTok of mainlineTokens) {
    if (rawTok === '1-0' || rawTok === '0-1' || rawTok === '1/2-1/2' || rawTok === '*') {
      result = rawTok;
      break;
    }
    if (moves.length >= MAX_PLIES_PER_GAME) {
      return {
        ok: false,
        error: {
          code: 'INPUT_TOO_LARGE',
          message: `PGN exceeds the ${MAX_MOVES_PER_GAME}-move safety cap.`,
          fixHint: 'Truncate games beyond 1,000 full moves before importing.',
        },
      };
    }
    const cleanSan = rawTok.replace(/[!?]+$/g, '');
    if (!cleanSan || cleanSan.length > 16) {
      return {
        ok: false,
        error: {
          code: 'INVALID_MOVE',
          message: `Unrecognized PGN token "${rawTok}".`,
          fixHint: 'Ensure moves use standard algebraic notation (SAN).',
        },
      };
    }
    try {
      const beforeFen = chess.fen();
      const mv = chess.move(cleanSan);
      moves.push({
        from: mv.from,
        to: mv.to,
        san: mv.san,
        uci: formatMoveUci(mv),
        promotion: mv.promotion,
        captured: mv.captured,
        beforeFen,
        afterFen: chess.fen(),
      });
    } catch {
      return {
        ok: false,
        error: {
          code: 'INVALID_MOVE',
          message: `Illegal or malformed move "${rawTok}" at ply ${moves.length + 1}.`,
          fixHint: 'Check whether a move is missing or the starting FEN header is wrong.',
        },
      };
    }
  }

  return {
    ok: true,
    value: {
      tags,
      initialFen,
      moves,
      result,
      maxRavDepthObserved: maxRavDepth,
      commentsCount,
    },
  };
}

function findHeaderEnd(text: string, startIdx: number): number {
  let inQuotes = false;
  let escaped = false;
  for (let i = startIdx + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inQuotes) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      return -1;
    }
    if (ch === ']' && !inQuotes) {
      return i;
    }
  }
  return -1;
}

export interface SevenTagExportInput {
  event?: string;
  site?: string;
  date?: string;
  round?: string;
  white?: string;
  black?: string;
  result: string;
  initialFen?: string;
  moves: Array<{ san: string }>;
}

function escapeTagValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ');
}

/**
 * Exports standard Seven-Tag Roster PGN (`P0-09`), appending `SetUp` + `FEN` only when starting
 * from a non-standard position.
 */
export function exportPgnSevenTagRoster(input: SevenTagExportInput): string {
  const tags: Array<[string, string]> = [
    ['Event', input.event || "Levi's Castle Parlor Game"],
    ['Site', input.site || 'Local'],
    ['Date', input.date || '????.??.??'],
    ['Round', input.round || '?'],
    ['White', input.white || 'White'],
    ['Black', input.black || 'Black'],
    ['Result', input.result || '*'],
  ];

  const isCustomStart =
    input.initialFen && input.initialFen.trim() !== DEFAULT_POSITION;
  if (isCustomStart && input.initialFen) {
    tags.push(['SetUp', '1'], ['FEN', input.initialFen]);
  }

  const headerLines = tags.map(([k, v]) => `[${k} "${escapeTagValue(v)}"]`).join('\n');

  let startColor: Color = 'w';
  let startMoveNum = 1;
  if (isCustomStart && input.initialFen) {
    const parts = input.initialFen.trim().split(/\s+/);
    startColor = parts[1] === 'b' ? 'b' : 'w';
    startMoveNum = Math.max(1, Number(parts[5] || 1) || 1);
  }

  const moveParts: string[] = [];
  let moveNum = startMoveNum;
  let turn = startColor;

  input.moves.forEach((mv, idx) => {
    if (turn === 'w') {
      moveParts.push(`${moveNum}. ${mv.san}`);
      turn = 'b';
    } else {
      if (idx === 0) {
        moveParts.push(`${moveNum}... ${mv.san}`);
      } else {
        moveParts.push(mv.san);
      }
      turn = 'w';
      moveNum += 1;
    }
  });

  moveParts.push(input.result || '*');
  return `${headerLines}\n\n${moveParts.join(' ')}\n`;
}
