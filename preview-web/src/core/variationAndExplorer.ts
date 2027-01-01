import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { CompletedGameRecord } from './storage';

export interface SidelineNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly san: string;
  readonly uci: string;
  readonly from: Square;
  readonly to: Square;
  readonly afterFen: string;
  readonly plyIndex: number; // 1-based depth from initial position
  readonly comment?: string;
  readonly children: SidelineNode[];
}

export interface ExplorerMoveStat {
  readonly uci: string;
  readonly san: string;
  readonly games: number;
  readonly whiteWins: number;
  readonly draws: number;
  readonly blackWins: number;
}

export interface OpeningExplorerPosition {
  readonly key: string;
  readonly totalGames: number;
  readonly moves: ExplorerMoveStat[];
}

/** Canonical transposition-folding position key: board placement + side to move + castling rights. */
export function normalizePositionKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 3) return fen.trim();
  return `${parts[0]} ${parts[1]} ${parts[2]}`;
}

/** Creates a local opening explorer index across all completed/imported games in memory. */
export function buildOpeningExplorerIndex(
  games: readonly CompletedGameRecord[]
): Map<string, OpeningExplorerPosition> {
  const buckets = new Map<string, Map<string, { san: string; whiteWins: number; draws: number; blackWins: number }>>();

  for (const game of games) {
    let prevFen = game.initialFen;
    for (const mv of game.moves) {
      const key = normalizePositionKey(prevFen);
      let moveMap = buckets.get(key);
      if (!moveMap) {
        moveMap = new Map();
        buckets.set(key, moveMap);
      }
      const uci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
      const existing = moveMap.get(uci) ?? {
        san: mv.san,
        whiteWins: 0,
        draws: 0,
        blackWins: 0,
      };
      if (game.resultToken === '1-0') existing.whiteWins += 1;
      else if (game.resultToken === '0-1') existing.blackWins += 1;
      else existing.draws += 1;
      moveMap.set(uci, existing);
      prevFen = mv.afterFen;
    }
  }

  const out = new Map<string, OpeningExplorerPosition>();
  for (const [key, moveMap] of buckets.entries()) {
    const moves: ExplorerMoveStat[] = [];
    let totalGames = 0;
    for (const [uci, stat] of moveMap.entries()) {
      const count = stat.whiteWins + stat.draws + stat.blackWins;
      totalGames += count;
      moves.push({
        uci,
        san: stat.san,
        games: count,
        whiteWins: stat.whiteWins,
        draws: stat.draws,
        blackWins: stat.blackWins,
      });
    }
    moves.sort((a, b) => b.games - a.games || a.san.localeCompare(b.san));
    out.set(key, { key, totalGames, moves });
  }
  return out;
}

export function queryOpeningExplorer(
  index: Map<string, OpeningExplorerPosition>,
  fen: string
): OpeningExplorerPosition | null {
  return index.get(normalizePositionKey(fen)) ?? null;
}

/** Branches a legal move off an arbitrary FEN inside a Review sideline list. */
export interface ActiveBranch {
  readonly id: string;
  readonly startPly: number; // 0-based mainline ply where this branch forked
  readonly baseFen: string;
  readonly label: string;
  readonly moves: {
    readonly san: string;
    readonly uci: string;
    readonly from: Square;
    readonly to: Square;
    readonly afterFen: string;
  }[];
}

export function tryPlayBranchMove(
  branch: ActiveBranch | null,
  startPly: number,
  baseFen: string,
  from: Square,
  to: Square,
  promotion?: PieceSymbol
): { nextBranch: ActiveBranch; afterFen: string; san: string } | null {
  const sourceFen =
    branch && branch.moves.length > 0
      ? branch.moves[branch.moves.length - 1].afterFen
      : baseFen;
  let chess: Chess;
  try {
    chess = new Chess(sourceFen);
  } catch {
    return null;
  }
  let res;
  try {
    res = chess.move({ from, to, promotion });
  } catch {
    return null;
  }
  if (!res) return null;

  const entry = {
    san: res.san,
    uci: `${res.from}${res.to}${res.promotion ?? ''}`,
    from: res.from,
    to: res.to,
    afterFen: chess.fen(),
  };

  if (!branch) {
    const moveNo = Math.floor(startPly / 2) + 1;
    const isBlackToMove = baseFen.trim().split(/\s+/)[1] === 'b';
    const prefix = isBlackToMove ? `${moveNo}...` : `${moveNo}.`;
    return {
      nextBranch: {
        id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        startPly,
        baseFen,
        label: `${prefix} ${res.san}`,
        moves: [entry],
      },
      afterFen: entry.afterFen,
      san: res.san,
    };
  }

  return {
    nextBranch: {
      ...branch,
      moves: [...branch.moves, entry],
    },
    afterFen: entry.afterFen,
    san: res.san,
  };
}

/** Exports mainline moves with any attached sideline branch woven in as valid PGN variation syntax. */
export function exportPgnWithVariations(params: {
  eventTitle: string;
  initialFen: string;
  mainMoves: readonly { san: string; afterFen: string }[];
  branches: readonly ActiveBranch[];
  resultToken?: string;
}): string {
  const { eventTitle, initialFen, mainMoves, branches, resultToken = '*' } = params;
  const headers = [
    `[Event "${eventTitle.replace(/"/g, '\\"')}"]`,
    '[Site "Local"]',
    `[Result "${resultToken}"]`,
  ];
  if (initialFen && !initialFen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -')) {
    headers.push(`[SetUp "1"]`);
    headers.push(`[FEN "${initialFen}"]`);
  }

  const branchByPly = new Map<number, ActiveBranch[]>();
  for (const br of branches) {
    if (br.moves.length === 0) continue;
    const list = branchByPly.get(br.startPly) ?? [];
    list.push(br);
    branchByPly.set(br.startPly, list);
  }

  const tokens: string[] = [];
  for (let i = 0; i < mainMoves.length; i += 1) {
    const moveNo = Math.floor(i / 2) + 1;
    if (i % 2 === 0) {
      tokens.push(`${moveNo}.`);
    }
    tokens.push(mainMoves[i].san);

    const attached = branchByPly.get(i);
    if (attached) {
      for (const br of attached) {
        const sub: string[] = [];
        for (let j = 0; j < br.moves.length; j += 1) {
          const absPly = br.startPly + j;
          const bNo = Math.floor(absPly / 2) + 1;
          if (absPly % 2 === 0) sub.push(`${bNo}.`);
          else if (j === 0) sub.push(`${bNo}...`);
          sub.push(br.moves[j].san);
        }
        tokens.push(`(${sub.join(' ')})`);
      }
    }
  }
  tokens.push(resultToken);
  return `${headers.join('\n')}\n\n${tokens.join(' ')}\n`;
}
