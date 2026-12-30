//! Deterministic integration test suite for `chess-core` (M1).
//!
//! Uses `?` error propagation (zero `unwrap()`/`expect()` calls) to stay clean under
//! strict workspace Clippy lints (`--all-targets -- -D warnings`).

use chess_core::{
    AppError, ClockOutcome, ClockState, DailyStreak, DrawReason, EngineKind, ErrorCode,
    GameId, GameOutcome, GameState, Glicko2Rating, MAX_FEN_LEN, MAX_RAV_DEPTH,
    Maia3HistoryWindow, Maia3MoveCandidate, Maia3SamplingConfig, MatchOutcome, MoveTier,
    PARLOR_BOTS, PremoveQueue, SeededRng, SevenTagRoster, Sm2Card, Sm2Quality,
    StrengthSelection, TimeControl, clamp_maia3_elo, classify_move, elo_presets, export_pgn,
    format_engine_badge, mask_and_sample_maia3, parse_fen_strict, parse_pgn, parse_san_move,
    sm2_next, update_glicko2, validate_board_editor_fen, win_probability_from_cp,
};
use shakmaty::{Chess, Color, Position, uci::UciMove};
use std::collections::BTreeSet;

fn perft(pos: &Chess, depth: u8) -> u64 {
    if depth == 0 {
        return 1;
    }
    let moves = pos.legal_moves();
    if depth == 1 {
        return moves.len() as u64;
    }
    let mut nodes = 0u64;
    for mv in moves {
        let mut next = pos.clone();
        next.play_unchecked(mv);
        nodes += perft(&next, depth - 1);
    }
    nodes
}

fn play_san_seq(game: &mut GameState, sans: &[&str]) -> Result<(), AppError> {
    for san in sans {
        let mv = parse_san_move(game.position(), san)?;
        let _ = game.apply_move(mv)?;
    }
    Ok(())
}

