import {Chess} from 'chess.js';
import type {MultiPvLine} from '../../contracts/src/index.ts';

export interface ParsedUciOption {
  readonly name: string;
  readonly type: string;
  readonly defaultValue?: string;
  readonly min?: number;
  readonly max?: number;
}

export interface ParsedUciInfo {
  readonly depth: number;
  readonly multipv: number;
  readonly nodes?: number;
  readonly nps?: number;
  readonly scoreCp: number | null;
  readonly scoreMate: number | null;
  readonly isBound: boolean;
  readonly pvUci: readonly string[];
}

export interface StockfishCapabilities {
  readonly uciOkReceived: boolean;
  readonly eloMin: number;
  readonly eloMax: number;
  readonly multiPvMax: number;
  readonly threadsDefault: number;
}

export const DEFAULT_STOCKFISH_CAPABILITIES: StockfishCapabilities = {
  uciOkReceived: false,
  eloMin: 1320,
  eloMax: 3190,
  multiPvMax: 500,
  threadsDefault: 1,
};

/**
 * Parses a UCI `option name ... type ...` line emitted during `uci` handshake.
 */
export function parseUciOptionLine(line: string): ParsedUciOption | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('option ')) {
    return null;
  }
  const match = /^option\s+name\s+(.+?)\s+type\s+(\S+)(.*)$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const name = match[1].trim();
  const type = match[2].trim();
  const rest = match[3] ?? '';

  const defaultMatch = /\bdefault\s+(.+?)(?=\s+(?:min|max|var)\b|$)/.exec(rest);
  const minMatch = /\bmin\s+(-?\d+)/.exec(rest);
  const maxMatch = /\bmax\s+(-?\d+)/.exec(rest);

  return {
    name,
    type,
    ...(defaultMatch ? {defaultValue: defaultMatch[1].trim()} : {}),
    ...(minMatch ? {min: Number.parseInt(minMatch[1], 10)} : {}),
    ...(maxMatch ? {max: Number.parseInt(maxMatch[1], 10)} : {}),
  };
}

export function applyParsedOptionToCapabilities(
  caps: StockfishCapabilities,
  option: ParsedUciOption,
): StockfishCapabilities {
  if (option.name === 'UCI_Elo') {
    const eloMin = typeof option.min === 'number' && Number.isFinite(option.min) ? option.min : caps.eloMin;
    const eloMax = typeof option.max === 'number' && Number.isFinite(option.max) ? option.max : caps.eloMax;
    return {...caps, eloMin, eloMax};
  }
  if (option.name === 'MultiPV' && typeof option.max === 'number' && Number.isFinite(option.max)) {
    return {...caps, multiPvMax: option.max};
  }
  if (option.name === 'Threads' && option.defaultValue) {
    const parsed = Number.parseInt(option.defaultValue, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      return {...caps, threadsDefault: parsed};
    }
  }
  return caps;
}

/**
 * Parses a UCI `info ... pv ...` line. Returns null if no depth, score, or pv is present.
 */
export function parseUciInfoLine(line: string): ParsedUciInfo | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('info ')) {
    return null;
  }

  const tokens = trimmed.split(/\s+/);
  let depth: number | null = null;
  let multipv = 1;
  let nodes: number | undefined;
  let nps: number | undefined;
  let scoreCp: number | null = null;
  let scoreMate: number | null = null;
  let isBound = false;
  let pvStart = -1;

  for (let i = 1; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === 'depth' && i + 1 < tokens.length) {
      const val = Number.parseInt(tokens[i + 1], 10);
      if (Number.isFinite(val)) {
        depth = val;
      }
      i += 1;
    } else if (tok === 'multipv' && i + 1 < tokens.length) {
      const val = Number.parseInt(tokens[i + 1], 10);
      if (Number.isFinite(val) && val >= 1) {
        multipv = val;
      }
      i += 1;
    } else if (tok === 'nodes' && i + 1 < tokens.length) {
      const val = Number.parseInt(tokens[i + 1], 10);
      if (Number.isFinite(val) && val >= 0) {
        nodes = val;
      }
      i += 1;
    } else if (tok === 'nps' && i + 1 < tokens.length) {
      const val = Number.parseInt(tokens[i + 1], 10);
      if (Number.isFinite(val) && val >= 0) {
        nps = val;
      }
      i += 1;
    } else if (tok === 'score' && i + 2 < tokens.length) {
      const kind = tokens[i + 1];
      const val = Number.parseInt(tokens[i + 2], 10);
      if (kind === 'cp' && Number.isFinite(val)) {
        scoreCp = val;
        scoreMate = null;
      } else if (kind === 'mate' && Number.isFinite(val)) {
        scoreMate = val;
        scoreCp = null;
      }
      i += 2;
      if (i + 1 < tokens.length && (tokens[i + 1] === 'lowerbound' || tokens[i + 1] === 'upperbound')) {
        isBound = true;
        i += 1;
      }
    } else if (tok === 'pv') {
      pvStart = i + 1;
      break;
    }
  }

  if (depth === null || (scoreCp === null && scoreMate === null) || pvStart < 0) {
    return null;
  }

  const pvUci = tokens.slice(pvStart).filter((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t));
  if (pvUci.length === 0) {
    return null;
  }

  return {
    depth,
    multipv,
    ...(nodes !== undefined ? {nodes} : {}),
    ...(nps !== undefined ? {nps} : {}),
    scoreCp,
    scoreMate,
    isBound,
    pvUci,
  };
}

