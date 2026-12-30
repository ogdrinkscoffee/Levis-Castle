import { Chess } from 'chess.js';
import { parseFenStrict, parsePgnStrict, MAX_PGN_BYTES } from './chessEngine';

const WIN_PROB_K = 0.00368208;
const GLICKO2_SCALE = 173.7178;

export type MoveTier =
  | 'Book'
  | 'Brilliant'
  | 'Great'
  | 'Best'
  | 'Excellent'
  | 'Good'
  | 'Inaccuracy'
  | 'Mistake'
  | 'Blunder';

export interface MoveTierMeta {
  tier: MoveTier;
  glyph: string;
  tokenKey:
    | 'book'
    | 'brilliant'
    | 'great'
    | 'best'
    | 'excellent'
    | 'good'
    | 'inaccuracy'
    | 'mistake'
    | 'blunder';
}

export const MOVE_TIER_META: Record<MoveTier, MoveTierMeta> = {
  Book: { tier: 'Book', glyph: 'B', tokenKey: 'book' },
  Brilliant: { tier: 'Brilliant', glyph: '!!', tokenKey: 'brilliant' },
  Great: { tier: 'Great', glyph: '!', tokenKey: 'great' },
  Best: { tier: 'Best', glyph: '*', tokenKey: 'best' },
  Excellent: { tier: 'Excellent', glyph: '+', tokenKey: 'excellent' },
  Good: { tier: 'Good', glyph: '=', tokenKey: 'good' },
  Inaccuracy: { tier: 'Inaccuracy', glyph: '?!', tokenKey: 'inaccuracy' },
  Mistake: { tier: 'Mistake', glyph: '?', tokenKey: 'mistake' },
  Blunder: { tier: 'Blunder', glyph: '??', tokenKey: 'blunder' },
};

export interface MoveClassification {
  tier: MoveTier;
  glyph: string;
  winProbBefore: number;
  winProbAfter: number;
  winProbLoss: number;
}

export function winProbabilityFromCp(centipawns: number): number {
  if (!Number.isFinite(centipawns)) {
    return centipawns > 0 ? 1.0 : 0.0;
  }
  return 1.0 / (1.0 + Math.exp(-WIN_PROB_K * centipawns));
}

export function effectiveCentipawns(scoreCp: number | null, mateIn: number | null): number {
  if (mateIn !== null) {
    if (mateIn > 0) return 10_000 - mateIn * 10;
    if (mateIn < 0) return -10_000 - mateIn * 10;
    return 0;
  }
  return scoreCp ?? 0;
}

export function normalizeScoreToWhiteCp(
  scoreCp: number | null,
  mateIn: number | null,
  sideToMove: 'w' | 'b'
): { whiteCp: number; whiteMate: number | null } {
  const sign = sideToMove === 'w' ? 1 : -1;
  if (mateIn !== null) {
    const whiteMate = mateIn * sign;
    return {
      whiteCp: effectiveCentipawns(null, whiteMate),
      whiteMate,
    };
  }
  return {
    whiteCp: (scoreCp ?? 0) * sign,
    whiteMate: null,
  };
}

