import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_STOCKFISH_CAPABILITIES,
  applyParsedOptionToCapabilities,
  buildMultiPvLines,
  normalizeUciScoreToWhite,
  parseBestMoveLine,
  parseUciInfoLine,
  parseUciOptionLine,
  uciPvToSan,
} from './uci.ts';
import {INITIAL_FEN} from './chessGame.ts';

test('parseUciOptionLine extracts Stockfish UCI_Elo min/max bounds', () => {
  const opt = parseUciOptionLine('option name UCI_Elo type spin default 1320 min 1320 max 3190');
  assert.ok(opt);
  assert.equal(opt.name, 'UCI_Elo');
  assert.equal(opt.type, 'spin');
  assert.equal(opt.min, 1320);
  assert.equal(opt.max, 3190);

  const caps = applyParsedOptionToCapabilities(DEFAULT_STOCKFISH_CAPABILITIES, opt);
  assert.equal(caps.eloMin, 1320);
  assert.equal(caps.eloMax, 3190);
});

test('parseUciInfoLine parses MultiPV cp and mate lines safely', () => {
  const line = parseUciInfoLine(
    'info depth 12 seldepth 16 multipv 2 score cp 34 nodes 12345 nps 50000 pv d2d4 d7d5 c2c4',
  );
  assert.ok(line);
  assert.equal(line.depth, 12);
  assert.equal(line.multipv, 2);
  assert.equal(line.scoreCp, 34);
  assert.equal(line.scoreMate, null);
  assert.deepEqual(line.pvUci, ['d2d4', 'd7d5', 'c2c4']);

  const mateLine = parseUciInfoLine('info depth 9 multipv 1 score mate 2 pv d8h4 g2g3 h4g3');
  assert.ok(mateLine);
  assert.equal(mateLine.scoreMate, 2);
  assert.equal(mateLine.scoreCp, null);
});

test('normalizeUciScoreToWhite flips Black-to-move UCI scores to White perspective', () => {
  const whiteAheadWhenWhite = normalizeUciScoreToWhite('w', 120, null);
  assert.equal(whiteAheadWhenWhite.scoreCp, 120);

  const blackAheadWhenBlack = normalizeUciScoreToWhite('b', 180, null);
  assert.equal(blackAheadWhenBlack.scoreCp, -180);

  const blackMateWhenBlack = normalizeUciScoreToWhite('b', null, 1);
  assert.equal(blackMateWhenBlack.mate, -1);
  assert.ok(blackMateWhenBlack.scoreCp < -80_000);
});

test('uciPvToSan and buildMultiPvLines convert legal PV sequences to SAN', () => {
  const san = uciPvToSan(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3']);
  assert.deepEqual(san, ['e4', 'e5', 'Nf3']);

  const map = new Map([
    [
      1,
      parseUciInfoLine('info depth 10 multipv 1 score cp 28 pv e2e4 e7e5 g1f3')!,
    ],
    [
      2,
      parseUciInfoLine('info depth 10 multipv 2 score cp 24 pv d2d4 d7d5 c2c4')!,
    ],
  ]);
  const lines = buildMultiPvLines(INITIAL_FEN, map, 3);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].rank, 1);
  assert.equal(lines[0].san, 'e4');
  assert.equal(lines[1].rank, 2);
  assert.equal(lines[1].san, 'd4');
});

test('parseBestMoveLine handles move + ponder and (none)', () => {
  assert.deepEqual(parseBestMoveLine('bestmove e2e4 ponder e7e5'), {
    bestMove: 'e2e4',
    ponder: 'e7e5',
  });
  assert.deepEqual(parseBestMoveLine('bestmove (none)'), {bestMove: null});
});
