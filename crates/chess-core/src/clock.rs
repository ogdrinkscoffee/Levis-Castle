//! Time controls, game clocks, insufficient-material flag adjudication, and single premove queue.

use shakmaty::{Bitboard, Chess, Color, Move, Position, Role};

use crate::error::{AppError, ErrorCategory, ErrorCode};

/// High-level time control category.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum TimeControlKind {
    /// No clock countdown.
    Untimed,
    /// Bullet (< 3 minutes estimated total duration).
    Bullet,
    /// Blitz (3–9 minutes estimated total duration).
    Blitz,
    /// Rapid (10–29 minutes estimated total duration).
    Rapid,
    /// Classical (>= 30 minutes estimated total duration).
    Classical,
    /// User-defined custom base and increment.
    Custom,
}

/// Time control definition using integer milliseconds for deterministic math.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct TimeControl {
    /// Category label.
    pub kind: TimeControlKind,
    /// Initial time per side in milliseconds (`0` when untimed).
    pub base_ms: u64,
    /// Fisher increment added after each completed move in milliseconds.
    pub increment_ms: u64,
}

impl TimeControl {
    /// Untimed casual play.
    #[must_use]
    pub const fn untimed() -> Self {
        Self {
            kind: TimeControlKind::Untimed,
            base_ms: 0,
            increment_ms: 0,
        }
    }

    /// Bullet `1+0`.
    #[must_use]
    pub const fn bullet_1_0() -> Self {
        Self {
            kind: TimeControlKind::Bullet,
            base_ms: 60_000,
            increment_ms: 0,
        }
    }

    /// Bullet `2+1`.
    #[must_use]
    pub const fn bullet_2_1() -> Self {
        Self {
            kind: TimeControlKind::Bullet,
            base_ms: 120_000,
            increment_ms: 1_000,
        }
    }

    /// Blitz `3+0`.
    #[must_use]
    pub const fn blitz_3_0() -> Self {
        Self {
            kind: TimeControlKind::Blitz,
            base_ms: 180_000,
            increment_ms: 0,
        }
    }

    /// Blitz `3+2`.
    #[must_use]
    pub const fn blitz_3_2() -> Self {
        Self {
            kind: TimeControlKind::Blitz,
            base_ms: 180_000,
            increment_ms: 2_000,
        }
    }

    /// Blitz `5+0`.
    #[must_use]
    pub const fn blitz_5_0() -> Self {
        Self {
            kind: TimeControlKind::Blitz,
            base_ms: 300_000,
            increment_ms: 0,
        }
    }

    /// Rapid `10+0`.
    #[must_use]
    pub const fn rapid_10_0() -> Self {
        Self {
            kind: TimeControlKind::Rapid,
            base_ms: 600_000,
            increment_ms: 0,
        }
    }

    /// Rapid `15+10`.
    #[must_use]
    pub const fn rapid_15_10() -> Self {
        Self {
            kind: TimeControlKind::Rapid,
            base_ms: 900_000,
            increment_ms: 10_000,
        }
    }

    /// Classical `30+0`.
    #[must_use]
    pub const fn classical_30_0() -> Self {
        Self {
            kind: TimeControlKind::Classical,
            base_ms: 1_800_000,
            increment_ms: 0,
        }
    }

    /// Validates and constructs a custom time control.
    ///
    /// Rejects zero base time (use [`Self::untimed`] instead) and unreasonable durations (> 24h).
    pub fn custom(base_seconds: u64, increment_seconds: u64) -> Result<Self, AppError> {
        const MAX_BASE_SECONDS: u64 = 24 * 60 * 60;
        const MAX_INCREMENT_SECONDS: u64 = 60 * 60;
        if base_seconds == 0 || base_seconds > MAX_BASE_SECONDS {
            return Err(AppError::new(
                ErrorCode::InvalidClockConfig,
                ErrorCategory::Validation,
                "Custom base time must be between 1 second and 24 hours.",
                false,
                "custom base_seconds out of bounds",
            ));
        }
        if increment_seconds > MAX_INCREMENT_SECONDS {
            return Err(AppError::new(
                ErrorCode::InvalidClockConfig,
                ErrorCategory::Validation,
                "Custom increment cannot exceed 60 minutes.",
                false,
                "custom increment_seconds out of bounds",
            ));
        }
        Ok(Self {
            kind: TimeControlKind::Custom,
            base_ms: base_seconds.saturating_mul(1_000),
            increment_ms: increment_seconds.saturating_mul(1_000),
        })
    }

    /// Returns `true` when the game runs without clocks.
    #[must_use]
    pub const fn is_untimed(&self) -> bool {
        matches!(self.kind, TimeControlKind::Untimed)
    }
}

/// Individual player clock state.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SideClock {
    /// Remaining milliseconds.
    pub remaining_ms: u64,
    /// Fisher increment per move in milliseconds.
    pub increment_ms: u64,
}

/// Result produced when advancing a game clock.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClockOutcome {
    /// Both players still have time (or game is untimed).
    Running,
    /// The flagged side ran out of time and the opponent has mating material.
    TimeoutWin {
        /// Side that won on time.
        winner: Color,
    },
    /// The flagged side ran out of time, but the opponent lacks mating material (draw).
    TimeoutDrawInsufficientMaterial {
        /// Side whose clock hit zero.
        flagged: Color,
    },
}

/// Two-player deterministic chess clock.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClockState {
    /// Time control backing this clock.
    pub control: TimeControl,
    /// White clock state.
    pub white: SideClock,
    /// Black clock state.
    pub black: SideClock,
    /// Side whose clock is currently ticking.
    pub active: Color,
    /// Whether the clock is currently running.
    pub running: bool,
}

