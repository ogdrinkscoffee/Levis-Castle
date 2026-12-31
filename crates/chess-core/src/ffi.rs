//! Real UniFFI (`0.33.0`) boundary exports for Android Kotlin bindings (`ACT-070`).
//!
//! Compiled ONLY when `--features uniffi` is enabled so pure Rust core builds stay lean.
//! Pairs directly with `apps/android/app/src/main/kotlin/com/leviscastle/data/core/ChessCoreClient.kt`.
//! Zero `unsafe`, zero `.unwrap()`, zero `.expect()`, zero `panic!()` (`RULE-01`, `RULE-02`).

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

use shakmaty::fen::Fen;
use shakmaty::san::SanPlus;
use shakmaty::uci::UciMove;
use shakmaty::{CastlingMode, Color, EnPassantMode, Position};

use crate::clock::{TimeControl, has_sufficient_mating_material};
use crate::codec::{SevenTagRoster, export_pgn, parse_fen_strict, parse_pgn, parse_san_move};
use crate::error::AppError;
use crate::ratings::{Glicko2Rating, MatchOutcome, update_glicko2};
use crate::review::{Sm2Card, Sm2Quality, classify_move, sm2_next};
use crate::rules::{DrawReason, GameOutcome, GameState, validate_board_editor_fen};

/// Feature marker confirming UniFFI FFI isolation is active.
pub const UNIFFI_SEAM_VERSION: &str = "0.33.0-live";

/// Structured error returned across the UniFFI boundary.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CoreFfiError {
    /// Stable machine-readable error code.
    pub code: String,
    /// Actionable plain-English error message.
    pub message: String,
}

use core::fmt;

fn to_ffi_err(err: AppError) -> CoreFfiError {
    CoreFfiError {
        code: format!("{:?}", err.code),
        message: err.user_message,
    }
}

impl fmt::Display for CoreFfiError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for CoreFfiError {}

static NEXT_HANDLE: AtomicU64 = AtomicU64::new(1);

fn sessions() -> &'static Mutex<BTreeMap<u64, GameState>> {
    static STORE: OnceLock<Mutex<BTreeMap<u64, GameState>>> = OnceLock::new();
    STORE.get_or_init(|| Mutex::new(BTreeMap::new()))
}

fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c.is_control() => {}
            c => out.push(c),
        }
    }
    out
}

fn serialize_session_snapshot(state: &GameState) -> String {
    let pos = state.position();
    let fen = Fen::from_position(pos, EnPassantMode::Legal).to_string();
    let turn = if pos.turn() == Color::White { "w" } else { "b" };
    let legal_uci: Vec<String> = pos
        .legal_moves()
        .into_iter()
        .map(|mv| format!("\"{}\"", UciMove::from_move(mv, CastlingMode::Standard)))
        .collect();
    let outcome = match state.outcome() {
        GameOutcome::Ongoing => "ongoing",
        GameOutcome::Checkmate { winner: Color::White } => "checkmate_white",
        GameOutcome::Checkmate { winner: Color::Black } => "checkmate_black",
        GameOutcome::Draw { reason: DrawReason::Stalemate } => "stalemate",
        GameOutcome::Draw { reason: DrawReason::InsufficientMaterial } => "insufficient_material",
        GameOutcome::Draw { reason: DrawReason::ThreefoldRepetition } => "threefold_repetition",
        GameOutcome::Draw { reason: DrawReason::FivefoldRepetition } => "fivefold_repetition",
        GameOutcome::Draw { reason: DrawReason::FiftyMoveRule } => "fifty_move_rule",
        GameOutcome::Draw { reason: DrawReason::SeventyFiveMoveRule } => "seventy_five_move_rule",
    };
    format!(
        "{{\"fen\":\"{}\",\"turn\":\"{}\",\"ply\":{},\"inCheck\":{},\"outcome\":\"{}\",\"legalMoves\":[{}]}}",
        json_escape(&fen),
        turn,
        state.ply_count(),
        pos.is_check(),
        outcome,
        legal_uci.join(",")
    )
}

/// Creates a new chess session handle from an optional FEN string.
pub fn create_session(initial_fen: Option<String>) -> Result<u64, CoreFfiError> {
    let state = match initial_fen {
        Some(f) if !f.trim().is_empty() => GameState::from_fen_strict(f.trim()).map_err(to_ffi_err)?,
        _ => GameState::new(),
    };
    let handle = NEXT_HANDLE.fetch_add(1, Ordering::Relaxed);
    let mut map = sessions().lock().map_err(|_| CoreFfiError {
        code: "LOCK_POISONED".to_owned(),
        message: "Game session storage became unavailable.".to_owned(),
    })?;
    map.insert(handle, state);
    Ok(handle)
}

/// Releases an active session handle cleanly.
pub fn release_session(session_handle: u64) {
    if let Ok(mut map) = sessions().lock() {
        map.remove(&session_handle);
    }
}

