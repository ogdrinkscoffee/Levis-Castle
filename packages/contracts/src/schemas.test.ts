import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_USER_PREFERENCES,
  GameModeSchema,
  LocalWorkspaceSnapshotSchema,
  PuzzleAttemptSchema,
  SavedGameSchema,
  UserProfileSchema,
  createInitialLocalSnapshot,
} from './schemas.ts';

test('GameModeSchema allows strictly v1 local/bot modes and rejects online_multiplayer', () => {
  assert.equal(GameModeSchema.safeParse('vs_bot').success, true);
  assert.equal(GameModeSchema.safeParse('pass_and_play').success, true);
  assert.equal(GameModeSchema.safeParse('online_multiplayer').success, false);
  assert.equal(GameModeSchema.safeParse('ranked_pvp').success, false);
});

test('SavedGameSchema enforces strict allowlist matching firestore.rules', () => {
  const valid = {
    id: 'game-001',
    uid: 'user-123',
    mode: 'vs_bot' as const,
    status: 'in_progress' as const,
    result: 'none' as const,
    playerColor: 'white' as const,
    botDifficulty: 'casual' as const,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    pgn: '1. e4',
    moveCount: 1,
    schemaVersion: 1,
    version: 1,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
  };
  assert.equal(SavedGameSchema.safeParse(valid).success, true);

  // Reject unexpected extra fields (allowlist discipline)
  assert.equal(SavedGameSchema.safeParse({...valid, isAdmin: true}).success, false);
  // Reject disallowed mode
  assert.equal(SavedGameSchema.safeParse({...valid, mode: 'online_multiplayer'}).success, false);
  // Reject moveCount overflow
  assert.equal(SavedGameSchema.safeParse({...valid, moveCount: 1001}).success, false);
});

test('UserProfileSchema bounds puzzle rating to 100..4000', () => {
  const base = {
    uid: 'user-123',
    displayName: 'Levi',
    photoUrl: null,
    puzzleRating: 1200,
    puzzleStreak: 2,
    bestPuzzleStreak: 5,
    preferences: DEFAULT_USER_PREFERENCES,
    schemaVersion: 1,
    version: 1,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
  };
  assert.equal(UserProfileSchema.safeParse(base).success, true);
  assert.equal(UserProfileSchema.safeParse({...base, puzzleRating: 99}).success, false);
  assert.equal(UserProfileSchema.safeParse({...base, puzzleRating: 4001}).success, false);
});

test('PuzzleAttemptSchema validates required idempotencyKey and duration bounds', () => {
  const attempt = {
    id: 'att-001',
    uid: 'user-123',
    puzzleId: 'lr-pz-001',
    solved: true,
    ratingBefore: 1200,
    ratingAfter: 1208,
    durationMs: 4200,
    idempotencyKey: 'pz:user-123:att-001',
    schemaVersion: 1,
    attemptedAtMs: 1_700_000_000_000,
  };
  assert.equal(PuzzleAttemptSchema.safeParse(attempt).success, true);
  assert.equal(PuzzleAttemptSchema.safeParse({...attempt, idempotencyKey: ''}).success, false);
});

test('createInitialLocalSnapshot validates against LocalWorkspaceSnapshotSchema', () => {
  const snap = createInitialLocalSnapshot();
  const parsed = LocalWorkspaceSnapshotSchema.safeParse(snap);
  assert.equal(parsed.success, true);
});
