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
  createStudyCollection,
  deleteStudyChapter,
  exportStudyToPgn,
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

test('study collections support add/delete chapter and PGN export', () => {
  let study = createStudyCollection('Italian Notes', 'Core ideas');
  study = addStudyChapter(study, {
    title: 'Starting Position',
    fen: new Chess().fen(),
    notes: 'Control the center',
  });
  assert.equal(study.chapters.length, 1);
  const pgn = exportStudyToPgn(study);
  assert.ok(pgn.includes('Control the center'));
  study = deleteStudyChapter(study, study.chapters[0].id);
  assert.equal(study.chapters.length, 0);
});
