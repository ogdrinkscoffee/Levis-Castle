//! Levi's Castle pure zero-UI chess domain core (`chess-core`).
//!
//! **Strict Layer Invariant (`RULE-08`):** Zero UI (`iced`), zero DB (`rusqlite`),
//! zero ONNX (`ort`), zero network, zero subprocesses, and zero fake mocks (`RULE-03`).
//! `uniffi` bindings are isolated behind the opt-in `uniffi` Cargo feature flag.

pub mod chess960;
pub mod clock;
pub mod codec;
pub mod engine_config;
pub mod error;
#[cfg(feature = "uniffi")]
pub mod ffi;
pub mod motifs;
pub mod ratings;
pub mod review;
pub mod rules;
pub mod variation_tree;

pub use chess960::{
    CHESS960_MAX_ID, CHESS960_STANDARD_ID, chess960_back_rank, chess960_game, chess960_position,
    chess960_starting_fen, parse_chess960_fen_strict, to_chess960_fen,
};
pub use clock::{ClockOutcome, ClockState, PremoveQueue, SideClock, TimeControl, TimeControlKind};
pub use codec::{
    MAX_FEN_LEN, MAX_MOVES_PER_GAME, MAX_PGN_BYTES, MAX_RAV_DEPTH, PgnGame, PgnNode, PgnTag,
    SevenTagRoster, export_pgn, parse_fen_strict, parse_pgn, parse_san_move,
};
pub use engine_config::{
    BotDescriptor, EngineBadge, EngineKind, MAIA3_ELO_MAX, MAIA3_ELO_MIN, Maia3HistoryWindow,
    Maia3MoveCandidate, Maia3SamplingConfig, PARLOR_BOTS, STOCKFISH_ELO_MAX, STOCKFISH_ELO_MIN,
    SeededRng, StrengthSelection, clamp_maia3_elo, elo_presets, format_engine_badge,
    mask_and_sample_maia3,
};
pub use error::{AppError, BotId, ErrorCategory, ErrorCode, GameId, OpeningLineId, PackId, PuzzleId};
pub use motifs::{MoveExplanation, TacticalMotif, classify_tactical_motifs};
pub use ratings::{DailyStreak, Glicko2Rating, MatchOutcome, update_glicko2};
pub use review::{
    GameAccuracyReport, GamePhase, MoveClassification, MoveTier, PhaseAccuracySummary,
    ReviewedMoveSample, Sm2Card, Sm2Quality, classify_move, compute_phase_accuracy_report,
    detect_game_phase, sm2_next, win_probability_from_cp,
};
pub use rules::{DrawReason, GameOutcome, GameState, validate_board_editor_fen};
pub use variation_tree::{
    VariationPath, attach_comment, attach_nag, export_annotated_pgn, format_move_annotation_tag,
    insert_variation_move,
};

/// Semantic milestone identifier for the pure domain core.
pub const CRATE_MILESTONE: &str = "M6";
