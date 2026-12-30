import {Chess} from 'chess.js';
import type {MoveRecord} from './chessGame.ts';

export interface OpeningMatch {
  readonly eco: string;
  readonly name: string;
  readonly plyCount: number;
}

interface OpeningEntry {
  readonly eco: string;
  readonly name: string;
  readonly sans: readonly string[];
}

/**
 * Compact built-in lookup table of well-known openings matched by exact SAN prefix.
 * Zero external datasets or claims beyond this bundled table.
 */
export const BUILT_IN_OPENINGS: readonly OpeningEntry[] = [
  {eco: 'C65', name: 'Ruy Lopez: Berlin Defense', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6']},
  {eco: 'C60', name: 'Ruy Lopez', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']},
  {eco: 'C53', name: 'Italian Game: Giuoco Piano', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5']},
  {eco: 'C55', name: 'Italian Game: Two Knights Defense', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6']},
  {eco: 'C50', name: 'Italian Game', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']},
  {eco: 'C45', name: 'Scotch Game', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'd4']},
  {eco: 'C42', name: 'Petrov Defense', sans: ['e4', 'e5', 'Nf3', 'Nf6']},
  {eco: 'C41', name: 'Philidor Defense', sans: ['e4', 'e5', 'Nf3', 'd6']},
  {eco: 'C30', name: "King's Gambit", sans: ['e4', 'e5', 'f4']},
  {eco: 'C25', name: 'Vienna Game', sans: ['e4', 'e5', 'Nc3']},
  {eco: 'B90', name: 'Sicilian Defense: Najdorf', sans: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']},
  {eco: 'B70', name: 'Sicilian Defense: Dragon', sans: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6']},
  {eco: 'B23', name: 'Sicilian Defense: Closed', sans: ['e4', 'c5', 'Nc3']},
  {eco: 'B20', name: 'Sicilian Defense', sans: ['e4', 'c5']},
  {eco: 'C00', name: 'French Defense: Advance', sans: ['e4', 'e6', 'd4', 'd5', 'e5']},
  {eco: 'C00', name: 'French Defense', sans: ['e4', 'e6']},
  {eco: 'B12', name: 'Caro-Kann Defense: Advance', sans: ['e4', 'c6', 'd4', 'd5', 'e5']},
  {eco: 'B10', name: 'Caro-Kann Defense', sans: ['e4', 'c6']},
  {eco: 'B01', name: 'Scandinavian Defense', sans: ['e4', 'd5']},
  {eco: 'B06', name: 'Modern Defense', sans: ['e4', 'g6']},
  {eco: 'B07', name: 'Pirc Defense', sans: ['e4', 'd6', 'd4', 'Nf6']},
  {eco: 'B02', name: 'Alekhine Defense', sans: ['e4', 'Nf6']},
  {eco: 'D30', name: "Queen's Gambit Declined", sans: ['d4', 'd5', 'c4', 'e6']},
  {eco: 'D20', name: "Queen's Gambit Accepted", sans: ['d4', 'd5', 'c4', 'dxc4']},
  {eco: 'D10', name: 'Slav Defense', sans: ['d4', 'd5', 'c4', 'c6']},
  {eco: 'D06', name: "Queen's Gambit", sans: ['d4', 'd5', 'c4']},
  {eco: 'D02', name: 'London System', sans: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4']},
  {eco: 'D00', name: 'London System', sans: ['d4', 'd5', 'Bf4']},
  {eco: 'E60', name: "King's Indian Defense", sans: ['d4', 'Nf6', 'c4', 'g6']},
  {eco: 'E20', name: 'Nimzo-Indian Defense', sans: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4']},
  {eco: 'E12', name: "Queen's Indian Defense", sans: ['d4', 'Nf6', 'c4', 'e6', 'Nf3', 'b6']},
  {eco: 'D80', name: 'Grunfeld Defense', sans: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5']},
  {eco: 'A80', name: 'Dutch Defense', sans: ['d4', 'f5']},
  {eco: 'A45', name: 'Trompowsky Attack', sans: ['d4', 'Nf6', 'Bg5']},
  {eco: 'A10', name: 'English Opening', sans: ['c4']},
  {eco: 'A04', name: 'Reti Opening', sans: ['Nf3', 'd5', 'c4']},
];

/** Returns the longest matching built-in opening for a sequence of SAN moves. */
export function identifyOpeningFromSans(sans: readonly string[]): OpeningMatch | null {
  let best: OpeningEntry | null = null;
  for (const entry of BUILT_IN_OPENINGS) {
    if (entry.sans.length > sans.length) {
      continue;
    }
    let matches = true;
    for (let i = 0; i < entry.sans.length; i += 1) {
      if (sans[i] !== entry.sans[i]) {
        matches = false;
        break;
      }
    }
    if (matches && (!best || entry.sans.length > best.sans.length)) {
      best = entry;
    }
  }
  if (!best) {
    return null;
  }
  return {
    eco: best.eco,
    name: best.name,
    plyCount: best.sans.length,
  };
}

export function identifyOpeningFromRecords(
  records: readonly Pick<MoveRecord, 'san'>[],
): OpeningMatch | null {
  if (records.length === 0) {
    return null;
  }
  return identifyOpeningFromSans(records.map((r) => r.san));
}

export function identifyOpeningFromPgn(pgn: string): OpeningMatch | null {
  if (!pgn.trim()) {
    return null;
  }
  try {
    const chess = new Chess();
    chess.loadPgn(pgn);
    return identifyOpeningFromSans(chess.history());
  } catch {
    return null;
  }
}
