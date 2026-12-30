import {z} from 'zod';
import {
  LocalWorkspaceSnapshotSchema,
  err,
  makeAppError,
  ok,
  type AppError,
  type LocalWorkspaceSnapshot,
  type Result,
} from '../../contracts/src/index.ts';
import {mergeGames, mergePuzzleAttempts} from './syncQueue.ts';

export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
export const BACKUP_FORMAT_VERSION = 1;

export const WorkspaceBackupSchema = z
  .object({
    app: z.literal("Levi's Rook"),
    formatVersion: z.literal(BACKUP_FORMAT_VERSION),
    exportedAtIso: z.string().min(10).max(64),
    snapshot: LocalWorkspaceSnapshotSchema,
  })
  .strict();

export type WorkspaceBackupPayload = z.infer<typeof WorkspaceBackupSchema>;

export function buildWorkspaceBackupJson(
  snapshot: LocalWorkspaceSnapshot,
  nowMs = Date.now(),
): string {
  const payload: WorkspaceBackupPayload = {
    app: "Levi's Rook",
    formatVersion: BACKUP_FORMAT_VERSION,
    exportedAtIso: new Date(nowMs).toISOString(),
    snapshot,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and parses an imported JSON backup strictly under RULE-07 byte caps
 * and Zod allowlist schema checks. Never throws on hostile/corrupt inputs.
 */
export function parseWorkspaceBackupJson(
  rawText: string,
): Result<WorkspaceBackupPayload, AppError> {
  if (typeof rawText !== 'string') {
    return err(makeAppError('VALIDATION_ERROR', 'Backup file must be valid UTF-8 JSON text.', false));
  }
  const bytes = new TextEncoder().encode(rawText).byteLength;
  if (bytes === 0) {
    return err(makeAppError('VALIDATION_ERROR', 'Backup file is empty.', false));
  }
  if (bytes > MAX_BACKUP_BYTES) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        `Backup file exceeds the ${Math.round(MAX_BACKUP_BYTES / (1024 * 1024))} MB safety limit.`,
        false,
      ),
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (cause) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        'Backup file is not valid JSON.',
        false,
        cause instanceof Error ? cause.message : String(cause),
      ),
    );
  }

  const validated = WorkspaceBackupSchema.safeParse(parsedJson);
  if (!validated.success) {
    return err(
      makeAppError(
        'VALIDATION_ERROR',
        'Backup file schema is invalid or incompatible with this version.',
        false,
        validated.error.issues[0]?.message,
      ),
    );
  }

  return ok(validated.data);
}

/**
 * Non-destructively merges a validated backup into the current workspace using
 * existing deterministic game & puzzle-attempt mergers.
 */
export function mergeBackupIntoWorkspace(
  current: LocalWorkspaceSnapshot,
  backup: WorkspaceBackupPayload,
): LocalWorkspaceSnapshot {
  const incoming = backup.snapshot;
  const mergedGames = mergeGames(current.games, incoming.games, current.syncQueue);
  const mergedAttempts = mergePuzzleAttempts(current.puzzleAttempts, incoming.puzzleAttempts);
  const solvedSet = new Set([...current.solvedPuzzleIds, ...incoming.solvedPuzzleIds]);

  return {
    ...current,
    puzzleRating: Math.max(current.puzzleRating, incoming.puzzleRating),
    puzzleStreak: Math.max(current.puzzleStreak, incoming.puzzleStreak),
    bestPuzzleStreak: Math.max(current.bestPuzzleStreak, incoming.bestPuzzleStreak),
    solvedPuzzleIds: [...solvedSet].slice(0, 500),
    games: mergedGames.slice(0, 200),
    puzzleAttempts: mergedAttempts.slice(0, 500),
    activeGameId: current.activeGameId ?? incoming.activeGameId,
  };
}
