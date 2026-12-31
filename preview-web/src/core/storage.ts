import type { ColorChoice, EngineKind, StrengthSelection, TimeControlPreset } from './parlorData';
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
import type { StudyCollection } from './studies';
import {
  sanitizeBoardPaletteChoice,
  sanitizeThemeMode,
  type BoardPalette,
  type BoardPaletteChoice,
  type ThemeMode,
} from './themeTriads';

export type AnimationSpeed = 'normal' | 'fast' | 'instant';
export type { ThemeMode, BoardPalette, BoardPaletteChoice };

export interface ActiveGameRecord {
  id: string;
  mode: 'maia3' | 'stockfish19' | 'pass_and_play';
  playerColor: 'w' | 'b';
  opponentLabel: string;
  engine: EngineKind | 'local_2p';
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
    | { status: 'draw'; reason: string }
    | { status: 'resigned'; winner: 'w' | 'b' }
    | { status: 'timeout'; winner: 'w' | 'b' };
  resultToken: '1-0' | '0-1' | '1/2-1/2' | '*';
  startedAtIso: string;
  updatedAtIso: string;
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
}

export interface AppSettings {
  theme: ThemeMode;
  boardPalette: BoardPaletteChoice;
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
    theme: 'dark',
    boardPalette: 'match',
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

function mergeWithDefaults(raw: Partial<PersistedWorkspace> | null): PersistedWorkspace {
  const base = defaultWorkspace();
  if (!raw) return base;
  return {
    activeGame: raw.activeGame ?? null,
    completedGames: Array.isArray(raw.completedGames) ? raw.completedGames.slice(0, 200) : [],
    settings: {
      ...base.settings,
      ...(raw.settings ?? {}),
      theme: sanitizeThemeMode(raw.settings?.theme),
      boardPalette: sanitizeBoardPaletteChoice(raw.settings?.boardPalette),
      picker: {
        ...base.settings.picker,
        ...(raw.settings?.picker ?? {}),
      },
    },
    puzzles: {
      ...base.puzzles,
      ...(raw.puzzles ?? {}),
    },
    openings: {
      ...base.openings,
      ...(raw.openings ?? {}),
    },
    studies: Array.isArray(raw.studies) ? raw.studies : [],
    visionBest: {
      find_square:
        typeof raw.visionBest?.find_square === 'number' && Number.isFinite(raw.visionBest.find_square)
          ? raw.visionBest.find_square
          : 0,
      square_color:
        typeof raw.visionBest?.square_color === 'number' && Number.isFinite(raw.visionBest.square_color)
          ? raw.visionBest.square_color
          : 0,
    },
  };
}

export async function loadWorkspace(): Promise<PersistedWorkspace> {
  try {
    const db = await openWorkspaceDb();
    const record = await new Promise<Partial<PersistedWorkspace> | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(WORKSPACE_KEY);
      getReq.onsuccess = () => resolve((getReq.result as Partial<PersistedWorkspace> | undefined) ?? null);
      getReq.onerror = () => reject(getReq.error ?? new Error('IndexedDB read error'));
      tx.oncomplete = () => db.close();
    });
    if (record) {
      return mergeWithDefaults(record);
    }
  } catch {
    // Fall through to localStorage fallback
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        return mergeWithDefaults(JSON.parse(raw) as Partial<PersistedWorkspace>);
      }
    }
  } catch {
    // Corrupt fallback storage handled cleanly by resetting to defaults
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
    });
    idbSaved = true;
  } catch {
    idbSaved = false;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(trimmed));
    }
  } catch {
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
    }
  } catch {
    // Continue clearing localStorage even if IndexedDB deletion was blocked
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LS_FALLBACK_KEY);
    }
  } catch {
    // Ignore storage removal errors if private mode blocks localStorage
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
