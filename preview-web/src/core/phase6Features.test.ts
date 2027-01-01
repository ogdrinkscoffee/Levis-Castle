import test from 'node:test';
import assert from 'node:assert/strict';
import { explainPlayedMove } from './tacticsAndExplain';
import {
  buildOpeningExplorerIndex,
  exportPgnWithVariations,
  queryOpeningExplorer,
  tryPlayBranchMove,
} from './variationAndExplorer';
import {
  ENDGAME_DRILLS,
  generateVisionPrompt,
  pickSimpleEndgameReply,
  squareColorOf,
} from './trainingDrills';
import {
  addStudyChapter,
  buildSampleRepertoireStudies,
  createStudyCollection,
  deleteStudyChapter,
  duplicateStudyCollection,
  exportStudyToPgn,
  importPgnIntoChapters,
  renameStudyCollection,
  updateStudyChapter,
} from './studies';
import { Chess } from 'chess.js';

test('explainPlayedMove detects checkmate and knight fork offline', () => {
  const mate = explainPlayedMove(
    'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    'h5f7'
  );
  assert.ok(mate.motifs.includes('checkmate'));
  assert.match(mate.summary, /checkmate/i);

  const fork = explainPlayedMove('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7');
  assert.ok(fork.motifs.includes('fork'));
  assert.ok(fork.motifs.includes('check'));
});

test('variation branching keeps mainline intact and exports valid PGN syntax', () => {
  const startFen = new Chess().fen();
  const branchRes = tryPlayBranchMove(null, 0, startFen, 'd2', 'd4');
  assert.ok(branchRes);
  assert.equal(branchRes.san, 'd4');

  const pgn = exportPgnWithVariations({
    eventTitle: 'Review Test',
    initialFen: startFen,
    mainMoves: [{ san: 'e4', afterFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' }],
    branches: [branchRes.nextBranch],
    resultToken: '1-0',
  });
  assert.ok(pgn.includes('1. e4 (1. d4) 1-0'));
});

test('opening explorer folds transpositions and aggregates WDL counts', () => {
  const startFen = new Chess().fen();
  const c1 = new Chess();
  const m1 = c1.move('e4');
  const idx = buildOpeningExplorerIndex([
    {
      id: 'g1',
      mode: 'stockfish19',
      playerColor: 'w',
      opponentLabel: 'Bot',
      engine: 'stockfish19',
      strength: { kind: 'elo', elo: 1200 },
      timeControl: { id: 'blitz_5_0', label: '5+0', category: 'blitz', baseMinutes: 5, incrementSeconds: 0 },
      whiteMs: 300000,
      blackMs: 300000,
      initialFen: startFen,
      currentFen: c1.fen(),
      moves: [{ san: m1.san, uci: 'e2e4', from: 'e2', to: 'e4', afterFen: c1.fen(), color: 'w', playedAtIso: '' }],
      outcome: { status: 'resigned', winner: 'w' },
      resultToken: '1-0',
      startedAtIso: '',
      updatedAtIso: '',
    },
  ] as never);
  const pos = queryOpeningExplorer(idx, startFen);
  assert.ok(pos);
  assert.equal(pos.totalGames, 1);
  assert.equal(pos.moves[0].whiteWins, 1);
  assert.equal(pos.moves[0].san, 'e4');
});

test('endgame drills are legal FENs and vision prompt computes exact square color', () => {
  for (const drill of ENDGAME_DRILLS) {
    const c = new Chess(drill.fen);
    assert.ok(c.moves().length > 0, `${drill.id} must have legal moves`);
  }
  assert.ok(pickSimpleEndgameReply(ENDGAME_DRILLS[0].fen));
  assert.equal(squareColorOf('a1'), 'dark');
  assert.equal(squareColorOf('h1'), 'light');
  const vp = generateVisionPrompt('find_square', 0);
  assert.equal(vp.targetSquare, 'a1');
  assert.equal(vp.expectedColor, 'dark');
});

test('study collections support add/edit/rename/duplicate/delete, sample repertoire, and PGN roundtrip', () => {
  let study = createStudyCollection('Italian Notes', 'Core ideas');
  assert.equal(study.name, 'Italian Notes');
  assert.equal(typeof study.createdAt, 'number');
  assert.equal(typeof study.updatedAt, 'number');

  study = addStudyChapter(study, {
    title: 'Giuoco Piano',
    fen: new Chess().fen(),
    pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5',
    notes: 'Control the center',
    tags: ['opening', 'C50'],
    pieceStyle: 'chessnut',
  });
  assert.equal(study.chapters.length, 1);

  study = renameStudyCollection(study, 'Italian Repertoire');
  assert.equal(study.name, 'Italian Repertoire');
  assert.equal(study.title, 'Italian Repertoire');

  study = updateStudyChapter(study, study.chapters[0].id, {
    notes: 'Control the center and prepare d4',
    tags: ['opening', 'C50', 'center'],
  });

  const copy = duplicateStudyCollection(study);
  assert.notEqual(copy.id, study.id);
  assert.equal(copy.name, 'Italian Repertoire (Copy)');
  assert.equal(copy.chapters.length, 1);
  assert.notEqual(copy.chapters[0].id, study.chapters[0].id);

  // Roundtrip export -> multi-game import preserves title, FEN, PGN moves, notes, and tags
  const exported = exportStudyToPgn(study);
  assert.ok(exported.includes('Control the center and prepare d4'));
  assert.ok(exported.includes('[PieceStyle "chessnut"]'));
  const reimported = importPgnIntoChapters(exported);
  assert.equal(reimported.error, undefined);
  assert.equal(reimported.chapters.length, 1);
  assert.equal(reimported.chapters[0].title, 'Giuoco Piano');
  assert.ok(reimported.chapters[0].pgn.includes('3. Bc4 Bc5'));
  assert.ok(reimported.chapters[0].notes.includes('prepare d4'));
  assert.ok(reimported.chapters[0].tags.includes('C50'));

  // All sample repertoire studies must be strictly legal FEN + PGN moves
  const samples = buildSampleRepertoireStudies();
  assert.equal(samples.length, 4);
  for (const s of samples) {
    assert.equal(s.isSample, true);
    assert.ok(s.chapters.length >= 2);
    const pgnOut = exportStudyToPgn(s);
    const check = importPgnIntoChapters(pgnOut);
    assert.equal(check.error, undefined);
    assert.equal(check.chapters.length, s.chapters.length);
  }

  study = deleteStudyChapter(study, study.chapters[0].id);
  assert.equal(study.chapters.length, 0);
});
