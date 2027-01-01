import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjudicateFlag,
  computeCapturedMaterial,
  evaluateGameOutcome,
  exportPgnSevenTagRoster,
  hasSufficientMatingMaterial,
  MAX_RAV_DEPTH,
  parseFenStrict,
  parsePgnStrict,
} from './chessEngine.ts';
import {
  buildStockfishStrengthCommands,
  clampMaia3Elo,
  eloPresets,
  formatClockMs,
  formatEngineBadge,
  getMaia3PackStatus,
  PARLOR_BOTS,
  parseUciBestMoveLine,
  parseUciInfoLine,
} from './parlorData.ts';
import { Chess } from 'chess.js';

test('parseFenStrict accepts valid starting and custom positions and rejects hostile inputs', () => {
  const start = parseFenStrict('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  assert.equal(start.ok, true);

  // Rejects NUL / control chars
  const nul = parseFenStrict('8/8/8/8/8/8/8/4K2k w - - 0 1\0');
  assert.equal(nul.ok, false);
  if (!nul.ok) assert.equal(nul.error.code, 'INVALID_ENCODING');

  // Rejects length > 128
  const tooLong = parseFenStrict('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1 ' + '0'.repeat(90));
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) assert.equal(tooLong.error.code, 'INPUT_TOO_LARGE');

  // Rejects missing Black King
  const noBlackKing = parseFenStrict('8/8/8/8/8/8/8/4K3 w - - 0 1');
  assert.equal(noBlackKing.ok, false);
  if (!noBlackKing.ok) assert.match(noBlackKing.error.message, /one White King and one Black King/i);

  // Rejects pawn on rank 8
  const rank8Pawn = parseFenStrict('4P3/8/8/8/8/8/8/4K2k w - - 0 1');
  assert.equal(rank8Pawn.ok, false);
  if (!rank8Pawn.ok) assert.match(rank8Pawn.error.message, /rank 1 or rank 8/i);

  // Rejects non-active side already in check
  const opponentInCheck = parseFenStrict('4r3/8/8/8/8/8/8/4K2k b - - 0 1');
  assert.equal(opponentInCheck.ok, false);
  if (!opponentInCheck.ok) assert.match(opponentInCheck.error.message, /not to move cannot already be in check/i);
});

test('hasSufficientMatingMaterial & adjudicateFlag draw when winner cannot force mate', () => {
  // White has pawns left, Black has lone K+N -> if White flags, Black cannot mate => draw!
  const kAndPawnsVsKn = '4k3/8/8/8/8/6n1/PPPP4/4K3 w - - 0 1';
  assert.equal(hasSufficientMatingMaterial(kAndPawnsVsKn, 'w'), true);
  assert.equal(hasSufficientMatingMaterial(kAndPawnsVsKn, 'b'), false);

  const whiteFlagged = adjudicateFlag(kAndPawnsVsKn, 'w');
  assert.deepEqual(whiteFlagged, { kind: 'timeout_draw_insufficient_material', flagged: 'w' });

  const blackFlagged = adjudicateFlag(kAndPawnsVsKn, 'b');
  assert.deepEqual(blackFlagged, { kind: 'timeout_win', winner: 'w' });

  // Opposite-colored bishops on Black's side ARE sufficient to force mate vs White
  const twoOppositeBishops = '3bk3/8/8/8/8/8/3B4/4K3 w - - 0 1';
  assert.equal(hasSufficientMatingMaterial(twoOppositeBishops, 'w'), false);

  const blackTwoOpposite = '2b1k3/8/8/8/8/2b5/8/4K3 w - - 0 1';
  assert.equal(hasSufficientMatingMaterial(blackTwoOpposite, 'b'), true);
});