export function classifyMove(params: {
  evalBeforeCp: number;
  evalAfterCp: number;
  secondBestCp?: number | null;
  isBook?: boolean;
  isBestMove?: boolean;
  isPieceSacrifice?: boolean;
}): MoveClassification {
  const winProbBefore = winProbabilityFromCp(params.evalBeforeCp);
  const winProbAfter = winProbabilityFromCp(params.evalAfterCp);
  const winProbLoss = Math.max(0, winProbBefore - winProbAfter);
  const secondBestCp = params.secondBestCp ?? null;
  const isBest = Boolean(params.isBestMove);
  const isSac = Boolean(params.isPieceSacrifice);

  let tier: MoveTier;
  if (params.isBook) {
    tier = 'Book';
  } else if (isSac && isBest && winProbAfter >= 0.45 && winProbLoss <= 0.03) {
    tier = 'Brilliant';
  } else if (
    isBest &&
    secondBestCp !== null &&
    winProbAfter - winProbabilityFromCp(secondBestCp) >= 0.12
  ) {
    tier = 'Great';
  } else if (isBest || winProbLoss <= 0.005) {
    tier = 'Best';
  } else if (winProbLoss <= 0.02) {
    tier = 'Excellent';
  } else if (winProbLoss <= 0.05) {
    tier = 'Good';
  } else if (winProbLoss <= 0.1) {
    tier = 'Inaccuracy';
  } else if (winProbLoss <= 0.2) {
    tier = 'Mistake';
  } else {
    tier = 'Blunder';
  }

  return {
    tier,
    glyph: MOVE_TIER_META[tier].glyph,
    winProbBefore,
    winProbAfter,
    winProbLoss,
  };
}

export function computeAccuracyPercent(winProbLosses: number[]): number {
  if (winProbLosses.length === 0) return 100;
  const perMoveAccuracies = winProbLosses.map((loss) => {
    const clamped = Math.max(0, Math.min(1, loss));
    const acc = 103.1668 * Math.exp(-0.04354 * (clamped * 100)) - 3.1669;
    return Math.max(0, Math.min(100, acc));
  });
  const sum = perMoveAccuracies.reduce((a, b) => a + b, 0);
  return Math.round((sum / perMoveAccuracies.length) * 10) / 10;
}

// -----------------------------------------------------------------------------
// Glicko-2 Ratings & Local Calendar Streak (`crates/chess-core/src/ratings.rs` parity)
// -----------------------------------------------------------------------------

export interface Glicko2Rating {
  rating: number;
  rd: number;
  volatility: number;
}

export interface Glicko2MatchOutcome {
  opponent: Glicko2Rating;
  score: number; // 1.0 win, 0.5 draw, 0.0 loss
}

export function defaultGlicko2Rating(): Glicko2Rating {
  return { rating: 1500, rd: 350, volatility: 0.06 };
}

function gFn(phi: number): number {
  return 1.0 / Math.sqrt(1.0 + (3.0 * phi * phi) / (Math.PI * Math.PI));
}

function eFn(mu: number, muJ: number, phiJ: number): number {
  return 1.0 / (1.0 + Math.exp(-gFn(phiJ) * (mu - muJ)));
}

