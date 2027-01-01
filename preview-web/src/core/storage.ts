import { Chess, DEFAULT_POSITION } from 'chess.js';
import {
  PARLOR_BOTS,
  TIME_CONTROL_PRESETS,
  type ColorChoice,
  type EngineKind,
  type StrengthSelection,
  type TimeControlCategory,
  type TimeControlPreset,
} from './parlorData';
import type { PlayedMoveRecord } from './chessEngine';
import {
  defaultGlicko2Rating,
  type DailyStreak,
  type Glicko2Rating,
  type ImportedOpeningLine,
  type ImportedPuzzle,
  type MoveTier,
  type Sm2Card,
} from './reviewAndTraining';
import { normalizeStudyCollection, type StudyCollection } from './studies';
import {
  sanitizeVariantBotTier,
  sanitizeVariantId,
  sanitizeVariantRuntimeState,
  type VariantBotTier,
  type VariantId,
  type VariantRuntimeState,
} from '../variants/registry';
import { isValidVariantFen } from '../variants/engine';
import {
  getThemeTriadId,
  resolveThemeFamilyAndMode,
  sanitizeBoardPaletteChoice,
  sanitizeColorMode,
  sanitizeThemeFamily,
  type BoardPalette,
  type BoardPaletteChoice,
  type ColorMode,
  type ThemeFamily,
  type ThemeMode,
} from './themeTriads';
import {
  emptyDualModeOverrides,
  sanitizeDualModeOverrides,
  sanitizeSavedThemePresets,
  type DualModeThemeOverrides,
  type SavedThemePreset,
} from './themeEditor';

export type AnimationSpeed = 'normal' | 'fast' | 'instant';
export type PieceStyle =
  | 'classic'
  | 'royal'
  | 'chessnut'
  | 'kosal'
  | 'fantasy'
  | 'spatial';

export const PIECE_STYLES: ReadonlyArray<{
  id: PieceStyle;
  label: string;
}> = [
  { id: 'classic', label: 'Classic' },
  { id: 'royal', label: 'Royal' },
  { id: 'chessnut', label: 'Chessnut' },
  { id: 'kosal', label: 'Kosal' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'spatial', label: 'Spatial' },
];

export function sanitizePieceStyle(raw: unknown): PieceStyle {
  return PIECE_STYLES.some((s) => s.id === raw) ? (raw as PieceStyle) : 'classic';
}
export type {
  ThemeMode,
  ThemeFamily,
  ColorMode,
  BoardPalette,
  BoardPaletteChoice,
  DualModeThemeOverrides,
  SavedThemePreset,
};

export interface ActiveGameRecord {
  id: string;
  mode: 'maia3' | 'stockfish19' | 'pass_and_play' | 'variant_bot';
  playerColor: 'w' | 'b';
  opponentLabel: string;
  engine: EngineKind | 'local_2p' | 'variant_bot';
  strength: StrengthSelection;
  timeControl: TimeControlPreset;
  whiteMs: number;
  blackMs: number;
  initialFen: string;
  currentFen: string;
  moves: PlayedMoveRecord[];
  outcome:
    | { status: 'ongoing' }
    | { status: 'checkmate'; winner: 'w' | 'b' }
    | { status: 'variant_win'; winner: 'w' | 'b'; reason: string }
    | { status: 'draw'; reason: string }
    | { status: 'resigned'; winner: 'w' | 'b' }
    | { status: 'timeout'; winner: 'w' | 'b' };
  resultToken: '1-0' | '0-1' | '1/2-1/2' | '*';
  startedAtIso: string;
  updatedAtIso: string;
  variantId?: VariantId;
  variantBotTier?: VariantBotTier;
  initialVariantState?: VariantRuntimeState;
  variantState?: VariantRuntimeState;
}

export interface PlyReviewAnnotation {
  plyIndex: number; // 0-based
  san: string;
  mover: 'w' | 'b';
  evalAfterWhiteCp: number;
  evalAfterWhiteMate: number | null;
  bestMoveUci: string;
  tier: MoveTier;
  glyph: string;
  winProbLoss: number;
}

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  depth: number;
  analyzedAtIso: string;
  plies: PlyReviewAnnotation[];
}

export interface CompletedGameRecord extends ActiveGameRecord {
  review?: GameReviewSummary;
}

