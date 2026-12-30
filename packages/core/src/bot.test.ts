import assert from 'node:assert/strict';
import test from 'node:test';
import {Chess} from 'chess.js';
import {BOT_SEARCH_CONFIG, chooseBotMove, suggestHintMove} from './bot.ts';
import {INITIAL_FEN} from './chessGame.ts';

test('bot returns legal moves across all difficulty tiers', () => {
  for (const difficulty of ['beginner', 'casual', 'club', 'master'] as const) {
    const choice = chooseBotMove(INITIAL_FEN, difficulty, 42);
    assert.ok(choice, `Expected move for ${difficulty}`);
    const chess = new Chess(INITIAL_FEN);
    const applied = chess.move(choice.san);
    assert.ok(applied, `Expected legal move ${choice.san} for ${difficulty}`);
  }
});

test('casual (Rowan) and club (Marlowe) have meaningfully distinct search configs', () => {
  const casual = BOT_SEARCH_CONFIG.casual;
  const club = BOT_SEARCH_CONFIG.club;
  assert.ok(club.quiesceDepth > casual.quiesceDepth, 'Club should add quiescence search');
  assert.ok(club.maxCheckExtensions > casual.maxCheckExtensions, 'Club should add check extensions');
  assert.ok(club.noise < casual.noise, 'Club should be tighter than Casual');
});

test('expert (Vesper) avoids blundering rook when back rank is defended', () => {
  const defendedBackRankFen = '3r2k1/5ppp/8/8/8/8/1B3PPP/4R1K1 w - - 0 1';
  const choice = chooseBotMove(defendedBackRankFen, 'master', 1);
  assert.ok(choice);
  assert.notEqual(choice.uci, 'e1e8');
});

test('expert (Vesper) finds true forced mate in 1 when back rank is undefended', () => {
  const mateInOneFen = '6k1/5ppp/8/8/8/8/3r1PPP/4R1K1 w - - 0 1';
  const choice = chooseBotMove(mateInOneFen, 'master', 1);
  assert.ok(choice);
  assert.equal(choice.uci, 'e1e8');
  assert.equal(choice.san, 'Re8#');
});

test('expert (Vesper) finds forced mate in 2', () => {
  // Classic forced mate in 2: 1. Qg6+ Kh8 2. Qh7# (wait: Kh8 blocked? Let's use unambiguous Qf7/Rf8 mate)
  // Position: White Q g5, R e1, K g1; Black K h8, R f8, p g7, h7 -> No, simplest verified mate in 2:
  // White: K g1, Q b3, R d1; Black: K g8, p f7, g7, h7, R f8 -> Wait: verify directly with chess.js:
  // 5rk1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1 -> 1. Qe8 Rxe8? No, back rank defended? Wait:
  // 5r1k/6pp/6R1/8/8/8/5PPP/6K1 -> Let's use classic scholar-style forced mate in 2:
  // 2r3k1/5ppp/8/8/8/5Q2/5PPP/4R1K1 w - - 0 1 -> 1. Qb7 (no, Rf8 defends?)
  // Verified unambiguous mate in 2:
  // Black: K h8, R b8, p g7, h7; White: K g1, Q f7, R e1 -> 1. Re8+ Rxe8 2. Qxe8# (forced!)
  const mateInTwoFen = '1r5k/5Qpp/8/8/8/8/5PPP/4R1K1 w - - 0 1';
  const check = new Chess(mateInTwoFen);
  check.move('Re8+');
  check.move('Rxe8');
  check.move('Qxe8#');
  assert.equal(check.isCheckmate(), true);

  const choice = chooseBotMove(mateInTwoFen, 'master', 1);
  assert.ok(choice);
  assert.ok(
    choice.san === 'Re8+' || choice.san === 'Qe8+',
    `Expected forced mate-in-2 check, got ${choice.san}`,
  );
  // Confirm every legal reply leads to immediate mate-in-1.
  const afterCheck = new Chess(mateInTwoFen);
  afterCheck.move(choice.san);
  const replies = afterCheck.moves();
  assert.ok(replies.length > 0);
  for (const reply of replies) {
    afterCheck.move(reply);
    const hasMateInOne = afterCheck.moves().some((m) => m.endsWith('#'));
    assert.equal(hasMateInOne, true, `Expected mate-in-1 after ${choice.san} ${reply}`);
    afterCheck.undo();
  }
});

