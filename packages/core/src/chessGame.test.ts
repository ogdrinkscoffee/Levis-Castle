import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INITIAL_FEN,
  applyMoveFromFen,
  buildPgnAndRecords,
  computeCapturedMaterial,
  formatMovePairs,
  getGameOutcome,
  getKingInCheckSquare,
  getLegalTargetSquares,
  isPromotionMove,
} from './chessGame.ts';

test('initial position has expected legal pawn moves for e2', () => {
  const targets = getLegalTargetSquares(INITIAL_FEN, 'e2');
  assert.deepEqual([...targets].sort(), ['e3', 'e4']);
});

test('detects Fool’s Mate checkmate accurately', () => {
  const {fen, pgn} = buildPgnAndRecords(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  const outcome = getGameOutcome(fen, pgn);
  assert.equal(outcome.isOver, true);
  assert.equal(outcome.result, 'black');
  assert.equal(outcome.reason, 'checkmate');
  assert.equal(getKingInCheckSquare(fen), 'e1');
});

test('detects promotion move and executes promotion to queen', () => {
  const promoFen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
  assert.equal(isPromotionMove(promoFen, 'a7', 'a8'), true);
  const res = applyMoveFromFen(promoFen, 'a7', 'a8', 'q');
  assert.ok(res);
  assert.equal(res.move.promotion, 'q');
  assert.ok(res.move.san.includes('=Q'));
});

test('computes captured material and move pairs accurately', () => {
  const {records, fen} = buildPgnAndRecords(['e2e4', 'd7d5', 'e4d5']);
  const pairs = formatMovePairs(records);
  assert.equal(pairs.length, 2);
  assert.equal(pairs[0].white?.san, 'e4');
  assert.equal(pairs[0].black?.san, 'd5');
  assert.equal(pairs[1].white?.san, 'exd5');
  assert.equal(pairs[1].black, null);

  const captured = computeCapturedMaterial(fen);
  assert.deepEqual(captured.whiteCaptured, ['p']);
  assert.deepEqual(captured.blackCaptured, []);
  assert.equal(captured.whiteAdvantage, 1);
});

test('rejects illegal moves without throwing', () => {
  const res = applyMoveFromFen(INITIAL_FEN, 'e2', 'e5');
  assert.equal(res, null);
});