export function updateGlicko2(
  player: Glicko2Rating,
  outcomes: Glicko2MatchOutcome[],
  tau = 0.5
): Glicko2Rating {
  if (
    !Number.isFinite(player.rating) ||
    !Number.isFinite(player.rd) ||
    !Number.isFinite(player.volatility) ||
    player.rd <= 0 ||
    player.volatility <= 0 ||
    !Number.isFinite(tau) ||
    tau <= 0
  ) {
    throw new Error('Invalid finite/positive Glicko-2 parameters.');
  }

  const mu = (player.rating - 1500) / GLICKO2_SCALE;
  const phi = player.rd / GLICKO2_SCALE;
  const sigma = player.volatility;

  if (outcomes.length === 0) {
    const phiStar = Math.sqrt(phi * phi + sigma * sigma);
    return {
      rating: player.rating,
      rd: Math.min(350, phiStar * GLICKO2_SCALE),
      volatility: sigma,
    };
  }

  let vInv = 0;
  let deltaSum = 0;
  for (const outcome of outcomes) {
    if (!Number.isFinite(outcome.score) || outcome.score < 0 || outcome.score > 1) {
      throw new Error('Match score must be between 0.0 and 1.0.');
    }
    const muJ = (outcome.opponent.rating - 1500) / GLICKO2_SCALE;
    const phiJ = outcome.opponent.rd / GLICKO2_SCALE;
    const g = gFn(phiJ);
    const e = eFn(mu, muJ, phiJ);
    vInv += g * g * e * (1 - e);
    deltaSum += g * (outcome.score - e);
  }

  if (vInv <= Number.EPSILON) {
    throw new Error('Glicko-2 variance could not converge.');
  }

  const v = 1 / vInv;
  const delta = v * deltaSum;
  const a = Math.log(sigma * sigma);
  const tauSq = tau * tau;

  const f = (x: number): number => {
    const expX = Math.exp(x);
    const denom = phi * phi + v + expX;
    return (expX * (delta * delta - phi * phi - v - expX)) / (2 * denom * denom) - (x - a) / tauSq;
  };

  let boundA = a;
  let boundB: number;
  if (delta * delta > phi * phi + v) {
    boundB = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    let cand = a - k * tau;
    while (f(cand) < 0 && k < 64) {
      k += 1;
      cand = a - k * tau;
    }
    boundB = cand;
  }

  let fa = f(boundA);
  let fb = f(boundB);
  let iters = 0;
  while (Math.abs(boundB - boundA) > 1e-6 && iters < 64) {
    const c = boundA + ((boundA - boundB) * fa) / (fb - fa);
    const fc = f(c);
    if (fc * fb <= 0) {
      boundA = boundB;
      fa = fb;
    } else {
      fa *= 0.5;
    }
    boundB = c;
    fb = fc;
    iters += 1;
  }

  const newSigma = Math.exp(boundA / 2);
  const phiStar = Math.sqrt(phi * phi + newSigma * newSigma);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * deltaSum;

  return {
    rating: Math.round((1500 + GLICKO2_SCALE * newMu) * 10) / 10,
    rd: Math.round(GLICKO2_SCALE * newPhi * 10) / 10,
    volatility: newSigma,
  };
}

export interface DailyStreak {
  current: number;
  longest: number;
  lastDay: number | null;
}

export function localEpochDay(date = new Date()): number {
  const localMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.floor((localMidnight.getTime() - localMidnight.getTimezoneOffset() * 60_000) / 86_400_000);
}

export function recordStreakDay(streak: DailyStreak, dayIndex: number): DailyStreak {
  if (streak.lastDay === null) {
    return { current: 1, longest: Math.max(streak.longest, 1), lastDay: dayIndex };
  }
  if (dayIndex === streak.lastDay) {
    return streak;
  }
  if (dayIndex === streak.lastDay + 1) {
    const next = streak.current + 1;
    return { current: next, longest: Math.max(streak.longest, next), lastDay: dayIndex };
  }
  if (dayIndex > streak.lastDay + 1) {
    return { current: 1, longest: Math.max(streak.longest, 1), lastDay: dayIndex };
  }
  return streak;
}

export function effectiveStreak(streak: DailyStreak, todayDayIndex: number): number {
  if (streak.lastDay === null) return 0;
  return todayDayIndex <= streak.lastDay + 1 ? streak.current : 0;
}

// -----------------------------------------------------------------------------
// SM-2 Lite Spaced Repetition (`0..=5`)
// -----------------------------------------------------------------------------

export type Sm2Quality = 0 | 1 | 2 | 3 | 4 | 5;

export interface Sm2Card {
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  dueEpochDay: number;
}

export function defaultSm2Card(todayEpochDay = 0): Sm2Card {
  return {
    repetitions: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    dueEpochDay: todayEpochDay,
  };
}

export function sm2Next(card: Sm2Card, quality: Sm2Quality, todayEpochDay: number): Sm2Card {
  if (!Number.isFinite(card.easeFactor) || card.easeFactor < 1.3) {
    throw new Error('SM-2 ease factor must be at least 1.3.');
  }
  const deltaEf = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const newEase = Math.max(1.3, Math.round((card.easeFactor + deltaEf) * 1000) / 1000);
  let newReps = 0;
  let newInterval = 1;
  if (quality >= 3) {
    if (card.repetitions === 0) newInterval = 1;
    else if (card.repetitions === 1) newInterval = 6;
    else newInterval = Math.max(1, Math.round(Math.max(1, card.intervalDays) * newEase));
    newReps = card.repetitions + 1;
  }
  return {
    repetitions: newReps,
    intervalDays: newInterval,
    easeFactor: newEase,
    dueEpochDay: todayEpochDay + newInterval,
  };
}

