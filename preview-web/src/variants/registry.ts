import type { PieceSymbol, Square } from 'chess.js';

export type VariantId =
  | 'standard'
  | 'chess960'
  | 'koth'
  | 'threeCheck'
  | 'atomic'
  | 'crazyhouse'
  | 'antichess'
  | 'fogOfWar'
  | 'racingKings'
  | 'horde';

export type VariantWave = 'core' | 'wave1' | 'wave2';
export type VariantCastlingMode = 'standard' | 'chess960' | 'none';
export type VariantVisionMode = 'full' | 'fogOfWar';
export type VariantBotTier = 'easy' | 'club' | 'strong';
export type DroppablePiece = 'p' | 'n' | 'b' | 'r' | 'q';

export const DROPPABLE_PIECES: readonly DroppablePiece[] = ['q', 'r', 'b', 'n', 'p'];

export const VARIANT_BOT_TIERS: ReadonlyArray<{
  id: VariantBotTier;
  label: string;
  eloHint: string;
}> = [
  { id: 'easy', label: 'Easy', eloHint: '~900' },
  { id: 'club', label: 'Club', eloHint: '~1400' },
  { id: 'strong', label: 'Strong', eloHint: '~1850' },
];

export interface VariantConfig {
  readonly id: VariantId;
  readonly name: string;
  readonly shortLabel: string;
  readonly pgnName: string;
  readonly wave: VariantWave;
  readonly boardSize: 8;
  readonly ruleSummary: string;
  readonly castlingMode: VariantCastlingMode;
  readonly pocketEnabled: boolean;
  readonly visionMode: VariantVisionMode;
  readonly moveValidatorId: VariantId;
  readonly winConditionId:
    | 'checkmate'
    | 'koth_center'
    | 'three_checks'
    | 'atomic_blast'
    | 'crazyhouse_mate'
    | 'antichess_empty'
    | 'fog_king_capture'
    | 'racing_kings'
    | 'horde_checkmate';
  readonly supportsStockfish: boolean;
  readonly allowsKingCapture: boolean;
  readonly allowsKingPromotion: boolean;
  readonly checksDisabled: boolean;
  readonly forbidsChecking?: boolean;
  readonly forcedCaptures: boolean;
  readonly hillSquares?: readonly Square[];
  readonly maxChecks?: number;
}

export const HILL_SQUARES: readonly Square[] = ['d4', 'e4', 'd5', 'e5'];