export interface PickerPreferences {
  tab: 'roster' | 'custom';
  selectedBotId: string;
  humanLikeMaia3: boolean;
  strength: StrengthSelection;
  colorChoice: ColorChoice;
  timeControlId: string;
  customBaseMinutes: number;
  customIncrementSeconds: number;
  variantId?: VariantId;
  variantBotTier?: VariantBotTier;
  chess960Index?: number;
}

export interface AppSettings {
  theme: ThemeMode;
  themeFamily: ThemeFamily;
  colorMode: ColorMode;
  boardPalette: BoardPaletteChoice;
  pieceStyle: PieceStyle;
  customThemeOverrides: DualModeThemeOverrides;
  customThemePresets: SavedThemePreset[];
  activePresetId: string | null;
  customThemeActive: boolean;
  animationSpeed: AnimationSpeed;
  lowBatteryMode: boolean;
  showCoordinates: boolean;
  soundEnabled: boolean;
  previewBannerDismissed: boolean;
  stockfishMoveTimeMs: number;
  stockfishReviewDepth: number;
  picker: PickerPreferences;
}

export interface PuzzleStoreState {
  rating: Glicko2Rating;
  streak: DailyStreak;
  solvedIds: string[];
  failedIds: string[];
  puzzles: ImportedPuzzle[];
}

export interface OpeningStoreState {
  lines: ImportedOpeningLine[];
  cards: Record<string, Sm2Card>;
}

export interface VisionBestScores {
  find_square: number;
  square_color: number;
}

export interface PersistedWorkspace {
  activeGame: ActiveGameRecord | null;
  completedGames: CompletedGameRecord[];
  settings: AppSettings;
  puzzles: PuzzleStoreState;
  openings: OpeningStoreState;
  studies: StudyCollection[];
  visionBest: VisionBestScores;
}

export const WIPE_CONFIRMATION_PHRASE = 'ERASE ALL LOCAL DATA';

export function defaultSettings(): AppSettings {
  return {
    theme: 'parlor-dark',
    themeFamily: 'parlor',
    colorMode: 'dark',
    boardPalette: 'match',
    pieceStyle: 'classic',
    customThemeOverrides: emptyDualModeOverrides(),
    customThemePresets: [],
    activePresetId: null,
    customThemeActive: false,
    animationSpeed: 'normal',
    lowBatteryMode: false,
    showCoordinates: true,
    soundEnabled: false,
    previewBannerDismissed: false,
    stockfishMoveTimeMs: 700,
    stockfishReviewDepth: 12,
    picker: {
      tab: 'custom',
      selectedBotId: 'bot_archivist',
      humanLikeMaia3: false,
      strength: { kind: 'elo', elo: 1350 },
      colorChoice: 'w',
      timeControlId: 'blitz_5_0',
      customBaseMinutes: 10,
      customIncrementSeconds: 5,
      variantId: 'standard',
      variantBotTier: 'club',
    },
  };
}

export function defaultWorkspace(): PersistedWorkspace {
  return {
    activeGame: null,
    completedGames: [],
    settings: defaultSettings(),
    puzzles: {
      rating: defaultGlicko2Rating(),
      streak: { current: 0, longest: 0, lastDay: null },
      solvedIds: [],
      failedIds: [],
      puzzles: [],
    },
    openings: {
      lines: [],
      cards: {},
    },
    studies: [],
    visionBest: {
      find_square: 0,
      square_color: 0,
    },
  };
}

const DB_NAME = 'levis-castle-preview-v1';
const DB_VERSION = 1;
const STORE_NAME = 'workspace';
const WORKSPACE_KEY = 'state';
const LS_FALLBACK_KEY = 'levis_castle_preview_workspace_v1';

const VALID_TIME_CATEGORIES = new Set<TimeControlCategory>([
  'untimed',
  'bullet',
  'blitz',
  'rapid',
  'classical',
  'custom',
]);

const VALID_MOVE_TIERS = new Set<MoveTier>([
  'Book',
  'Brilliant',
  'Great',
  'Best',
  'Excellent',
  'Good',
  'Inaccuracy',
  'Mistake',
  'Blunder',
]);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function clampFiniteInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function finiteNumberOr(val: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function isValidFenString(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 128) return false;
  try {
    new Chess(trimmed);
    return true;
  } catch {
    return false;
  }
}

