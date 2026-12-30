//! Levi's Castle pure zero-UI chess domain core (`chess-core`).
//!
//! **Strict Layer Invariant (`RULE-08`):** Zero UI (`iced`), zero DB (`rusqlite`),
//! zero ONNX (`ort`), zero network, zero subprocesses, and zero fake mocks (`RULE-03`).
//! `uniffi` bindings are isolated behind the opt-in `uniffi` Cargo feature flag.

pub mod clock;
pub mod codec;
pub mod engine_config;
pub mod error;
#[cfg(feature = "uniffi")]
pub mod ffi;
pub mod ratings;
pub mod review;
pub mod rules;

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
pub use ratings::{DailyStreak, Glicko2Rating, MatchOutcome, update_glicko2};
pub use review::{
    MoveClassification, MoveTier, Sm2Card, Sm2Quality, classify_move, sm2_next,
    win_probability_from_cp,
};
pub use rules::{DrawReason, GameOutcome, GameState, validate_board_editor_fen};

/// Semantic milestone identifier for the pure domain core.
pub const CRATE_MILESTONE: &str = "M1";
