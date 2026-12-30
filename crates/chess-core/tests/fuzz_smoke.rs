//! Deterministic adversarial & fuzz-smoke corpus for `chess-core` (`ACT-051`, `ACT-100`).
//!
//! Uses `?` error propagation (zero `.unwrap()`, `.expect()`, or `panic!()`) so tests
//! compile cleanly under `--all-targets -- -D warnings`.

use chess_core::{
    AppError, MAX_FEN_LEN, MAX_MOVES_PER_GAME, MAX_PGN_BYTES, MAX_RAV_DEPTH, SeededRng,
    parse_fen_strict, parse_pgn, parse_san_move, validate_board_editor_fen,
};
use shakmaty::Chess;

#[test]
fn fuzz_smoke_hostile_fen_inputs_fail_closed() -> Result<(), AppError> {
    let over_max_fen = format!(
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1 {}",
        "x".repeat(MAX_FEN_LEN)
    );
    let mut hostile_fens = vec![
        String::new(),
        "   ".to_owned(),
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR\0 w KQkq - 0 1".to_owned(),
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR\nw KQkq - 0 1".to_owned(),
        // Missing black king
        "rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".to_owned(),
        // Two white kings
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBKKBNR w KQkq - 0 1".to_owned(),
        // Pawn on promotion rank 8
        "Pnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".to_owned(),
        // Pawn on rank 1
        "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/pNBQKBNR w KQkq - 0 1".to_owned(),
        // Invalid rank width
        "9/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".to_owned(),
        over_max_fen,
    ];

    // Deterministic seeded fuzz mutations around standard FEN bytes.
    let mut rng = SeededRng::new(0x5EED_F00D_u64);
    let base = b"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    for _ in 0..256 {
        let mut buf = base.to_vec();
        let edits = 1 + (rng.next_u64() as usize % 8);
        for _ in 0..edits {
            let idx = rng.next_u64() as usize % buf.len();
            buf[idx] = ((rng.next_u64() & 0x7f) as u8).max(1);
        }
        if let Ok(s) = std::str::from_utf8(&buf) {
            hostile_fens.push(s.to_owned());
        }
    }

    for fen in &hostile_fens {
        // Must never panic; either returns Ok(valid Chess) or Err(AppError).
        let a = parse_fen_strict(fen);
        let b = validate_board_editor_fen(fen);
        assert_eq!(a.is_ok(), b.is_ok());
    }
    Ok(())
}

#[test]
fn fuzz_smoke_hostile_san_inputs_fail_closed() -> Result<(), AppError> {
    let start = Chess::default();
    let hostile_sans = [
        "",
        " ",
        "\0e4",
        "e4\n",
        "e2e4e2e4e2e4e2e4e2e4",
        "Ke9",
        "O-O-O-O",
        "Qa1=Q",
        "е4", // Cyrillic 'е' lookalike
    ];
    for raw in hostile_sans {
        assert!(parse_san_move(&start, raw).is_err());
    }

    let mut rng = SeededRng::new(0xBAD_5A17_u64);
    let alphabet = b"abcdefgh12345678RNBQKOx+=#!? \t";
    for _ in 0..256 {
        let len = (rng.next_u64() as usize) % 24;
        let mut candidate = String::with_capacity(len);
        for _ in 0..len {
            let ch = alphabet[(rng.next_u64() as usize) % alphabet.len()] as char;
            candidate.push(ch);
        }
        let _ = parse_san_move(&start, &candidate);
    }
    Ok(())
}

#[test]
fn fuzz_smoke_hostile_pgn_caps_and_rav_depth() -> Result<(), AppError> {
    // 1. NUL byte rejected
    assert!(parse_pgn("[Event \"x\"]\n1. e4\0 *").is_err());

    // 2. Oversized > 5 MiB rejected cleanly
    let mut oversized = String::with_capacity(MAX_PGN_BYTES + 64);
    oversized.push_str("[Event \"Big\"]\n");
    while oversized.len() <= MAX_PGN_BYTES {
        oversized.push_str("{comment padding} ");
    }
    oversized.push_str("1. e4 *");
    assert!(parse_pgn(&oversized).is_err());

    // 3. Exceeding MAX_RAV_DEPTH (= 16) fails closed with zero recursion overflow
    let too_deep_open = "(".repeat(MAX_RAV_DEPTH + 1);
    let too_deep_close = ")".repeat(MAX_RAV_DEPTH + 1);
    let deep_pgn = format!("1. e4 {too_deep_open} 1... e5 {too_deep_close} *");
    assert!(parse_pgn(&deep_pgn).is_err());

    // 4. Exceeding MAX_MOVES_PER_GAME (= 1000 full moves = 2000 plies) fails closed
    let mut marathon = String::from("[Event \"Marathon\"]\n");
    for n in 1..=(MAX_MOVES_PER_GAME + 2) {
        if n % 2 == 1 {
            marathon.push_str(&format!("{n}. Nf3 Nf6 "));
        } else {
            marathon.push_str(&format!("{n}. Ng1 Ng8 "));
        }
    }
    marathon.push('*');
    assert!(parse_pgn(&marathon).is_err());

    // 5. Hostile header quoting & unclosed brace comment
    assert!(parse_pgn("[Event \"unclosed\n1. e4 *").is_err());
    assert!(parse_pgn("1. e4 {unclosed comment").is_err());
    assert!(parse_pgn("[FEN \"invalid-fen\"]\n1. e4 *").is_err());

    // 6. Seeded malformed PGN fuzz strings never panic
    let mut rng = SeededRng::new(0x9A7_F00D_u64);
    let tokens = [
        "[", "]", "\"", "{", "}", "(", ")", "1.", "e4", "e5", "Nf3", "Nc6", "$1", "1-0", "*",
        "...", "O-O", ";note\n",
    ];
    for _ in 0..192 {
        let mut pgn = String::new();
        let count = 1 + (rng.next_u64() as usize % 40);
        for _ in 0..count {
            pgn.push_str(tokens[(rng.next_u64() as usize) % tokens.len()]);
            pgn.push(' ');
        }
        let _ = parse_pgn(&pgn);
    }

    Ok(())
}
