import {Chess} from 'chess.js';
import {err, makeAppError, ok, type Result} from '../../contracts/src/index.ts';
import {identifyOpeningFromSans} from './openings.ts';
import {extractMovesFromPgn} from './chessGame.ts';

export const MAX_DB_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_GAMES_PER_IMPORT = 200;
export const MAX_DB_GAMES_TOTAL = 500;

export interface DatabaseFolder {
  readonly id: string;
  readonly name: string;
  readonly createdAtMs: number;
}

export interface StoredGameRecord {
  readonly id: string;
  readonly folderId: string | null;
  readonly white: string;
  readonly black: string;
  readonly event: string;
  readonly date: string;
  readonly eco: string;
  readonly openingName: string;
  readonly result: '1-0' | '0-1' | '1/2-1/2' | '*';
  readonly tags: readonly string[];
  readonly favorite: boolean;
  readonly pgn: string;
  readonly moveCount: number;
  readonly createdAtMs: number;
}

export interface DatabaseFilter {
  readonly query?: string;
  readonly folderId?: string | null;
  readonly eco?: string;
  readonly result?: 'all' | '1-0' | '0-1' | '1/2-1/2' | '*';
  readonly tag?: string;
  readonly favoritesOnly?: boolean;
  readonly sortBy?: 'date_desc' | 'date_asc' | 'moves_desc' | 'white_asc';
}

function parsePgnHeaders(pgn: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of pgn.split(/\r?\n/)) {
    const m = /^\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"])*)"\]$/.exec(line.trim());
    if (m) {
      headers[m[1]] = m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    } else if (line.trim().length > 0 && !line.trim().startsWith('[')) {
      break;
    }
  }
  return headers;
}

/**
 * Splits a multi-game PGN text safely into individual game strings.
 */
export function splitMultiGamePgn(rawPgn: string): Result<readonly string[]> {
  const byteLen = new TextEncoder().encode(rawPgn).byteLength;
  if (byteLen > MAX_DB_IMPORT_BYTES) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        `PGN file exceeds maximum size (${Math.round(MAX_DB_IMPORT_BYTES / 1024 / 1024)} MB).`,
        false,
      ),
    );
  }
  const normalized = rawPgn.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return err(makeAppError('VALIDATION_ERROR', 'PGN input is empty.', false));
  }

  // Split when a new [Event "..."] header starts after non-header lines
  const lines = normalized.split('\n');
  const chunks: string[] = [];
  let current: string[] = [];
  let sawBody = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const isHeader = /^\[[A-Za-z0-9_]+\s+"/.test(trimmed);
    const isEventStart = /^\[Event\s+"/i.test(trimmed);

    if ((isEventStart || (isHeader && sawBody)) && current.length > 0 && sawBody) {
      const joined = current.join('\n').trim();
      if (joined) chunks.push(joined);
      current = [];
      sawBody = false;
    }

    current.push(line);
    if (trimmed.length > 0 && !isHeader) {
      sawBody = true;
    }
  }

  const tail = current.join('\n').trim();
  if (tail) chunks.push(tail);

  if (chunks.length === 0) {
    return err(makeAppError('VALIDATION_ERROR', 'No PGN games found in input.', false));
  }
  if (chunks.length > MAX_GAMES_PER_IMPORT) {
    return ok(chunks.slice(0, MAX_GAMES_PER_IMPORT));
  }
  return ok(chunks);
}

/**
 * Parses a multi-game PGN batch into validated local database records.
 */