export const VARIANT_REGISTRY: Record<VariantId, VariantConfig> = {
  standard: {
    id: 'standard',
    name: 'Standard',
    shortLabel: 'Standard',
    pgnName: 'Standard',
    wave: 'core',
    boardSize: 8,
    ruleSummary: 'Classical chess rules with full Maia-3 and Stockfish 19 support.',
    castlingMode: 'standard',
    pocketEnabled: false,
    visionMode: 'full',
    moveValidatorId: 'standard',
    winConditionId: 'checkmate',
    supportsStockfish: true,
    allowsKingCapture: false,
    allowsKingPromotion: false,
    checksDisabled: false,
    forcedCaptures: false,
  },
  chess960: {
    id: 'chess960',
    name: 'Chess960',
    shortLabel: '960',
    pgnName: 'Chess960',
    wave: 'wave1',
    boardSize: 8,
    ruleSummary: 'Shuffled back rank (960 setups) with rook-file castling rights.',
    castlingMode: 'chess960',
    pocketEnabled: false,
    visionMode: 'full',
    moveValidatorId: 'chess960',
    winConditionId: 'checkmate',
    supportsStockfish: false,
    allowsKingCapture: false,
    allowsKingPromotion: false,
    checksDisabled: false,
    forcedCaptures: false,
  },
  koth: {
    id: 'koth',
    name: 'King of the Hill',
    shortLabel: 'KotH',
    pgnName: 'King of the Hill',
    wave: 'wave1',
    boardSize: 8,
    ruleSummary: 'Reach d4, e4, d5, or e5 safely with your king to win immediately.',
    castlingMode: 'standard',
    pocketEnabled: false,
    visionMode: 'full',
    moveValidatorId: 'koth',
    winConditionId: 'koth_center',
    supportsStockfish: false,
    allowsKingCapture: false,
    allowsKingPromotion: false,
    checksDisabled: false,
    forcedCaptures: false,
    hillSquares: HILL_SQUARES,
  },
  threeCheck: {
    id: 'threeCheck',
    name: 'Three-Check',
    shortLabel: '3-Check',
    pgnName: 'Three-Check',
    wave: 'wave1',
    boardSize: 8,
    ruleSummary: 'Deliver check three times (or checkmate) to win the game.',
    castlingMode: 'standard',
    pocketEnabled: false,
    visionMode: 'full',
    moveValidatorId: 'threeCheck',
    winConditionId: 'three_checks',
    supportsStockfish: false,
    allowsKingCapture: false,
    allowsKingPromotion: false,
    checksDisabled: false,
    forcedCaptures: false,
    maxChecks: 3,
  },
  atomic: {
    id: 'atomic',
    name: 'Atomic',
    shortLabel: 'Atomic',
    pgnName: 'Atomic',
    wave: 'wave1',
    boardSize: 8,
    ruleSummary: 'Captures blast adjacent non-pawns. Blow up the enemy king to win.',
    castlingMode: 'standard',
    pocketEnabled: false,
    visionMode: 'full',
    moveValidatorId: 'atomic',
    winConditionId: 'atomic_blast',
    supportsStockfish: false,
    allowsKingCapture: false,
    allowsKingPromotion: false,
    checksDisabled: false,
    forcedCaptures: false,
  },
  crazyhouse: {
    id: 'crazyhouse',
    name: 'Crazyhouse',
    shortLabel: 'Crazy',
    pgnName: 'Crazyhouse',
    wave: 'wave2',
    boardSize: 8,
    ruleSummary: 'Captured pieces join your pocket and can drop onto empty squares.',
    castlingMode: 'standard',
    pocketEnabled: true,
    visionMode: 'full',
    moveValidatorId: 'crazyhouse',
    winConditionId: 'crazyhouse_mate',
    supportsStockfish: false,
    allowsKingCapture: false,
    allowsKingPromotion: false,
    checksDisabled: false,
    forcedCaptures: false,
  },
  antichess: {
    id: 'antichess',
    name: 'Antichess',
    shortLabel: 'Anti',
    pgnName: 'Antichess',
    wave: 'wave2',
    boardSize: 8,
    ruleSummary: 'Captures are mandatory. Lose all pieces or get stalemated to win.',
    castlingMode: 'none',
    pocketEnabled: false,
    visionMode: 'full',
    moveValidatorId: 'antichess',
    winConditionId: 'antichess_empty',
    supportsStockfish: false,
    allowsKingCapture: true,
    allowsKingPromotion: true,
    checksDisabled: true,
    forcedCaptures: true,
  },
  fogOfWar: {
    id: 'fogOfWar',
    name: 'Fog of War',
    shortLabel: 'Fog',
    pgnName: 'Fog of War',
    wave: 'wave2',
    boardSize: 8,
    ruleSummary: 'Enemy squares outside your vision are dimmed. Capture the king to win.',
    castlingMode: 'standard',
    pocketEnabled: false,
    visionMode: 'fogOfWar',
    moveValidatorId: 'fogOfWar',
    winConditionId: 'fog_king_capture',
    supportsStockfish: false,
    allowsKingCapture: true,
    allowsKingPromotion: false,
    checksDisabled: true,
    forcedCaptures: false,
  },
  racingKings: {
    id: 'racingKings',
    name: 'Racing Kings',
    shortLabel: 'Racing',
    pgnName: 'Racing Kings',
    wave: 'wave2',
    boardSize: 8,
    ruleSummary: 'No checks allowed. Race your king to rank 8 to win.',
    castlingMode: 'none',
    pocketEnabled: false,
    visionMode: 'full',
    moveValidatorId: 'racingKings',
    winConditionId: 'racing_kings',
    supportsStockfish: false,
    allowsKingCapture: false,
    allowsKingPromotion: false,
    checksDisabled: false,
    forbidsChecking: true,
    forcedCaptures: false,
  },
  horde: {
    id: 'horde',
    name: 'Horde',
    shortLabel: 'Horde',
    pgnName: 'Horde',
    wave: 'wave2',
    boardSize: 8,
    ruleSummary: '36 White pawns face Black’s army. Checkmate Black or clear the horde.',
    castlingMode: 'standard',
    pocketEnabled: false,
    visionMode: 'full',
    moveValidatorId: 'horde',
    winConditionId: 'horde_checkmate',
    supportsStockfish: false,
    allowsKingCapture: false,
    allowsKingPromotion: false,
    checksDisabled: false,
    forcedCaptures: false,
  },
};

