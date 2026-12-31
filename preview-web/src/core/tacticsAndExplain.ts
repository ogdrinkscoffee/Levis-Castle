import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

export type MotifId =
  | 'checkmate'
  | 'check'
  | 'castling'
  | 'promotion'
  | 'capture'
  | 'fork'
  | 'pin'
  | 'discovered_attack'
  | 'hanging_piece'
  | 'passed_pawn'
  | 'center_control'
  | 'development';

export interface MoveExplanationResult {
  readonly motifs: MotifId[];
  readonly labels: string[];
  readonly summary: string;
}

const PIECE_VALUE: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

const PIECE_NAME: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const MOTIF_LABEL: Record<MotifId, string> = {
  checkmate: 'Checkmate',
  check: 'Check',
  castling: 'Castling',
  promotion: 'Promotion',
  capture: 'Capture',
  fork: 'Fork',
  pin: 'Pin',
  discovered_attack: 'Discovered attack',
  hanging_piece: 'Hanging piece',
  passed_pawn: 'Passed pawn',
  center_control: 'Center control',
  development: 'Development',
};

const CENTER_SQUARES = new Set<Square>(['d4', 'e4', 'd5', 'e5']);
const FILES = 'abcdefgh';

function squareCoords(sq: Square): [number, number] {
  return [FILES.indexOf(sq[0]), Number(sq[1]) - 1];
}

