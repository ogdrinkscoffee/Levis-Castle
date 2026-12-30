import assert from 'node:assert/strict';
import test from 'node:test';
import {Chess} from 'chess.js';
import {parseFenIntoEditableState} from './fenTools.ts';
import {BUILT_IN_OPENINGS} from './openings.ts';
import {
  ENDGAME_DRILLS,
  OPENING_TRAINER_LINES,
  updateOpeningMastery,
} from './training.ts';

test('all Opening Trainer lines match BUILT_IN_OPENINGS and are 100% legal', () => {
  assert.equal(OPENING_TRAINER_LINES.length, BUILT_IN_OPENINGS.length);
  for (const line of OPENING_TRAINER_LINES) {
    const chess = new Chess();
    for (const san of line.sans) {
      const moved = chess.move(san);
      assert.ok(moved, `Illegal SAN "${san}" in opening line ${line.name}`);
    }
  }
});

test('all Endgame Drills have strictly valid starting FENs matching player turn', () => {
  assert.ok(ENDGAME_DRILLS.length >= 8);
  for (const drill of ENDGAME_DRILLS) {
    const parsed = parseFenIntoEditableState(drill.fen);
    assert.equal(parsed.ok, true, `Invalid FEN in drill ${drill.id}: ${parsed.ok ? '' : parsed.error.message}`);
    if (parsed.ok) {
      assert.equal(parsed.value.turn, drill.playerColor, `Turn mismatch in drill ${drill.id}`);
    }
  }
});

test('updateOpeningMastery tracks attempts, clean runs, and streaks accurately', () => {
  let map = updateOpeningMastery({}, 'op-01', true);
  map = updateOpeningMastery(map, 'op-01', true);
  map = updateOpeningMastery(map, 'op-01', false);
  assert.equal(map['op-01'].attempts, 3);
  assert.equal(map['op-01'].cleanRuns, 2);
  assert.equal(map['op-01'].currentStreak, 0);
  assert.equal(map['op-01'].bestStreak, 2);
});
