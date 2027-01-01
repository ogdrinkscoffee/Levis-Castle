import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVariantMove,
  buildChess960Position,
  computeFogVisibleSquares,
  computeVariantCapturedMaterial,
  createInitialVariantState,
  evaluateVariantOutcome,
  findKingSquare,
  formatVariantPgnTags,
  generateChess960BackRank,
  getLegalDropSquares,
  getLegalVariantMoves,
  getLegalVariantMovesFrom,
  isValidVariantFen,
  parseVariantFen,
  parseVariantPgn,
  redactFogFenForViewer,
  redactFogMoveSanForViewer,
  replayVariantMoves,
} from './engine.ts';
import { chooseVariantBotMove } from './bot.ts';
import {
  VARIANT_IDS,
  getVariantConfig,
  parseVariantIdFromPgnTag,
  sanitizeVariantBotTier,
  sanitizeVariantId,
  sanitizeVariantRuntimeState,
  totalPocketPieces,
} from './registry.ts';
import { addStudyChapter, createStudyCollection, exportStudyToPgn, importPgnIntoChapters } from '../core/studies.ts';
import type { PlayedMoveRecord } from '../core/chessEngine.ts';

test('registry exposes standard + all 9 variants including Racing Kings and Horde', () => {
  assert.deepEqual(VARIANT_IDS, [
    'standard',
    'chess960',
    'koth',
    'threeCheck',
    'atomic',
    'crazyhouse',
    'antichess',
    'fogOfWar',
    'racingKings',
    'horde',
  ]);
  assert.equal(sanitizeVariantId('unknown_variant'), 'standard');
  assert.equal(sanitizeVariantId('crazyhouse'), 'crazyhouse');
  assert.equal(sanitizeVariantId('racingKings'), 'racingKings');
  assert.equal(sanitizeVariantId('horde'), 'horde');
  assert.equal(parseVariantIdFromPgnTag('Racing Kings'), 'racingKings');
  assert.equal(parseVariantIdFromPgnTag('racingkings'), 'racingKings');
  assert.equal(parseVariantIdFromPgnTag('Horde'), 'horde');
  assert.equal(sanitizeVariantBotTier('invalid'), 'club');
  assert.equal(sanitizeVariantBotTier('strong'), 'strong');
  assert.equal(getVariantConfig('koth').hillSquares?.length, 4);
  assert.equal(getVariantConfig('threeCheck').maxChecks, 3);
  assert.equal(getVariantConfig('crazyhouse').pocketEnabled, true);
  assert.equal(getVariantConfig('antichess').forcedCaptures, true);
  assert.equal(getVariantConfig('antichess').allowsKingPromotion, true);
  assert.equal(getVariantConfig('fogOfWar').visionMode, 'fogOfWar');
  assert.equal(getVariantConfig('racingKings').forbidsChecking, true);
  assert.equal(getVariantConfig('racingKings').castlingMode, 'none');
  assert.equal(getVariantConfig('horde').pgnName, 'Horde');
});

test('Chess960 SP #518 matches classical starting rank and preserves invariants across setups', () => {
  assert.equal(generateChess960BackRank(518), 'rnbqkbnr');
  const pos518 = buildChess960Position(518);
  assert.equal(pos518.index, 518);
  assert.equal(pos518.castlingFiles.whiteK, 7);
  assert.equal(pos518.castlingFiles.whiteQ, 0);

  for (const idx of [0, 17, 234, 518, 777, 959]) {
    const rank = generateChess960BackRank(idx);
    assert.equal(rank.length, 8);
    const bishops = [...rank]
      .map((ch, i) => (ch === 'b' ? i : -1))
      .filter((i) => i >= 0);
    assert.equal(bishops.length, 2);
    assert.notEqual(bishops[0] % 2, bishops[1] % 2, 'bishops must occupy opposite colors');
    const rooks = [...rank]
      .map((ch, i) => (ch === 'r' ? i : -1))
      .filter((i) => i >= 0);
    const king = rank.indexOf('k');
    assert.ok(rooks[0] < king && king < rooks[1], 'king must start between the two rooks');
  }
});