function sanitizeStrengthSelection(raw: unknown, fallbackElo = 1350): StrengthSelection {
  if (!isPlainRecord(raw)) {
    return { kind: 'elo', elo: fallbackElo };
  }
  if (raw.kind === 'max') {
    return { kind: 'max' };
  }
  return {
    kind: 'elo',
    elo: clampFiniteInt(raw.elo, 250, 3190, fallbackElo),
  };
}

function sanitizeTimeControl(raw: unknown): TimeControlPreset {
  const fallback = TIME_CONTROL_PRESETS[5];
  if (!isPlainRecord(raw)) return fallback;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 48) : fallback.id;
  const label =
    typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim().slice(0, 48) : fallback.label;
  const category =
    typeof raw.category === 'string' && VALID_TIME_CATEGORIES.has(raw.category as TimeControlCategory)
      ? (raw.category as TimeControlCategory)
      : fallback.category;
  const baseMs = clampFiniteInt(raw.baseMs, 0, 180 * 60_000, fallback.baseMs);
  const incrementMs = clampFiniteInt(raw.incrementMs, 0, 60_000, fallback.incrementMs);
  return { id, label, category, baseMs, incrementMs };
}

function sanitizePlayedMoves(raw: unknown): PlayedMoveRecord[] {
  if (!Array.isArray(raw)) return [];
  const moves: PlayedMoveRecord[] = [];
  for (const item of raw) {
    if (!isPlainRecord(item)) continue;
    if (
      typeof item.from !== 'string' ||
      typeof item.to !== 'string' ||
      typeof item.san !== 'string' ||
      typeof item.uci !== 'string' ||
      typeof item.beforeFen !== 'string' ||
      typeof item.afterFen !== 'string'
    ) {
      continue;
    }
    const move: PlayedMoveRecord = {
      from: item.from as PlayedMoveRecord['from'],
      to: item.to as PlayedMoveRecord['to'],
      san: item.san,
      uci: item.uci,
      beforeFen: item.beforeFen,
      afterFen: item.afterFen,
      ...(typeof item.promotion === 'string'
        ? { promotion: item.promotion as PlayedMoveRecord['promotion'] }
        : {}),
      ...(typeof item.captured === 'string'
        ? { captured: item.captured as PlayedMoveRecord['captured'] }
        : {}),
      ...(typeof item.dropPiece === 'string'
        ? { dropPiece: item.dropPiece as PlayedMoveRecord['dropPiece'] }
        : {}),
      ...(Array.isArray(item.blastSquares)
        ? {
            blastSquares: item.blastSquares.filter(
              (sq): sq is PlayedMoveRecord['from'] => typeof sq === 'string' && /^[a-h][1-8]$/.test(sq)
            ),
          }
        : {}),
    };
    moves.push(move);
    if (moves.length >= 2000) break;
  }
  return moves;
}

function sanitizeOutcome(raw: unknown): ActiveGameRecord['outcome'] {
  if (!isPlainRecord(raw)) return { status: 'ongoing' };
  const winner = raw.winner === 'b' ? 'b' : raw.winner === 'w' ? 'w' : null;
  if (raw.status === 'checkmate' && winner) {
    return { status: 'checkmate', winner };
  }
  if (raw.status === 'variant_win' && winner) {
    return {
      status: 'variant_win',
      winner,
      reason:
        typeof raw.reason === 'string' && raw.reason.trim() ? raw.reason.trim() : 'Variant win',
    };
  }
  if (raw.status === 'resigned' && winner) {
    return { status: 'resigned', winner };
  }
  if (raw.status === 'timeout' && winner) {
    return { status: 'timeout', winner };
  }
  if (raw.status === 'draw') {
    return {
      status: 'draw',
      reason: typeof raw.reason === 'string' && raw.reason.trim() ? raw.reason.trim() : 'agreement',
    };
  }
  return { status: 'ongoing' };
}