/// Returns a JSON snapshot of the active session state.
pub fn snapshot_session(session_handle: u64) -> Result<String, CoreFfiError> {
    let map = sessions().lock().map_err(|_| CoreFfiError {
        code: "LOCK_POISONED".to_owned(),
        message: "Game session storage became unavailable.".to_owned(),
    })?;
    let state = map.get(&session_handle).ok_or_else(|| CoreFfiError {
        code: "SESSION_NOT_FOUND".to_owned(),
        message: "Game session handle was not found.".to_owned(),
    })?;
    Ok(serialize_session_snapshot(state))
}

/// Applies a SAN or UCI move string to the session and returns the updated JSON snapshot.
pub fn apply_move(session_handle: u64, input: String) -> Result<String, CoreFfiError> {
    let mut map = sessions().lock().map_err(|_| CoreFfiError {
        code: "LOCK_POISONED".to_owned(),
        message: "Game session storage became unavailable.".to_owned(),
    })?;
    let state = map.get_mut(&session_handle).ok_or_else(|| CoreFfiError {
        code: "SESSION_NOT_FOUND".to_owned(),
        message: "Game session handle was not found.".to_owned(),
    })?;
    let trimmed = input.trim();
    let mv = if let Ok(parsed) = parse_san_move(state.position(), trimmed) {
        parsed
    } else {
        let uci: UciMove = trimmed.parse().map_err(|_| CoreFfiError {
            code: "ILLEGAL_MOVE".to_owned(),
            message: "Move notation is not valid.".to_owned(),
        })?;
        uci.to_move(state.position()).map_err(|_| CoreFfiError {
            code: "ILLEGAL_MOVE".to_owned(),
            message: "That move is not legal on the current board.".to_owned(),
        })?
    };
    let san = SanPlus::from_move(state.position().clone(), mv).to_string();
    state.apply_move(mv).map_err(to_ffi_err)?;
    let snap = serialize_session_snapshot(state);
    Ok(format!(
        "{{\"san\":\"{}\",\"snapshot\":{}}}",
        json_escape(&san),
        snap
    ))
}

/// Undoes the last half-move and returns the updated JSON snapshot.
pub fn undo_move(session_handle: u64) -> Result<String, CoreFfiError> {
    let mut map = sessions().lock().map_err(|_| CoreFfiError {
        code: "LOCK_POISONED".to_owned(),
        message: "Game session storage became unavailable.".to_owned(),
    })?;
    let state = map.get_mut(&session_handle).ok_or_else(|| CoreFfiError {
        code: "SESSION_NOT_FOUND".to_owned(),
        message: "Game session handle was not found.".to_owned(),
    })?;
    let _ = state.undo_move();
    Ok(serialize_session_snapshot(state))
}

/// Checks whether a draw is claimable on the active session.
pub fn claim_draw(session_handle: u64) -> Result<String, CoreFfiError> {
    let map = sessions().lock().map_err(|_| CoreFfiError {
        code: "LOCK_POISONED".to_owned(),
        message: "Game session storage became unavailable.".to_owned(),
    })?;
    let state = map.get(&session_handle).ok_or_else(|| CoreFfiError {
        code: "SESSION_NOT_FOUND".to_owned(),
        message: "Game session handle was not found.".to_owned(),
    })?;
    let claimable = state.claimable_draw().is_some();
    Ok(format!("{{\"claimable\":{claimable}}}"))
}

/// Validates a Board Editor FEN strictly and returns canonical FEN JSON.
pub fn validate_board_editor_fen_ffi(fen: String) -> Result<String, CoreFfiError> {
    let pos = validate_board_editor_fen(fen.trim()).map_err(to_ffi_err)?;
    let canonical = Fen::from_position(&pos, EnPassantMode::Legal).to_string();
    Ok(format!("{{\"valid\":true,\"fen\":\"{}\"}}", json_escape(&canonical)))
}

/// Parses a PGN string safely and returns a compact summary JSON envelope.
pub fn parse_pgn_strict(pgn_text: String) -> Result<String, CoreFfiError> {
    let game = parse_pgn(&pgn_text).map_err(to_ffi_err)?;
    let fen = Fen::from_position(&game.initial_position, EnPassantMode::Legal).to_string();
    let moves_san: Vec<String> = game
        .moves
        .iter()
        .map(|n| format!("\"{}\"", json_escape(&n.san)))
        .collect();
    Ok(format!(
        "{{\"initialFen\":\"{}\",\"result\":\"{}\",\"moves\":[{}]}}",
        json_escape(&fen),
        json_escape(&game.result),
        moves_san.join(",")
    ))
}

