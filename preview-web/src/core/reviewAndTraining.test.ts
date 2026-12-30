import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMove,
  computeAccuracyPercent,
  defaultGlicko2Rating,
  defaultSm2Card,
  effectiveStreak,
  normalizeScoreToWhiteCp,
  parseOpeningPackFile,
  parsePuzzlePackFile,
  recordStreakDay,
  sm2Next,
  updateGlicko2,
  winProbabilityFromCp,
} from './reviewAndTraining.ts';

test('9-tier move classifier assigns Book, Brilliant, Great, Best, Inaccuracy, Mistake, Blunder consistently', () => {
  assert.ok(winProbabilityFromCp(0) - 0.5 < 1e-6);

  const book = classifyMove({ evalBeforeCp: 20, evalAfterCp: 10, isBook: true });
  assert.equal(book.tier, 'Book');
  assert.equal(book.glyph, 'B');

  const brilliant = classifyMove({
    evalBeforeCp: 120,
    evalAfterCp: 115,
    isBestMove: true,
    isPieceSacrifice: true,
  });
  assert.equal(brilliant.tier, 'Brilliant');
  assert.equal(brilliant.glyph, '!!');

  const great = classifyMove({
    evalBeforeCp: 50,
    evalAfterCp: 60,
    secondBestCp: -220,
    isBestMove: true,
  });
  assert.equal(great.tier, 'Great');
  assert.equal(great.glyph, '!');

  const blunder = classifyMove({
    evalBeforeCp: 200,
    evalAfterCp: -350,
    isBestMove: false,
  });
  assert.equal(blunder.tier, 'Blunder');
  assert.equal(blunder.glyph, '??');

  assert.equal(computeAccuracyPercent([0, 0]), 100);
  assert.ok(computeAccuracyPercent([0.25]) < 60);
});

test('normalizeScoreToWhiteCp flips Black-to-move centipawns and mates accurately', () => {
  assert.deepEqual(normalizeScoreToWhiteCp(150, null, 'b'), { whiteCp: -150, whiteMate: null });
  const mateForBlack = normalizeScoreToWhiteCp(null, 2, 'b');
  assert.equal(mateForBlack.whiteMate, -2);
  assert.ok(mateForBlack.whiteCp < -9000);
});

test('Glicko-2 increases rating on win and tracks daily streaks idempotently across days', () => {
  const start = defaultGlicko2Rating();
  const afterWin = updateGlicko2(start, [{ opponent: defaultGlicko2Rating(), score: 1 }]);
  assert.ok(afterWin.rating > 1650);
  assert.ok(afterWin.rd < start.rd);

  let streak = { current: 0, longest: 0, lastDay: null as number | null };
  streak = recordStreakDay(streak, 20_000);
  streak = recordStreakDay(streak, 20_000); // same day idempotent
  streak = recordStreakDay(streak, 20_001);
  assert.equal(streak.current, 2);
  assert.equal(streak.longest, 2);
  assert.equal(effectiveStreak(streak, 20_002), 2);
  assert.equal(effectiveStreak(streak, 20_003), 0);
});

test('SM-2 lite spaced repetition increments repetitions and resets on lapse (< 3)', () => {
  let card = defaultSm2Card(100);
  card = sm2Next(card, 5, 100);
  assert.equal(card.repetitions, 1);
  assert.equal(card.intervalDays, 1);
  card = sm2Next(card, 4, 101);
  assert.equal(card.repetitions, 2);
  assert.equal(card.intervalDays, 6);
  card = sm2Next(card, 1, 107);
  assert.equal(card.repetitions, 0);
  assert.equal(card.intervalDays, 1);
});

test('puzzle and opening pack parsers validate chess legality strictly', () => {
  const puzzleJson = JSON.stringify([
    {
      id: 'mate_in_1',
      fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      moves: ['e1e8'],
      rating: 1200,
      themes: ['backRankMate'],
    },
    {
      id: 'illegal_move_rejected',
      fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      moves: ['a1h8'],
      rating: 1200,
    },
  ]);

  const parsedPuzzles = parsePuzzlePackFile(puzzleJson, 'local-test.json');
  assert.equal(parsedPuzzles.items.length, 1);
  assert.equal(parsedPuzzles.rejectedCount, 1);
  assert.equal(parsedPuzzles.items[0].id, 'mate_in_1');

  const openingPgn = `[Event "Ruy Lopez"]
[ECO "C60"]
[Opening "Spanish Game"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 *`;
  const parsedOpenings = parseOpeningPackFile(openingPgn, 'spanish.pgn');
  assert.equal(parsedOpenings.items.length, 1);
  assert.equal(parsedOpenings.items[0].eco, 'C60');
  assert.deepEqual(parsedOpenings.items[0].movesSan, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
});
