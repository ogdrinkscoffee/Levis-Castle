import assert from 'node:assert/strict';
import test from 'node:test';
import {Chess} from 'chess.js';
import {
  STARTER_PUZZLES,
  advancePuzzleHint,
  computePuzzleRatingUpdate,
  createPuzzleRushState,
  filterPuzzlesByCategory,
  getDailyPuzzle,
  getPuzzleHintSquare,
  recordPuzzleRushOutcome,
  retryPuzzleAfterMistake,
  startPuzzleSession,
  submitPuzzleMove,
  tickPuzzleRush,
} from './puzzles.ts';

test('all 36+ curated puzzles have unique IDs, valid FENs, legal setup moves, and legal solution lines', () => {
  assert.ok(STARTER_PUZZLES.length >= 36, `Expected >=36 puzzles, found ${STARTER_PUZZLES.length}`);
  const seenIds = new Set<string>();

  for (const puzzle of STARTER_PUZZLES) {
    assert.equal(seenIds.has(puzzle.id), false, `Duplicate puzzle ID: ${puzzle.id}`);
    seenIds.add(puzzle.id);

    // 1. Valid FEN
    const chess = new Chess(puzzle.fen);
    assert.ok(puzzle.moves.length >= 2, `Puzzle ${puzzle.id} needs >=2 moves`);
    assert.equal(
      puzzle.moves.length % 2,
      0,
      `Puzzle ${puzzle.id} should have even plies (setup + player/reply pairs ending on player move), got ${puzzle.moves.length}`,
    );

    // 2. Apply setup move (moves[0]) and verify startPuzzleSession works
    let session = startPuzzleSession(puzzle, 1000);
    assert.equal(session.setupMoveUci, puzzle.moves[0]);
    assert.equal(session.nextExpectedMoveIndex, 1);

    chess.move({
      from: puzzle.moves[0].slice(0, 2),
      to: puzzle.moves[0].slice(2, 4),
      promotion: puzzle.moves[0][4] || undefined,
    });

    // 3. Play through every expected player move & verify automatic opponent replies
    while (session.status !== 'solved') {
      const nextUci: string | undefined = puzzle.moves[session.nextExpectedMoveIndex];
      assert.ok(nextUci, `Missing move at index ${session.nextExpectedMoveIndex} for ${puzzle.id}`);
      const outcome = submitPuzzleMove(session, nextUci);
      assert.equal(
        outcome.accepted,
        true,
        `Puzzle ${puzzle.id} rejected its own expected move ${nextUci}`,
      );
      session = outcome.nextState;
    }

    assert.equal(session.status, 'solved');

    // 4. Verify mate_in_1 / mate_in_2 tagged puzzles genuinely deliver checkmate
    const finalChess = new Chess(session.currentFen);
    if (puzzle.themes.includes('mate_in_1') || puzzle.themes.includes('mate_in_2')) {
      assert.equal(
        finalChess.isCheckmate(),
        true,
        `Puzzle ${puzzle.id} (${puzzle.title}) tagged mate but final FEN is not checkmate: ${session.currentFen}`,
      );
    }
  }
});

test('wrong move transitions to wrong state and retry restores playing', () => {
  const session = startPuzzleSession(STARTER_PUZZLES[0], 0);
  const wrong = submitPuzzleMove(session, 'g1h1');
  assert.equal(wrong.accepted, false);
  assert.equal(wrong.nextState.status, 'wrong');
  assert.equal(wrong.nextState.hadMistake, true);

  const retried = retryPuzzleAfterMistake(wrong.nextState);
  assert.equal(retried.status, 'playing');

  const hinted = advancePuzzleHint(advancePuzzleHint(retried));
  assert.equal(getPuzzleHintSquare(hinted), 'e1');
});

test('theme filter, deterministic offline Daily Puzzle, and Puzzle Rush state transitions work', () => {
  assert.ok(filterPuzzlesByCategory(STARTER_PUZZLES, 'all').length === STARTER_PUZZLES.length);
  assert.ok(filterPuzzlesByCategory(STARTER_PUZZLES, 'mate').length >= 10);
  assert.ok(filterPuzzlesByCategory(STARTER_PUZZLES, 'tactics').length >= 8);
  assert.ok(filterPuzzlesByCategory(STARTER_PUZZLES, 'endgame').length >= 10);

  const d1 = getDailyPuzzle('2026-12-28');
  const d2 = getDailyPuzzle('2026-12-28');
  assert.equal(d1.puzzle.id, d2.puzzle.id);

  let rush = createPuzzleRushState('timed_3m', 1_000, 1);
  rush = tickPuzzleRush(rush, 11_000);
  assert.equal(rush.remainingMs, 170_000);
  rush = recordPuzzleRushOutcome(rush, true);
  assert.equal(rush.score, 1);
  assert.equal(rush.strikes, 0);
  rush = recordPuzzleRushOutcome(rush, false);
  rush = recordPuzzleRushOutcome(rush, false);
  rush = recordPuzzleRushOutcome(rush, false);
  assert.equal(rush.finished, true);
  assert.equal(rush.active, false);

  const ratingUp = computePuzzleRatingUpdate(1200, 1200, true, 2, 4);
  assert.ok(ratingUp.ratingAfter > 1200);
  assert.equal(ratingUp.nextStreak, 3);
  assert.equal(ratingUp.nextBestStreak, 4);
});
