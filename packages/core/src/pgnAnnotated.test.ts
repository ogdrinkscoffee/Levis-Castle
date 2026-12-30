import assert from 'node:assert/strict';
import test from 'node:test';
import {getMainLineNodes} from './moveTree.ts';
import {
  MAX_ANNOTATED_PGN_BYTES,
  MAX_VARIATION_DEPTH,
  exportAnnotatedPgn,
  parseAnnotatedPgn,
} from './pgnAnnotated.ts';

test('parseAnnotatedPgn and exportAnnotatedPgn round-trip variations, comments, NAGs, evals, and shapes', () => {
  const pgn = [
    '[Event "Test Study"]',
    '[White "Alice"]',
    '[Black "Bob"]',
    '[Result "1-0"]',
    '',
    '1. e4 $1 {Opening move [%eval +0.35] [%cal Ge2e4] [%csl Ye4]} 1... e5 (1... c5 2. Nf3) 2. Nf3 Nc6 1-0',
  ].join('\n');

  const parsed = parseAnnotatedPgn(pgn);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.value.headers.White, 'Alice');
  assert.equal(parsed.value.result, '1-0');

  const mainLine = getMainLineNodes(parsed.value.tree);
  assert.deepEqual(
    mainLine.map((n) => n.san),
    ['e4', 'e5', 'Nf3', 'Nc6'],
  );

  const e4 = mainLine[0];
  assert.deepEqual(e4.nags, [1]);
  assert.equal(e4.comment, 'Opening move');
  assert.equal(e4.evalCp, 35);
  assert.deepEqual(e4.arrows, [{color: 'G', from: 'e2', to: 'e4'}]);
  assert.deepEqual(e4.highlights, [{color: 'Y', square: 'e4'}]);
  assert.equal(e4.children.length, 2);

  const exported = exportAnnotatedPgn(parsed.value.tree, parsed.value.headers);
  assert.match(exported, /\[Event "Test Study"\]/);
  assert.match(exported, /\$1/);
  assert.match(exported, /\[%eval \+0\.35\]/);
  assert.match(exported, /\[%cal Ge2e4\]/);
  assert.match(exported, /\[%csl Ye4\]/);
  assert.match(exported, /\(1\.\.\. c5 2\. Nf3\)/);

  const reparsed = parseAnnotatedPgn(exported);
  assert.equal(reparsed.ok, true);
  if (!reparsed.ok) return;
  assert.deepEqual(
    getMainLineNodes(reparsed.value.tree).map((n) => n.san),
    ['e4', 'e5', 'Nf3', 'Nc6'],
  );
});

test('parseAnnotatedPgn enforces byte cap, nesting cap, and rejects illegal moves and unclosed delimiters', () => {
  const oversized = '1. e4 '.repeat(Math.ceil(MAX_ANNOTATED_PGN_BYTES / 4));
  const sizeRes = parseAnnotatedPgn(oversized);
  assert.equal(sizeRes.ok, false);

  const deepNested = `${'('.repeat(MAX_VARIATION_DEPTH + 1)}1. e4${')'.repeat(MAX_VARIATION_DEPTH + 1)}`;
  const depthRes = parseAnnotatedPgn(deepNested);
  assert.equal(depthRes.ok, false);

  assert.equal(parseAnnotatedPgn('1. e4 {unclosed').ok, false);
  assert.equal(parseAnnotatedPgn('1. e4 (1... c5').ok, false);
  assert.equal(parseAnnotatedPgn('1. e4 e4').ok, false);
});

test('parseAnnotatedPgn supports custom starting FEN headers and glued move glyphs', () => {
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const pgn = `[SetUp "1"]\n[FEN "${fen}"]\n[Result "*"]\n\n2. Qh5?? Nc6 *`;
  const res = parseAnnotatedPgn(pgn);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  const main = getMainLineNodes(res.value.tree);
  assert.equal(main[0].san, 'Qh5');
  assert.deepEqual(main[0].nags, [4]);
});