test('Chess960 supports rook-file castling by clicking king onto friendly rook', () => {
  const customState = createInitialVariantState('chess960', {
    fen: '4k3/8/8/8/8/8/8/1R2K2R w bh - 0 1',
  });
  const forcedState = {
    ...customState,
    castlingFiles: { whiteK: 7, whiteQ: 1, blackK: null, blackQ: null },
  };
  const kingMoves = getLegalVariantMovesFrom(forcedState, 'e1');
  const kingsideCastle = kingMoves.find((m) => m.isCastle === 'kingside');
  const queensideCastle = kingMoves.find((m) => m.isCastle === 'queenside');
  assert.ok(kingsideCastle, 'kingside castle should be legal');
  assert.ok(queensideCastle, 'queenside castle should be legal');

  const res = applyVariantMove(forcedState, { from: 'e1', to: 'b1' });
  assert.ok(res, 'clicking king onto rook file b1 should castle queenside');
  const parsed = parseVariantFen(res.nextState.fen);
  assert.ok(parsed);
  assert.equal(parsed.board[7][2]?.type, 'k', 'white king lands on c1');
  assert.equal(parsed.board[7][3]?.type, 'r', 'white rook lands on d1');
});

test('King of the Hill wins immediately upon stepping onto a central hill square', () => {
  const state = createInitialVariantState('koth', {
    fen: '4k3/8/8/8/8/3K4/8/8 w - - 0 1',
  });
  const res = applyVariantMove(state, { from: 'd3', to: 'd4' });
  assert.ok(res);
  assert.equal(res.outcome.status, 'variant_win');
  if (res.outcome.status === 'variant_win') {
    assert.equal(res.outcome.winner, 'w');
  }
});

test('Three-Check increments check counter and ends on the 3rd delivered check', () => {
  let state = createInitialVariantState('threeCheck', {
    fen: '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1',
  });
  state = { ...state, checksGiven: { w: 2, b: 0 } };
  const res = applyVariantMove(state, { from: 'e2', to: 'e3' });
  assert.ok(res);
  assert.equal(res.givesCheck, true);
  assert.equal(res.nextState.checksGiven.w, 3);
  assert.equal(res.outcome.status, 'variant_win');
  if (res.outcome.status === 'variant_win') {
    assert.equal(res.outcome.winner, 'w');
  }
});

test('Atomic captures blast adjacent non-pawns, spare pawns, forbid self-blast, and win on king blast', () => {
  // Capture knight on d5 with queen on d4 while pawn is on c5 and rook is on e5.
  // Self-blast test: White king on e4 (adjacent to d5) must NOT allow self-blowing capture!
  const selfBlastState = createInitialVariantState('atomic', {
    fen: '4k3/8/8/3n4/3QK3/8/8/8 w - - 0 1',
  });
  assert.equal(
    applyVariantMove(selfBlastState, { from: 'd4', to: 'd5' }),
    null,
    'capture that blasts own king must be rejected'
  );

  const blastState = createInitialVariantState('atomic', {
    fen: '4k3/8/8/2pnr3/3Q4/8/8/4K3 w - - 0 1',
  });
  const res = applyVariantMove(blastState, { from: 'd4', to: 'd5' });
  assert.ok(res);
  const parsed = parseVariantFen(res.nextState.fen);
  assert.ok(parsed);
  assert.equal(parsed.board[3][3], null, 'capturing piece on d5 explodes');
  assert.equal(parsed.board[3][4], null, 'adjacent rook on e5 explodes');
  assert.equal(parsed.board[3][2]?.type, 'p', 'adjacent pawn on c5 survives blast');

  // Blowing up the enemy king wins immediately even though enemy king disappears from FEN
  const kingBlastState = createInitialVariantState('atomic', {
    fen: '3k4/3n4/8/8/3Q4/8/8/4K3 w - - 0 1',
  });
  const winRes = applyVariantMove(kingBlastState, { from: 'd4', to: 'd7' });
  assert.ok(winRes);
  assert.equal(isValidVariantFen(winRes.nextState.fen), true);
  assert.equal(winRes.outcome.status, 'variant_win');
  if (winRes.outcome.status === 'variant_win') {
    assert.equal(winRes.outcome.winner, 'w');
  }
});

