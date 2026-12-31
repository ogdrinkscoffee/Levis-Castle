//! 9-tier move classification (logistic win-probability curve) and SM-2 lite spaced repetition.

use crate::error::{AppError, ErrorCategory, ErrorCode};

/// Steepness constant matching standard chess win-probability logistic curves.
const WIN_PROB_K: f64 = 0.003_682_08;

/// Nine-tier parlor move classification aligned with `DESIGN.md` colorblind-safe tokens.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum MoveTier {
    /// Opening book move.
    Book,
    /// Exceptional tactical/positional sacrifice that stays winning/drawing.
    Brilliant,
    /// Strongest move in a sharp position where alternatives drop sharply.
    Great,
    /// Matches engine top choice (near-zero win-probability loss).
    Best,
    /// Very small win-probability loss (`<= 0.02`).
    Excellent,
    /// Minor win-probability loss (`<= 0.05`).
    Good,
    /// Noticeable inaccuracy (`<= 0.10`).
    Inaccuracy,
    /// Clear mistake (`<= 0.20`).
    Mistake,
    /// Serious blunder (`> 0.20`).
    Blunder,
}

impl MoveTier {
    /// Returns a human-readable sentence-case label suitable for colorblind-safe badges.
    #[must_use]
    pub const fn label(self) -> &'static str {
        match self {
            Self::Book => "Book",
            Self::Brilliant => "Brilliant",
            Self::Great => "Great",
            Self::Best => "Best",
            Self::Excellent => "Excellent",
            Self::Good => "Good",
            Self::Inaccuracy => "Inaccuracy",
            Self::Mistake => "Mistake",
            Self::Blunder => "Blunder",
        }
    }

    /// Returns a compact glyph marker paired with color so color is never the sole cue.
    #[must_use]
    pub const fn glyph(self) -> &'static str {
        match self {
            Self::Book => "B",
            Self::Brilliant => "!!",
            Self::Great => "!",
            Self::Best => "*",
            Self::Excellent => "+",
            Self::Good => "=",
            Self::Inaccuracy => "?!",
            Self::Mistake => "?",
            Self::Blunder => "??",
        }
    }
}

/// Output of classifying a played move against engine evaluations.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MoveClassification {
    /// Assigned move tier.
    pub tier: MoveTier,
    /// Win probability before the move (`0.0..=1.0`, mover's perspective).
    pub win_prob_before: f64,
    /// Win probability after the move (`0.0..=1.0`, mover's perspective).
    pub win_prob_after: f64,
    /// Clamped non-negative win-probability drop (`0.0..=1.0`).
    pub win_prob_loss: f64,
}

/// Converts a centipawn evaluation (from the side-to-move's perspective) into a win probability.
#[must_use]
pub fn win_probability_from_cp(centipawns: f64) -> f64 {
    if !centipawns.is_finite() {
        return if centipawns.is_sign_positive() {
            1.0
        } else {
            0.0
        };
    }
    1.0 / (1.0 + (-WIN_PROB_K * centipawns).exp())
}