test('parsePgnStrict enforces RAV depth <= 16, valid UTF-8/no NUL, and SevenTagRoster export roundtrips cleanly', () => {
  const sample = `[Event "Test Match"]
[Site "Local"]
[Date "2026.12.30"]
[Round "1"]
[White "Player"]
[Black "Stockfish 19"]
[Result "1-0"]

1. e4 e5 (1... c5 2. Nf3) 2. Qh5 Nc6 3. Bc4 Nf6?? {Blunder} 4. Qxf7# 1-0`;

  const parsed = parsePgnStrict(sample);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.value.moves.length, 7);
    assert.equal(parsed.value.result, '1-0');
    assert.equal(parsed.value.maxRavDepthObserved, 1);

    const exported = exportPgnSevenTagRoster({
      event: parsed.value.tags.Event,
      white: parsed.value.tags.White,
      black: parsed.value.tags.Black,
      result: parsed.value.result,
      moves: parsed.value.moves,
    });
    assert.match(exported, /\[Event "Test Match"\]/);
    assert.match(exported, /4\. Qxf7# 1-0/);
  }

  // Deeply nested RAV > 16 must fail closed
  const deepRav = `1. e4 ${'(1... e5 '.repeat(MAX_RAV_DEPTH + 1)} ${')'.repeat(MAX_RAV_DEPTH + 1)} *`;
  const rejected = parsePgnStrict(deepRav);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.match(rejected.error.message, /depth of 16/i);

  // NUL rejection
  const nulPgn = parsePgnStrict('1. e4\0 e5 *');
  assert.equal(nulPgn.ok, false);
});

test('evaluateGameOutcome detects checkmate and computeCapturedMaterial tracks advantage', () => {
  const chess = new Chess();
  chess.move('f3');
  chess.move('e5');
  chess.move('g4');
  chess.move('Qh4');
  assert.deepEqual(evaluateGameOutcome(chess), { kind: 'checkmate', winner: 'b' });

  const captured = computeCapturedMaterial('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1');
  assert.equal(captured.advantageWhite, 9);
  assert.ok(captured.capturedByWhite.includes('q'));

  const malformed = computeCapturedMaterial('not-a-valid-fen');
  assert.deepEqual(malformed, {
    capturedByWhite: [],
    capturedByBlack: [],
    advantageWhite: 0,
  });
});

test('parlorData preserves 15 bots, non-duplicated engine badges, fail-closed Maia-3 status, and UCI strength mapping', () => {
  assert.equal(PARLOR_BOTS.length, 15);
  assert.equal(clampMaia3Elo(200), 600);
  assert.equal(clampMaia3Elo(3000), 2600);
  assert.deepEqual(eloPresets(true), [600, 1000, 1300, 1600, 2000, 2300, 2600]);
  assert.deepEqual(eloPresets(false), [500, 1000, 1350, 1600, 2000, 2500, 3000]);

  const badge = formatEngineBadge('stockfish19');
  assert.equal(badge.label, 'Stockfish 19');
  assert.equal(/\d{3,4}/.test(badge.label.replace('19', '')), false);

  const pack = getMaia3PackStatus();
  assert.equal(pack.enabled, true);
  assert.equal(pack.filename, 'maia3-5m.fp16.onnx');
  assert.equal(pack.expectedBytes, 10_755_531);
  assert.equal(pack.sha256, 'ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa');
  assert.equal(pack.upstreamLicense, 'AGPL-3.0');

  assert.deepEqual(buildStockfishStrengthCommands({ kind: 'elo', elo: 250 }), [
    'setoption name UCI_LimitStrength value false',
    'setoption name Skill Level value 0',
  ]);
  assert.deepEqual(buildStockfishStrengthCommands({ kind: 'elo', elo: 1850 }), [
    'setoption name UCI_LimitStrength value true',
    'setoption name UCI_Elo value 1850',
  ]);
  assert.deepEqual(buildStockfishStrengthCommands({ kind: 'max' }), [
    'setoption name UCI_LimitStrength value false',
    'setoption name Skill Level value 20',
  ]);

  const info = parseUciInfoLine('info depth 14 multipv 2 score cp -142 nodes 3200 pv e7e5 g1f3');
  assert.deepEqual(info, {
    depth: 14,
    multipv: 2,
    scoreCp: -142,
    mateIn: null,
    pv: ['e7e5', 'g1f3'],
  });
  assert.deepEqual(parseUciBestMoveLine('bestmove e2e4 ponder e7e5'), {
    bestMove: 'e2e4',
    ponder: 'e7e5',
  });
  assert.equal(formatClockMs(180_000), '3:00');
  assert.equal(formatClockMs(9_450), '0:09.4');
});