export const VARIANT_IDS: readonly VariantId[] = [
  'standard',
  'chess960',
  'koth',
  'threeCheck',
  'atomic',
  'crazyhouse',
  'antichess',
  'fogOfWar',
  'racingKings',
  'horde',
];

export const VARIANT_LIST: readonly VariantConfig[] = VARIANT_IDS.map((id) => VARIANT_REGISTRY[id]);

export function sanitizeVariantId(raw: unknown): VariantId {
  return typeof raw === 'string' && raw in VARIANT_REGISTRY
    ? (raw as VariantId)
    : 'standard';
}

export function parseVariantIdFromPgnTag(raw: unknown): VariantId {
  if (typeof raw !== 'string') return 'standard';
  const trimmed = raw.trim();
  if (!trimmed) return 'standard';
  if (trimmed in VARIANT_REGISTRY) return trimmed as VariantId;
  const norm = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '');
  const aliasMap: Record<string, VariantId> = {
    standard: 'standard',
    chess: 'standard',
    fromposition: 'standard',
    chess960: 'chess960',
    fischerandom: 'chess960',
    fischerrandom: 'chess960',
    '960': 'chess960',
    koth: 'koth',
    kingofthehill: 'koth',
    threecheck: 'threeCheck',
    '3check': 'threeCheck',
    atomic: 'atomic',
    crazyhouse: 'crazyhouse',
    zh: 'crazyhouse',
    antichess: 'antichess',
    giveaway: 'antichess',
    suicide: 'antichess',
    fogofwar: 'fogOfWar',
    fog: 'fogOfWar',
    racingkings: 'racingKings',
    racing: 'racingKings',
    horde: 'horde',
  };
  return aliasMap[norm] ?? 'standard';
}

export function sanitizeVariantBotTier(raw: unknown): VariantBotTier {
  if (raw === 'easy' || raw === 'club' || raw === 'strong') return raw;
  return 'club';
}

export function getVariantConfig(id: VariantId | undefined | null): VariantConfig {
  return VARIANT_REGISTRY[id && id in VARIANT_REGISTRY ? id : 'standard'];
}

export function isStandardVariant(id: VariantId | undefined | null): boolean {
  return !id || id === 'standard';
}

export interface VariantPocket {
  p: number;
  n: number;
  b: number;
  r: number;
  q: number;
}

export interface VariantCastlingFiles {
  /** File index 0..7 of the kingside/queenside rook that can castle, or null. */
  whiteK: number | null;
  whiteQ: number | null;
  blackK: number | null;
  blackQ: number | null;
}

export interface VariantChecksGiven {
  w: number;
  b: number;
}

export interface VariantRuntimeState {
  variantId: VariantId;
  fen: string;
  castlingFiles: VariantCastlingFiles;
  pockets: { w: VariantPocket; b: VariantPocket };
  checksGiven: VariantChecksGiven;
  promotedSquares: Square[];
  chess960Index?: number;
  lastBlastSquares?: Square[];
}

