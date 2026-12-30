import assert from 'node:assert/strict';
import test from 'node:test';
import {CURRENT_SCHEMA_VERSION, type PuzzleAttempt, type SavedGame} from '../../contracts/src/index.ts';
import {computeWorkspaceStats} from './stats.ts';

function makeGame(partial: Partial<SavedGame>): SavedGame {
  return {
    id: 'g-1',
    uid: 'guest-local',
    mode: 'vs_bot',
    status: 'completed',
    result: 'white',
    playerColor: 'white',
    botDifficulty: 'master',
    fen: '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1',
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5',
    moveCount: 5,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    version: 1,
    createdAtMs: 1000,
    updatedAtMs: 2000,
    ...partial,
  };
}

test('computeWorkspaceStats aggregates real W/D/L, openings, motifs, and achievements accurately', () => {
  const games: SavedGame[] = [
    makeGame({id: 'g-1', botDifficulty: 'master', result: 'white', playerColor: 'white'}),
    makeGame({id: 'g-2', botDifficulty: 'casual', result: 'white', playerColor: 'black'}),
    makeGame({id: 'g-3', botDifficulty: 'casual', result: 'draw', playerColor: 'white', pgn: '1. d4 d5 2. c4 e6'}),
  ];
  const attempts: PuzzleAttempt[] = [
    {
      id: 'a-1',
      uid: 'guest-local',
      puzzleId: 'lr-pz-001',
      solved: true,
      ratingBefore: 1200,
      ratingAfter: 1212,
      durationMs: 3200,
      idempotencyKey: 'k-1',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      attemptedAtMs: 1000,
    },
    {
      id: 'a-2',
      uid: 'guest-local',
      puzzleId: 'lr-pz-001',
      solved: false,
      ratingBefore: 1212,
      ratingAfter: 1190,
      durationMs: 4100,
      idempotencyKey: 'k-2',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      attemptedAtMs: 2000,
    },
  ];

  const stats = computeWorkspaceStats(games, attempts, {
    hintsByGame: {'g-1': 0},
    openingMastery: {},
    endgameCompletions: {'eg-kq-vs-k': 3000},
    bestPuzzleStreak: 10,
    hasExportedPgn: true,
  });

  assert.equal(stats.overallVsBot.wins, 1);
  assert.equal(stats.overallVsBot.draws, 1);
  assert.equal(stats.overallVsBot.losses, 1);
  assert.equal(stats.byColor.white.wins, 1);
  assert.equal(stats.byColor.black.losses, 1);
  assert.equal(stats.topOpenings[0]?.name, 'Ruy Lopez');
  assert.equal(stats.puzzleSummary.accuracyPct, 50);
  assert.equal(stats.ratingCurve.length, 2);

  const byId = new Map(stats.achievements.map((a) => [a.id, a.unlocked]));
  assert.equal(byId.get('first_mate'), true);
  assert.equal(byId.get('zero_hint'), true);
  assert.equal(byId.get('giant_slayer'), true);
  assert.equal(byId.get('puzzle_streak_10'), true);
  assert.equal(byId.get('endgame_finisher'), true);
  assert.equal(byId.get('pgn_archivist'), true);
  assert.equal(byId.get('opening_scholar'), false);
});