function sanitizeReviewSummary(raw: unknown): GameReviewSummary | undefined {
  if (!isPlainRecord(raw) || !Array.isArray(raw.plies)) return undefined;
  const plies: PlyReviewAnnotation[] = [];
  for (const item of raw.plies) {
    if (!isPlainRecord(item)) continue;
    if (
      typeof item.plyIndex !== 'number' ||
      !Number.isFinite(item.plyIndex) ||
      typeof item.san !== 'string' ||
      (item.mover !== 'w' && item.mover !== 'b')
    ) {
      continue;
    }
    const tier: MoveTier =
      typeof item.tier === 'string' && VALID_MOVE_TIERS.has(item.tier as MoveTier)
        ? (item.tier as MoveTier)
        : 'Good';
    plies.push({
      plyIndex: Math.max(0, Math.round(item.plyIndex)),
      san: item.san,
      mover: item.mover,
      evalAfterWhiteCp: finiteNumberOr(item.evalAfterWhiteCp, 0, -20000, 20000),
      evalAfterWhiteMate:
        typeof item.evalAfterWhiteMate === 'number' && Number.isFinite(item.evalAfterWhiteMate)
          ? Math.round(item.evalAfterWhiteMate)
          : null,
      bestMoveUci: typeof item.bestMoveUci === 'string' ? item.bestMoveUci : '',
      tier,
      glyph: typeof item.glyph === 'string' ? item.glyph : '',
      winProbLoss: finiteNumberOr(item.winProbLoss, 0, 0, 1),
    });
  }
  return {
    whiteAccuracy: finiteNumberOr(raw.whiteAccuracy, 0, 0, 100),
    blackAccuracy: finiteNumberOr(raw.blackAccuracy, 0, 0, 100),
    depth: clampFiniteInt(raw.depth, 6, 24, 12),
    analyzedAtIso:
      typeof raw.analyzedAtIso === 'string' && raw.analyzedAtIso.trim()
        ? raw.analyzedAtIso
        : new Date().toISOString(),
    plies,
  };
}

