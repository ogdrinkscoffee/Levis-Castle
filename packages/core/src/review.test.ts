import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyMove,
  classifyMoveQuality9Tier,
  computeAccuracyFromCpLoss,
  computePhaseAccuracies,
  detectGamePhase,
  estimatePerformanceRating,
  evalCpToBarFraction,
  evaluateDrawOffer,
  reviewGame,
} from './review.ts';

test('classifyMove maps centipawn loss accurately across all labels', () => {
  assert.equal(
    classifyMove({playedUci: 'e2e4', bestMoveUci: 'e2e4', moverBeforeCp: 20, moverAfterCp: 20})
      .classification,
    'Best',
  );
  assert.equal(
    classifyMove({playedUci: 'd2d4', bestMoveUci: 'e2e4', moverBeforeCp: 50, moverAfterCp: 10})
      .classification,
    'Good',
  );
  assert.equal(
    classifyMove({playedUci: 'a2a3', bestMoveUci: 'e2e4', moverBeforeCp: 50, moverAfterCp: -50})
      .classification,
    'Inaccuracy',
  );
  assert.equal(
    classifyMove({playedUci: 'f2f3', bestMoveUci: 'e2e4', moverBeforeCp: 50, moverAfterCp: -150})
      .classification,
    'Mistake',
  );
  assert.equal(
    classifyMove({playedUci: 'g2g4', bestMoveUci: 'e2e4', moverBeforeCp: 50, moverAfterCp: -320})
      .classification,
    'Blunder',
  );
  assert.equal(
    classifyMove({playedUci: 'h2h3', bestMoveUci: 'd1h5', moverBeforeCp: 600, moverAfterCp: 80})
      .classification,
    'Missed Win',
  );
});

test('computeAccuracyFromCpLoss stays bounded in [0, 100] and decreases monotonically', () => {
  const high = computeAccuracyFromCpLoss(0);
  const mid = computeAccuracyFromCpLoss(60);
  const low = computeAccuracyFromCpLoss(300);
  assert.equal(high, 100);
  assert.ok(high > mid && mid > low);
  assert.ok(low >= 0 && low <= 100);
});

test('reviewGame flags Fool\'s Mate blunder, attaches coach/phase/9-tier data, and supports cancellation', () => {
  const foolsMate = '1. f3 e5 2. g4 Qh4#';
  const progressEvents: number[] = [];
  const report = reviewGame(foolsMate, {
    onProgress: (done, total) => {
      progressEvents.push(done);
      assert.equal(total, 4);
    },
  });

  assert.equal(report.cancelled, false);
  assert.equal(report.analyzedPlies, 4);
  assert.deepEqual(progressEvents, [1, 2, 3, 4]);
  assert.equal(report.evalSeriesCp.length, 5);
  assert.ok(report.plies.some((p) => p.ply === 3 && (p.classification === 'Blunder' || p.classification === 'Mistake')));
  assert.ok(report.white.accuracyPct < 100);
  assert.ok(report.phases && report.phases.length === 3);
  assert.ok(typeof report.white.estimatedPerfRating === 'number');
  assert.ok(report.white.qualityCounts);
  assert.ok(report.plies.some((p) => p.coach !== null && p.coach !== undefined));

  const cancelledReport = reviewGame(foolsMate, {
    shouldCancel: () => true,
  });
  assert.equal(cancelledReport.cancelled, true);
  assert.equal(cancelledReport.analyzedPlies, 0);
});

test('evalCpToBarFraction centers equal positions and clamps extreme evals', () => {
  assert.ok(Math.abs(evalCpToBarFraction(0) - 0.5) < 0.01);
  assert.ok(evalCpToBarFraction(500) > 0.8);
  assert.ok(evalCpToBarFraction(-500) < 0.2);
  assert.equal(evalCpToBarFraction(90_000), 1);
  assert.equal(evalCpToBarFraction(-90_000), 0);
});

test('evaluateDrawOffer accepts when bot is heavily down and declines when ahead', () => {
  const botDown = evaluateDrawOffer('4k3/8/8/8/8/8/4Q3/4K3 b - - 0 1', '', 'black');
  assert.equal(botDown.accepted, true);

  const botAhead = evaluateDrawOffer('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1', '', 'white');
  assert.equal(botAhead.accepted, false);
});

test('9-tier classification, game phase detection, and estimated rating stay deterministic and bounded', () => {
  assert.equal(
    detectGamePhase('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 1),
    'opening',
  );
  assert.equal(detectGamePhase('4k3/8/8/8/8/8/4R3/4K3 w - - 0 40', 80), 'endgame');

  const great = classifyMoveQuality9Tier({
    playedUci: 'd1h5',
    bestMoveUci: 'd1h5',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moverBeforeCp: 20,
    moverAfterCp: 260,
    baseClassification: 'Best',
    centipawnLoss: 0,
  });
  assert.equal(great, 'Great');

  const excellent = classifyMoveQuality9Tier({
    playedUci: 'd2d4',
    bestMoveUci: 'e2e4',
    fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    moverBeforeCp: 30,
    moverAfterCp: 0,
    baseClassification: 'Good',
    centipawnLoss: 30,
  });
  assert.equal(excellent, 'Excellent');

  const phaseSummaries = computePhaseAccuracies([]);
  assert.equal(phaseSummaries.length, 3);
  assert.equal(phaseSummaries[0].whiteAccuracyPct, null);

  assert.ok(estimatePerformanceRating(0, 100) >= 2400);
  assert.ok(estimatePerformanceRating(400, 10) >= 400);
  assert.ok(estimatePerformanceRating(400, 10) <= 2900);
});