export function parseBestMoveLine(line: string): {readonly bestMove: string | null; readonly ponder?: string} | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('bestmove ')) {
    return null;
  }
  const tokens = trimmed.split(/\s+/);
  const move = tokens[1];
  if (!move || move === '(none)') {
    return {bestMove: null};
  }
  const ponderIdx = tokens.indexOf('ponder');
  const ponder = ponderIdx >= 0 && tokens[ponderIdx + 1] ? tokens[ponderIdx + 1] : undefined;
  return {bestMove: move, ...(ponder ? {ponder} : {})};
}

/**
 * UCI reports scores from the side-to-move's perspective.
 * Convert to White's perspective (+ve = White ahead, -ve = Black ahead) for app UI & EvalBar.
 */
export function normalizeUciScoreToWhite(
  turn: 'w' | 'b',
  scoreCp: number | null,
  scoreMate: number | null,
): {readonly scoreCp: number; readonly mate: number | null} {
  const sign = turn === 'w' ? 1 : -1;
  if (scoreMate !== null) {
    const signedMate = sign * scoreMate;
    const cp = signedMate > 0 ? 90_000 - Math.min(99, Math.abs(signedMate)) : -90_000 + Math.min(99, Math.abs(signedMate));
    return {scoreCp: cp, mate: signedMate};
  }
  const rawCp = scoreCp ?? 0;
  return {scoreCp: sign * rawCp, mate: null};
}

export function uciPvToSan(fen: string, pvUci: readonly string[], maxMoves = 6): readonly string[] {
  const chess = new Chess(fen);
  const result: string[] = [];
  for (const uci of pvUci.slice(0, maxMoves)) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
    try {
      const moved = chess.move({from, to, ...(promotion ? {promotion} : {})});
      if (!moved) break;
      result.push(moved.san);
    } catch {
      break;
    }
  }
  return result;
}

export function buildMultiPvLines(
  fen: string,
  infoByRank: ReadonlyMap<number, ParsedUciInfo>,
  maxLines = 3,
): readonly MultiPvLine[] {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const lines: MultiPvLine[] = [];

  for (let rank = 1; rank <= Math.min(5, Math.max(1, maxLines)); rank += 1) {
    const info = infoByRank.get(rank);
    if (!info || info.pvUci.length === 0) continue;
    const pvSan = uciPvToSan(fen, info.pvUci, 8);
    if (pvSan.length === 0) continue;
    const norm = normalizeUciScoreToWhite(turn, info.scoreCp, info.scoreMate);
    lines.push({
      rank: rank as 1 | 2 | 3 | 4 | 5,
      scoreCp: norm.scoreCp,
      mate: norm.mate,
      depth: info.depth,
      ...(info.nodes !== undefined ? {nodes: info.nodes} : {}),
      ...(info.nps !== undefined ? {nps: info.nps} : {}),
      uci: info.pvUci[0],
      san: pvSan[0],
      pvUci: info.pvUci.slice(0, 8),
      pvSan,
    });
  }
  return lines;
}