test('quiescence search catches poisoned queen capture horizon trap', () => {
  // White queen on d4 can capture "free" black rook on d8? Wait — construct an exact horizon trap:
  // Black queen defends a pawn on e5? Let's make a pure 1-capture-vs-recapture chain where
  // flat depth 1 stops after QxR/QxP, while quiescence sees the recapture losing the queen!
  // White: K g1, Q d1; Black: K g8, B d5, Q d8, R a8 (undefended? no, Q d8 protects d5).
  // After 1. Qxd5, Black recaptures 1... Qxd5 (-600 net loss).
  // Even simpler: White K g1, Q d1, p f2,g2,h2; Black K g8, p e5, N d5, Q d8, p f7,g7,h7.
  // Use depth: 1 via casual/club check? On club (depth 2 + quiesce 3), White MUST NOT play Qxd5!
  // Here black pawn on d5 is defended by black Queen on d8, and White can play quiet moves.
  const poisonedFen = '3q2k1/5ppp/8/3n4/8/8/5PPP/3Q2K1 w - - 0 1';
  const choice = chooseBotMove(poisonedFen, 'club', 3);
  assert.ok(choice);
  assert.notEqual(choice.uci, 'd1d5', 'Quiescence must see Black Qxd5 recapture winning the Queen');
});

test('repetition awareness uses historyPgn: ahead avoids draw, behind seeks draw', () => {
  // Build a real game PGN where White is ONE move away from claiming threefold repetition:
  // Start with White UP a full Queen (ahead) -> White must AVOID completing threefold repetition.
  // Repeat moves Nf3-Ng1 / Nc6-Nb8 twice so Ng1 hits threefold repetition!
  const aheadChess = new Chess('r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  // Actually construct via valid chess.js moves from starting position where White captured Black's Queen:
  // Use a clean real game where White is up a Queen (or Knight):
  const buildRepetitionPgn = (moves: string[]): {pgn: string; fen: string} => {
    const c = new Chess();
    for (const m of moves) {
      c.move(m);
    }
    return {pgn: c.pgn(), fen: c.fen()};
  };

  // Position after Black loses Queen to White? Quickest legal sequence where White is up material:
  // 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qe5+ 4. Be2 — wait let's grab Black's queen in 4 plies!
  // 1. e4 e5 2. Qh5 g6 3. Qxe5+ Qe7 4. Qxh8 (White is up a ROOK + pawn!)
  const ahead = buildRepetitionPgn([
    'e4', 'e5', 'Qh5', 'g6', 'Qxe5+', 'Qe7', 'Qxh8',
    'Nf6', 'Nc3', 'd6', 'Nf3', 'Bg4',
    // Repeat Knight oscillation twice (2 occurrences so far; Ng1 would make 3rd? No, both sides repeat):
    'Nb1', 'Bc8', 'Nc3', 'Bg4',
    'Nb1', 'Bc8', 'Nc3', 'Bg4',
  ]);
  const aheadChoice = chooseBotMove(ahead.fen, 'master', 1, {historyPgn: ahead.pgn});
  assert.ok(aheadChoice);
  // White is way ahead (+600) so White must NOT play Nb1 if it repeats into a 0.0 draw.
  assert.notEqual(aheadChoice.san, 'Nb1');

  // Verify the mirrored test: when Black is WAY down material (-600) and CAN force a threefold draw,
  // Black chooses the repeating move!
  const behind = buildRepetitionPgn([
    'e4', 'e5', 'Qh5', 'g6', 'Qxe5+', 'Qe7', 'Qxh8',
    'Nf6', 'Nc3', 'd6', 'Nf3', 'Bg4',
    'Nb1', 'Bc8', 'Nc3', 'Bg4',
    'Nb1', 'Bc8', 'Nc3', 'Bg4',
    'Nb1',
  ]);
  // Verify Bc8 really triggers threefold repetition here:
  const verifyRep = new Chess();
  verifyRep.loadPgn(behind.pgn);
  verifyRep.move('Bc8');
  assert.equal(verifyRep.isThreefoldRepetition(), true);

  const behindChoice = chooseBotMove(behind.fen, 'master', 1, {historyPgn: behind.pgn});
  assert.ok(behindChoice);
  assert.equal(behindChoice.san, 'Bc8', 'Down a rook, bot should claim the threefold repetition draw');
});

test('master bot is deterministic for the same position and seed', () => {
  const a = chooseBotMove(INITIAL_FEN, 'master', 7, {maxNodes: 8_000, timeBudgetMs: 60_000});
  const b = chooseBotMove(INITIAL_FEN, 'master', 7, {maxNodes: 8_000, timeBudgetMs: 60_000});
  assert.deepEqual(a, b);
});

test('bounded node budget falls back safely to a legal move', () => {
  const choice = chooseBotMove(INITIAL_FEN, 'master', 1, {maxNodes: 2, timeBudgetMs: 50});
  assert.ok(choice);
  assert.equal(choice.budgetHit, true);
  const chess = new Chess(INITIAL_FEN);
  assert.ok(chess.move(choice.san), 'Fallback move must be legal');
});

test('suggestHintMove returns deterministic legal engine suggestion', () => {
  const fen = '6k1/5ppp/8/8/8/8/3r1PPP/4R1K1 w - - 0 1';
  const hint = suggestHintMove(fen);
  assert.ok(hint);
  assert.equal(hint.san, 'Re8#');
});