/// Classifies a single move into one of the 9 [`MoveTier`] levels.
///
/// Arguments:
/// - `eval_before_cp`: evaluation before the move (mover's perspective).
/// - `eval_after_cp`: evaluation after the move (mover's perspective).
/// - `second_best_cp`: optional evaluation of the second-best legal move (mover's perspective)
///   used to detect `Great` moves in sharp positions.
/// - `is_book`: whether the move matches an opening book line.
/// - `is_best_move`: whether the move equals the engine's top choice.
/// - `is_piece_sacrifice`: whether the move intentionally sacrifices material.
#[must_use]
pub fn classify_move(
    eval_before_cp: f64,
    eval_after_cp: f64,
    second_best_cp: Option<f64>,
    is_book: bool,
    is_best_move: bool,
    is_piece_sacrifice: bool,
) -> MoveClassification {
    let win_prob_before = win_probability_from_cp(eval_before_cp);
    let win_prob_after = win_probability_from_cp(eval_after_cp);
    let win_prob_loss = (win_prob_before - win_prob_after).max(0.0);

    let tier = if is_book {
        MoveTier::Book
    } else if is_piece_sacrifice && is_best_move && win_prob_after >= 0.45 && win_prob_loss <= 0.03 {
        MoveTier::Brilliant
    } else if is_best_move
        && let Some(second_cp) = second_best_cp
        && (win_prob_after - win_probability_from_cp(second_cp)) >= 0.12
    {
        MoveTier::Great
    } else if is_best_move || win_prob_loss <= 0.005 {
        MoveTier::Best
    } else if win_prob_loss <= 0.02 {
        MoveTier::Excellent
    } else if win_prob_loss <= 0.05 {
        MoveTier::Good
    } else if win_prob_loss <= 0.10 {
        MoveTier::Inaccuracy
    } else if win_prob_loss <= 0.20 {
        MoveTier::Mistake
    } else {
        MoveTier::Blunder
    };

    MoveClassification {
        tier,
        win_prob_before,
        win_prob_after,
        win_prob_loss,
    }
}

/// Recall quality rating for SM-2 lite opening-line spaced repetition (`0..=5`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Sm2Quality {
    /// Complete blackout (0).
    Blackout = 0,
    /// Incorrect response; remembered after hint (1).
    WrongWithHint = 1,
    /// Incorrect response; felt familiar (2).
    WrongFamiliar = 2,
    /// Correct with serious difficulty (3).
    Hard = 3,
    /// Correct after brief hesitation (4).
    Good = 4,
    /// Instant, confident recall (5).
    Perfect = 5,
}

/// Scheduling state for a single opening-repertoire card.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sm2Card {
    /// Successful consecutive reviews.
    pub repetitions: u32,
    /// Days until next scheduled review.
    pub interval_days: u32,
    /// Easiness factor (bounded below at `1.3`).
    pub ease_factor: f64,
    /// Next due local calendar epoch day.
    pub due_epoch_day: i64,
}

impl Default for Sm2Card {
    fn default() -> Self {
        Self {
            repetitions: 0,
            interval_days: 0,
            ease_factor: 2.5,
            due_epoch_day: 0,
        }
    }
}

/// Computes the next SM-2 lite scheduling state after a review on `today_epoch_day`.
pub fn sm2_next(
    card: Sm2Card,
    quality: Sm2Quality,
    today_epoch_day: i64,
) -> Result<Sm2Card, AppError> {
    if !card.ease_factor.is_finite() || card.ease_factor < 1.3 {
        return Err(AppError::new(
            ErrorCode::InvalidRatingParameter,
            ErrorCategory::DomainMath,
            "Spaced-repetition ease factor must be at least 1.3.",
            false,
            "invalid SM-2 ease_factor",
        ));
    }

    let q = f64::from(quality as u8);
    let delta_ef = 0.1 - (5.0 - q) * (0.08 + (5.0 - q) * 0.02);
    let new_ease = (card.ease_factor + delta_ef).max(1.3);

    let (new_reps, new_interval) = if (quality as u8) < 3 {
        (0, 1)
    } else {
        let interval = match card.repetitions {
            0 => 1,
            1 => 6,
            _ => (f64::from(card.interval_days.max(1)) * new_ease).round() as u32,
        };
        (card.repetitions.saturating_add(1), interval.max(1))
    };

    Ok(Sm2Card {
        repetitions: new_reps,
        interval_days: new_interval,
        ease_factor: new_ease,
        due_epoch_day: today_epoch_day.saturating_add(i64::from(new_interval)),
    })
}

/// Game phase bucket for phase-by-phase accuracy reporting.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum GamePhase {
    /// Early opening moves (plies 0..20 with plenty of material).
    Opening,
    /// Complex middlegame battle.
    Middlegame,
    /// Reduced-material endgame (non-king pieces totaling `<= 14` points per side avg).
    Endgame,
}