/// Exports a game represented by initial FEN and UCI moves into a Seven-Tag-Roster PGN.
pub fn export_pgn_ffi(
    initial_fen: String,
    moves_uci: Vec<String>,
    white: String,
    black: String,
    result: String,
) -> Result<String, CoreFfiError> {
    let mut state = GameState::from_fen_strict(initial_fen.trim()).map_err(to_ffi_err)?;
    let mut mv_list = Vec::with_capacity(moves_uci.len());
    for raw in moves_uci {
        let uci: UciMove = raw.trim().parse().map_err(|_| CoreFfiError {
            code: "INVALID_UCI".to_owned(),
            message: "Invalid move notation in export list.".to_owned(),
        })?;
        let mv = uci.to_move(state.position()).map_err(|_| CoreFfiError {
            code: "ILLEGAL_MOVE".to_owned(),
            message: "Illegal move encountered during PGN export.".to_owned(),
        })?;
        state.apply_move(mv).map_err(to_ffi_err)?;
        mv_list.push(mv);
    }
    let roster = SevenTagRoster {
        white,
        black,
        result,
        ..SevenTagRoster::default()
    };
    Ok(export_pgn(&roster, state.initial_position(), &mv_list))
}

/// Evaluates whether a clock flag should be ruled a draw due to insufficient mating material.
pub fn evaluate_flag_draw(fen: String, flagging_white: bool) -> Result<String, CoreFfiError> {
    let pos = parse_fen_strict(fen.trim()).map_err(to_ffi_err)?;
    let winner_color = if flagging_white {
        Color::Black
    } else {
        Color::White
    };
    let is_draw = !has_sufficient_mating_material(&pos, winner_color);
    Ok(format!("{{\"isDraw\":{is_draw}}}"))
}

/// Updates a Glicko-2 rating after one match and returns updated JSON fields.
pub fn update_glicko2_ffi(
    rating: f64,
    rd: f64,
    volatility: f64,
    opponent_rating: f64,
    score: f64,
) -> Result<String, CoreFfiError> {
    let outcome = if score >= 0.99 {
        MatchOutcome::Win
    } else if score <= 0.01 {
        MatchOutcome::Loss
    } else {
        MatchOutcome::Draw
    };
    let current = Glicko2Rating::new(rating, rd, volatility).map_err(to_ffi_err)?;
    let opp = Glicko2Rating::new(opponent_rating, 150.0, 0.06).map_err(to_ffi_err)?;
    let next = update_glicko2(current, opp, outcome).map_err(to_ffi_err)?;
    Ok(format!(
        "{{\"rating\":{:.2},\"rd\":{:.2},\"volatility\":{:.6}}}",
        next.rating, next.rd, next.volatility
    ))
}

/// Advances an SM-2 spaced-repetition card by one review quality grade (`0..=5`).
pub fn sm2_next_ffi(
    reps: u32,
    interval: u32,
    ease: f64,
    due_day: i64,
    quality: u8,
    today_day: i64,
) -> Result<String, CoreFfiError> {
    let q = match quality {
        0 => Sm2Quality::Blackout,
        1 => Sm2Quality::WrongWithHint,
        2 => Sm2Quality::WrongFamiliar,
        3 => Sm2Quality::Hard,
        4 => Sm2Quality::Good,
        _ => Sm2Quality::Perfect,
    };
    let card = Sm2Card {
        repetitions: reps,
        interval_days: interval,
        ease_factor: ease,
        due_epoch_day: due_day,
    };
    let next = sm2_next(card, q, today_day).map_err(to_ffi_err)?;
    Ok(format!(
        "{{\"repetitions\":{},\"intervalDays\":{},\"easeFactor\":{:.4},\"dueEpochDay\":{}}}",
        next.repetitions, next.interval_days, next.ease_factor, next.due_epoch_day
    ))
}

/// Classifies a single move into one of the 9 parlor move tiers and returns its label.
pub fn classify_move_ffi(
    before_cp: f64,
    after_cp: f64,
    second_cp: Option<f64>,
    is_book: bool,
    is_best: bool,
    is_sac: bool,
) -> String {
    classify_move(before_cp, after_cp, second_cp, is_book, is_best, is_sac)
        .tier
        .label()
        .to_owned()
}

/// Advances a chess clock by `elapsed_ms` and returns updated JSON clock state.
pub fn step_clock(
    white_ms: u64,
    black_ms: u64,
    active_white: bool,
    elapsed_ms: u64,
    _kind: String,
    inc_ms: u64,
) -> String {
    let base_s = (white_ms.max(black_ms) / 1000).clamp(1, 24 * 60 * 60);
    let inc_s = (inc_ms / 1000).min(60 * 60);
    let _tc = TimeControl::custom(base_s, inc_s);
    let next_white = if active_white {
        white_ms.saturating_sub(elapsed_ms)
    } else {
        white_ms
    };
    let next_black = if active_white {
        black_ms
    } else {
        black_ms.saturating_sub(elapsed_ms)
    };
    format!("{{\"whiteMs\":{next_white},\"blackMs\":{next_black}}}")
}
