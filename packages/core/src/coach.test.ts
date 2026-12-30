import assert from 'node:assert/strict';
import test from 'node:test';
import {Chess} from 'chess.js';
import {explainMoveDeterministically} from './coach.ts';

test('explainMoveDeterministically returns null for small centipawn loss', () => {
  const before = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const chess = new Chess(before);
  chess.move('e4');
  const note = explainMoveDeterministically({
    fenBefore: before,
    fenAfter: chess.fen(),
    playedUci: 'e2e4',
    playedSan: 'e4',
    color: 'white',
    evalBeforeCp: 20,
    evalAfterCp: 10,
    bestMoveSan: 'd4',
    centipawnLoss: 10,
  });
  assert.equal(note, null);
});

test('explainMoveDeterministically flags missed forced mate', () => {
  const before = '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1';
  const chess = new Chess(before);
  chess.move('h3');
  const note = explainMoveDeterministically({
    fenBefore: before,
    fenAfter: chess.fen(),
    playedUci: 'h2h3',
    playedSan: 'h3',
    color: 'white',
    evalBeforeCp: 89_999,
    evalAfterCp: 50,
    bestMoveSan: 'Re8#',
    centipawnLoss: 800,
  });
  assert.ok(note);
  assert.equal(note.motif, 'missed_mate');
  assert.match(note.summary, /Re8#/);
});

test('explainMoveDeterministically detects hanging piece left undefended', () => {
  const before = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1';
  const chess = new Chess(before);
  chess.move('Ba6');
  const note = explainMoveDeterministically({
    fenBefore: before,
    fenAfter: chess.fen(),
    playedUci: 'f1a6',
    playedSan: 'Ba6',
    color: 'white',
    evalBeforeCp: 30,
    evalAfterCp: -290,
    bestMoveSan: 'Nf3',
    centipawnLoss: 320,
  });
  assert.ok(note);
  assert.equal(note.motif, 'hanging_piece');
  assert.match(note.summary, /bishop on a6/i);
});