test('Crazyhouse places captures in pocket, demotes promoted pieces, bans pawn drops on ranks 1/8, and drops legally', () => {
  const capState = createInitialVariantState('crazyhouse', {
    fen: '4k3/8/8/4n3/3Q4/8/8/4K3 w - - 0 1',
  });
  const capRes = applyVariantMove(capState, { from: 'd4', to: 'e5' });
  assert.ok(capRes);
  assert.equal(capRes.nextState.pockets.w.n, 1);
  assert.equal(totalPocketPieces(capRes.nextState.pockets.w), 1);

  // Give black turn back and drop white knight on c3
  const dropTurnState = { ...capRes.nextState, fen: capRes.nextState.fen.replace(' b ', ' w ') };
  const dropSquares = getLegalDropSquares(dropTurnState, 'n');
  assert.ok(dropSquares.includes('c3'));
  assert.ok(!dropSquares.includes('e5'), 'occupied square cannot accept a drop');

  const withPawn = {
    ...dropTurnState,
    pockets: { ...dropTurnState.pockets, w: { ...dropTurnState.pockets.w, p: 1 } },
  };
  const pawnDrops = getLegalDropSquares(withPawn, 'p');
  assert.ok(!pawnDrops.some((sq) => sq.endsWith('1') || sq.endsWith('8')), 'pawns cannot drop on rank 1 or 8');

  const dropRes = applyVariantMove(withPawn, { from: 'c3', to: 'c3', dropPiece: 'n' });
  assert.ok(dropRes);
  assert.equal(dropRes.nextState.pockets.w.n, 0);
  const parsed = parseVariantFen(dropRes.nextState.fen);
  assert.ok(parsed);
  assert.equal(parsed.board[5][2]?.type, 'n');

  // Promoted piece captured in Crazyhouse demotes back to a pawn in pocket
  const promoCapState = {
    ...createInitialVariantState('crazyhouse', {
      fen: '4k3/8/8/3q4/3R4/8/8/4K3 w - - 0 1',
    }),
    promotedSquares: ['d5' as const],
  };
  const promoCapRes = applyVariantMove(promoCapState, { from: 'd4', to: 'd5' });
  assert.ok(promoCapRes);
  assert.equal(promoCapRes.nextState.pockets.w.p, 1, 'promoted queen demotes to pawn');
  assert.equal(promoCapRes.nextState.pockets.w.q, 0);
});

test('Antichess enforces mandatory captures, supports king promotion, kingless victory, and stalemate victory', () => {
  const forcedState = createInitialVariantState('antichess', {
    fen: '4k3/8/8/4p3/3P4/8/8/4K3 w - - 0 1',
  });
  const legal = getLegalVariantMoves(forcedState);
  assert.ok(legal.length > 0);
  assert.ok(legal.every((m) => Boolean(m.captured)), 'all legal Antichess moves must capture when a capture exists');

  // King promotion allowed
  const promoState = createInitialVariantState('antichess', {
    fen: '8/3P3p/8/8/8/8/8/8 w - - 0 1',
  });
  const promoMoves = getLegalVariantMovesFrom(promoState, 'd7');
  assert.ok(promoMoves.some((m) => m.promotion === 'k'), 'Antichess allows pawn promotion to king');

  // Capturing the final white piece makes white win!
  const winByLoss = createInitialVariantState('antichess', {
    fen: '8/8/8/4p3/3P4/8/8/8 w - - 0 1',
  });
  const res = applyVariantMove(winByLoss, { from: 'd4', to: 'e5' });
  assert.ok(res);
  assert.equal(res.outcome.status, 'variant_win');
  if (res.outcome.status === 'variant_win') {
    assert.equal(res.outcome.winner, 'b', 'Black loses all pieces and wins');
  }

  // Stalemated side wins in Antichess
  const stalemateState = createInitialVariantState('antichess', {
    fen: '8/8/8/8/8/8/p7/P7 w - - 0 1',
  });
  const stOutcome = evaluateVariantOutcome(stalemateState);
  assert.equal(stOutcome.status, 'variant_win');
  if (stOutcome.status === 'variant_win') {
    assert.equal(stOutcome.winner, 'w');
  }
});