// -----------------------------------------------------------------------------
// Safe Imported CC0 Puzzle & Opening Pack Parsers (Zero Fabricated Content)
// -----------------------------------------------------------------------------

export interface ImportedPuzzle {
  id: string;
  fen: string;
  movesUci: string[]; // First move may be setup or solution depending on JSON; stored cleanly
  rating: number;
  rd: number;
  themes: string[];
  sourceName: string;
}

export interface ImportedOpeningLine {
  id: string;
  eco: string;
  name: string;
  initialFen: string;
  movesSan: string[];
  movesUci: string[];
  sourceName: string;
}

export function parsePuzzlePackFile(
  raw: string,
  sourceName: string
): { items: ImportedPuzzle[]; rejectedCount: number; error?: string } {
  if (new TextEncoder().encode(raw).length > MAX_PGN_BYTES) {
    return { items: [], rejectedCount: 0, error: 'Puzzle file exceeds the 5 MB limit.' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { items: [], rejectedCount: 0, error: 'Puzzle file is empty.' };
  }

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { puzzles?: unknown[] }).puzzles)
        ? (parsed as { puzzles: unknown[] }).puzzles
        : [];
      const items: ImportedPuzzle[] = [];
      let rejectedCount = 0;

      for (let i = 0; i < list.length && items.length < 500; i += 1) {
        const entry = list[i] as Record<string, unknown>;
        const fenRaw = typeof entry?.fen === 'string' ? entry.fen : '';
        const movesRaw = Array.isArray(entry?.moves)
          ? entry.moves.map((m) => String(m).trim()).filter(Boolean)
          : typeof entry?.moves === 'string'
          ? entry.moves.trim().split(/\s+/).filter(Boolean)
          : [];
        const ratingRaw = Number(entry?.rating ?? 1500);
        const rdRaw = Number(entry?.rd ?? 80);

        const fenCheck = parseFenStrict(fenRaw);
        if (!fenCheck.ok || movesRaw.length === 0) {
          rejectedCount += 1;
          continue;
        }
        const chess = new Chess(fenCheck.value.fen());
        const validatedUci: string[] = [];
        let legalChain = true;
        for (const mvStr of movesRaw) {
          try {
            const mv =
              /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(mvStr)
                ? chess.move({
                    from: mvStr.slice(0, 2),
                    to: mvStr.slice(2, 4),
                    promotion: mvStr[4] as 'q' | 'r' | 'b' | 'n' | undefined,
                  })
                : chess.move(mvStr);
            validatedUci.push(`${mv.from}${mv.to}${mv.promotion ?? ''}`);
          } catch {
            legalChain = false;
            break;
          }
        }
        if (!legalChain || validatedUci.length === 0) {
          rejectedCount += 1;
          continue;
        }

        items.push({
          id: typeof entry?.id === 'string' && entry.id.trim() ? entry.id.trim() : `puz_${i + 1}`,
          fen: fenCheck.value.fen(),
          movesUci: validatedUci,
          rating: Number.isFinite(ratingRaw) ? Math.max(400, Math.min(3200, ratingRaw)) : 1500,
          rd: Number.isFinite(rdRaw) ? Math.max(30, Math.min(350, rdRaw)) : 80,
          themes: Array.isArray(entry?.themes) ? entry.themes.map(String).slice(0, 8) : [],
          sourceName,
        });
      }

      if (items.length === 0) {
        return {
          items: [],
          rejectedCount,
          error: 'No valid chess puzzles were found in this JSON file (expected { fen, moves, rating }).',
        };
      }
      return { items, rejectedCount };
    } catch {
      return { items: [], rejectedCount: 0, error: 'Could not parse JSON puzzle pack.' };
    }
  }

  return {
    items: [],
    rejectedCount: 0,
    error: 'Upload a JSON puzzle pack containing { id, fen, moves, rating } objects.',
  };
}