/// Input sample for computing multi-phase accuracy and estimated game strength.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ReviewedMoveSample {
    /// Zero-based half-move index.
    pub ply: usize,
    /// True when played by White.
    pub is_white: bool,
    /// Phase label determined from board material and ply.
    pub phase: GamePhase,
    /// Non-negative centipawn loss (clamped).
    pub cp_loss: f64,
    /// Win-probability drop (`0.0..=1.0`).
    pub win_prob_loss: f64,
}

/// Per-phase accuracy and average centipawn loss summary.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PhaseAccuracySummary {
    /// Number of moves sampled in this phase.
    pub move_count: usize,
    /// Average centipawn loss.
    pub acpl: f64,
    /// Percentage accuracy (`0.0..=100.0`).
    pub accuracy: f64,
}

/// Complete game accuracy breakdown by phase plus rough estimated playing strength.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct GameAccuracyReport {
    /// Overall accuracy across all moves (`0.0..=100.0`).
    pub overall_accuracy: f64,
    /// Overall average centipawn loss.
    pub overall_acpl: f64,
    /// Rough performance Elo estimate derived from ACPL (`400..=3000`).
    pub estimated_elo: u16,
    /// Opening phase summary.
    pub opening: PhaseAccuracySummary,
    /// Middlegame phase summary.
    pub middlegame: PhaseAccuracySummary,
    /// Endgame phase summary.
    pub endgame: PhaseAccuracySummary,
}

/// Estimates game phase from move number and total non-king material points on the board.
#[must_use]
pub const fn detect_game_phase(ply: usize, total_non_king_material: u32) -> GamePhase {
    if total_non_king_material <= 24 {
        GamePhase::Endgame
    } else if ply < 20 {
        GamePhase::Opening
    } else {
        GamePhase::Middlegame
    }
}

/// Computes overall and per-phase accuracy, ACPL, and estimated strength for one side.
#[must_use]
pub fn compute_phase_accuracy_report(samples: &[ReviewedMoveSample]) -> GameAccuracyReport {
    let summarize = |iter: Vec<&ReviewedMoveSample>| -> PhaseAccuracySummary {
        if iter.is_empty() {
            return PhaseAccuracySummary {
                move_count: 0,
                acpl: 0.0,
                accuracy: 0.0,
            };
        }
        let count = iter.len();
        let sum_cp: f64 = iter.iter().map(|s| s.cp_loss.max(0.0).min(1500.0)).sum();
        let sum_acc: f64 = iter
            .iter()
            .map(|s| (103.1668 * (-4.0 * s.win_prob_loss.max(0.0)).exp() - 3.1668).clamp(0.0, 100.0))
            .sum();
        PhaseAccuracySummary {
            move_count: count,
            acpl: sum_cp / (count as f64),
            accuracy: (sum_acc / (count as f64)).clamp(0.0, 100.0),
        }
    };

    let all = summarize(samples.iter().collect());
    let opening = summarize(
        samples
            .iter()
            .filter(|s| s.phase == GamePhase::Opening)
            .collect(),
    );
    let middlegame = summarize(
        samples
            .iter()
            .filter(|s| s.phase == GamePhase::Middlegame)
            .collect(),
    );
    let endgame = summarize(
        samples
            .iter()
            .filter(|s| s.phase == GamePhase::Endgame)
            .collect(),
    );

    let est_raw = if all.move_count == 0 {
        1200.0
    } else {
        (2850.0 - 11.5 * all.acpl.sqrt().powf(1.55)).clamp(400.0, 3000.0)
    };

    GameAccuracyReport {
        overall_accuracy: all.accuracy,
        overall_acpl: all.acpl,
        estimated_elo: est_raw.round() as u16,
        opening,
        middlegame,
        endgame,
    }
}

