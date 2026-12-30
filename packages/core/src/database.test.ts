import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_DB_IMPORT_BYTES,
  filterAndSortDatabaseGames,
  importMultiGamePgn,
  splitMultiGamePgn,
} from './database.ts';

const SAMPLE_MULTI_PGN = `[Event "Club Rapid"]
[Site "Local"]
[Date "2026.01.10"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0

[Event "Weekend Blitz"]
[Site "Local"]
[Date "2026.02.14"]
[White "Carol"]
[Black "Alice"]
[Result "0-1"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 0-1`;

test('splitMultiGamePgn splits multiple PGN games and enforces 2 MB cap', () => {
  const res = splitMultiGamePgn(SAMPLE_MULTI_PGN);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.value.length, 2);

  assert.equal(splitMultiGamePgn('   ').ok, false);
  const huge = 'x'.repeat(MAX_DB_IMPORT_BYTES + 16);
  assert.equal(splitMultiGamePgn(huge).ok, false);
});

test('importMultiGamePgn parses headers, opening names, skips corrupt entries, and filters/sorts cleanly', () => {
  const mixed = `${SAMPLE_MULTI_PGN}\n\n[Event "Broken"]\n[White "X"]\n[Black "Y"]\n[Result "*"]\n\n1. e4 e4 *`;
  const res = importMultiGamePgn(mixed, {folderId: 'f1', nowMs: 1_000});
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.value.games.length, 2);
  assert.equal(res.value.skippedCount, 1);
  assert.equal(res.value.truncatedCount, 0);

  const byDateDesc = filterAndSortDatabaseGames(res.value.games, {sortBy: 'date_desc'});
  assert.equal(byDateDesc[0].white, 'Carol');

  const onlyWhiteWins = filterAndSortDatabaseGames(res.value.games, {result: '1-0'});
  assert.equal(onlyWhiteWins.length, 1);
  assert.equal(onlyWhiteWins[0].white, 'Alice');

  const searchRuy = filterAndSortDatabaseGames(res.value.games, {query: 'alice', folderId: 'f1'});
  assert.equal(searchRuy.length, 2);

  const emptyFavs = filterAndSortDatabaseGames(res.value.games, {favoritesOnly: true});
  assert.equal(emptyFavs.length, 0);
});