export function importMultiGamePgn(
  rawPgn: string,
  options?: {readonly folderId?: string | null; readonly nowMs?: number; readonly maxGames?: number},
): Result<{readonly games: readonly StoredGameRecord[]; readonly skippedCount: number; readonly truncatedCount: number}> {
  const byteLen = new TextEncoder().encode(rawPgn).byteLength;
  if (byteLen > MAX_DB_IMPORT_BYTES) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        `PGN file exceeds maximum size (${Math.round(MAX_DB_IMPORT_BYTES / 1024 / 1024)} MB).`,
        false,
      ),
    );
  }

  const splitRes = splitMultiGamePgn(rawPgn);
  if (!splitRes.ok) return splitRes;

  const limit = Math.min(MAX_GAMES_PER_IMPORT, options?.maxGames ?? MAX_GAMES_PER_IMPORT);
  const totalChunks = splitRes.value.length;
  const toProcess = splitRes.value.slice(0, limit);
  const truncatedCount = Math.max(0, totalChunks - toProcess.length);

  const nowMs = options?.nowMs ?? Date.now();
  const folderId = options?.folderId ?? null;
  const games: StoredGameRecord[] = [];
  let skippedCount = 0;

  for (let i = 0; i < toProcess.length; i += 1) {
    const chunk = toProcess[i];
    try {
      const chess = new Chess();
      chess.loadPgn(chunk, {strict: false});
      const headers = parsePgnHeaders(chunk);
      const extracted = extractMovesFromPgn(chunk);
      const opening = identifyOpeningFromSans(extracted.records.map((r) => r.san));

      const rawRes = headers.Result ?? '*';
      const result: StoredGameRecord['result'] =
        rawRes === '1-0' || rawRes === '0-1' || rawRes === '1/2-1/2' ? rawRes : '*';

      games.push({
        id: `db-${nowMs}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        folderId,
        white: (headers.White || 'Unknown').slice(0, 64),
        black: (headers.Black || 'Unknown').slice(0, 64),
        event: (headers.Event || 'Imported Game').slice(0, 80),
        date: (headers.Date || '????.??.??').slice(0, 16),
        eco: (headers.ECO || opening?.eco || '').slice(0, 8),
        openingName: (headers.Opening || opening?.name || 'Unclassified').slice(0, 80),
        result,
        tags: headers.ECO ? [headers.ECO.slice(0, 8)] : opening?.eco ? [opening.eco] : [],
        favorite: false,
        pgn: chunk,
        moveCount: Math.ceil(extracted.records.length / 2),
        createdAtMs: nowMs + i,
      });
    } catch {
      skippedCount += 1;
    }
  }

  if (games.length === 0) {
    return err(makeAppError('VALIDATION_ERROR', 'No valid chess games could be parsed from PGN.', false));
  }

  return ok({games, skippedCount, truncatedCount});
}

export function filterAndSortDatabaseGames(
  games: readonly StoredGameRecord[],
  filter: DatabaseFilter,
): readonly StoredGameRecord[] {
  const q = (filter.query ?? '').trim().toLowerCase();
  const ecoFilter = (filter.eco ?? '').trim().toUpperCase();
  const tagFilter = (filter.tag ?? '').trim().toLowerCase();

  const filtered = games.filter((g) => {
    if (filter.folderId !== undefined && filter.folderId !== null && g.folderId !== filter.folderId) {
      return false;
    }
    if (filter.favoritesOnly && !g.favorite) return false;
    if (filter.result && filter.result !== 'all' && g.result !== filter.result) return false;
    if (ecoFilter && !g.eco.toUpperCase().startsWith(ecoFilter)) return false;
    if (tagFilter && !g.tags.some((t) => t.toLowerCase() === tagFilter)) return false;
    if (q) {
      const hay = `${g.white} ${g.black} ${g.event} ${g.eco} ${g.openingName} ${g.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  const sortBy = filter.sortBy ?? 'date_desc';
  sorted.sort((a, b) => {
    if (sortBy === 'date_asc') return a.date.localeCompare(b.date) || a.createdAtMs - b.createdAtMs;
    if (sortBy === 'moves_desc') return b.moveCount - a.moveCount;
    if (sortBy === 'white_asc') return a.white.localeCompare(b.white);
    return b.date.localeCompare(a.date) || b.createdAtMs - a.createdAtMs;
  });

  return sorted;
}
