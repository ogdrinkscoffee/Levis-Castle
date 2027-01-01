import { parsePuzzlePackFile, type ImportedPuzzle } from '../core/reviewAndTraining';

export interface PuzzleBandMeta {
  id: string;
  label: string;
  minRating: number;
  maxRating: number;
  count: number;
  url: string;
}

export interface PuzzleThemeCount {
  id: string;
  count: number;
}

export interface PuzzleManifest {
  version: number;
  license: string;
  source: string;
  generatedAt: string;
  totalCount: number;
  openingCount: number;
  endgameCount: number;
  themes: PuzzleThemeCount[];
  bands: PuzzleBandMeta[];
}

export interface PuzzleCatalogMeta {
  key: 'catalog';
  manifest: PuzzleManifest | null;
  loadedBandIds: string[];
  datasetMode: 'bundled' | 'custom' | 'mixed';
  updatedAt: number;
}

export const PUZZLE_DB_NAME = 'levis-castle-puzzles';
const PUZZLE_DB_VERSION = 1;
const STORE_PUZZLES = 'puzzles';
const STORE_META = 'meta';
const FETCH_TIMEOUT_MS = 15_000;
const WRITE_BATCH_SIZE = 250;

// In-memory fallback when IndexedDB is unavailable (e.g. restricted private contexts)
let memoryPuzzles: Map<string, ImportedPuzzle> | null = null;
let memoryMeta: PuzzleCatalogMeta | null = null;

function openPuzzleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(PUZZLE_DB_NAME, PUZZLE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PUZZLES)) {
        const store = db.createObjectStore(STORE_PUZZLES, { keyPath: 'id' });
        store.createIndex('rating', 'rating', { unique: false });
        store.createIndex('themes', 'themes', { unique: false, multiEntry: true });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open puzzle catalog database'));
  });
}

function withTimeout(parentSignal?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(new Error('Request timed out')), FETCH_TIMEOUT_MS);
  const onParentAbort = () => controller.abort(parentSignal?.reason);
  if (parentSignal) {
    if (parentSignal.aborted) {
      globalThis.clearTimeout(timer);
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      globalThis.clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

export async function fetchPuzzleManifest(
  url = '/puzzles/index.json',
  parentSignal?: AbortSignal
): Promise<PuzzleManifest> {
  const { signal, cleanup } = withTimeout(parentSignal);
  try {
    const res = await fetch(url, { signal, cache: 'no-cache' });
    if (!res.ok) {
      throw new Error(`Could not load puzzle catalog index (HTTP ${res.status}).`);
    }
    const raw = (await res.json()) as unknown;
    if (!raw || typeof raw !== 'object') {
      throw new Error('Puzzle catalog index has an unexpected format.');
    }
    const obj = raw as Partial<PuzzleManifest>;
    if (!Array.isArray(obj.bands) || obj.bands.length === 0) {
      throw new Error('Puzzle catalog index lists no rating bands.');
    }
    const bands: PuzzleBandMeta[] = obj.bands
      .filter(
        (b): b is PuzzleBandMeta =>
          Boolean(b) &&
          typeof b.id === 'string' &&
          typeof b.label === 'string' &&
          typeof b.url === 'string' &&
          b.url.startsWith('/puzzles/') &&
          Number.isFinite(Number(b.minRating)) &&
          Number.isFinite(Number(b.maxRating)) &&
          Number.isFinite(Number(b.count))
      )
      .map((b) => ({
        id: b.id,
        label: b.label,
        minRating: Number(b.minRating),
        maxRating: Number(b.maxRating),
        count: Number(b.count),
        url: b.url,
      }));
    if (bands.length === 0) {
      throw new Error('Puzzle catalog index contains no valid rating bands.');
    }
    return {
      version: Number(obj.version ?? 1),
      license: typeof obj.license === 'string' ? obj.license : 'CC0-1.0',
      source: typeof obj.source === 'string' ? obj.source : 'Lichess Puzzle Database (CC0-1.0)',
      generatedAt: typeof obj.generatedAt === 'string' ? obj.generatedAt : new Date().toISOString(),
      totalCount: Number(obj.totalCount ?? bands.reduce((s, b) => s + b.count, 0)),
      openingCount: Number(obj.openingCount ?? 0),
      endgameCount: Number(obj.endgameCount ?? 0),
      themes: Array.isArray(obj.themes)
        ? obj.themes
            .filter((t): t is PuzzleThemeCount => Boolean(t) && typeof t.id === 'string' && Number.isFinite(Number(t.count)))
            .map((t) => ({ id: t.id, count: Number(t.count) }))
        : [],
      bands,
    };
  } finally {
    cleanup();
  }
}

/** Map a JSON shard record directly (bundled shards are pre-validated at build time). */
export async function fetchPuzzleBand(
  band: PuzzleBandMeta,
  parentSignal?: AbortSignal
): Promise<ImportedPuzzle[]> {
  const { signal, cleanup } = withTimeout(parentSignal);
  try {
    const res = await fetch(band.url, { signal });
    if (!res.ok) {
      throw new Error(`Could not load ${band.label} puzzles (HTTP ${res.status}).`);
    }
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) {
      throw new Error(`Puzzle band ${band.id} has an unexpected format.`);
    }
    const items: ImportedPuzzle[] = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const id = typeof e.id === 'string' ? e.id.trim() : '';
      const fen = typeof e.fen === 'string' ? e.fen.trim() : '';
      const movesRaw = Array.isArray(e.moves)
        ? e.moves.map((m) => String(m).trim()).filter(Boolean)
        : Array.isArray(e.movesUci)
        ? e.movesUci.map((m) => String(m).trim()).filter(Boolean)
        : [];
      const rating = Number(e.rating);
      if (!id || !fen || movesRaw.length === 0 || !Number.isFinite(rating)) continue;
      const puzzle: ImportedPuzzle = {
        id,
        fen,
        movesUci: movesRaw,
        rating: Math.max(400, Math.min(3500, Math.round(rating))),
        rd: Number.isFinite(Number(e.rd)) ? Math.max(30, Math.min(350, Math.round(Number(e.rd)))) : 80,
        themes: Array.isArray(e.themes) ? e.themes.map(String).filter(Boolean) : [],
        sourceName: `lichess-cc0/${band.id}`,
      };
      if (Array.isArray(e.openingTags) && e.openingTags.length > 0) {
        puzzle.openingTags = e.openingTags.map(String).filter(Boolean);
      }
      items.push(puzzle);
    }
    if (items.length === 0) {
      // Fallback diagnostic through strict parser if shard contents look malformed
      const checked = parsePuzzlePackFile(JSON.stringify(raw), band.url);
      if (checked.error) throw new Error(checked.error);
      return checked.items;
    }
    return items;
  } finally {
    cleanup();
  }
}