function sanitizeGameRecord(raw: unknown): CompletedGameRecord | null {
  if (!isPlainRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  // Require at least one real chess payload indicator so empty/broken objects like { id: 'x' } or { bad: true } are dropped cleanly.
  if (typeof raw.currentFen !== 'string' && !Array.isArray(raw.moves)) return null;

  const mode: ActiveGameRecord['mode'] =
    raw.mode === 'maia3' ||
    raw.mode === 'stockfish19' ||
    raw.mode === 'pass_and_play' ||
    raw.mode === 'variant_bot'
      ? raw.mode
      : 'stockfish19';
  const playerColor: 'w' | 'b' = raw.playerColor === 'b' ? 'b' : 'w';
  const engine: ActiveGameRecord['engine'] =
    raw.engine === 'maia3' ||
    raw.engine === 'stockfish19' ||
    raw.engine === 'local_2p' ||
    raw.engine === 'variant_bot'
      ? raw.engine
      : mode === 'pass_and_play'
        ? 'local_2p'
        : mode;
  const variantId = sanitizeVariantId(raw.variantId);
  const isVariant = variantId !== 'standard';
  const validFenCheck = (f: unknown): f is string =>
    typeof f === 'string' && (isVariant ? isValidVariantFen(f) : isValidFenString(f));

  const timeControl = sanitizeTimeControl(raw.timeControl);
  const initialFen = validFenCheck(raw.initialFen) ? raw.initialFen.trim() : DEFAULT_POSITION;
  const currentFen = validFenCheck(raw.currentFen) ? raw.currentFen.trim() : initialFen;
  const moves = sanitizePlayedMoves(raw.moves);
  const outcome = sanitizeOutcome(raw.outcome);
  const resultToken: ActiveGameRecord['resultToken'] =
    raw.resultToken === '1-0' ||
    raw.resultToken === '0-1' ||
    raw.resultToken === '1/2-1/2' ||
    raw.resultToken === '*'
      ? raw.resultToken
      : '*';
  const nowIso = new Date().toISOString();
  const review = sanitizeReviewSummary(raw.review);
  const initialVariantState = sanitizeVariantRuntimeState(raw.initialVariantState);
  const variantState = sanitizeVariantRuntimeState(raw.variantState);

  return {
    id: raw.id.trim(),
    mode,
    playerColor,
    opponentLabel:
      typeof raw.opponentLabel === 'string' && raw.opponentLabel.trim()
        ? raw.opponentLabel.trim().slice(0, 80)
        : mode === 'pass_and_play'
          ? 'Pass and play'
          : mode === 'variant_bot'
            ? 'Variant Bot'
            : 'Stockfish 19',
    engine,
    strength: sanitizeStrengthSelection(raw.strength),
    timeControl,
    whiteMs: clampFiniteInt(raw.whiteMs, 0, 24 * 3_600_000, timeControl.baseMs),
    blackMs: clampFiniteInt(raw.blackMs, 0, 24 * 3_600_000, timeControl.baseMs),
    initialFen,
    currentFen,
    moves,
    outcome,
    resultToken,
    startedAtIso:
      typeof raw.startedAtIso === 'string' && raw.startedAtIso.trim() ? raw.startedAtIso : nowIso,
    updatedAtIso:
      typeof raw.updatedAtIso === 'string' && raw.updatedAtIso.trim() ? raw.updatedAtIso : nowIso,
    ...(review ? { review } : {}),
    ...(isVariant ? { variantId } : {}),
    ...(raw.variantBotTier ? { variantBotTier: sanitizeVariantBotTier(raw.variantBotTier) } : {}),
    ...(initialVariantState ? { initialVariantState } : {}),
    ...(variantState ? { variantState } : {}),
  };
}

function sanitizePickerPreferences(raw: unknown, fallback: PickerPreferences): PickerPreferences {
  if (!isPlainRecord(raw)) return fallback;
  const tab: PickerPreferences['tab'] = raw.tab === 'roster' ? 'roster' : 'custom';
  const selectedBotId =
    typeof raw.selectedBotId === 'string' && PARLOR_BOTS.some((b) => b.id === raw.selectedBotId)
      ? raw.selectedBotId
      : fallback.selectedBotId;
  const colorChoice: ColorChoice =
    raw.colorChoice === 'w' || raw.colorChoice === 'b' || raw.colorChoice === 'random'
      ? raw.colorChoice
      : fallback.colorChoice;
  const timeControlId =
    typeof raw.timeControlId === 'string' && raw.timeControlId.trim()
      ? raw.timeControlId.trim()
      : fallback.timeControlId;
  return {
    tab,
    selectedBotId,
    humanLikeMaia3: Boolean(raw.humanLikeMaia3),
    strength: sanitizeStrengthSelection(raw.strength, 1350),
    colorChoice,
    timeControlId,
    customBaseMinutes: clampFiniteInt(raw.customBaseMinutes, 1, 180, fallback.customBaseMinutes),
    customIncrementSeconds: clampFiniteInt(
      raw.customIncrementSeconds,
      0,
      60,
      fallback.customIncrementSeconds
    ),
    variantId: sanitizeVariantId(raw.variantId),
    variantBotTier: sanitizeVariantBotTier(raw.variantBotTier),
    ...(typeof raw.chess960Index === 'number' &&
    Number.isInteger(raw.chess960Index) &&
    raw.chess960Index >= 0 &&
    raw.chess960Index <= 959
      ? { chess960Index: raw.chess960Index }
      : {}),
  };
}

function sanitizePuzzleStore(raw: unknown, fallback: PuzzleStoreState): PuzzleStoreState {
  if (!isPlainRecord(raw)) return fallback;
  const rawRating = isPlainRecord(raw.rating) ? raw.rating : null;
  const rating: Glicko2Rating = rawRating
    ? {
        rating: finiteNumberOr(rawRating.rating, fallback.rating.rating, 100, 4000),
        rd: finiteNumberOr(rawRating.rd, fallback.rating.rd, 10, 500),
        volatility: finiteNumberOr(rawRating.volatility, fallback.rating.volatility, 0.01, 0.5),
      }
    : fallback.rating;

  const rawStreak = isPlainRecord(raw.streak) ? raw.streak : null;
  const streak: DailyStreak = rawStreak
    ? {
        current: clampFiniteInt(rawStreak.current, 0, 100_000, 0),
        longest: clampFiniteInt(rawStreak.longest, 0, 100_000, 0),
        lastDay:
          typeof rawStreak.lastDay === 'number' && Number.isFinite(rawStreak.lastDay)
            ? Math.round(rawStreak.lastDay)
            : null,
      }
    : fallback.streak;

  const solvedIds = Array.isArray(raw.solvedIds)
    ? raw.solvedIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];
  const failedIds = Array.isArray(raw.failedIds)
    ? raw.failedIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];
  const puzzles: ImportedPuzzle[] = Array.isArray(raw.puzzles)
    ? raw.puzzles.filter((p): p is ImportedPuzzle => {
        if (!isPlainRecord(p)) return false;
        return (
          typeof p.id === 'string' &&
          p.id.length > 0 &&
          isValidFenString(p.fen) &&
          Array.isArray(p.movesUci) &&
          p.movesUci.every((m) => typeof m === 'string')
        );
      })
    : [];

  return { rating, streak, solvedIds, failedIds, puzzles };
}