export function parseOpeningPackFile(
  raw: string,
  sourceName: string
): { items: ImportedOpeningLine[]; rejectedCount: number; error?: string } {
  if (new TextEncoder().encode(raw).length > MAX_PGN_BYTES) {
    return { items: [], rejectedCount: 0, error: 'Opening pack exceeds the 5 MB limit.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { items: [], rejectedCount: 0, error: 'Opening pack file is empty.' };
  }

  if (trimmed.startsWith('[') && !trimmed.startsWith('[Event ') && !trimmed.startsWith('[ECO ')) {
    // JSON array
    try {
      const parsed = JSON.parse(trimmed) as unknown[];
      const items: ImportedOpeningLine[] = [];
      let rejectedCount = 0;
      for (let i = 0; i < parsed.length && items.length < 500; i += 1) {
        const entry = parsed[i] as Record<string, unknown>;
        const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
        const eco = typeof entry?.eco === 'string' ? entry.eco.trim() : 'ECO';
        const fenRaw = typeof entry?.fen === 'string' ? entry.fen : new Chess().fen();
        const fenCheck = parseFenStrict(fenRaw);
        const movesRaw = Array.isArray(entry?.moves) ? entry.moves.map(String) : [];
        if (!name || !fenCheck.ok || movesRaw.length === 0) {
          rejectedCount += 1;
          continue;
        }
        const chess = new Chess(fenCheck.value.fen());
        const movesSan: string[] = [];
        const movesUci: string[] = [];
        let ok = true;
        for (const token of movesRaw) {
          try {
            const mv = chess.move(token);
            movesSan.push(mv.san);
            movesUci.push(`${mv.from}${mv.to}${mv.promotion ?? ''}`);
          } catch {
            ok = false;
            break;
          }
        }
        if (!ok) {
          rejectedCount += 1;
          continue;
        }
        items.push({
          id: typeof entry?.id === 'string' && entry.id.trim() ? entry.id.trim() : `open_${i + 1}`,
          eco,
          name,
          initialFen: fenCheck.value.fen(),
          movesSan,
          movesUci,
          sourceName,
        });
      }
      if (items.length === 0) {
        return { items: [], rejectedCount, error: 'No valid opening lines found in JSON file.' };
      }
      return { items, rejectedCount };
    } catch {
      return { items: [], rejectedCount: 0, error: 'Malformed JSON in opening pack.' };
    }
  }

  // PGN opening line or repertoire
  const chunks = trimmed.split(/\n(?=\[Event\s)/g);
  const items: ImportedOpeningLine[] = [];
  let rejectedCount = 0;

  chunks.forEach((chunk, idx) => {
    if (items.length >= 500) return;
    const res = parsePgnStrict(chunk);
    if (!res.ok || res.value.moves.length === 0) {
      rejectedCount += 1;
      return;
    }
    const tags = res.value.tags;
    items.push({
      id: `pgn_open_${idx + 1}_${tags.ECO ?? 'ECO'}`,
      eco: tags.ECO || 'ECO',
      name: tags.Opening || tags.Variation || tags.Event || `Imported Line ${idx + 1}`,
      initialFen: res.value.initialFen,
      movesSan: res.value.moves.map((m) => m.san),
      movesUci: res.value.moves.map((m) => m.uci),
      sourceName,
    });
  });

  if (items.length === 0) {
    return {
      items: [],
      rejectedCount,
      error: 'No valid opening PGN games found in this file.',
    };
  }
  return { items, rejectedCount };
}
