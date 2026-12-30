//! Chess rules, position transitions, draw detection, and strict Board Editor FEN validation.
//!
//! Powered by `shakmaty = "0.31.0"` with zero panicking calls on untrusted inputs.

use std::collections::BTreeMap;

use shakmaty::fen::Fen;
use shakmaty::zobrist::{Zobrist64, ZobristHash};
use shakmaty::{
    CastlingMode, Chess, Color, EnPassantMode, FromSetup, Move, MoveList, Position, Rank, Role,
    Setup,
};

use crate::error::{AppError, ErrorCategory, ErrorCode};

/// Hard maximum byte length accepted for any FEN string (`RULE-07`).
pub const MAX_FEN_LEN: usize = 128;

/// Reason a game ended in a draw.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum DrawReason {
    /// Side to move has no legal moves and is not in check.
    Stalemate,
    /// Neither side has sufficient mating material.
    InsufficientMaterial,
    /// Same position occurred three times (claimable draw).
    ThreefoldRepetition,
    /// Same position occurred five times (automatic draw).
    FivefoldRepetition,
    /// Fifty full moves (100 half-moves) elapsed with no pawn move or capture (claimable draw).
    FiftyMoveRule,
    /// Seventy-five full moves (150 half-moves) elapsed with no pawn move or capture (automatic draw).
    SeventyFiveMoveRule,
}

/// Terminal or ongoing state of a chess game.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum GameOutcome {
    /// Game is still in progress.
    Ongoing,
    /// Indicated color delivered checkmate and won.
    Checkmate {
        /// Winning side.
        winner: Color,
    },
    /// Game is drawn by rule.
    Draw {
        /// Specific draw rule triggered.
        reason: DrawReason,
    },
}

/// Stateful chess game tracking move history and Zobrist repetition counts.
#[derive(Debug, Clone)]
pub struct GameState {
    initial_position: Chess,
    position: Chess,
    history: Vec<HistoryEntry>,
    zobrist_counts: BTreeMap<u64, u16>,
}

#[derive(Debug, Clone)]
struct HistoryEntry {
    prev_position: Chess,
    played_move: Move,
    next_hash: u64,
}

impl Default for GameState {
    fn default() -> Self {
        Self::new()
    }
}

impl GameState {
    /// Starts a new standard chess game from the initial position.
    #[must_use]
    pub fn new() -> Self {
        Self::from_position(Chess::default())
    }

    /// Creates a game starting from a validated [`Chess`] position.
    #[must_use]
    pub fn from_position(position: Chess) -> Self {
        let hash = position_zobrist_u64(&position);
        let mut zobrist_counts = BTreeMap::new();
        zobrist_counts.insert(hash, 1);
        Self {
            initial_position: position.clone(),
            position,
            history: Vec::new(),
            zobrist_counts,
        }
    }

    /// Builds a game from a strictly validated Board Editor FEN string.
    pub fn from_fen_strict(fen: &str) -> Result<Self, AppError> {
        let pos = validate_board_editor_fen(fen)?;
        Ok(Self::from_position(pos))
    }

    /// Returns a reference to the current position.
    #[must_use]
    pub fn position(&self) -> &Chess {
        &self.position
    }

    /// Returns a reference to the initial starting position.
    #[must_use]
    pub fn initial_position(&self) -> &Chess {
        &self.initial_position
    }

    /// Returns the side to move.
    #[must_use]
    pub fn turn(&self) -> Color {
        self.position.turn()
    }

    /// Returns the number of plies (half-moves) played since the initial position.
    #[must_use]
    pub fn ply_count(&self) -> usize {
        self.history.len()
    }

    /// Returns the played move sequence in order.
    #[must_use]
    pub fn moves(&self) -> Vec<Move> {
        self.history.iter().map(|e| e.played_move).collect()
    }

    /// Returns the Zobrist hash of the current position.
    #[must_use]
    pub fn current_zobrist(&self) -> u64 {
        position_zobrist_u64(&self.position)
    }