function sanitizeOpeningStore(raw: unknown, fallback: OpeningStoreState): OpeningStoreState {
  if (!isPlainRecord(raw)) return fallback;
  const lines: ImportedOpeningLine[] = Array.isArray(raw.lines)
    ? raw.lines.filter((line): line is ImportedOpeningLine => {
        if (!isPlainRecord(line)) return false;
        return (
          typeof line.id === 'string' &&
          line.id.length > 0 &&
          typeof line.name === 'string' &&
          isValidFenString(line.initialFen) &&
          Array.isArray(line.movesSan) &&
          Array.isArray(line.movesUci)
        );
      })
    : [];

  const cards: Record<string, Sm2Card> = {};
  if (isPlainRecord(raw.cards)) {
    for (const [key, val] of Object.entries(raw.cards)) {
      if (!isPlainRecord(val)) continue;
      cards[key] = {
        repetitions: clampFiniteInt(val.repetitions, 0, 100_000, 0),
        intervalDays: clampFiniteInt(val.intervalDays, 0, 36500, 0),
        easeFactor: finiteNumberOr(val.easeFactor, 2.5, 1.3, 5.0),
        dueEpochDay: clampFiniteInt(val.dueEpochDay, -100_000, 1_000_000, 0),
      };
    }
  }
  return { lines, cards };
}

function sanitizeStudies(raw: unknown): StudyCollection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeStudyCollection)
    .filter((s): s is StudyCollection => s !== null);
}

export function sanitizePersistedWorkspace(raw: unknown): PersistedWorkspace {
  const base = defaultWorkspace();
  if (!isPlainRecord(raw)) return base;

  const s = isPlainRecord(raw.settings) ? (raw.settings as Partial<AppSettings>) : {};
  const resolved = resolveThemeFamilyAndMode(
    s.themeFamily ?? s.theme,
    sanitizeColorMode(s.colorMode, s.theme ? resolveThemeFamilyAndMode(s.theme).mode : 'dark')
  );
  const effectiveTheme = getThemeTriadId(resolved.family, resolved.mode);
  const customThemePresets = sanitizeSavedThemePresets(
    s.customThemePresets,
    sanitizeThemeFamily,
    sanitizeBoardPaletteChoice
  );
  const activePresetId =
    typeof s.activePresetId === 'string' &&
    customThemePresets.some((p) => p.id === s.activePresetId)
      ? s.activePresetId
      : null;

  const animationSpeed: AnimationSpeed =
    s.animationSpeed === 'fast' || s.animationSpeed === 'instant' ? s.animationSpeed : 'normal';

  const completedGames = Array.isArray(raw.completedGames)
    ? raw.completedGames
        .map((g) => sanitizeGameRecord(g))
        .filter((g): g is CompletedGameRecord => g !== null)
        .slice(0, 200)
    : [];

  const visionBestRaw = isPlainRecord(raw.visionBest) ? raw.visionBest : null;

  return {
    activeGame: sanitizeGameRecord(raw.activeGame),
    completedGames,
    settings: {
      theme: effectiveTheme,
      themeFamily: resolved.family,
      colorMode: resolved.mode,
      boardPalette: sanitizeBoardPaletteChoice(s.boardPalette),
      pieceStyle: sanitizePieceStyle(s.pieceStyle),
      customThemeOverrides: sanitizeDualModeOverrides(s.customThemeOverrides),
      customThemePresets,
      activePresetId,
      customThemeActive: Boolean(s.customThemeActive),
      animationSpeed,
      lowBatteryMode: Boolean(s.lowBatteryMode),
      showCoordinates: typeof s.showCoordinates === 'boolean' ? s.showCoordinates : base.settings.showCoordinates,
      soundEnabled: Boolean(s.soundEnabled),
      previewBannerDismissed: Boolean(s.previewBannerDismissed),
      stockfishMoveTimeMs: clampFiniteInt(
        s.stockfishMoveTimeMs,
        120,
        5_000,
        base.settings.stockfishMoveTimeMs
      ),
      stockfishReviewDepth: clampFiniteInt(
        s.stockfishReviewDepth,
        6,
        18,
        base.settings.stockfishReviewDepth
      ),
      picker: sanitizePickerPreferences(s.picker, base.settings.picker),
    },
    puzzles: sanitizePuzzleStore(raw.puzzles, base.puzzles),
    openings: sanitizeOpeningStore(raw.openings, base.openings),
    studies: sanitizeStudies(raw.studies),
    visionBest: {
      find_square: clampFiniteInt(visionBestRaw?.find_square, 0, 100_000, 0),
      square_color: clampFiniteInt(visionBestRaw?.square_color, 0, 100_000, 0),
    },
  };
}

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed opening IndexedDB'));
  });
}