test('Fog of War masks unattacked enemy squares and ends on king capture', () => {
  const start = createInitialVariantState('fogOfWar');
  const whiteVisible = computeFogVisibleSquares(start, 'w');
  assert.ok(whiteVisible.has('e2'));
  assert.ok(whiteVisible.has('e3'));
  assert.ok(!whiteVisible.has('e8'), 'enemy king square should be dimmed in starting position');
  assert.ok(!whiteVisible.has('e7'), 'enemy starting pawns should be hidden under fog');

  const kingCap = createInitialVariantState('fogOfWar', {
    fen: '4k3/8/8/8/8/8/4R3/4K3 w - - 0 1',
  });
  const res = applyVariantMove(kingCap, { from: 'e2', to: 'e8' });
  assert.ok(res);
  assert.equal(findKingSquare(parseVariantFen(res.nextState.fen)!.board, 'b'), null);
  assert.equal(res.outcome.status, 'variant_win');
  if (res.outcome.status === 'variant_win') {
    assert.equal(res.outcome.winner, 'w');
  }
});

test('built-in variant bot selects a legal move across all 9 variants and all tiers', () => {
  for (const variantId of VARIANT_IDS) {
    if (variantId === 'standard') continue;
    for (const tier of ['easy', 'club', 'strong'] as const) {
      const state = createInitialVariantState(variantId, {
        chess960Index: variantId === 'chess960' ? 420 : undefined,
      });
      const mv = chooseVariantBotMove(state, tier, `test-${variantId}-${tier}`);
      assert.ok(mv, `bot (${tier}) must return a move for ${variantId}`);
      const applied = applyVariantMove(state, {
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion,
        dropPiece: mv.dropPiece,
      });
      assert.ok(applied, `bot move must be legal in ${variantId} (${tier}): ${mv.uci}`);
    }
  }
});

test('sanitizeVariantRuntimeState, replayVariantMoves, and formatVariantPgnTags round-trip cleanly', () => {
  const init = createInitialVariantState('crazyhouse');
  const r1 = applyVariantMove(init, { from: 'e2', to: 'e4' });
  assert.ok(r1);
  const r2 = applyVariantMove(r1.nextState, { from: 'd7', to: 'd5' });
  assert.ok(r2);
  const r3 = applyVariantMove(r2.nextState, { from: 'e4', to: 'd5' });
  assert.ok(r3);

  const moves: PlayedMoveRecord[] = [
    { from: 'e2', to: 'e4', san: r1.move.san, uci: r1.move.uci, beforeFen: init.fen, afterFen: r1.nextState.fen },
    { from: 'd7', to: 'd5', san: r2.move.san, uci: r2.move.uci, beforeFen: r1.nextState.fen, afterFen: r2.nextState.fen },
    { from: 'e4', to: 'd5', san: r3.move.san, uci: r3.move.uci, captured: 'p', beforeFen: r2.nextState.fen, afterFen: r3.nextState.fen },
  ];

  const replayed = replayVariantMoves(init, moves);
  assert.equal(replayed.length, 4);
  assert.equal(replayed[3].pockets.w.p, 1);

  const sanitized = sanitizeVariantRuntimeState(JSON.parse(JSON.stringify(replayed[3])));
  assert.ok(sanitized);
  assert.equal(sanitized.variantId, 'crazyhouse');
  assert.equal(sanitized.pockets.w.p, 1);

  const tags = formatVariantPgnTags({
    variantId: 'chess960',
    initialFen: buildChess960Position(518).fen,
    whiteName: 'White',
    blackName: 'Black',
    resultToken: '*',
    chess960Index: 518,
  });
  assert.ok(tags.some((t) => t === '[Variant "Chess960"]'));
  assert.ok(tags.some((t) => t === '[Chess960Position "518"]'));
});

