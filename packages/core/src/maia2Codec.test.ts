import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAIA2_MOVE_INDEX,
  MAIA2_MOVE_VOCAB,
  encodeMaia2BoardTensor,
  mapEloToMaia2Bin,
  mirrorUciMove,
  selectLegalMaia2Moves,
} from './maia2Codec.ts';
import {INITIAL_FEN} from './chessGame.ts';

test('MAIA2_MOVE_VOCAB has exact 1880 unique canonical moves', () => {
  assert.equal(MAIA2_MOVE_VOCAB.length, 1880);
  assert.equal(MAIA2_MOVE_INDEX.size, 1880);
  assert.ok(MAIA2_MOVE_INDEX.has('e2e4'));
  assert.ok(MAIA2_MOVE_INDEX.has('e7e8q'));
});

test('mapEloToMaia2Bin clamps into [0..10]', () => {
  assert.equal(mapEloToMaia2Bin(800), 0);
  assert.equal(mapEloToMaia2Bin(1500), 5);
  assert.equal(mapEloToMaia2Bin(2400), 10);
});

test('encodeMaia2BoardTensor mirrors Black-to-move positions and unmirrors move logits cleanly', () => {
  // Position after 1. e4 (Black to move)
  const blackTurnFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
  const encoded = encodeMaia2BoardTensor(blackTurnFen);
  assert.equal(encoded.mirrored, true);
  assert.equal(encoded.data.length, 18 * 8 * 8);

  // Boost canonical e2e4 in logits; mirrored for Black should map to real e7e5
  assert.equal(mirrorUciMove('e7e5'), 'e2e4');
  const logits = new Float32Array(MAIA2_MOVE_VOCAB.length);
  const idx = MAIA2_MOVE_INDEX.get('e2e4')!;
  logits[idx] = 12.5;

  const ranked = selectLegalMaia2Moves(logits, encoded.legalMovePairs);
  assert.ok(ranked.length === 20);
  assert.equal(ranked[0].uci, 'e7e5');
  assert.equal(ranked[0].san, 'e5');
  assert.ok(ranked[0].prob > 0.99);

  // Verify initial White position encodes without mirroring
  const whiteEncoded = encodeMaia2BoardTensor(INITIAL_FEN);
  assert.equal(whiteEncoded.mirrored, false);
  assert.equal(whiteEncoded.legalMovePairs.length, 20);
});

test('encodeMaia2BoardTensor encodes castling planes 13..16, en passant plane 17, and promotions', () => {
  // Asymmetric castling (White K only, Black q only) + en passant square e6
  const epFen = 'r3k2r/pppp1ppp/8/3pP3/8/8/PPPP1PPP/R3K2R w Kq d6 0 2';
  const epEncoded = encodeMaia2BoardTensor(epFen);
  assert.equal(epEncoded.mirrored, false);
  assert.equal(epEncoded.data[13 * 64], 1); // self-K
  assert.equal(epEncoded.data[14 * 64], 0); // self-Q
  assert.equal(epEncoded.data[15 * 64], 0); // opp-K
  assert.equal(epEncoded.data[16 * 64], 1); // opp-Q
  // En passant d6 -> file d (3), rank 6 (index 5)
  assert.equal(epEncoded.data[17 * 64 + 5 * 8 + 3], 1);

  // Promotions (q, r, b, n) present in legalMovePairs and vocabulary
  const promoFen = '8/4P2k/8/8/8/8/8/4K3 w - - 0 1';
  const promoEncoded = encodeMaia2BoardTensor(promoFen);
  for (const p of ['q', 'r', 'b', 'n'] as const) {
    const uci = `e7e8${p}`;
    assert.ok(MAIA2_MOVE_INDEX.has(uci));
    assert.ok(promoEncoded.legalMovePairs.some((m) => m.realUci === uci));
  }

  // Elo buckets span [0..10]
  assert.equal(mapEloToMaia2Bin(NaN), 0);
  assert.equal(mapEloToMaia2Bin(1100), 1);
  assert.equal(mapEloToMaia2Bin(1999), 9);
  assert.equal(mapEloToMaia2Bin(2000), 10);
});
