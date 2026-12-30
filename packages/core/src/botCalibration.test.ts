import assert from 'node:assert/strict';
import test from 'node:test';
import {Chess} from 'chess.js';
import {
  BOT_CUSTOM_ELO_MAX,
  BOT_CUSTOM_ELO_MIN,
  EXTENDED_BOT_PROFILES,
  PLAYSTYLE_WEIGHTS,
  buildCustomBotProfile,
  chooseBotMoveForProfile,
  evaluateBoard,
  resolveOpponentProfile,
} from './index.ts';
import {INITIAL_FEN} from './chessGame.ts';

test('all 10 named built-in bots have distinct metadata and return legal moves', () => {
  assert.equal(EXTENDED_BOT_PROFILES.length, 10);
  const ids = new Set(EXTENDED_BOT_PROFILES.map((b) => b.id));
  assert.equal(ids.size, 10);

  for (const bot of EXTENDED_BOT_PROFILES) {
    assert.ok(
      bot.searchConfig.timeBudgetMs <= 1_500,
      `${bot.name} timeBudgetMs should stay bounded <= 1500ms`,
    );
    const choice = chooseBotMoveForProfile(INITIAL_FEN, bot, 11, {
      maxNodes: 4_000,
      timeBudgetMs: 150,
    });
    assert.ok(choice, `Expected legal move for ${bot.name}`);
    const chess = new Chess(INITIAL_FEN);
    assert.ok(chess.move(choice.san), `${bot.name} produced illegal SAN ${choice.san}`);
  }
});

test('buildCustomBotProfile interpolates Elo range 250-2000 smoothly across playstyles', () => {
  const low = buildCustomBotProfile(100, 'chaotic');
  const mid = buildCustomBotProfile(1150, 'aggressive');
  const high = buildCustomBotProfile(2500, 'positional');

  assert.equal(low.estimatedElo, BOT_CUSTOM_ELO_MIN);
  assert.equal(mid.estimatedElo, 1150);
  assert.equal(high.estimatedElo, BOT_CUSTOM_ELO_MAX);
  assert.equal(low.contractDifficulty, 'beginner');
  assert.equal(mid.contractDifficulty, 'casual');
  assert.equal(high.contractDifficulty, 'master');

  assert.ok(high.searchConfig.depth > low.searchConfig.depth);
  assert.ok(high.searchConfig.noise < low.searchConfig.noise);
  assert.ok(high.searchConfig.maxNodes > low.searchConfig.maxNodes);

  for (const elo of [250, 625, 1150, 1650, 2000]) {
    const prof = buildCustomBotProfile(elo, 'balanced');
    const choice = chooseBotMoveForProfile(INITIAL_FEN, prof, 7, {
      maxNodes: 4_000,
      timeBudgetMs: 150,
    });
    assert.ok(choice, `Expected move at custom Elo ${elo}`);
    const c = new Chess(INITIAL_FEN);
    assert.ok(c.move(choice.san));
  }
});

test('playstyle weights meaningfully shift board evaluation between Aggressive, Defensive, and Positional', () => {
  // Asymmetric position: White has bishop pair, open d-file rook, healthy king shield,
  // and pieces near Black's king, while Black has doubled/isolated c-pawns.
  const imbalanceFen =
    '5rk1/pp3p1p/2p1p1p1/4B3/3PB3/2P3Q1/PP3PPP/3R2K1 w - - 0 20';
  const chess = new Chess(imbalanceFen);

  const aggressiveEval = evaluateBoard(chess, PLAYSTYLE_WEIGHTS.aggressive);
  const defensiveEval = evaluateBoard(chess, PLAYSTYLE_WEIGHTS.defensive);
  const positionalEval = evaluateBoard(chess, PLAYSTYLE_WEIGHTS.positional);

  assert.notEqual(aggressiveEval, defensiveEval);
  assert.notEqual(positionalEval, aggressiveEval);
  assert.notEqual(positionalEval, defensiveEval);

  // Opposite-wing attack test: pieces close to Black king on g8 score higher under aggressive weights.
  const attackFen = '5rk1/5ppp/5n2/6Q1/4B3/8/5PPP/6K1 w - - 0 1';
  const attackChess = new Chess(attackFen);
  assert.ok(
    evaluateBoard(attackChess, PLAYSTYLE_WEIGHTS.aggressive) >
      evaluateBoard(attackChess, PLAYSTYLE_WEIGHTS.defensive),
    'Aggressive weights should score attacking pieces near enemy king higher than defensive weights',
  );
});