export function emptyPocket(): VariantPocket {
  return { p: 0, n: 0, b: 0, r: 0, q: 0 };
}

export function clonePocket(p: VariantPocket): VariantPocket {
  return { p: p.p, n: p.n, b: p.b, r: p.r, q: p.q };
}

export function cloneVariantRuntimeState(state: VariantRuntimeState): VariantRuntimeState {
  return {
    variantId: state.variantId,
    fen: state.fen,
    castlingFiles: { ...state.castlingFiles },
    pockets: {
      w: clonePocket(state.pockets.w),
      b: clonePocket(state.pockets.b),
    },
    checksGiven: { ...state.checksGiven },
    promotedSquares: [...state.promotedSquares],
    chess960Index: state.chess960Index,
    lastBlastSquares: state.lastBlastSquares ? [...state.lastBlastSquares] : undefined,
  };
}

function sanitizeCount(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(32, Math.floor(n));
}

function sanitizeFileIndex(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 7) return null;
  return n;
}

function sanitizeSquareList(raw: unknown): Square[] {
  if (!Array.isArray(raw)) return [];
  const out: Square[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && /^[a-h][1-8]$/.test(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item as Square);
      if (out.length >= 64) break;
    }
  }
  return out;
}

export function sanitizeVariantPocket(raw: unknown): VariantPocket {
  if (!raw || typeof raw !== 'object') return emptyPocket();
  const r = raw as Record<string, unknown>;
  return {
    p: sanitizeCount(r.p),
    n: sanitizeCount(r.n),
    b: sanitizeCount(r.b),
    r: sanitizeCount(r.r),
    q: sanitizeCount(r.q),
  };
}

export function sanitizeVariantRuntimeState(raw: unknown): VariantRuntimeState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const variantId = sanitizeVariantId(r.variantId);
  const fen = typeof r.fen === 'string' && r.fen.trim() ? r.fen.trim() : '';
  if (!fen) return undefined;

  const cf = (r.castlingFiles && typeof r.castlingFiles === 'object'
    ? r.castlingFiles
    : {}) as Record<string, unknown>;
  const pk = (r.pockets && typeof r.pockets === 'object' ? r.pockets : {}) as Record<string, unknown>;
  const ck = (r.checksGiven && typeof r.checksGiven === 'object'
    ? r.checksGiven
    : {}) as Record<string, unknown>;

  const idxRaw = r.chess960Index;
  const chess960Index =
    typeof idxRaw === 'number' && Number.isInteger(idxRaw) && idxRaw >= 0 && idxRaw <= 959
      ? idxRaw
      : undefined;

  const blast = sanitizeSquareList(r.lastBlastSquares);

  return {
    variantId,
    fen,
    castlingFiles: {
      whiteK: sanitizeFileIndex(cf.whiteK),
      whiteQ: sanitizeFileIndex(cf.whiteQ),
      blackK: sanitizeFileIndex(cf.blackK),
      blackQ: sanitizeFileIndex(cf.blackQ),
    },
    pockets: {
      w: sanitizeVariantPocket(pk.w),
      b: sanitizeVariantPocket(pk.b),
    },
    checksGiven: {
      w: sanitizeCount(ck.w),
      b: sanitizeCount(ck.b),
    },
    promotedSquares: sanitizeSquareList(r.promotedSquares),
    chess960Index,
    lastBlastSquares: blast.length > 0 ? blast : undefined,
  };
}

export function totalPocketPieces(pocket: VariantPocket): number {
  return pocket.p + pocket.n + pocket.b + pocket.r + pocket.q;
}

export function variantBadgeLabel(id: VariantId | undefined | null): string {
  return getVariantConfig(id).name;
}

export function isDroppablePiece(piece: PieceSymbol): piece is DroppablePiece {
  return piece === 'p' || piece === 'n' || piece === 'b' || piece === 'r' || piece === 'q';
}