test('Racing Kings forbids check moves, gives Black 1 reply on rank 8 arrival, and avoids insufficient-material draws', () => {
  // Cannot give check in Racing Kings
  const checkTest = createInitialVariantState('racingKings', {
    fen: '8/4k3/8/8/8/8/4R3/7K w - - 0 1',
  });
  assert.equal(
    applyVariantMove(checkTest, { from: 'e2', to: 'e6' }),
    null,
    'checking move must be illegal in Racing Kings'
  );
  const rookSlide = applyVariantMove(checkTest, { from: 'e2', to: 'd2' });
  assert.ok(rookSlide, 'non-checking move should remain legal');

  // Equal arrival draw: White steps to h8 while Black is on a7 -> Black plays Ka8/Kb8 for draw
  const equalRace = createInitialVariantState('racingKings', {
    fen: '8/k6K/8/8/8/8/8/8 w - - 0 1',
  });
  assert.equal(evaluateVariantOutcome(equalRace).status, 'ongoing', 'lone kings in Racing Kings must NOT prematurely draw');
  const wArrives = applyVariantMove(equalRace, { from: 'h7', to: 'h8' });
  assert.ok(wArrives);
  assert.equal(wArrives.outcome.status, 'ongoing', 'Black still gets 1 reply to reach rank 8');
  const bDraws = applyVariantMove(wArrives.nextState, { from: 'a7', to: 'a8' });
  assert.ok(bDraws);
  assert.equal(bDraws.outcome.status, 'draw');

  // Immediate White win when Black has no rank-8 reply
  const immediateWin = createInitialVariantState('racingKings', {
    fen: '8/7K/8/8/8/k7/8/8 w - - 0 1',
  });
  const wWinsNow = applyVariantMove(immediateWin, { from: 'h7', to: 'h8' });
  assert.ok(wWinsNow);
  assert.equal(wWinsNow.outcome.status, 'variant_win');
  if (wWinsNow.outcome.status === 'variant_win') {
    assert.equal(wWinsNow.outcome.winner, 'w');
  }

  // White wins if Black has a reply available but declines to step onto rank 8
  const missedReply = applyVariantMove(wArrives.nextState, { from: 'a7', to: 'a6' });
  assert.ok(missedReply);
  assert.equal(missedReply.outcome.status, 'variant_win');
  if (missedReply.outcome.status === 'variant_win') {
    assert.equal(missedReply.outcome.winner, 'w');
  }
});