#[test]
fn perft_startpos_kiwipete_and_endgame() -> Result<(), AppError> {
    let start = Chess::default();
    assert_eq!(perft(&start, 1), 20);
    assert_eq!(perft(&start, 2), 400);
    assert_eq!(perft(&start, 3), 8_902);

    // Kiwipete position — standard stress test for castling, en passant, pins, promotions.
    let kiwipete = parse_fen_strict(
        "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    )?;
    assert_eq!(perft(&kiwipete, 1), 48);
    assert_eq!(perft(&kiwipete, 2), 2_039);

    // Classic Position 3 endgame (en passant pin & promotions).
    let endgame = parse_fen_strict("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1")?;
    assert_eq!(perft(&endgame, 1), 14);
    assert_eq!(perft(&endgame, 2), 191);
    Ok(())
}

#[test]
fn app_error_redacts_paths_and_validates_ids() {
    let err = AppError::new(
        ErrorCode::InvalidFen,
        chess_core::ErrorCategory::Validation,
        "FEN syntax is invalid.",
        false,
        "failed reading C:\\Users\\secret\\board.fen",
    );
    assert_eq!(err.redacted_cause(), Some("[redacted-path]"));
    assert!(!err.user_message.contains("secret"));

    assert!(GameId::new("game_01").is_ok());
    assert!(GameId::new("").is_err());
    assert!(GameId::new("bad\0id").is_err());
}

#[test]
fn board_editor_fen_validator_rejects_illegal_setups() {
    // Missing black king
    assert!(validate_board_editor_fen("8/8/8/8/8/8/4K3/8 w - - 0 1").is_err());
    // Two white kings
    assert!(validate_board_editor_fen("4k3/8/8/8/8/8/3KK3/8 w - - 0 1").is_err());
    // Pawn on rank 1
    assert!(validate_board_editor_fen("4k3/8/8/8/8/8/8/4K2P w - - 0 1").is_err());
    // Pawn on rank 8
    assert!(validate_board_editor_fen("4k2p/8/8/8/8/8/8/4K3 w - - 0 1").is_err());
    // Non-active side (White) already in check on Black's turn
    assert!(validate_board_editor_fen("4k3/8/8/8/8/8/4r3/4K3 b - - 0 1").is_err());
    // Invalid castling rights (rook missing)
    assert!(validate_board_editor_fen("4k3/8/8/8/8/8/8/4K3 w K - 0 1").is_err());
    // NUL byte
    assert!(validate_board_editor_fen("4k3/8/8/8/8/8/8/4K3 w - - 0 1\0").is_err());
    // Oversized FEN (> 128 chars)
    let oversized = format!("{} w - - 0 1", "8/".repeat(70));
    assert!(oversized.len() > MAX_FEN_LEN);
    let err = validate_board_editor_fen(&oversized);
    assert_eq!(err.err().map(|e| e.code), Some(ErrorCode::InputTooLarge));
}

#[test]
fn rules_edge_cases_castling_en_passant_promotion_checkmate_repetition_50move()
-> Result<(), AppError> {
    // Fool's mate checkmate detection
    let mut mate_game = GameState::new();
    play_san_seq(&mut mate_game, &["f3", "e5", "g4", "Qh4#"])?;
    assert_eq!(
        mate_game.outcome(),
        GameOutcome::Checkmate {
            winner: Color::Black
        }
    );

    // Undo restores ongoing state cleanly
    let _ = mate_game.undo_move()?;
    assert_eq!(mate_game.outcome(), GameOutcome::Ongoing);

    // Threefold repetition via knight dance
    let mut rep_game = GameState::new();
    play_san_seq(
        &mut rep_game,
        &["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"],
    )?;
    assert_eq!(rep_game.current_repetition_count(), 3);
    assert_eq!(
        rep_game.claimable_draw(),
        Some(DrawReason::ThreefoldRepetition)
    );

    // Fivefold repetition triggers automatic draw
    play_san_seq(
        &mut rep_game,
        &["Nf3", "Nf6", "Ng1", "Ng8", "Nf3", "Nf6", "Ng1", "Ng8"],
    )?;
    assert_eq!(rep_game.current_repetition_count(), 5);
    assert_eq!(
        rep_game.outcome(),
        GameOutcome::Draw {
            reason: DrawReason::FivefoldRepetition
        }
    );

    // En passant & castling legality
    let mut ep_game = GameState::new();
    play_san_seq(&mut ep_game, &["e4", "a6", "e5", "d5", "exd6"])?;
    assert_eq!(ep_game.ply_count(), 5);

    let castle_pos =
        GameState::from_fen_strict("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1")?;
    assert!(parse_san_move(castle_pos.position(), "O-O").is_ok());
    assert!(parse_san_move(castle_pos.position(), "O-O-O").is_ok());

    // Promotion
    let mut promo = GameState::from_fen_strict("4k3/P7/8/8/8/8/8/4K3 w - - 0 1")?;
    play_san_seq(&mut promo, &["a8=Q+"])?;
    assert!(promo.is_check());

    // 50-move claimable draw & 75-move automatic draw
    let fifty = GameState::from_fen_strict("4k3/8/8/8/8/8/8/4K2R w - - 100 60")?;
    assert_eq!(fifty.claimable_draw(), Some(DrawReason::FiftyMoveRule));
    let seventy_five = GameState::from_fen_strict("4k3/8/8/8/8/8/8/4K2R w - - 150 85")?;
    assert_eq!(
        seventy_five.outcome(),
        GameOutcome::Draw {
            reason: DrawReason::SeventyFiveMoveRule
        }
    );
    Ok(())
}

#[test]
fn pgn_roundtrip_and_hostile_input_rejections() -> Result<(), AppError> {
    let sample = r#"[Event "Parlor Test"]
[Site "Local"]
[Date "2026.12.30"]
[Round "1"]
[White "Clara"]
[Black "Rowan"]
[Result "*"]

1. e4 {solid center} e5 $1 (1... c5 2. Nf3) 2. Nf3 Nc6 *
"#;
    let parsed = parse_pgn(sample)?;
    assert_eq!(parsed.moves.len(), 4);
    assert_eq!(parsed.moves[0].comments, vec!["solid center".to_owned()]);
    assert_eq!(parsed.moves[1].nags, vec![1]);
    assert_eq!(parsed.moves[1].variations.len(), 1);

    let roster = SevenTagRoster {
        event: "Parlor Test".to_owned(),
        site: "Local".to_owned(),
        date: "2026.12.30".to_owned(),
        round: "1".to_owned(),
        white: "Clara".to_owned(),
        black: "Rowan".to_owned(),
        result: "*".to_owned(),
    };
    let exported = export_pgn(&roster, &[], &parsed.initial_position, &parsed.moves);
    let reparsed = parse_pgn(&exported)?;
    assert_eq!(reparsed.moves.len(), 4);
    assert_eq!(reparsed.moves[1].variations.len(), 1);

    // Reject NUL byte
    let err_nul = parse_pgn("1. e4 e5\0 *");
    assert_eq!(err_nul.err().map(|e| e.code), Some(ErrorCode::InvalidEncoding));

    // Reject RAV nesting deeper than MAX_RAV_DEPTH (16)
    let mut deep = String::from("1. e4 ");
    for _ in 0..=MAX_RAV_DEPTH {
        deep.push_str("(1. d4 ");
    }
    for _ in 0..=MAX_RAV_DEPTH {
        deep.push(')');
    }
    deep.push_str(" *");
    assert_eq!(
        parse_pgn(&deep).err().map(|e| e.code),
        Some(ErrorCode::InvalidPgn)
    );

    // Reject unclosed comment
    assert!(parse_pgn("1. e4 {oops *").is_err());

    // Reject malformed illegal SAN
    assert!(parse_pgn("1. Ke8 *").is_err());
    Ok(())
}

#[test]
fn clock_insufficient_material_flag_and_premove_invalidation() -> Result<(), AppError> {
    // Black flags, but White has only K+N -> draw on timeout.
    let kn_vs_k = parse_fen_strict("4k2q/8/8/8/8/8/5N2/4K3 b - - 0 1")?;
    let mut clock = ClockState::new(TimeControl::bullet_1_0());
    clock.active = Color::Black;
    clock.start();
    assert_eq!(
        clock.tick(65_000, &kn_vs_k),
        ClockOutcome::TimeoutDrawInsufficientMaterial {
            flagged: Color::Black
        }
    );

    // White flags, Black has a queen -> Black wins on time.
    let mut clock2 = ClockState::new(TimeControl::blitz_3_2());
    clock2.start();
    assert_eq!(
        clock2.tick(181_000, &kn_vs_k),
        ClockOutcome::TimeoutWin {
            winner: Color::Black
        }
    );

    // Same-color bishops only (no knights/pawns/heavies) -> draw on timeout.
    let same_color_bishops = parse_fen_strict("4k3/8/8/8/8/2B1B3/8/4K3 b - - 0 1")?;
    let mut clock3 = ClockState::new(TimeControl::bullet_1_0());
    clock3.active = Color::Black;
    clock3.start();
    assert_eq!(
        clock3.tick(65_000, &same_color_bishops),
        ClockOutcome::TimeoutDrawInsufficientMaterial {
            flagged: Color::Black
        }
    );

    // White flags WITH pawns remaining, but Black has only lone K+N or lone K+B -> draw on timeout.
    for fen in [
        "4k1n1/8/8/8/8/8/4P3/4K3 w - - 0 1",
        "4k1b1/8/8/8/8/8/4P3/4K3 w - - 0 1",
    ] {
        let pos = parse_fen_strict(fen)?;
        let mut c = ClockState::new(TimeControl::bullet_1_0());
        c.active = Color::White;
        c.start();
        assert_eq!(
            c.tick(61_000, &pos),
            ClockOutcome::TimeoutDrawInsufficientMaterial {
                flagged: Color::White
            }
        );
    }

    // Premove cleared if origin piece captured
    let start = Chess::default();
    let e2e4_uci: UciMove = "e2e4"
        .parse()
        .map_err(|_| AppError::new(ErrorCode::InvalidMove, chess_core::ErrorCategory::Validation, "bad uci", false, "uci parse"))?;
    let e2e4 = e2e4_uci
        .to_move(&start)
        .map_err(|_| AppError::new(ErrorCode::InvalidMove, chess_core::ErrorCategory::Validation, "bad move", false, "uci to_move"))?;

    let mut pq = PremoveQueue::new();
    pq.queue(Color::White, e2e4);
    assert!(pq.peek().is_some());

    let capture_pos = parse_fen_strict("4k3/8/8/8/8/4q3/4P3/4K3 b - - 0 1")?;
    let qxe2 = parse_san_move(&capture_pos, "Qxe2+")?;
    pq.invalidate_if_captured(qxe2);
    assert!(pq.peek().is_none());

    // Illegal premove consumed and dropped when turn arrives
    let mut pq2 = PremoveQueue::new();
    pq2.queue(Color::White, e2e4);
    let blocked = parse_fen_strict("4k3/8/8/8/4r3/8/4P3/4K3 w - - 0 1")?;
    assert_eq!(pq2.take_if_legal(&blocked), None);
    assert!(pq2.peek().is_none());
    Ok(())
}

#[test]
fn glicko2_daily_streak_move_tiers_and_sm2() -> Result<(), AppError> {
    let player = Glicko2Rating::default();
    let opp = Glicko2Rating::new(1500.0, 200.0, 0.06)?;
    let won = update_glicko2(player, &[MatchOutcome::win(opp)], 0.5)?;
    assert!(won.rating > player.rating);
    assert!(won.rd < player.rd);

    let lost = update_glicko2(player, &[MatchOutcome::loss(opp)], 0.5)?;
    assert!(lost.rating < player.rating);

    let inactive = update_glicko2(Glicko2Rating::new(1500.0, 120.0, 0.06)?, &[], 0.5)?;
    assert!(inactive.rd > 120.0);

    // Daily streak
    let mut streak = DailyStreak::default();
    streak.record_day(100);
    streak.record_day(100); // idempotent
    streak.record_day(101);
    assert_eq!(streak.current, 2);
    assert_eq!(streak.effective_streak(102), 2);
    assert_eq!(streak.effective_streak(103), 0);
    streak.record_day(105);
    assert_eq!(streak.current, 1);
    assert_eq!(streak.longest, 2);

    // 9-tier move classification boundaries
    assert!((win_probability_from_cp(0.0) - 0.5).abs() < 1e-6);
    assert_eq!(classify_move(20.0, 20.0, None, true, true, false).tier, MoveTier::Book);
    assert_eq!(classify_move(100.0, 120.0, None, false, true, true).tier, MoveTier::Brilliant);
    assert_eq!(classify_move(150.0, 150.0, Some(-100.0), false, true, false).tier, MoveTier::Great);
    assert_eq!(classify_move(50.0, 50.0, None, false, true, false).tier, MoveTier::Best);
    assert_eq!(classify_move(50.0, -350.0, None, false, false, false).tier, MoveTier::Blunder);

    // SM-2 lite schedule
    let c0 = Sm2Card::default();
    let c1 = sm2_next(c0, Sm2Quality::Good, 10)?;
    assert_eq!(c1.repetitions, 1);
    assert_eq!(c1.interval_days, 1);
    assert_eq!(c1.due_epoch_day, 11);

    let c2 = sm2_next(c1, Sm2Quality::Good, 11)?;
    assert_eq!(c2.repetitions, 2);
    assert_eq!(c2.interval_days, 6);

    let c_reset = sm2_next(c2, Sm2Quality::WrongFamiliar, 17)?;
    assert_eq!(c_reset.repetitions, 0);
    assert_eq!(c_reset.interval_days, 1);
    Ok(())
}

#[test]
fn engine_picker_bots_and_maia3_masking() -> Result<(), AppError> {
    assert_eq!(elo_presets(true), &[600, 1000, 1300, 1600, 2000, 2300, 2600]);
    assert_eq!(elo_presets(false), &[500, 1000, 1350, 1600, 2000, 2500, 3000]);

    // Badge label never contains numeric Elo digits
    let maia_badge = format_engine_badge(EngineKind::Maia3);
    assert_eq!(maia_badge.label, "Maia-3");
    assert!(maia_badge.is_neural_human_imitation);
    assert!(!maia_badge.label.contains("600"));
    let sf_badge = format_engine_badge(EngineKind::Stockfish19);
    assert_eq!(sf_badge.label, "Stockfish 19");
    assert!(!sf_badge.is_neural_human_imitation);

    // Slider & clamp mapping
    assert_eq!(clamp_maia3_elo(250), 600);
    assert_eq!(clamp_maia3_elo(3000), 2600);
    assert!(StrengthSelection::Max.normalize(EngineKind::Maia3).is_err());
    assert_eq!(
        StrengthSelection::Max.normalize(EngineKind::Stockfish19)?,
        StrengthSelection::Max
    );
    assert_eq!(
        StrengthSelection::Elo(100).normalize(EngineKind::Stockfish19)?,
        StrengthSelection::Elo(250)
    );

    // 12 unique original bots
    assert_eq!(PARLOR_BOTS.len(), 12);
    let ids: BTreeSet<&str> = PARLOR_BOTS.iter().map(|b| b.id).collect();
    assert_eq!(ids.len(), 12);

    // Maia-3 legal-move masking + deterministic seeded sampling
    let start = Chess::default();
    let e4 = parse_san_move(&start, "e4")?;
    let d4 = parse_san_move(&start, "d4")?;
    let illegal_pos = parse_fen_strict("4k3/8/8/8/8/8/8/4K2R w K - 0 1")?;
    let illegal_move = parse_san_move(&illegal_pos, "O-O")?;

    let cands = [
        Maia3MoveCandidate {
            mv: illegal_move,
            logit: 999.0, // MUST be masked out
        },
        Maia3MoveCandidate { mv: e4, logit: 2.0 },
        Maia3MoveCandidate { mv: d4, logit: 1.5 },
    ];
    let greedy = Maia3SamplingConfig::new(1500, 0.0)?;
    let mut rng_a = SeededRng::new(42);
    assert_eq!(mask_and_sample_maia3(&start, &cands, greedy, &mut rng_a)?, e4);

    // Deterministic temperature sampling
    let warm = Maia3SamplingConfig::new(1500, 1.0)?;
    let mut rng1 = SeededRng::new(12345);
    let mut rng2 = SeededRng::new(12345);
    assert_eq!(
        mask_and_sample_maia3(&start, &cands, warm, &mut rng1)?,
        mask_and_sample_maia3(&start, &cands, warm, &mut rng2)?
    );

    // All-illegal candidate slice fails closed
    assert_eq!(
        mask_and_sample_maia3(
            &start,
            &[Maia3MoveCandidate {
                mv: illegal_move,
                logit: 10.0
            }],
            greedy,
            &mut rng_a
        )
        .err()
        .map(|e| e.code),
        Some(ErrorCode::InvalidPolicyOutput)
    );

    // History window evicts oldest frame
    let mut win = Maia3HistoryWindow::new(2);
    win.push(start.clone());
    win.push(start.clone());
    win.push(illegal_pos);
    assert_eq!(win.len(), 2);
    Ok(())
}