function coordsToSquare(f: number, r: number): Square | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}` as Square;
}

function otherColor(c: Color): Color {
  return c === 'w' ? 'b' : 'w';
}

function findKingSquare(chess: Chess, color: Color): Square | null {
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

function isPassedPawn(chess: Chess, sq: Square, color: Color): boolean {
  const [file, rank] = squareCoords(sq);
  const opp = otherColor(color);
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const p = board[r][f];
      if (!p || p.type !== 'p' || p.color !== opp) continue;
      const [ef, er] = squareCoords(p.square);
      if (Math.abs(ef - file) <= 1) {
        if (color === 'w' && er > rank) return false;
        if (color === 'b' && er < rank) return false;
      }
    }
  }
  return true;
}

function getPseudoAttacksFrom(chess: Chess, sq: Square): Square[] {
  const piece = chess.get(sq);
  if (!piece) return [];
  const [f, r] = squareCoords(sq);
  const out: Square[] = [];

  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? 1 : -1;
    for (const df of [-1, 1]) {
      const t = coordsToSquare(f + df, r + dir);
      if (t) out.push(t);
    }
    return out;
  }

  if (piece.type === 'n') {
    const jumps = [
      [1, 2], [2, 1], [2, -1], [1, -2],
      [-1, -2], [-2, -1], [-2, 1], [-1, 2],
    ];
    for (const [df, dr] of jumps) {
      const t = coordsToSquare(f + df, r + dr);
      if (t) out.push(t);
    }
    return out;
  }

  if (piece.type === 'k') {
    for (let df = -1; df <= 1; df += 1) {
      for (let dr = -1; dr <= 1; dr += 1) {
        if (df === 0 && dr === 0) continue;
        const t = coordsToSquare(f + df, r + dr);
        if (t) out.push(t);
      }
    }
    return out;
  }

  const dirs: [number, number][] = [];
  if (piece.type === 'b' || piece.type === 'q') {
    dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
  }
  if (piece.type === 'r' || piece.type === 'q') {
    dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
  }
  for (const [df, dr] of dirs) {
    let nf = f + df;
    let nr = r + dr;
    while (nf >= 0 && nf <= 7 && nr >= 0 && nr <= 7) {
      const t = coordsToSquare(nf, nr);
      if (!t) break;
      out.push(t);
      if (chess.get(t)) break;
      nf += df;
      nr += dr;
    }
  }
  return out;
}

function detectPinToKing(chess: Chess, attackerColor: Color): { sq: Square; role: PieceSymbol } | null {
  const defenderColor = otherColor(attackerColor);
  const kingSq = findKingSquare(chess, defenderColor);
  if (!kingSq) return null;
  const [kf, kr] = squareCoords(kingSq);
  const dirs: [number, number, PieceSymbol[]][] = [
    [1, 0, ['r', 'q']], [-1, 0, ['r', 'q']], [0, 1, ['r', 'q']], [0, -1, ['r', 'q']],
    [1, 1, ['b', 'q']], [1, -1, ['b', 'q']], [-1, 1, ['b', 'q']], [-1, -1, ['b', 'q']],
  ];
  for (const [df, dr, sliders] of dirs) {
    let nf = kf + df;
    let nr = kr + dr;
    let candidate: { sq: Square; role: PieceSymbol } | null = null;
    while (nf >= 0 && nf <= 7 && nr >= 0 && nr <= 7) {
      const t = coordsToSquare(nf, nr);
      if (!t) break;
      const p = chess.get(t);
      if (p) {
        if (!candidate) {
          if (p.color === defenderColor) {
            candidate = { sq: t, role: p.type };
          } else {
            break;
          }
        } else {
          if (p.color === attackerColor && sliders.includes(p.type)) {
            return candidate;
          }
          break;
        }
      }
      nf += df;
      nr += dr;
    }
  }
  return null;
}

/**
 * Deterministic, offline tactical & positional explanation for a single played move.
 * Accepts FEN before the move and SAN/UCI move text; never throws on malformed inputs.
 */
export function explainPlayedMove(
  beforeFen: string,
  moveUci: string,
  bestMoveUci?: string | null
): MoveExplanationResult {
  let before: Chess;
  try {
    before = new Chess(beforeFen);
  } catch {
    return { motifs: [], labels: [], summary: 'Unable to read this position.' };
  }
  const from = moveUci.slice(0, 2) as Square;
  const to = moveUci.slice(2, 4) as Square;
  const promotion = (moveUci[4] as PieceSymbol | undefined) ?? undefined;

  let after: Chess;
  let moved;
  try {
    after = new Chess(beforeFen);
    moved = after.move({ from, to, promotion });
  } catch {
    return { motifs: [], labels: [], summary: 'Move notation could not be matched to the board.' };
  }
  if (!moved) {
    return { motifs: [], labels: [], summary: 'Move notation could not be matched to the board.' };
  }

  const mover = moved.color;
  const opp = otherColor(mover);
  const motifs: MotifId[] = [];
  const notes: string[] = [];

  if (after.isCheckmate()) {
    motifs.push('checkmate');
    notes.push('Delivers checkmate and finishes the game.');
  } else if (after.isCheck()) {
    motifs.push('check');
    notes.push('Gives check to the opposing king.');
  }

  if (moved.flags.includes('k') || moved.flags.includes('q')) {
    motifs.push('castling');
    notes.push('Tucks the king into safety and brings the rook into play.');
  }

  if (moved.promotion) {
    motifs.push('promotion');
    notes.push(`Promotes a pawn into a ${PIECE_NAME[moved.promotion]}.`);
  }

  if (moved.captured) {
    motifs.push('capture');
    notes.push(`Captures a ${PIECE_NAME[moved.captured]} on ${moved.to}.`);
  }

  // Fork detection: attacks >= 2 valuable opposing pieces or king + undefended piece
  if (moved.piece !== 'k') {
    const attacks = getPseudoAttacksFrom(after, moved.to);
    const targets: { sq: Square; role: PieceSymbol }[] = [];
    for (const t of attacks) {
      const target = after.get(t);
      if (!target || target.color !== opp) continue;
      const valuable =
        target.type === 'k' ||
        PIECE_VALUE[target.type] > PIECE_VALUE[moved.piece] ||
        (!after.isAttacked(t, opp) && target.type !== 'p');
      if (valuable) {
        targets.push({ sq: t, role: target.type });
      }
    }
    if (targets.length >= 2) {
      motifs.push('fork');
      notes.push(
        `Forks the ${PIECE_NAME[targets[0].role]} on ${targets[0].sq} and ${PIECE_NAME[targets[1].role]} on ${targets[1].sq}.`
      );
    }
  }

  // King pin detection
  const pin = detectPinToKing(after, mover);
  if (pin) {
    motifs.push('pin');
    notes.push(`Pins the ${PIECE_NAME[pin.role]} on ${pin.sq} against the king.`);
  }

  // Discovered attack check (did a friendly slider newly hit opponent king/queen/rook?)
  const boardAfter = after.board();
  let discovered = false;
  for (let r = 0; r < 8 && !discovered; r += 1) {
    for (let f = 0; f < 8 && !discovered; f += 1) {
      const p = boardAfter[r][f];
      if (!p || p.color !== mover || p.square === moved.to) continue;
      if (p.type !== 'b' && p.type !== 'r' && p.type !== 'q') continue;
      const prevHits = getPseudoAttacksFrom(before, p.square).filter((sq) => {
        const tp = before.get(sq);
        return tp && tp.color === opp && (tp.type === 'k' || tp.type === 'q' || tp.type === 'r');
      });
      const nextHits = getPseudoAttacksFrom(after, p.square).filter((sq) => {
        const tp = after.get(sq);
        return tp && tp.color === opp && (tp.type === 'k' || tp.type === 'q' || tp.type === 'r');
      });
      if (nextHits.some((sq) => !prevHits.includes(sq))) {
        discovered = true;
      }
    }
  }
  if (discovered) {
    motifs.push('discovered_attack');
    notes.push('Uncovers a line attack from a piece behind it.');
  }

  // Hanging own piece warning
  let hanging: { sq: Square; role: PieceSymbol; value: number } | null = null;
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const p = boardAfter[r][f];
      if (!p || p.color !== mover || p.type === 'k' || p.type === 'p') continue;
      if (after.isAttacked(p.square, opp) && !after.isAttacked(p.square, mover)) {
        const val = PIECE_VALUE[p.type];
        if (!hanging || val > hanging.value) {
          hanging = { sq: p.square, role: p.type, value: val };
        }
      }
    }
  }
  if (hanging) {
    motifs.push('hanging_piece');
    notes.push(`Leaves your ${PIECE_NAME[hanging.role]} on ${hanging.sq} undefended and attacked.`);
  }

  // Passed pawn advance
  if (moved.piece === 'p' && isPassedPawn(after, moved.to, mover)) {
    motifs.push('passed_pawn');
    notes.push(`Advances a passed pawn on ${moved.to} with no opposing pawns ahead.`);
  }

  // Quiet positional commentary fallback
  if (notes.length === 0) {
    if (CENTER_SQUARES.has(moved.to)) {
      motifs.push('center_control');
      notes.push(`Fights for central space on ${moved.to}.`);
    } else if (
      (moved.piece === 'n' || moved.piece === 'b') &&
      ((mover === 'w' && moved.from[1] === '1') || (mover === 'b' && moved.from[1] === '8'))
    ) {
      motifs.push('development');
      notes.push(`Develops the ${PIECE_NAME[moved.piece]} off the back rank to ${moved.to}.`);
    } else {
      notes.push('Improves piece coordination while keeping material balanced.');
    }
  }

  if (bestMoveUci && bestMoveUci !== moveUci && bestMoveUci.length >= 4 && !after.isCheckmate()) {
    const bFrom = bestMoveUci.slice(0, 2);
    const bTo = bestMoveUci.slice(2, 4);
    notes.push(`Top alternative started with ${bFrom} to ${bTo}.`);
  }

  return {
    motifs,
    labels: motifs.map((m) => MOTIF_LABEL[m]),
    summary: notes.slice(0, 2).join(' '),
  };
}
