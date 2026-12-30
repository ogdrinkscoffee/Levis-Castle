import {Chess} from 'chess.js';
import {err, makeAppError, ok, type GameResult, type Result, type SavedGame} from '../../contracts/src/index.ts';
import {extractMovesFromPgn, getGameOutcome, type MoveRecord} from './chessGame.ts';
import {identifyOpeningFromRecords} from './openings.ts';

export const MAX_PGN_IMPORT_BYTES = 128 * 1024; // 128 KB (RULE-07)

export interface ImportedPgnGame {
  readonly pgn: string;
  readonly fen: string;
  readonly moveCount: number;
  readonly records: readonly MoveRecord[];
  readonly headers: Readonly<Record<string, string>>;
  readonly result: GameResult;
  readonly isComplete: boolean;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/**
 * Strips unsafe ASCII control characters while preserving tabs, CR, and LF.
 */
export function sanitizePgnInput(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 0x09 || code === 0x0a || code === 0x0d || (code >= 0x20 && code !== 0x7f)) {
      out += raw[i];
    }
  }
  return out.trim();
}

/**
 * Strictly validates imported PGN text under RULE-07:
 * - Enforces 128 KB UTF-8 cap
 * - Strips unsafe control characters
 * - Rejects HTML/script injection payloads outside valid PGN grammar
 * - Parses and replays moves via `chess.js`
 * - Returns structured `AppError` on any invalid input
 */
export function parseAndValidatePgnImport(rawInput: string): Result<ImportedPgnGame> {
  if (typeof rawInput !== 'string') {
    return err(makeAppError('VALIDATION_ERROR', 'PGN input must be text.', false));
  }

  if (utf8ByteLength(rawInput) > MAX_PGN_IMPORT_BYTES) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        'PGN exceeds the 128 KB import size limit.',
        false,
      ),
    );
  }

  const sanitized = sanitizePgnInput(rawInput);
  if (sanitized.length === 0) {
    return err(makeAppError('VALIDATION_ERROR', 'Paste a PGN game before importing.', false));
  }

  if (/<\s*(script|iframe|object|embed|svg)\b/i.test(sanitized)) {
    return err(
      makeAppError('VALIDATION_ERROR', 'PGN contains disallowed markup.', false),
    );
  }

  const chess = new Chess();
  try {
    chess.loadPgn(sanitized);
  } catch (cause) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        'Could not parse PGN. Check move notation and headers.',
        false,
        cause instanceof Error ? cause.message : String(cause),
      ),
    );
  }

  const rawHeaders = chess.getHeaders();
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(rawHeaders)) {
    if (typeof v === 'string') {
      headers[k] = sanitizePgnInput(v).slice(0, 120);
    }
  }

  const normalizedPgn = chess.pgn();
  const {records, fen} = extractMovesFromPgn(normalizedPgn);
  if (records.length === 0) {
    return err(
      makeAppError('VALIDATION_ERROR', 'PGN contains no playable moves.', false),
    );
  }
  if (records.length > 1000) {
    return err(
      makeAppError('VALIDATION_ERROR', 'PGN exceeds the 1,000-ply import limit.', false),
    );
  }

  const outcome = getGameOutcome(fen, normalizedPgn);
  let result: GameResult = outcome.isOver ? outcome.result : 'none';
  if (!outcome.isOver && headers.Result) {
    if (headers.Result === '1-0') result = 'white';
    else if (headers.Result === '0-1') result = 'black';
    else if (headers.Result === '1/2-1/2') result = 'draw';
  }

  return ok({
    pgn: normalizedPgn,
    fen,
    moveCount: records.length,
    records,
    headers,
    result,
    isComplete: outcome.isOver || result !== 'none',
  });
}

/**
 * Formats a clean downloadable PGN document with safe headers.
 */
export function buildExportPgn(game: SavedGame): string {
  const resultToken =
    game.result === 'white'
      ? '1-0'
      : game.result === 'black'
        ? '0-1'
        : game.result === 'draw'
          ? '1/2-1/2'
          : '*';

  const d = new Date(game.createdAtMs);
  const dateStr = `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
  const opening = (() => {
    try {
      const {records} = extractMovesFromPgn(game.pgn);
      return identifyOpeningFromRecords(records);
    } catch {
      return null;
    }
  })();

  const body = game.pgn
    .replace(/\[[^\]]*\]\s*/g, '')
    .trim();

  const headerLines = [
    `[Event "Levi's Rook ${game.mode === 'vs_bot' ? 'vs Bot' : 'Pass & Play'}"]`,
    `[Site "Levi's Rook"]`,
    `[Date "${dateStr}"]`,
    `[White "${game.mode === 'vs_bot' ? (game.playerColor === 'white' ? 'Player' : 'Bot') : 'White'}"]`,
    `[Black "${game.mode === 'vs_bot' ? (game.playerColor === 'black' ? 'Player' : 'Bot') : 'Black'}"]`,
    `[Result "${resultToken}"]`,
    ...(opening ? [`[ECO "${opening.eco}"]`, `[Opening "${opening.name}"]`] : []),
  ];

  const moveSection = body.length > 0 ? `${body} ${resultToken}` : resultToken;
  return `${headerLines.join('\n')}\n\n${moveSection}\n`;
}