export async function getCatalogMeta(): Promise<PuzzleCatalogMeta | null> {
  try {
    const db = await openPuzzleDb();
    return await new Promise<PuzzleCatalogMeta | null>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('catalog');
      req.onsuccess = () => resolve((req.result as PuzzleCatalogMeta | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Could not read puzzle catalog metadata'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('Puzzle metadata read aborted'));
      };
    });
  } catch (err) {
    console.warn('[puzzleCatalogDb] Falling back to in-memory catalog meta:', err);
    return memoryMeta;
  }
}

export async function saveCatalogMeta(meta: Omit<PuzzleCatalogMeta, 'key'>): Promise<void> {
  const full: PuzzleCatalogMeta = { key: 'catalog', ...meta };
  try {
    const db = await openPuzzleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put(full);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Could not save puzzle catalog metadata'));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('Puzzle metadata write aborted'));
      };
    });
  } catch (err) {
    console.warn('[puzzleCatalogDb] Saving catalog meta in memory:', err);
    memoryMeta = full;
  }
}

export async function putPuzzlesBatch(items: ImportedPuzzle[]): Promise<void> {
  if (items.length === 0) return;
  try {
    const db = await openPuzzleDb();
    try {
      for (let i = 0; i < items.length; i += WRITE_BATCH_SIZE) {
        const slice = items.slice(i, i + WRITE_BATCH_SIZE);
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_PUZZLES, 'readwrite');
          const store = tx.objectStore(STORE_PUZZLES);
          for (const item of slice) {
            store.put(item);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Could not write puzzle batch'));
          tx.onabort = () => reject(tx.error ?? new Error('Puzzle batch write aborted'));
        });
      }
    } finally {
      db.close();
    }
  } catch (err) {
    console.warn('[puzzleCatalogDb] Storing puzzles in memory fallback:', err);
    if (!memoryPuzzles) memoryPuzzles = new Map();
    for (const item of items) {
      memoryPuzzles.set(item.id, item);
    }
  }
}