test('higher-rated bots outperform lower-rated bots on tactical capture and mate suite', () => {
  const tacticalSuite: readonly {fen: string; expectedBestUcis: readonly string[]; blunderUcis?: readonly string[]}[] = [
    // 1. Mate in 1 (Re8#)
    {
      fen: '6k1/5ppp/8/8/8/8/3r1PPP/4R1K1 w - - 0 1',
      expectedBestUcis: ['e1e8'],
    },
    // 2. Mate in 2 (Re8+ Rxe8 Qxe8#)
    {
      fen: '1r5k/5Qpp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      expectedBestUcis: ['e1e8', 'f7e8'],
    },
    // 3. Avoid poisoned queen capture (d1d5 loses Queen to Qxd5)
    {
      fen: '3q2k1/5ppp/8/3n4/8/8/5PPP/3Q2K1 w - - 0 1',
      expectedBestUcis: [],
      blunderUcis: ['d1d5'],
    },
    // 4. Win clean free knight (Rxe5)
    {
      fen: '6k1/5ppp/8/4n3/8/8/5PPP/4R1K1 w - - 0 1',
      expectedBestUcis: ['e1e5'],
    },
  ];

  const aegis = resolveOpponentProfile({botProfileId: 'aegis'});
  const vesper = resolveOpponentProfile({botProfileId: 'vesper'});
  const niblet = resolveOpponentProfile({botProfileId: 'niblet'});

  const scoreBot = (profile: typeof aegis) => {
    let points = 0;
    for (let i = 0; i < tacticalSuite.length; i += 1) {
      const testPos = tacticalSuite[i];
      const move = chooseBotMoveForProfile(testPos.fen, profile, i + 1);
      assert.ok(move);
      if (testPos.blunderUcis?.includes(move.uci)) {
        continue;
      }
      if (testPos.expectedBestUcis.length === 0 || testPos.expectedBestUcis.includes(move.uci)) {
        points += 1;
      }
    }
    return points;
  };

  const aegisScore = scoreBot(aegis);
  const vesperScore = scoreBot(vesper);
  assert.equal(aegisScore, 4, 'Aegis (~2000) should solve all 4 tactical checks without blundering');
  assert.equal(vesperScore, 4, 'Vesper (~1800) should solve all 4 tactical checks without blundering');

  // Across multiple seeds, Niblet (~250) should show weaker tactical accuracy than Vesper/Aegis.
  let nibletMisses = 0;
  for (let seed = 1; seed <= 6; seed += 1) {
    const move = chooseBotMoveForProfile(tacticalSuite[1].fen, niblet, seed);
    assert.ok(move);
    if (!tacticalSuite[1].expectedBestUcis.includes(move.uci)) {
      nibletMisses += 1;
    }
  }
  assert.ok(
    nibletMisses > 0,
    'Niblet (~250) is not expected to find depth-2 mates reliably across seeds',
  );
});

test('bounded self-play sanity: Aegis beats Pip in a quick tactical endgame advantage test', () => {
  const pip = resolveOpponentProfile({botProfileId: 'pip'});
  const aegis = resolveOpponentProfile({botProfileId: 'aegis'});
  const startFen = '4r1k1/5ppp/8/8/3N4/8/5PPP/4R1K1 w - - 0 1';
  const chess = new Chess(startFen);

  for (let ply = 0; ply < 16 && !chess.isGameOver(); ply += 1) {
    const profile = chess.turn() === 'w' ? aegis : pip;
    const choice = chooseBotMoveForProfile(chess.fen(), profile, ply + 1, {
      maxNodes: 8_000,
      timeBudgetMs: 120,
    });
    assert.ok(choice);
    chess.move(choice.san);
  }

  const finalEval = evaluateBoard(chess, PLAYSTYLE_WEIGHTS.balanced);
  assert.ok(
    chess.isCheckmate() || finalEval >= 250,
    `Expected Aegis to hold advantage or mate vs Pip, got eval=${finalEval}`,
  );
});
