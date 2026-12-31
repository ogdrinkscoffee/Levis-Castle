//! Unit tests covering Chess960, tactical motifs, variation trees, and phase accuracy.

use chess_core::{
    CHESS960_STANDARD_ID, GamePhase, PgnGame, ReviewedMoveSample, SevenTagRoster, TacticalMotif,
    attach_comment, attach_nag, chess960_starting_fen, classify_tactical_motifs,
    compute_phase_accuracy_report, detect_game_phase, export_annotated_pgn,
    format_move_annotation_tag, insert_variation_move, parse_fen_strict, parse_san_move,
};
use shakmaty::{Chess, Role};

#[test]
fn chess960_position_518_matches_standard_starting_rank() -> Result<(), chess_core::AppError> {
    let fen = chess960_starting_fen(CHESS960_STANDARD_ID)?;
    assert!(fen.starts_with("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w "));
    assert!(chess960_starting_fen(960).is_err());
    Ok(())
}

#[test]
fn tactical_motif_classifier_detects_fork_and_checkmate() -> Result<(), chess_core::AppError> {
    // Scholar's mate final move Qxf7#
    let pos = parse_fen_strict("r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4")?;
    let mv = parse_san_move(&pos, "Qxf7#")?;
    let expl = classify_tactical_motifs(&pos, mv);
    assert!(expl.motifs.contains(&TacticalMotif::Checkmate));
    assert!(!expl.summary.is_empty());

    // Classic knight fork Nc7+ hitting Ke8 and Ra8
    let fork_pos = parse_fen_strict("r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1")?;
    let fork_mv = parse_san_move(&fork_pos, "Nc7+")?;
    let fork_expl = classify_tactical_motifs(&fork_pos, fork_mv);
    assert!(fork_expl.motifs.contains(&TacticalMotif::Fork));
    assert!(fork_expl.motifs.contains(&TacticalMotif::Check));
    Ok(())
}

#[test]
fn variation_tree_branches_and_exports_annotated_pgn() -> Result<(), chess_core::AppError> {
    let mut game = PgnGame {
        tags: Vec::new(),
        leading_comments: vec!["Study opening".to_owned()],
        moves: Vec::new(),
        result: "*".to_owned(),
        initial_position: Chess::default(),
    };
    let e4 = parse_san_move(&Chess::default(), "e4")?;
    let d4 = parse_san_move(&Chess::default(), "d4")?;
    let _ = insert_variation_move(&mut game, &[], e4, Some("King's pawn".to_owned()), Some(1))?;
    let _ = insert_variation_move(&mut game, &[(0, 0)], d4, Some("Sideline".to_owned()), None)?;
    attach_comment(&mut game, 0, "Main choice")?;
    attach_nag(&mut game, 0, 1)?;
    let pgn = export_annotated_pgn(&SevenTagRoster::default(), &game);
    assert!(pgn.contains("1. e4 $1"));
    assert!(pgn.contains("(1. d4 {Sideline})"));
    assert!(format_move_annotation_tag(Some(125_000), Some(42)).is_some());
    assert_eq!(Role::Queen, Role::Queen);
    Ok(())
}

#[test]
fn phase_accuracy_report_splits_phases() {
    assert_eq!(detect_game_phase(4, 62), GamePhase::Opening);
    assert_eq!(detect_game_phase(28, 40), GamePhase::Middlegame);
    assert_eq!(detect_game_phase(46, 16), GamePhase::Endgame);
    let report = compute_phase_accuracy_report(&[
        ReviewedMoveSample {
            ply: 0,
            is_white: true,
            phase: GamePhase::Opening,
            cp_loss: 5.0,
            win_prob_loss: 0.004,
        },
        ReviewedMoveSample {
            ply: 30,
            is_white: true,
            phase: GamePhase::Middlegame,
            cp_loss: 40.0,
            win_prob_loss: 0.035,
        },
        ReviewedMoveSample {
            ply: 60,
            is_white: true,
            phase: GamePhase::Endgame,
            cp_loss: 120.0,
            win_prob_loss: 0.11,
        },
    ]);
    assert!(report.opening.accuracy > report.middlegame.accuracy);
    assert!(report.middlegame.accuracy > report.endgame.accuracy);
    assert!((400..=3000).contains(&report.estimated_elo));
}
