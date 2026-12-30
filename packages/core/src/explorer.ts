import {Chess} from 'chess.js';
import type {SavedGame} from '../../contracts/src/index.ts';
import type {StoredGameRecord} from './database.ts';
import {extractMovesFromPgn, INITIAL_FEN} from './chessGame.ts';
import {identifyOpeningFromSans} from './openings.ts';

export interface ExplorerMoveStat {
  readonly san: string;
  readonly uci: string;
  readonly games: number;
  readonly whiteWins: number;
  readonly draws: number;
  readonly blackWins: number;
  readonly whitePct: number;
  readonly drawPct: number;
  readonly blackPct: number;
  readonly matchingGameIds: readonly string[];
}

export interface ExplorerPositionResult {
  readonly positionKey: string;
  readonly totalGames: number;
  readonly whiteWins: number;
  readonly draws: number;
  readonly blackWins: number;
  readonly eco: string | null;
  readonly openingName: string | null;
  readonly moves: readonly ExplorerMoveStat[];
  readonly matchingGameIds: readonly string[];
}

export interface ExplorerGameSource {
  readonly id: string;
  readonly pgn: string;
  readonly result: '1-0' | '0-1' | '1/2-1/2' | '*';
}

/**
 * Normalizes a FEN to its position-transposition key (piece placement, turn, castling, en passant).
 */
export function normalizePositionKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(' ');
}

export function savedGameToExplorerSource(game: SavedGame): ExplorerGameSource {
  const result: ExplorerGameSource['result'] =
    game.result === 'white'
      ? '1-0'
      : game.result === 'black'
        ? '0-1'
        : game.result === 'draw'
          ? '1/2-1/2'
          : '*';
  return {id: game.id, pgn: game.pgn, result};
}

export function storedGameToExplorerSource(game: StoredGameRecord): ExplorerGameSource {
  return {id: game.id, pgn: game.pgn, result: game.result};
}

/**
 * Computes real move frequencies, W/D/L% bars, and transpositions strictly from the
 * user's own saved + imported database games. Zero fake master DB numbers (RULE-03).
 */
export function queryPersonalExplorer(
  sources: readonly ExplorerGameSource[],
  targetFen: string = INITIAL_FEN,
  currentSans: readonly string[] = [],
  maxPliesPerGame = 32,
): ExplorerPositionResult {
  const targetKey = normalizePositionKey(targetFen);
  const opening = identifyOpeningFromSans(currentSans);

  const moveAgg = new Map<
    string,
    {
      san: string;
      uci: string;
      games: number;
      whiteWins: number;
      draws: number;
      blackWins: number;
      matchingGameIds: string[];
    }
  >();

  let totalGames = 0;
  let whiteWins = 0;
  let draws = 0;
  let blackWins = 0;
  const matchingGameIds: string[] = [];

  for (const src of sources) {
    if (!src.pgn || src.pgn.trim().length === 0) continue;
    let chess: Chess;
    let records: ReturnType<typeof extractMovesFromPgn>['records'];
    try {
      records = extractMovesFromPgn(src.pgn).records;
      chess = new Chess();
    } catch {
      continue;
    }

    const limit = Math.min(records.length, maxPliesPerGame);
    let matchedInGame = false;
    for (let i = 0; i < limit; i += 1) {
      const key = normalizePositionKey(chess.fen());
      const nextRec = records[i];
      if (key === targetKey) {
        if (!matchedInGame) {
          matchedInGame = true;
          totalGames += 1;
          matchingGameIds.push(src.id);
          if (src.result === '1-0') whiteWins += 1;
          else if (src.result === '1/2-1/2') draws += 1;
          else if (src.result === '0-1') blackWins += 1;
        }
        const entry = moveAgg.get(nextRec.san) ?? {
          san: nextRec.san,
          uci: nextRec.uci,
          games: 0,
          whiteWins: 0,
          draws: 0,
          blackWins: 0,
          matchingGameIds: [],
        };
        entry.games += 1;
        if (src.result === '1-0') entry.whiteWins += 1;
        else if (src.result === '1/2-1/2') entry.draws += 1;
        else if (src.result === '0-1') entry.blackWins += 1;
        if (!entry.matchingGameIds.includes(src.id)) {
          entry.matchingGameIds.push(src.id);
        }
        moveAgg.set(nextRec.san, entry);
      }

      try {
        chess.move(nextRec.san);
      } catch {
        break;
      }
    }
  }

  const moves: ExplorerMoveStat[] = [...moveAgg.values()]
    .map((m) => {
      const denom = Math.max(1, m.whiteWins + m.draws + m.blackWins);
      return {
        ...m,
        whitePct: Math.round((m.whiteWins / denom) * 100),
        drawPct: Math.round((m.draws / denom) * 100),
        blackPct: Math.round((m.blackWins / denom) * 100),
      };
    })
    .sort((a, b) => b.games - a.games || a.san.localeCompare(b.san));

  return {
    positionKey: targetKey,
    totalGames,
    whiteWins,
    draws,
    blackWins,
    eco: opening?.eco ?? null,
    openingName: opening?.name ?? null,
    moves,
    matchingGameIds,
  };
}
