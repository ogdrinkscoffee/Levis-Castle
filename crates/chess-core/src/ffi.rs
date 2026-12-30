//! Opt-in UniFFI (`0.33.0`) boundary seam for Android Kotlin bindings (`ACT-070`).
//!
//! Compiled ONLY when `--features uniffi` is enabled so pure Rust core builds and
//! unit tests stay fast and dependency-minimal. Pairs directly with
//! `apps/android/app/src/main/kotlin/com/leviscastle/data/core/ChessCoreClient.kt`.
//!
//! Expected UniFFI namespace / generated Kotlin entrypoints (verify exact proc-macro exports
//! on local `cargo build -p chess-core --features uniffi` + `uniffi-bindgen` pass):
//! - `create_session(initial_fen: Option<String>) -> Result<u64, CoreFfiError>`
//! - `release_session(session_handle: u64)`
//! - `snapshot_session(session_handle: u64) -> Result<String, CoreFfiError>`
//! - `apply_move(session_handle: u64, input: String) -> Result<String, CoreFfiError>`
//! - `undo_move(session_handle: u64) -> Result<String, CoreFfiError>`
//! - `claim_draw(session_handle: u64) -> Result<String, CoreFfiError>`
//! - `validate_board_editor_fen(fen: String) -> Result<String, CoreFfiError>`
//! - `parse_pgn_strict(pgn_text: String) -> Result<String, CoreFfiError>`
//! - `export_pgn(initial_fen: String, moves_uci_json: String, white: String, black: String, result: String) -> Result<String, CoreFfiError>`
//! - `evaluate_flag_draw(fen: String, flagging_white: bool) -> Result<String, CoreFfiError>`
//! - `update_glicko2(rating: f64, rd: f64, volatility: f64, opponent_rating: f64, score: f64) -> Result<String, CoreFfiError>`
//! - `sm2_next(reps: u32, interval: u32, ease: f64, due_day: i64, quality: u8, today_day: i64) -> Result<String, CoreFfiError>`
//! - `classify_move(before_cp: f64, after_cp: f64, second_cp: Option<f64>, is_book: bool, is_best: bool, is_sac: bool) -> String`
//! - `step_clock(white_ms: u64, black_ms: u64, active_white: bool, elapsed_ms: u64, kind: String, inc_ms: u64) -> String`

/// Feature marker confirming UniFFI FFI isolation is active.
pub const UNIFFI_SEAM_VERSION: &str = "0.33.0-contract";