    /// Returns how many times the current position has occurred in this game.
    #[must_use]
    pub fn current_repetition_count(&self) -> u16 {
        let hash = self.current_zobrist();
        self.zobrist_counts.get(&hash).copied().unwrap_or(0)
    }

    /// Encodes the current position as a standard FEN string.
    #[must_use]
    pub fn to_fen(&self) -> String {
        Fen::from_position(&self.position, EnPassantMode::Legal).to_string()
    }

    /// Lists all legal moves for the current side to move.
    #[must_use]
    pub fn legal_moves(&self) -> MoveList {
        self.position.legal_moves()
    }

    /// Returns `true` if the side to move is currently in check.
    #[must_use]
    pub fn is_check(&self) -> bool {
        self.position.is_check()
    }

    /// Returns `true` if the given move is legal in the current position.
    #[must_use]
    pub fn is_legal_move(&self, mv: Move) -> bool {
        self.position.is_legal(mv)
    }

    /// Applies a legal move, updating history and Zobrist repetition counts.
    pub fn apply_move(&mut self, mv: Move) -> Result<GameOutcome, AppError> {
        if !self.position.is_legal(mv) {
            return Err(AppError::new(
                ErrorCode::InvalidMove,
                ErrorCategory::RuleViolation,
                "That move is not legal in the current position.",
                false,
                "illegal move passed to GameState::apply_move",
            ));
        }

        let prev_position = self.position.clone();
        let next_position = prev_position.clone().play(mv).map_err(|_| {
            AppError::new(
                ErrorCode::InvalidMove,
                ErrorCategory::RuleViolation,
                "That move could not be applied to the board.",
                false,
                "shakmaty play failed after is_legal check",
            )
        })?;

        let next_hash = position_zobrist_u64(&next_position);
        let entry = self.zobrist_counts.entry(next_hash).or_insert(0);
        *entry = entry.saturating_add(1);

        self.history.push(HistoryEntry {
            prev_position,
            played_move: mv,
            next_hash,
        });
        self.position = next_position;

        Ok(self.outcome())
    }

    /// Undoes the most recently played move and restores Zobrist counts.
    pub fn undo_move(&mut self) -> Result<Move, AppError> {
        let entry = self.history.pop().ok_or_else(|| {
            AppError::new(
                ErrorCode::EmptyHistory,
                ErrorCategory::RuleViolation,
                "There are no moves left to take back.",
                false,
                "undo_move called on empty history",
            )
        })?;

        if let Some(count) = self.zobrist_counts.get_mut(&entry.next_hash) {
            if *count <= 1 {
                self.zobrist_counts.remove(&entry.next_hash);
            } else {
                *count -= 1;
            }
        }
        self.position = entry.prev_position;
        Ok(entry.played_move)
    }

    /// Evaluates automatic terminal outcomes (checkmate, stalemate, insufficient material,
    /// fivefold repetition, and 75-move rule).
    #[must_use]
    pub fn outcome(&self) -> GameOutcome {
        if self.position.is_checkmate() {
            return GameOutcome::Checkmate {
                winner: !self.position.turn(),
            };
        }
        if self.position.is_stalemate() {
            return GameOutcome::Draw {
                reason: DrawReason::Stalemate,
            };
        }
        if self.position.is_insufficient_material() {
            return GameOutcome::Draw {
                reason: DrawReason::InsufficientMaterial,
            };
        }
        if self.current_repetition_count() >= 5 {
            return GameOutcome::Draw {
                reason: DrawReason::FivefoldRepetition,
            };
        }
        if self.position.halfmoves() >= 150 {
            return GameOutcome::Draw {
                reason: DrawReason::SeventyFiveMoveRule,
            };
        }
        GameOutcome::Ongoing
    }

