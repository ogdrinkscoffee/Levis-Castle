import {z} from 'zod';

/** Strictly v1 modes only — no online multiplayer in v1. */
export const GameModeSchema = z.enum(['vs_bot', 'pass_and_play']);
export type GameMode = z.infer<typeof GameModeSchema>;

export const GameStatusSchema = z.enum(['in_progress', 'completed', 'abandoned']);
export type GameStatus = z.infer<typeof GameStatusSchema>;

export const GameResultSchema = z.enum(['white', 'black', 'draw', 'none']);
export type GameResult = z.infer<typeof GameResultSchema>;

export const PlayerColorSchema = z.enum(['white', 'black']);
export type PlayerColor = z.infer<typeof PlayerColorSchema>;

export const BotDifficultySchema = z.enum(['beginner', 'casual', 'club', 'master']);
export type BotDifficulty = z.infer<typeof BotDifficultySchema>;

export const BoardThemeSchema = z.enum(['walnut', 'slate', 'tournament']);
export type BoardTheme = z.infer<typeof BoardThemeSchema>;

export const SyncStatusSchema = z.enum([
  'queued',
  'running',
  'retry_wait',
  'succeeded',
  'failed',
  'cancelled',
]);

export const UserPreferencesSchema = z
  .object({
    boardTheme: BoardThemeSchema,
    soundEnabled: z.boolean(),
    showCoordinates: z.boolean(),
    showLegalMoves: z.boolean(),
    autoFlipPassAndPlay: z.boolean(),
    reducedMotionOverride: z.boolean().nullable().optional(),
  })
  .strict();
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  boardTheme: 'walnut',
  soundEnabled: true,
  showCoordinates: true,
  showLegalMoves: true,
  autoFlipPassAndPlay: false,
  reducedMotionOverride: null,
};

/**
 * Mirrors /users/{uid} in firestore.rules exactly.
 * Timestamps are represented as epoch milliseconds in portable L0–L1 DTOs
 * and converted to Firestore Timestamp objects inside the Firebase adapter.
 */
export const UserProfileSchema = z
  .object({
    uid: z.string().min(1).max(128),
    displayName: z.string().max(80).nullable(),
    photoUrl: z.string().max(512).nullable(),
    puzzleRating: z.number().int().min(100).max(4000),
    puzzleStreak: z.number().int().min(0),
    bestPuzzleStreak: z.number().int().min(0),
    preferences: UserPreferencesSchema,
    schemaVersion: z.number().int().min(1),
    version: z.number().int().min(1),
    createdAtMs: z.number().int().min(0),
    updatedAtMs: z.number().int().min(0),
  })
  .strict();
export type UserProfile = z.infer<typeof UserProfileSchema>;

/** Mirrors /users/{uid}/games/{gameId} in firestore.rules exactly. */
export const SavedGameSchema = z
  .object({
    id: z.string().min(1).max(128),
    uid: z.string().min(1).max(128),
    mode: GameModeSchema,
    status: GameStatusSchema,
    result: GameResultSchema,
    playerColor: PlayerColorSchema,
    botDifficulty: BotDifficultySchema.nullable(),
    fen: z.string().min(1).max(128),
    pgn: z.string().max(32768),
    moveCount: z.number().int().min(0).max(1000),
    schemaVersion: z.number().int().min(1),
    version: z.number().int().min(1),
    createdAtMs: z.number().int().min(0),
    updatedAtMs: z.number().int().min(0),
  })
  .strict();
export type SavedGame = z.infer<typeof SavedGameSchema>;

/** Mirrors /users/{uid}/puzzleAttempts/{attemptId} in firestore.rules (append-only). */
export const PuzzleAttemptSchema = z
  .object({
    id: z.string().min(1).max(128),
    uid: z.string().min(1).max(128),
    puzzleId: z.string().min(1).max(64),
    solved: z.boolean(),
    ratingBefore: z.number().int().min(100).max(4000),
    ratingAfter: z.number().int().min(100).max(4000),
    durationMs: z.number().int().min(0).max(86400000),
    idempotencyKey: z.string().min(1).max(128),
    schemaVersion: z.number().int().min(1),
    attemptedAtMs: z.number().int().min(0),
  })
  .strict();
export type PuzzleAttempt = z.infer<typeof PuzzleAttemptSchema>;

export const OfflineSyncEntitySchema = z.discriminatedUnion('entityType', [
  z
    .object({
      entityType: z.literal('profile'),
      payload: UserProfileSchema,
    })
    .strict(),
  z
    .object({
      entityType: z.literal('game'),
      payload: SavedGameSchema,
    })
    .strict(),
  z
    .object({
      entityType: z.literal('puzzleAttempt'),
      payload: PuzzleAttemptSchema,
    })
    .strict(),
]);
export type OfflineSyncEntity = z.infer<typeof OfflineSyncEntitySchema>;

export const OfflineSyncItemSchema = z
  .object({
    id: z.string().min(1).max(128),
    idempotencyKey: z.string().min(1).max(128),
    status: SyncStatusSchema,
    attempts: z.number().int().min(0).max(10),
    nextRetryAtMs: z.number().int().min(0),
    lastError: z.string().max(300).nullable(),
    createdAtMs: z.number().int().min(0),
    updatedAtMs: z.number().int().min(0),
    entity: OfflineSyncEntitySchema,
  })
  .strict();
export type OfflineSyncItem = z.infer<typeof OfflineSyncItemSchema>;

export const LocalWorkspaceSnapshotSchema = z
  .object({
    schemaVersion: z.number().int().min(1),
    puzzleRating: z.number().int().min(100).max(4000),
    puzzleStreak: z.number().int().min(0),
    bestPuzzleStreak: z.number().int().min(0),
    solvedPuzzleIds: z.array(z.string().min(1).max(64)).max(500),
    preferences: UserPreferencesSchema,
    games: z.array(SavedGameSchema).max(200),
    puzzleAttempts: z.array(PuzzleAttemptSchema).max(500),
    syncQueue: z.array(OfflineSyncItemSchema).max(500),
    activeGameId: z.string().max(128).nullable(),
  })
  .strict();
export type LocalWorkspaceSnapshot = z.infer<typeof LocalWorkspaceSnapshotSchema>;

export const CURRENT_SCHEMA_VERSION = 1;
export const GUEST_UID = 'guest-local';
export const DEFAULT_PUZZLE_RATING = 1200;

export function createInitialLocalSnapshot(): LocalWorkspaceSnapshot {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    puzzleRating: DEFAULT_PUZZLE_RATING,
    puzzleStreak: 0,
    bestPuzzleStreak: 0,
    solvedPuzzleIds: [],
    preferences: {...DEFAULT_USER_PREFERENCES},
    games: [],
    puzzleAttempts: [],
    syncQueue: [],
    activeGameId: null,
  };
}