export async function getAllCachedPuzzles(): Promise<ImportedPuzzle[]> {
  try {
    const db = await openPuzzleDb();
    return await new Promise<ImportedPuzzle[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PUZZLES, 'readonly');
      const req = tx.objectStore(STORE_PUZZLES).getAll();
      req.onsuccess = () => resolve((req.result as ImportedPuzzle[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Could not read puzzles from IndexedDB'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('Puzzle read transaction aborted'));
      };
    });
  } catch (err) {
    console.warn('[puzzleCatalogDb] Reading puzzles from memory fallback:', err);
    return memoryPuzzles ? Array.from(memoryPuzzles.values()) : [];
  }
}

export async function clearPuzzleCatalog(): Promise<void> {
  memoryPuzzles = null;
  memoryMeta = null;
  try {
    const db = await openPuzzleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PUZZLES, STORE_META], 'readwrite');
      tx.objectStore(STORE_PUZZLES).clear();
      tx.objectStore(STORE_META).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Could not clear puzzle catalog'));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('Puzzle catalog clear aborted'));
      };
    });
  } catch (err) {
    console.warn('[puzzleCatalogDb] Could not clear IndexedDB puzzle catalog:', err);
  }
}

export function bandForRating(bands: PuzzleBandMeta[], rating: number): PuzzleBandMeta | null {
  if (bands.length === 0) return null;
  return (
    bands.find((b) => rating >= b.minRating && rating <= b.maxRating) ??
    (rating < bands[0].minRating ? bands[0] : bands[bands.length - 1])
  );
}

export function isOpeningPuzzleRecord(p: ImportedPuzzle): boolean {
  return (
    p.themes.includes('opening') ||
    (Array.isArray(p.openingTags) && p.openingTags.length > 0)
  );
}

export function isEndgamePuzzleRecord(p: ImportedPuzzle): boolean {
  return (
    p.themes.includes('endgame') ||
    p.themes.includes('rookEndgame') ||
    p.themes.includes('pawnEndgame') ||
    p.themes.includes('bishopEndgame') ||
    p.themes.includes('knightEndgame') ||
    p.themes.includes('queenEndgame') ||
    p.themes.includes('queenRookEndgame')
  );
}

const THEME_LABELS: Record<string, string> = {
  advancedPawn: 'Advanced Pawn',
  advantage: 'Advantage',
  anastasiaMate: "Anastasia's Mate",
  arabianMate: 'Arabian Mate',
  attackingF2F7: 'Attacking f2/f7',
  attraction: 'Attraction',
  backRankMate: 'Back Rank Mate',
  bishopEndgame: 'Bishop Endgame',
  bodenMate: "Boden's Mate",
  capturingDefender: 'Removing Defender',
  castling: 'Castling',
  clearance: 'Clearance',
  crushing: 'Crushing',
  defensiveMove: 'Defensive Move',
  deflection: 'Deflection',
  discoveredAttack: 'Discovered Attack',
  doubleBishopMate: 'Double Bishop Mate',
  doubleCheck: 'Double Check',
  endgame: 'Endgame',
  enPassant: 'En Passant',
  equality: 'Equality',
  exposedKing: 'Exposed King',
  fork: 'Fork',
  hangingPiece: 'Hanging Piece',
  hookMate: 'Hook Mate',
  interference: 'Interference',
  intermezzo: 'Intermezzo',
  kingsideAttack: 'Kingside Attack',
  knightEndgame: 'Knight Endgame',
  long: 'Long',
  master: 'Master Game',
  masterVsMaster: 'Master vs Master',
  mate: 'Checkmate',
  mateIn1: 'Mate in 1',
  mateIn2: 'Mate in 2',
  mateIn3: 'Mate in 3',
  mateIn4: 'Mate in 4',
  mateIn5: 'Mate in 5+',
  middlegame: 'Middlegame',
  oneMove: 'One Move',
  opening: 'Opening',
  pawnEndgame: 'Pawn Endgame',
  pin: 'Pin',
  promotion: 'Promotion',
  queenEndgame: 'Queen Endgame',
  queenRookEndgame: 'Queen & Rook Endgame',
  queensideAttack: 'Queenside Attack',
  quietMove: 'Quiet Move',
  rookEndgame: 'Rook Endgame',
  sacrifice: 'Sacrifice',
  short: 'Short',
  skewer: 'Skewer',
  smotheredMate: 'Smothered Mate',
  superGM: 'Super GM',
  trappedPiece: 'Trapped Piece',
  underPromotion: 'Underpromotion',
  veryLong: 'Very Long',
  xRayAttack: 'X-Ray Attack',
  zugzwang: 'Zugzwang',
};

export function formatThemeLabel(theme: string): string {
  if (THEME_LABELS[theme]) return THEME_LABELS[theme];
  return theme
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
