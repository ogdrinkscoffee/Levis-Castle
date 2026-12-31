import { Chess, type Square } from 'chess.js';

export interface EndgameDrill {
  readonly id: string;
  readonly title: string;
  readonly goal: 'win' | 'draw';
  readonly difficulty: 'Essential' | 'Club' | 'Master';
  readonly fen: string;
  readonly hint: string;
  readonly prompt: string;
}

/** Curated, verified classic endgame sparring scenarios (100% original setup notes). */
export const ENDGAME_DRILLS: readonly EndgameDrill[] = [
  {
    id: 'end_kq_k',
    title: 'Queen and King checkmate',
    goal: 'win',
    difficulty: 'Essential',
    fen: '4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1',
    hint: 'Shrink the box around the enemy king without leaving it stalemated.',
    prompt: 'Deliver checkmate as White while avoiding stalemate.',
  },
  {
    id: 'end_kr_k',
    title: 'Rook and King box mate',
    goal: 'win',
    difficulty: 'Essential',
    fen: '4k3/8/8/8/8/4K3/R7/8 w - - 0 1',
    hint: 'Cut the opposing king off along ranks or files and bring your king closer.',
    prompt: 'Drive the Black king to the edge and checkmate.',
  },
  {
    id: 'end_kp_k_opp',
    title: 'Key-square pawn promotion',
    goal: 'win',
    difficulty: 'Essential',
    fen: '4k3/8/8/8/4P3/4K3/8/8 w - - 0 1',
    hint: 'Keep your king in front of the pawn to seize the opposition.',
    prompt: 'Promote the pawn safely against the defending king.',
  },
  {
    id: 'end_lucena',
    title: 'Lucena rook bridge',
    goal: 'win',
    difficulty: 'Club',
    fen: '3K4/3P1k2/8/8/8/8/4R3/3r4 w - - 0 1',
    hint: 'Activate your rook to the 4th rank so it can shield your king from checks.',
    prompt: 'Convert the passed pawn using the bridge technique.',
  },
  {
    id: 'end_philidor',
    title: 'Philidor third-rank defense',
    goal: 'draw',
    difficulty: 'Club',
    fen: '8/8/3k4/8/3P4/3K4/r7/4R3 b - - 0 1',
    hint: 'Keep your rook passive on the sixth rank until the pawn advances.',
    prompt: 'Hold the draw as Black against the extra pawn.',
  },
  {
    id: 'end_q_vs_p7',
    title: 'Queen vs. seventh-rank pawn',
    goal: 'win',
    difficulty: 'Master',
    fen: '8/8/8/8/6Q1/3K4/4pk2/8 w - - 0 1',
    hint: 'Force the enemy king in front of its own pawn, giving your king a tempo to walk closer.',
    prompt: 'Win the pawn and stop promotion.',
  },
];

export type VisionMode = 'find_square' | 'square_color';

export interface VisionPrompt {
  readonly mode: VisionMode;
  readonly targetSquare: Square;
  readonly expectedColor: 'light' | 'dark';
}

const FILES = 'abcdefgh';

export function squareColorOf(sq: Square): 'light' | 'dark' {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  return (f + r) % 2 === 0 ? 'dark' : 'light';
}

export function generateVisionPrompt(mode: VisionMode, seedIndex?: number): VisionPrompt {
  const rawIdx =
    typeof seedIndex === 'number'
      ? Math.abs(Math.floor(seedIndex)) % 64
      : Math.floor(Math.random() * 64);
  const file = FILES[rawIdx % 8];
  const rank = Math.floor(rawIdx / 8) + 1;
  const targetSquare = `${file}${rank}` as Square;
  return {
    mode,
    targetSquare,
    expectedColor: squareColorOf(targetSquare),
  };
}

export function pickSimpleEndgameReply(fen: string): string | null {
  try {
    const chess = new Chess(fen);
    const legal = chess.moves({ verbose: true });
    if (legal.length === 0) return null;
    // Prefer center-seeking king moves or checks/captures to give realistic resistance
    let best = legal[0];
    let bestScore = -999;
    for (const mv of legal) {
      let score = 0;
      if (mv.captured) score += 20;
      if (mv.san.includes('+')) score += 10;
      const f = FILES.indexOf(mv.to[0]);
      const r = Number(mv.to[1]) - 1;
      const centerDist = Math.abs(3.5 - f) + Math.abs(3.5 - r);
      score -= centerDist;
      if (score > bestScore) {
        bestScore = score;
        best = mv;
      }
    }
    return `${best.from}${best.to}${best.promotion ?? ''}`;
  } catch {
    return null;
  }
}