impl ClockState {
    /// Initializes a paused clock ready to start on White's turn.
    #[must_use]
    pub const fn new(control: TimeControl) -> Self {
        Self {
            control,
            white: SideClock {
                remaining_ms: control.base_ms,
                increment_ms: control.increment_ms,
            },
            black: SideClock {
                remaining_ms: control.base_ms,
                increment_ms: control.increment_ms,
            },
            active: Color::White,
            running: false,
        }
    }

    /// Starts the clock if the time control is timed.
    pub fn start(&mut self) {
        if !self.control.is_untimed() {
            self.running = true;
        }
    }

    /// Pauses the clock.
    pub fn pause(&mut self) {
        self.running = false;
    }

    /// Advances the active player's clock by `elapsed_ms` and adjudicates flagging.
    pub fn tick(&mut self, elapsed_ms: u64, position: &Chess) -> ClockOutcome {
        if self.control.is_untimed() || !self.running {
            return ClockOutcome::Running;
        }
        let side = self.active;
        let clock = self.clock_mut(side);
        if elapsed_ms >= clock.remaining_ms {
            clock.remaining_ms = 0;
            self.running = false;
            let opponent = !side;
            if has_sufficient_mating_material(position, opponent) {
                ClockOutcome::TimeoutWin { winner: opponent }
            } else {
                ClockOutcome::TimeoutDrawInsufficientMaterial { flagged: side }
            }
        } else {
            clock.remaining_ms -= elapsed_ms;
            ClockOutcome::Running
        }
    }

    /// Applies the Fisher increment to the active side and switches the clock to the opponent.
    pub fn complete_turn(&mut self) {
        if !self.control.is_untimed() {
            let active = self.active;
            let clock = self.clock_mut(active);
            clock.remaining_ms = clock.remaining_ms.saturating_add(clock.increment_ms);
        }
        self.active = !self.active;
    }

    /// Returns remaining milliseconds for `side`.
    #[must_use]
    pub const fn remaining_ms(&self, side: Color) -> u64 {
        match side {
            Color::White => self.white.remaining_ms,
            Color::Black => self.black.remaining_ms,
        }
    }

    fn clock_mut(&mut self, side: Color) -> &mut SideClock {
        match side {
            Color::White => &mut self.white,
            Color::Black => &mut self.black,
        }
    }
}

/// Checks strictly whether `side` has enough material to theoretically deliver checkmate.
///
/// Flag-draw rules:
/// - Returns `false` if the whole board has insufficient material (`shakmaty::Position::is_insufficient_material`).
/// - Returns `true` if `side` holds any pawn, rook, or queen.
/// - Returns `true` if `side` holds a knight + another minor piece, or bishops on **both**
///   light and dark squares.
/// - Returns `false` for lone King, lone `K+N`, lone `K+B`, or bishops restricted solely to
///   one square color (when `side` has no knights/heavier pieces).
#[must_use]
pub fn has_sufficient_mating_material(position: &Chess, side: Color) -> bool {
    if position.is_insufficient_material() {
        return false;
    }
    let board = position.board();
    let mine = board.by_color(side);
    let count = |role: Role| (mine & board.by_role(role)).count();
    if count(Role::Pawn) > 0 || count(Role::Rook) > 0 || count(Role::Queen) > 0 {
        return true;
    }
    let bishops = mine & board.by_role(Role::Bishop);
    let bishop_count = bishops.count();
    let knight_count = count(Role::Knight);
    if bishop_count + knight_count < 2 {
        return false;
    }
    if knight_count == 0 {
        let has_light = (bishops & Bitboard::LIGHT_SQUARES).any();
        let has_dark = (bishops & Bitboard::DARK_SQUARES).any();
        return has_light && has_dark;
    }
    true
}

/// Single-slot premove state machine.
///
/// Guarantees at most one premove is queued per side; automatically cleared whenever
/// the queued move becomes illegal or its origin piece is captured.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct PremoveQueue {
    queued: Option<(Color, Move)>,
}

impl PremoveQueue {
    /// Creates an empty premove queue.
    #[must_use]
    pub const fn new() -> Self {
        Self { queued: None }
    }

    /// Replaces any previously queued premove with `mv` for `owner`.
    pub fn queue(&mut self, owner: Color, mv: Move) {
        self.queued = Some((owner, mv));
    }

    /// Returns the currently queued premove, if any.
    #[must_use]
    pub const fn peek(&self) -> Option<(Color, Move)> {
        self.queued
    }

    /// Clears the queued premove manually.
    pub fn clear(&mut self) {
        self.queued = None;
    }

    /// Consumes and validates the queued premove once it becomes `owner`'s turn.
    ///
    /// Returns `Some(mv)` only when the queued piece was not captured and the move is
    /// currently legal; otherwise clears the queue and returns `None`.
    pub fn take_if_legal(&mut self, position: &Chess) -> Option<Move> {
        let (owner, mv) = self.queued?;
        if position.turn() != owner {
            return None;
        }
        // Always consume the slot once the owner's turn arrives.
        self.queued = None;
        if let Some(from) = mv.from()
            && position.board().color_at(from) != Some(owner)
        {
            return None;
        }
        if position.is_legal(mv) {
            Some(mv)
        } else {
            None
        }
    }

    /// Invalidates the queued premove if the opponent's last move captured its origin square.
    pub fn invalidate_if_captured(&mut self, opponent_move: Move) {
        if let Some((_, queued_mv)) = self.queued
            && let Some(origin) = queued_mv.from()
            && opponent_move.to() == origin
        {
            self.queued = None;
        }
    }
}