function mergeWithDefaults(raw: unknown): PersistedWorkspace {
  return sanitizePersistedWorkspace(raw);
}

export async function loadWorkspace(): Promise<PersistedWorkspace> {
  try {
    const db = await openWorkspaceDb();
    const record = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(WORKSPACE_KEY);
      getReq.onsuccess = () => resolve(getReq.result ?? null);
      getReq.onerror = () => reject(getReq.error ?? new Error('IndexedDB read error'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('IndexedDB read transaction aborted'));
      };
    });
    if (record) {
      return mergeWithDefaults(record);
    }
  } catch (err) {
    console.warn('[storage] IndexedDB load failed, falling back to localStorage:', err);
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        return mergeWithDefaults(JSON.parse(raw));
      }
    }
  } catch (err) {
    console.warn('[storage] localStorage fallback read failed, using defaults:', err);
  }

  return defaultWorkspace();
}

export async function saveWorkspace(data: PersistedWorkspace): Promise<void> {
  const trimmed: PersistedWorkspace = {
    ...data,
    completedGames: data.completedGames.slice(0, 200),
  };

  let idbSaved = false;
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(trimmed, WORKSPACE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('IndexedDB write failed'));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('IndexedDB write transaction aborted'));
      };
    });
    idbSaved = true;
  } catch (err) {
    console.warn('[storage] IndexedDB save failed, attempting localStorage fallback:', err);
    idbSaved = false;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      // Keep localStorage strictly lightweight: puzzle & study catalogs live in IndexedDB.
      const leanForLocalStorage: PersistedWorkspace = {
        ...trimmed,
        puzzles: {
          ...trimmed.puzzles,
          puzzles: [],
        },
        studies: [],
      };
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(leanForLocalStorage));
    }
  } catch (err) {
    console.warn('[storage] localStorage save failed:', err);
    if (!idbSaved) {
      throw new Error('Could not persist local preview state to IndexedDB or localStorage.');
    }
  }
}

export async function wipeWorkspaceStorage(): Promise<PersistedWorkspace> {
  try {
    if (typeof indexedDB !== 'undefined') {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(DB_NAME);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('levis-castle-puzzles');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase('levis-castle-studies');
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    }
  } catch (err) {
    console.warn('[storage] IndexedDB deletion failed:', err);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LS_FALLBACK_KEY);
    }
  } catch (err) {
    console.warn('[storage] localStorage cleanup failed:', err);
  }
  return defaultWorkspace();
}

function sanitizeToken(raw: string): string {
  if (raw.includes('/') || raw.includes('\\') || raw.includes(':')) {
    return '[redacted]';
  }
  return raw.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64);
}

export interface RedactedDiagnosticReport {
  traceId: string;
  errorCode: string;
  appVersion: string;
  environment: 'browser-preview';
  packStatus: 'NOT_INSTALLED' | 'READY' | 'ERROR';
  stockfishEngine: 'READY' | 'ERROR';
  savedGamesCount: number;
}

export function buildRedactedDiagnostic(params: {
  errorCode?: string;
  maia3Ready: boolean;
  stockfishReady: boolean;
  savedGamesCount: number;
}): RedactedDiagnosticReport {
  const rand = Math.floor(Date.now() % 1000000).toString(36);
  return {
    traceId: sanitizeToken(`lc-preview-${rand}`),
    errorCode: sanitizeToken(params.errorCode || 'NONE'),
    appVersion: '0.1.0-preview',
    environment: 'browser-preview',
    packStatus: params.maia3Ready ? 'READY' : 'NOT_INSTALLED',
    stockfishEngine: params.stockfishReady ? 'READY' : 'ERROR',
    savedGamesCount: params.savedGamesCount,
  };
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback FNV-1a-derived hex marker only in non-WebCrypto test runtimes
  let h = 2166136261;
  for (const byte of data) {
    h ^= byte;
    h = Math.imul(h, 16777619);
  }
  return `noncrypto-${(h >>> 0).toString(16).padStart(8, '0')}`;
}