test('Horde initializes 36 pawns, allows rank-1 pawn double-step, and detects elimination, checkmate, stalemate, and PGN round-trips', () => {
  const init = createInitialVariantState('horde');
  const parsed = parseVariantFen(init.fen);
  assert.ok(parsed);
  let whitePawns = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      if (parsed.board[r][f]?.color === 'w' && parsed.board[r][f]?.type === 'p') {
        whitePawns += 1;
      }
    }
  }
  assert.equal(whitePawns, 36, 'Horde starts with 36 White pawns');

  // Rank-1 pawn double step (a1 -> a3 when a2 and a3 are empty)
  const doubleStepState = createInitialVariantState('horde', {
    fen: '4k3/8/8/8/8/8/8/P7 w - - 0 1',
  });
  const a1Moves = getLegalVariantMovesFrom(doubleStepState, 'a1');
  assert.ok(a1Moves.some((m) => m.to === 'a2'), 'single push from rank 1 is legal');
  assert.ok(a1Moves.some((m) => m.to === 'a3'), 'double push from rank 1 is legal in Horde');
  const pushTwo = applyVariantMove(doubleStepState, { from: 'a1', to: 'a3' });
  assert.ok(pushTwo);
  assert.ok(pushTwo.nextState.fen.includes(' a2 '), 'rank-1 double step sets rank-2 en passant target');

  // Horde eliminated wins for Black
  const lastPawn = createInitialVariantState('horde', {
    fen: '4k3/8/8/8/8/8/1r6/P7 b - - 0 1',
  });
  const blackEliminates = applyVariantMove(lastPawn, { from: 'b2', to: 'a2' });
  assert.ok(blackEliminates);
  const lastPawnOnA1 = createInitialVariantState('horde', {
    fen: '4k3/8/8/8/8/8/1q6/P7 b - - 0 1',
  });
  const elimRes = applyVariantMove(lastPawnOnA1, { from: 'b2', to: 'a1' });
  assert.ok(elimRes);
  assert.equal(elimRes.outcome.status, 'variant_win');
  if (elimRes.outcome.status === 'variant_win') {
    assert.equal(elimRes.outcome.winner, 'b');
  }

  // No premature insufficient-material draw in Horde (lone Black king vs Horde pawn/minor)
  const lonePieceHorde = createInitialVariantState('horde', {
    fen: '7k/8/8/8/8/8/8/6N1 w - - 0 1',
  });
  assert.equal(evaluateVariantOutcome(lonePieceHorde).status, 'ongoing');

  // White checkmates Black in Horde
  const backRankMate = createInitialVariantState('horde', {
    fen: '6k1/5ppp/8/8/8/8/8/4R3 w - - 0 1',
  });
  const brRes = applyVariantMove(backRankMate, { from: 'e1', to: 'e8' });
  assert.ok(brRes);
  assert.equal(brRes.outcome.status, 'checkmate');
  if (brRes.outcome.status === 'checkmate') {
    assert.equal(brRes.outcome.winner, 'w');
  }

  // Stalemate draw in Horde
  const stale = createInitialVariantState('horde', {
    fen: '7k/5Q2/8/8/8/8/8/8 b - - 0 1',
  });
  assert.equal(evaluateVariantOutcome(stale).status, 'draw');

  // PGN & Study round-trip for Horde
  const r1 = applyVariantMove(init, { from: 'e4', to: 'e5' });
  assert.ok(r1);
  const r2 = applyVariantMove(r1.nextState, { from: 'd7', to: 'd5' });
  assert.ok(r2);
  // Test actual rank-1 double-step en-passant capture (...bxa2) and EP expiration when declined
  const epSetupState = createInitialVariantState('horde', {
    fen: '4k3/8/8/8/8/1p6/8/P7 w - - 0 1',
  });
  const afterRank1Push = applyVariantMove(epSetupState, { from: 'a1', to: 'a3' });
  assert.ok(afterRank1Push);
  assert.ok(afterRank1Push.nextState.fen.includes(' a2 '));
  const epMoves = getLegalVariantMoves(afterRank1Push.nextState);
  const epCapture = epMoves.find((m) => m.from === 'b3' && m.to === 'a2');
  assert.ok(epCapture, 'Black pawn on b3 must be able to capture en passant onto a2 after 1. a3');
  const afterEpCapture = applyVariantMove(afterRank1Push.nextState, { from: 'b3', to: 'a2' });
  assert.ok(afterEpCapture);
  const parsedAfterEp = parseVariantFen(afterEpCapture.nextState.fen);
  assert.ok(parsedAfterEp);
  assert.equal(parsedAfterEp.board[5][0], null, 'captured rank-1 double-stepped pawn on a3 must be removed');
  assert.equal(parsedAfterEp.board[6][0]?.color, 'b', 'capturing Black pawn lands on a2');

  const afterDeclinedEp = applyVariantMove(afterRank1Push.nextState, { from: 'e8', to: 'e7' });
  assert.ok(afterDeclinedEp);
  assert.ok(afterDeclinedEp.nextState.fen.includes(' - '), 'EP square must clear when declined');

  const tags = formatVariantPgnTags({
    variantId: 'horde',
    initialFen: init.fen,
    whiteName: 'White',
    blackName: 'Black',
    resultToken: '*',
  });
  const pgn = `${tags.join('\n')}\n\n1. ${r1.move.san} ${r2.move.san} *\n`;
  const parsedPgn = parseVariantPgn(pgn);
  assert.equal(parsedPgn.ok, true);
  if (parsedPgn.ok) {
    assert.equal(parsedPgn.value.variantId, 'horde');
    assert.equal(parsedPgn.value.moves.length, 2);
  }

  let study = createStudyCollection('Horde & Racing Study');
  study = addStudyChapter(study, {
    title: 'Horde Opening 1. e5 d5',
    fen: init.fen,
    pgn: `1. ${r1.move.san} ${r2.move.san}`,
    variantId: 'horde',
    variantState: init,
  });
  const rkInit = createInitialVariantState('racingKings');
  const rkMoves = getLegalVariantMoves(rkInit);
  const rk1 = rkMoves[0];
  const rkAfter1 = applyVariantMove(rkInit, { from: rk1.from, to: rk1.to });
  assert.ok(rkAfter1);
  study = addStudyChapter(study, {
    title: 'Racing Kings Mid-Game',
    fen: rkInit.fen,
    pgn: `1. ${rkAfter1.move.san}`,
    variantId: 'racingKings',
    variantState: rkInit,
  });
  const exportedStudyPgn = exportStudyToPgn(study);
  assert.ok(exportedStudyPgn.includes('[Variant "Horde"]'));
  assert.ok(exportedStudyPgn.includes('[Variant "Racing Kings"]'));
  const reimported = importPgnIntoChapters(exportedStudyPgn);
  assert.equal(reimported.rejectedCount, 0);
  assert.equal(reimported.chapters.length, 2);
  assert.equal(reimported.chapters[0].variantId, 'horde');
  assert.equal(reimported.chapters[0].fen, init.fen);
  assert.equal(reimported.chapters[1].variantId, 'racingKings');
  assert.equal(reimported.chapters[1].fen, rkInit.fen);
});

