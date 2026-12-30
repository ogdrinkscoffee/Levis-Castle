import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CURRENT_SCHEMA_VERSION,
  createInitialLocalSnapshot,
  type SavedGame,
} from '../../contracts/src/index.ts';
import {
  MAX_BACKUP_BYTES,
  buildWorkspaceBackupJson,
  mergeBackupIntoWorkspace,
  parseWorkspaceBackupJson,
} from './backup.ts';

test('backup export/import round-trips cleanly and merges non-destructively', () => {
  const localGame: SavedGame = {
    id: 'local-1',
    uid: 'guest-local',
    mode: 'vs_bot',
    status: 'completed',
    result: 'white',
    playerColor: 'white',
    botDifficulty: 'casual',
    fen: '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1',
    pgn: '1. e4 e5',
    moveCount: 2,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: 1,
    createdAtMs: 1000,
    updatedAtMs: 1000,
  };
  const importedGame: SavedGame = {
    ...localGame,
    id: 'cloud-2',
    pgn: '1. d4 d5',
  };

  const baseSnap = {
    ...createInitialLocalSnapshot(),
    puzzleRating: 1240,
    solvedPuzzleIds: ['lr-pz-001'],
    games: [importedGame],
  };
  const json = buildWorkspaceBackupJson(baseSnap, 5000);
  const parsed = parseWorkspaceBackupJson(json);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const current = {
    ...createInitialLocalSnapshot(),
    puzzleRating: 1210,
    solvedPuzzleIds: ['lr-pz-002'],
    games: [localGame],
  };
  const merged = mergeBackupIntoWorkspace(current, parsed.value);
  assert.equal(merged.puzzleRating, 1240);
  assert.equal(merged.games.length, 2);
  assert.deepEqual(merged.solvedPuzzleIds.sort(), ['lr-pz-001', 'lr-pz-002']);
});

test('backup parser rejects empty, corrupt, wrong-schema, and oversized payloads', () => {
  assert.equal(parseWorkspaceBackupJson('').ok, false);
  assert.equal(parseWorkspaceBackupJson('{not-json').ok, false);
  assert.equal(parseWorkspaceBackupJson('{"app":"Other"}').ok, false);
  assert.equal(parseWorkspaceBackupJson('a'.repeat(MAX_BACKUP_BYTES + 10)).ok, false);
});
