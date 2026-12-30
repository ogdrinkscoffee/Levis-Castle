import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildIdempotencyKey,
  computeRetryDelayMs,
  countPendingSyncItems,
  enqueueSyncItem,
  mergeGames,
  mergePuzzleAttempts,
  reconcileSyncQueueAfterFlush,
  selectDueSyncItems,
  transitionSyncItem,
} from './syncQueue.ts';
import type {OfflineSyncEntity, PuzzleAttempt, SavedGame} from '../../contracts/src/index.ts';

function makeGame(overrides: Partial<SavedGame> = {}): SavedGame {
  return {
    id: 'g-1',
    uid: 'u-1',
    mode: 'vs_bot',
    status: 'in_progress',
    result: 'none',
    playerColor: 'white',
    botDifficulty: 'casual',
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    pgn: '1. e4',
    moveCount: 1,
    schemaVersion: 1,
    version: 1,
    createdAtMs: 1000,
    updatedAtMs: 1000,
    ...overrides,
  };
}

const sampleGameEntity: OfflineSyncEntity = {
  entityType: 'game',
  payload: makeGame(),
};

test('enqueueSyncItem deduplicates identical idempotency keys and compacts superseded game versions', () => {
  const q1 = enqueueSyncItem([], sampleGameEntity, 1000, 'item-1');
  assert.equal(q1.length, 1);
  assert.equal(buildIdempotencyKey(sampleGameEntity), 'game:g-1:v1');

  const q2 = enqueueSyncItem(q1, sampleGameEntity, 1500, 'item-2');
  assert.equal(q2.length, 1);

  const v2: OfflineSyncEntity = {
    entityType: 'game',
    payload: {...sampleGameEntity.payload, version: 2, moveCount: 2, updatedAtMs: 2000},
  };
  const q3 = enqueueSyncItem(q2, v2, 2000, 'item-3');
  assert.equal(q3.length, 1);
  assert.equal(q3[0].idempotencyKey, 'game:g-1:v2');
});

test('enqueueSyncItem preserves unrelated running items while compacting new profile mutations', () => {
  let queue = enqueueSyncItem([], sampleGameEntity, 1000, 'item-game');
  queue = transitionSyncItem(queue, 'item-game', 'running', 1100);

  const profileEntity: OfflineSyncEntity = {
    entityType: 'profile',
    payload: {
      uid: 'u-1',
      displayName: 'Levi',
      photoUrl: null,
      puzzleRating: 1200,
      puzzleStreak: 0,
      bestPuzzleStreak: 0,
      preferences: {
        boardTheme: 'slate',
        soundEnabled: true,
        showCoordinates: true,
        showLegalMoves: true,
        autoFlipPassAndPlay: false,
        reducedMotionOverride: null,
      },
      schemaVersion: 1,
      version: 2,
      createdAtMs: 1000,
      updatedAtMs: 1200,
    },
  };

  const next = enqueueSyncItem(queue, profileEntity, 1200, 'item-profile');
  assert.equal(next.length, 2);
  assert.equal(next.some((item) => item.id === 'item-game' && item.status === 'running'), true);
  assert.equal(next.some((item) => item.id === 'item-profile' && item.status === 'queued'), true);
});

test('transitionSyncItem uses bounded backoff and eventually marks item failed', () => {
  let queue = enqueueSyncItem([], sampleGameEntity, 1000, 'item-1');
  assert.equal(countPendingSyncItems(queue), 1);
  assert.equal(selectDueSyncItems(queue, 1000).length, 1);

  for (let i = 1; i <= 4; i += 1) {
    queue = transitionSyncItem(queue, 'item-1', 'running', 1000 * i);
    queue = transitionSyncItem(queue, 'item-1', 'retry_wait', 1000 * i, 'Network timeout', true);
    assert.equal(queue[0].status, 'retry_wait');
    assert.ok(computeRetryDelayMs(i) <= 60_000);
  }

  // 5th attempt exhausts retries
  queue = transitionSyncItem(queue, 'item-1', 'running', 10_000);
  queue = transitionSyncItem(queue, 'item-1', 'failed', 10_000, 'Network timeout', true);
  assert.equal(queue[0].status, 'failed');
  assert.equal(countPendingSyncItems(queue), 0);
});

test('mergeGames keeps unsynced local-only games and adds cloud-only games', () => {
  const localOnly = makeGame({id: 'local-1', updatedAtMs: 1000});
  const cloudOnly = makeGame({id: 'cloud-1', updatedAtMs: 2000});

  const merged = mergeGames([localOnly], [cloudOnly]);
  assert.deepEqual(
    merged.map((g) => g.id),
    ['cloud-1', 'local-1'],
  );
});

