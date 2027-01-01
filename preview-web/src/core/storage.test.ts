import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_POSITION } from 'chess.js';
import {
  defaultWorkspace,
  sanitizePersistedWorkspace,
} from './storage';

test('sanitizePersistedWorkspace falls back safely on non-object or primitive payloads', () => {
  const base = defaultWorkspace();
  assert.deepEqual(sanitizePersistedWorkspace(null), base);
  assert.deepEqual(sanitizePersistedWorkspace(undefined), base);
  assert.deepEqual(sanitizePersistedWorkspace('corrupt-string'), base);
  assert.deepEqual(sanitizePersistedWorkspace(42), base);
  assert.deepEqual(sanitizePersistedWorkspace([]), base);
});

test('sanitizePersistedWorkspace recovers cleanly from partial/corrupt legacy workspace state', () => {
  const result = sanitizePersistedWorkspace({
    activeGame: { bad: true },
    completedGames: [{ broken: 1 }, 'not-an-object', null],
    puzzles: {},
    openings: {},
    studies: [{ noId: true }],
    settings: {
      pieceStyle: 'royal',
      colorMode: 'light',
      themeFamily: 'emerald',
      stockfishMoveTimeMs: 999999,
      stockfishReviewDepth: -5,
      picker: {
        strength: { kind: 'elo', elo: 'not-a-number' },
      },
    },
    visionBest: {
      find_square: NaN,
      square_color: 'invalid',
    },
  });

  assert.equal(result.activeGame, null);
  assert.deepEqual(result.completedGames, []);
  assert.equal(result.puzzles.rating.rating, 1500);
  assert.equal(result.puzzles.streak.current, 0);
  assert.deepEqual(result.openings.lines, []);
  assert.deepEqual(result.openings.cards, {});
  assert.deepEqual(result.studies, []);
  assert.equal(result.settings.pieceStyle, 'royal');
  assert.equal(result.settings.colorMode, 'light');
  assert.equal(result.settings.themeFamily, 'emerald');
  assert.equal(result.settings.stockfishMoveTimeMs, 5000);
  assert.equal(result.settings.stockfishReviewDepth, 6);
  assert.deepEqual(result.settings.picker.strength, { kind: 'elo', elo: 1350 });
  assert.deepEqual(result.visionBest, { find_square: 0, square_color: 0 });
});

test('sanitizePersistedWorkspace repairs partial valid games and preserves valid moves/settings', () => {
  const result = sanitizePersistedWorkspace({
    activeGame: {
      id: 'legacy-game-1',
      currentFen: 'invalid-fen-should-repair',
      moves: [
        { bad: 'move' },
        {
          from: 'e2',
          to: 'e4',
          san: 'e4',
          uci: 'e2e4',
          beforeFen: DEFAULT_POSITION,
          afterFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
        },
      ],
    },
    completedGames: [
      { bad: true },
      {
        id: 'completed-1',
        mode: 'maia3',
        playerColor: 'b',
        opponentLabel: 'Rowan',
        currentFen: DEFAULT_POSITION,
        moves: [],
        outcome: { status: 'checkmate', winner: 'b' },
        resultToken: '0-1',
      },
    ],
  });

  assert.ok(result.activeGame);
  assert.equal(result.activeGame?.id, 'legacy-game-1');
  assert.equal(result.activeGame?.currentFen, DEFAULT_POSITION);
  assert.equal(result.activeGame?.moves.length, 1);
  assert.equal(result.activeGame?.moves[0]?.san, 'e4');
  assert.deepEqual(result.activeGame?.outcome, { status: 'ongoing' });
  assert.equal(result.activeGame?.timeControl.id, 'blitz_5_0');

  assert.equal(result.completedGames.length, 1);
  assert.equal(result.completedGames[0]?.id, 'completed-1');
  assert.deepEqual(result.completedGames[0]?.outcome, { status: 'checkmate', winner: 'b' });
});
