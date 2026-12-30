import assert from 'node:assert/strict';
import test from 'node:test';
import {
  identifyOpeningFromPgn,
  identifyOpeningFromSans,
} from './openings.ts';

test('identifies longest matching opening prefix accurately', () => {
  const ruyLopez = identifyOpeningFromSans(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
  assert.ok(ruyLopez);
  assert.equal(ruyLopez.eco, 'C60');
  assert.equal(ruyLopez.name, 'Ruy Lopez');

  const berlin = identifyOpeningFromSans(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6', 'O-O']);
  assert.ok(berlin);
  assert.equal(berlin.eco, 'C65');
  assert.equal(berlin.name, 'Ruy Lopez: Berlin Defense');
  assert.equal(berlin.plyCount, 6);
});

test('matches openings from full PGN text', () => {
  const qgd = identifyOpeningFromPgn('1. d4 d5 2. c4 e6 3. Nc3 Nf6');
  assert.ok(qgd);
  assert.equal(qgd.eco, 'D30');
  assert.equal(qgd.name, "Queen's Gambit Declined");
});

test('returns null on empty or unrecognized move lines', () => {
  assert.equal(identifyOpeningFromSans([]), null);
  assert.equal(identifyOpeningFromSans(['h4', 'a5', 'Rh3']), null);
  assert.equal(identifyOpeningFromPgn(''), null);
});
