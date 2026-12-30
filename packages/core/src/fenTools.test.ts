import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_BOARD_FEN,
  MAX_FEN_LENGTH,
  STARTING_FEN,
  createEmptyEditableState,
  parseFenIntoEditableState,
  serializeEditableState,
  setEditableSquare,
} from './fenTools.ts';

test('parses starting FEN and round-trips cleanly', () => {
  const res = parseFenIntoEditableState(STARTING_FEN);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(serializeEditableState(res.value), STARTING_FEN);
});

test('rejects missing kings, double kings, adjacent kings, rank-1/8 pawns, and oversized input', () => {
  assert.equal(parseFenIntoEditableState(EMPTY_BOARD_FEN).ok, false);
  assert.equal(parseFenIntoEditableState('4kk2/8/8/8/8/8/4K3/8 w - - 0 1').ok, false);
  assert.equal(parseFenIntoEditableState('8/8/8/3kK3/8/8/8/8 w - - 0 1').ok, false);
  assert.equal(parseFenIntoEditableState('4k2P/8/8/8/8/8/8/4K3 w - - 0 1').ok, false);
  assert.equal(parseFenIntoEditableState('4k3/8/8/8/8/8/8/4K2p w - - 0 1').ok, false);
  assert.equal(parseFenIntoEditableState('x'.repeat(MAX_FEN_LENGTH + 1)).ok, false);
  assert.equal(parseFenIntoEditableState('   ').ok, false);
  // Illegal: side to move (White) can immediately capture Black king
  assert.equal(parseFenIntoEditableState('4k3/8/8/8/8/8/3Q4/4K3 w - - 0 1').ok, true);
  assert.equal(parseFenIntoEditableState('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1').ok, false);
});

test('supports placing and clearing pieces in editable board state', () => {
  let state = createEmptyEditableState();
  state = setEditableSquare(state, 'e1', {type: 'k', color: 'w'});
  state = setEditableSquare(state, 'e8', {type: 'k', color: 'b'});
  state = setEditableSquare(state, 'd1', {type: 'q', color: 'w'});
  const fen = serializeEditableState(state);
  assert.equal(parseFenIntoEditableState(fen).ok, true);
});
