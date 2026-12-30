import assert from 'node:assert/strict';
import test from 'node:test';
import type {SavedGame} from '../../contracts/src/index.ts';
import {
  MAX_PGN_IMPORT_BYTES,
  buildExportPgn,
  parseAndValidatePgnImport,
  sanitizePgnInput,
} from './pgnImport.ts';

test('parses valid PGN and preserves moves and opening round-trip', () => {
  const sampleGame: SavedGame = {
    id: 'game-rt',
    uid: 'guest-local',
    mode: 'pass_and_play',
    status: 'in_progress',
    result: 'none',
    playerColor: 'white',
    botDifficulty: null,
    fen: 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bb5',
    moveCount: 5,
    schemaVersion: 1,
    version: 1,
    createdAtMs: Date.UTC(2026, 11, 28),
    updatedAtMs: Date.UTC(2026, 11, 28),
  };

  const exported = buildExportPgn(sampleGame);
  assert.ok(exported.includes('[ECO "C60"]'));
  assert.ok(exported.includes('[Opening "Ruy Lopez"]'));

  const reimported = parseAndValidatePgnImport(exported);
  assert.equal(reimported.ok, true);
  if (reimported.ok) {
    assert.equal(reimported.value.moveCount, 5);
    assert.equal(reimported.value.fen, sampleGame.fen);
  }
});

test('rejects empty, malformed, HTML/script, and oversized PGN inputs cleanly', () => {
  const empty = parseAndValidatePgnImport('   ');
  assert.equal(empty.ok, false);

  const bad = parseAndValidatePgnImport('1. e4 e5 2. Zz9');
  assert.equal(bad.ok, false);
  if (!bad.ok) {
    assert.equal(bad.error.code, 'VALIDATION_ERROR');
  }

  const xss = parseAndValidatePgnImport('<script>alert(1)</script> 1. e4 e5');
  assert.equal(xss.ok, false);

  const oversized = '1. e4 e5 ' + 'a'.repeat(MAX_PGN_IMPORT_BYTES + 10);
  const bigRes = parseAndValidatePgnImport(oversized);
  assert.equal(bigRes.ok, false);
  if (!bigRes.ok) {
    assert.match(bigRes.error.message, /128 KB/);
  }
});

test('sanitizePgnInput strips unsafe ASCII control characters', () => {
  assert.equal(sanitizePgnInput('1.\u0000 e4\u0007 e5\n2. Nf3'), '1. e4 e5\n2. Nf3');
});