    /// Returns any claimable draw currently available (`ThreefoldRepetition` or `FiftyMoveRule`).
    #[must_use]
    pub fn claimable_draw(&self) -> Option<DrawReason> {
        if self.current_repetition_count() >= 3 {
            return Some(DrawReason::ThreefoldRepetition);
        }
        if self.position.halfmoves() >= 100 {
            return Some(DrawReason::FiftyMoveRule);
        }
        None
    }

    /// Returns `true` if the side indicated has insufficient material to force checkmate.
    #[must_use]
    pub fn is_insufficient_material(&self) -> bool {
        self.position.is_insufficient_material()
    }
}

/// Computes a deterministic 64-bit Zobrist hash for repetition tracking.
#[must_use]
pub fn position_zobrist_u64(position: &Chess) -> u64 {
    let hash: Zobrist64 = position.zobrist_hash(EnPassantMode::Legal);
    hash.0
}

/// Strictly validates a FEN string for the Board Editor and untrusted imports (`RULE-07`).
///
/// Checks enforced:
/// - Non-empty, `<= 128` bytes, no NUL or control characters
/// - Exactly one White King and one Black King
/// - No pawns on rank 1 or rank 8
/// - Non-active side is NOT in check
/// - Valid castling rights and en passant square
pub fn validate_board_editor_fen(raw: &str) -> Result<Chess, AppError> {
    if raw.contains('\0') || raw.chars().any(char::is_control) {
        return Err(AppError::new(
            ErrorCode::InvalidEncoding,
            ErrorCategory::Validation,
            "FEN string contains unsupported control characters.",
            false,
            "NUL or control byte in FEN",
        ));
    }

    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            "Enter a FEN position before validating.",
            false,
            "empty FEN string",
        ));
    }

    if trimmed.len() > MAX_FEN_LEN {
        return Err(AppError::new(
            ErrorCode::InputTooLarge,
            ErrorCategory::Validation,
            "FEN string exceeds the 128-character limit.",
            false,
            "FEN length exceeded MAX_FEN_LEN",
        ));
    }

    let fen: Fen = trimmed.parse().map_err(|_| {
        AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            "FEN syntax is invalid. Check piece placement, turn, castling, and counters.",
            false,
            "shakmaty Fen::from_str failed",
        )
    })?;

    let setup: Setup = fen.into_setup();
    let board = &setup.board;

    let white_kings = board.by_color(Color::White) & board.by_role(Role::King);
    let black_kings = board.by_color(Color::Black) & board.by_role(Role::King);
    if white_kings.count() != 1 || black_kings.count() != 1 {
        return Err(AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            "Position must contain exactly one White King and one Black King.",
            false,
            "invalid king count in Board Editor FEN",
        ));
    }

    let pawns = board.by_role(Role::Pawn);
    let back_ranks = Rank::First.bitboard() | Rank::Eighth.bitboard();
    if (pawns & back_ranks).any() {
        return Err(AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            "Pawns cannot occupy rank 1 or rank 8.",
            false,
            "pawn on back rank in Board Editor FEN",
        ));
    }

    // Validate opponent-not-in-check, castling rights, and en passant legality via shakmaty.
    let pos: Chess = Chess::from_setup(setup, CastlingMode::Standard).map_err(|err| {
        let user_msg = describe_position_error(&err.to_string());
        AppError::new(
            ErrorCode::InvalidFen,
            ErrorCategory::Validation,
            user_msg,
            false,
            "shakmaty Chess::from_setup rejected FEN",
        )
    })?;

    Ok(pos)
}

fn describe_position_error(detail: &str) -> &'static str {
    let lower = detail.to_ascii_lowercase();
    if lower.contains("opposite") || lower.contains("check") {
        "The side not to move cannot already be in check."
    } else if lower.contains("castl") {
        "Castling rights do not match the king and rook positions."
    } else if lower.contains("passant") {
        "The en passant target square is not valid for this position."
    } else if lower.contains("king") {
        "Position must contain exactly one White King and one Black King."
    } else if lower.contains("pawn") {
        "Pawns cannot occupy rank 1 or rank 8."
    } else {
        "Position violates standard chess legality rules."
    }
}
