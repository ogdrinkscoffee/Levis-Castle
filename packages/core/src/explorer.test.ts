import assert from 'node:assert/strict';
import test from 'node:test';
import {INITIAL_FEN} from './chessGame.ts';
import {
  normalizePositionKey,
  queryPersonalExplorer,
  type ExplorerGameSource,
} from './explorer.ts';

test('normalizePositionKey strips halfmove clock and fullmove number for transpositions', () => {
  const a = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
  const b = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 4 9';
  assert.equal(normalizePositionKey(a), normalizePositionKey(b));
});

test('queryPersonalExplorer computes exact W/D/L counts strictly from provided games', () => {
  const games: readonly ExplorerGameSource[] = [
    {id: 'g1', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5', result: '1-0'},
    {id: 'g2', pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4', result: '1/2-1/2'},
    {id: 'g3', pgn: '1. e4 c5 2. Nf3 d6', result: '0-1'},
    {id: 'g4', pgn: '1. d4 d5 2. c4', result: '1-0'},
  ];

  const rootStats = queryPersonalExplorer(games, INITIAL_FEN, []);
  assert.equal(rootStats.totalGames, 4);
  assert.equal(rootStats.whiteWins, 2);
  assert.equal(rootStats.draws, 1);
  assert.equal(rootStats.blackWins, 1);
  assert.equal(rootStats.moves.length, 2);
  assert.equal(rootStats.moves[0].san, 'e4');
  assert.equal(rootStats.moves[0].games, 3);
  assert.equal(rootStats.moves[0].whiteWins, 1);
  assert.equal(rootStats.moves[0].draws, 1);
  assert.equal(rootStats.moves[0].blackWins, 1);

  // Transposition check: reaching 1. e4 e5 2. Nf3 Nc6 via 1. Nf3 Nc6 2. e4 e5 matches both games
  const transFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  const transStats = queryPersonalExplorer(games, transFen, ['e4', 'e5', 'Nf3', 'Nc6']);
  assert.equal(transStats.totalGames, 2);
  assert.deepEqual(
    transStats.moves.map((m) => m.san).sort(),
    ['Bb5', 'Bc4'],
  );

  // Empty source list strictly returns zero games (RULE-03)
  const empty = queryPersonalExplorer([], INITIAL_FEN, []);
  assert.equal(empty.totalGames, 0);
  assert.equal(empty.moves.length, 0);
});
