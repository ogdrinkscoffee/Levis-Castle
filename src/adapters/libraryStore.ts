import {z} from 'zod';
import {
  MAX_DB_GAMES_TOTAL,
  createMoveTree,
  type DatabaseFolder,
  type MoveTree,
  type StoredGameRecord,
} from '../../packages/core/src/index.ts';

export interface StudyChapter {
  readonly id: string;
  readonly title: string;
  readonly initialFen: string;
  readonly notes: string;
  readonly tree: MoveTree;
  readonly updatedAtMs: number;
}

export interface Study {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly chapters: readonly StudyChapter[];
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface LibraryState {
  readonly version: 1;
  readonly folders: readonly DatabaseFolder[];
  readonly games: readonly StoredGameRecord[];
  readonly studies: readonly Study[];
}

const LIBRARY_STORAGE_KEY = 'levis_rook_library_v1';
export const MAX_STUDIES = 40;
export const MAX_CHAPTERS_PER_STUDY = 64;
export const MAX_FOLDERS = 30;

const FolderSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(60),
  createdAtMs: z.number().finite(),
});

const StoredGameSchema = z.object({
  id: z.string().min(1).max(80),
  folderId: z.string().max(64).nullable(),
  white: z.string().max(80),
  black: z.string().max(80),
  event: z.string().max(100),
  date: z.string().max(24),
  eco: z.string().max(16),
  openingName: z.string().max(100),
  result: z.enum(['1-0', '0-1', '1/2-1/2', '*']),
  tags: z.array(z.string().max(32)).max(12),
  favorite: z.boolean(),
  pgn: z.string().max(120_000),
  moveCount: z.number().int().min(0).max(1000),
  createdAtMs: z.number().finite(),
});

const TreeArrowSchema = z.object({
  color: z.enum(['G', 'R', 'Y', 'B']),
  from: z.string().regex(/^[a-h][1-8]$/),
  to: z.string().regex(/^[a-h][1-8]$/),
});

const TreeHighlightSchema = z.object({
  color: z.enum(['G', 'R', 'Y', 'B']),
  square: z.string().regex(/^[a-h][1-8]$/),
});

const MoveNodeSchema = z.object({
  id: z.string().min(1).max(32),
  parentId: z.string().max(32).nullable(),
  san: z.string().max(20).nullable(),
  uci: z.string().max(8).nullable(),
  fen: z.string().min(10).max(128),
  ply: z.number().int().min(0).max(600),
  children: z.array(z.string().max(32)).max(256),
  comment: z.string().max(4000).optional(),
  nags: z.array(z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)])).max(6).optional(),
  evalCp: z.number().finite().nullable().optional(),
  mate: z.number().int().nullable().optional(),
  arrows: z.array(TreeArrowSchema).max(24).optional(),
  highlights: z.array(TreeHighlightSchema).max(24).optional(),
});

const MoveTreeSchema = z.object({
  rootId: z.string().min(1).max(32),
  initialFen: z.string().min(10).max(128),
  nodes: z.record(z.string().max(32), MoveNodeSchema),
  nextId: z.number().int().min(1).max(50_000),
});

const StudyChapterSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(100),
  initialFen: z.string().min(10).max(128),
  notes: z.string().max(8000),
  tree: MoveTreeSchema,
  updatedAtMs: z.number().finite(),
});

const StudySchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().min(1).max(100),
  description: z.string().max(400),
  chapters: z.array(StudyChapterSchema).max(MAX_CHAPTERS_PER_STUDY),
  createdAtMs: z.number().finite(),
  updatedAtMs: z.number().finite(),
});

const LibraryStateSchema = z.object({
  version: z.literal(1),
  folders: z.array(FolderSchema).max(MAX_FOLDERS),
  games: z.array(StoredGameSchema).max(MAX_DB_GAMES_TOTAL),
  studies: z.array(StudySchema).max(MAX_STUDIES),
});

export function createEmptyLibrary(): LibraryState {
  return {
    version: 1,
    folders: [],
    games: [],
    studies: [],
  };
}

export function createStudyId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${rand}`;
}

export function createEmptyChapter(title: string, initialFen?: string, tree?: MoveTree): StudyChapter {
  const builtTree = tree ?? createMoveTree(initialFen);
  return {
    id: createStudyId('ch'),
    title: title.trim().slice(0, 100) || 'Chapter 1',
    initialFen: builtTree.initialFen,
    notes: '',
    tree: builtTree,
    updatedAtMs: Date.now(),
  };
}

export function createEmptyStudy(
  title: string,
  description = '',
  initialChapter?: StudyChapter,
): Study {
  const now = Date.now();
  return {
    id: createStudyId('study'),
    title: title.trim().slice(0, 100) || 'Untitled Study',
    description: description.trim().slice(0, 400),
    chapters: [initialChapter ?? createEmptyChapter('Chapter 1')],
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function loadLibraryState(): LibraryState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createEmptyLibrary();
  }
  try {
    const raw = window.localStorage.getItem(LIBRARY_STORAGE_KEY);
    if (!raw) {
      return createEmptyLibrary();
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = LibraryStateSchema.safeParse(parsed);
    if (!validated.success) {
      return createEmptyLibrary();
    }
    return validated.data as LibraryState;
  } catch {
    return createEmptyLibrary();
  }
}

export function saveLibraryState(state: LibraryState): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }
  try {
    window.localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearLibraryState(): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.removeItem(LIBRARY_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors.
  }
}

export function validateImportedStudyJson(rawJson: string): Study | null {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    const result = StudySchema.safeParse(parsed);
    if (!result.success) {
      return null;
    }
    const now = Date.now();
    return {
      ...(result.data as Study),
      id: createStudyId('study'),
      updatedAtMs: now,
    };
  } catch {
    return null;
  }
}