test('mergeGames prefers higher version and breaks ties deterministically', () => {
  const localOld = makeGame({id: 'g-ver', version: 2, updatedAtMs: 9000, moveCount: 10});
  const cloudNew = makeGame({id: 'g-ver', version: 3, updatedAtMs: 5000, moveCount: 4});

  const localNewerTime = makeGame({id: 'g-tie', version: 2, updatedAtMs: 8000, pgn: '1. d4'});
  const cloudOlderTime = makeGame({id: 'g-tie', version: 2, updatedAtMs: 7000, pgn: '1. e4'});

  const localFullTie = makeGame({id: 'g-exact', version: 2, updatedAtMs: 5000, moveCount: 2, pgn: '1. c4'});
  const cloudFullTie = makeGame({id: 'g-exact', version: 2, updatedAtMs: 5000, moveCount: 2, pgn: '1. Nf3'});

  const merged = mergeGames(
    [localOld, localNewerTime, localFullTie],
    [cloudNew, cloudOlderTime, cloudFullTie],
  );
  const byId = new Map(merged.map((g) => [g.id, g]));

  assert.equal(byId.get('g-ver')?.version, 3);
  assert.equal(byId.get('g-tie')?.pgn, '1. d4');
  // Identical version, updatedAtMs, and moveCount deterministically favors cloud snapshot.
  assert.equal(byId.get('g-exact')?.pgn, '1. Nf3');
});

test('mergeGames protects queued local mutations from being overwritten by a cloud pull', () => {
  const localUnsynced = makeGame({
    id: 'g-queued',
    version: 2,
    updatedAtMs: 2000,
    moveCount: 3,
    pgn: '1. e4 e5 2. Nf3',
  });
  const cloudStaleOrDiverged = makeGame({
    id: 'g-queued',
    version: 4,
    updatedAtMs: 9000,
    moveCount: 1,
    pgn: '1. e4',
  });
  const syncQueue = enqueueSyncItem([], {entityType: 'game', payload: localUnsynced}, 2000, 'sync-1');

  const merged = mergeGames([localUnsynced], [cloudStaleOrDiverged], syncQueue);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].pgn, '1. e4 e5 2. Nf3');
});

test('mergeGames never evicts pending unsynced games when enforcing maxGames cap', () => {
  const pendingOld = makeGame({id: 'pending-old', updatedAtMs: 100});
  const cloudGames = [
    makeGame({id: 'cloud-a', updatedAtMs: 500}),
    makeGame({id: 'cloud-b', updatedAtMs: 400}),
    makeGame({id: 'cloud-c', updatedAtMs: 300}),
  ];
  const queue = enqueueSyncItem([], {entityType: 'game', payload: pendingOld}, 100, 'sync-old');

  const merged = mergeGames([pendingOld], cloudGames, queue, 2);
  assert.equal(merged.length, 2);
  assert.equal(merged.some((g) => g.id === 'pending-old'), true);
  assert.equal(merged.some((g) => g.id === 'cloud-a'), true);
});

test('mergePuzzleAttempts deduplicates by id and idempotencyKey while keeping local-only attempts', () => {
  const mk = (id: string, key: string, attemptedAtMs: number): PuzzleAttempt => ({
    id,
    uid: 'u-1',
    puzzleId: 'pz-001',
    solved: true,
    ratingBefore: 1200,
    ratingAfter: 1212,
    durationMs: 4500,
    idempotencyKey: key,
    schemaVersion: 1,
    attemptedAtMs,
  });

  const merged = mergePuzzleAttempts(
    [mk('att-local', 'key-local', 3000), mk('att-dup', 'key-shared', 1000)],
    [mk('att-cloud', 'key-shared', 2000)],
  );
  assert.deepEqual(
    merged.map((a) => a.id),
    ['att-local', 'att-cloud'],
  );
});

test('reconcileSyncQueueAfterFlush keeps items enqueued during async flush', () => {
  const q1 = enqueueSyncItem([], sampleGameEntity, 1000, 'item-1');
  const q1Succeeded = transitionSyncItem(q1, 'item-1', 'succeeded', 1500);
  const processed = new Map(q1Succeeded.map((item) => [item.id, item]));

  const newerGame: OfflineSyncEntity = {
    entityType: 'game',
    payload: makeGame({id: 'g-2', version: 1, updatedAtMs: 1600}),
  };
  const liveQueueDuringFlush = enqueueSyncItem(q1, newerGame, 1600, 'item-2');

  const reconciled = reconcileSyncQueueAfterFlush(liveQueueDuringFlush, processed);
  assert.deepEqual(
    reconciled.map((item) => item.id),
    ['item-2'],
  );
});