test('Fog of War no-leak helpers redact hidden enemy pieces, hidden moves, and ongoing material', () => {
  const start = createInitialVariantState('fogOfWar');
  const visible = computeFogVisibleSquares(start, 'w');
  const redactedFen = redactFogFenForViewer(start.fen, visible, 'w');
  const parsed = parseVariantFen(redactedFen);
  assert.ok(parsed);
  assert.equal(parsed.board[0][4], null, 'hidden enemy king must be stripped from redacted FEN');
  assert.equal(parsed.board[7][4]?.type, 'k', 'viewer own king stays intact');

  const mat = computeVariantCapturedMaterial(start.fen, 'fogOfWar', { isOngoing: true });
  assert.equal(mat.capturedByWhite.length, 0);
  assert.equal(mat.capturedByBlack.length, 0);
  assert.equal(mat.advantageWhite, 0);

  const hiddenMove: PlayedMoveRecord = {
    from: 'g8',
    to: 'f6',
    san: 'Nf6',
    uci: 'g8f6',
    beforeFen: start.fen,
    afterFen: start.fen,
  };
  assert.equal(redactFogMoveSanForViewer(hiddenMove, 'b', 'w', visible), 'Hidden');
  const visibleCapture: PlayedMoveRecord = {
    from: 'd7',
    to: 'e3',
    san: 'Qxe3',
    uci: 'd7e3',
    captured: 'p',
    beforeFen: start.fen,
    afterFen: start.fen,
  };
  assert.equal(redactFogMoveSanForViewer(visibleCapture, 'b', 'w', visible), 'xe3');
});
