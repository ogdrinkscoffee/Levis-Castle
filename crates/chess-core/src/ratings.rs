//! Glicko-2 rating calculator and local calendar-day streak helper.
//!
//! Default rating follows Glickman (2012): `1500.0`, `RD = 350.0`, `volatility = 0.06`,
//! system constant `tau = 0.5`.

use std::f64::consts::PI;

use crate::error::{AppError, ErrorCategory, ErrorCode};

/// Default Glicko-2 rating.
pub const DEFAULT_RATING: f64 = 1500.0;
/// Default Glicko-2 rating deviation.
pub const DEFAULT_RD: f64 = 350.0;
/// Default Glicko-2 volatility.
pub const DEFAULT_VOLATILITY: f64 = 0.06;
/// Standard Glicko-2 system constant (`tau`).
pub const DEFAULT_TAU: f64 = 0.5;
/// Glicko-2 scaling factor between Elo scale and internal scale.
const GLICKO2_SCALE: f64 = 173.7178;
/// Convergence tolerance for the Illinois volatility solver.
const CONVERGENCE_EPS: f64 = 1e-6;
/// Bounded maximum iterations to guarantee termination.
const MAX_SOLVER_ITERS: usize = 64;

/// Game outcome from the rated player's perspective.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MatchOutcome {
    /// Opponent rating snapshot before the period update.
    pub opponent: Glicko2Rating,
    /// Score achieved (`1.0` win, `0.5` draw, `0.0` loss).
    pub score: f64,
}

impl MatchOutcome {
    /// Convenience constructor for a win (`1.0`).
    #[must_use]
    pub const fn win(opponent: Glicko2Rating) -> Self {
        Self {
            opponent,
            score: 1.0,
        }
    }

    /// Convenience constructor for a draw (`0.5`).
    #[must_use]
    pub const fn draw(opponent: Glicko2Rating) -> Self {
        Self {
            opponent,
            score: 0.5,
        }
    }

    /// Convenience constructor for a loss (`0.0`).
    #[must_use]
    pub const fn loss(opponent: Glicko2Rating) -> Self {
        Self {
            opponent,
            score: 0.0,
        }
    }
}

/// Glicko-2 player rating snapshot.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Glicko2Rating {
    /// Rating estimate (Elo scale).
    pub rating: f64,
    /// Rating deviation (uncertainty, Elo scale).
    pub rd: f64,
    /// Volatility (`sigma`).
    pub volatility: f64,
}

impl Default for Glicko2Rating {
    fn default() -> Self {
        Self {
            rating: DEFAULT_RATING,
            rd: DEFAULT_RD,
            volatility: DEFAULT_VOLATILITY,
        }
    }
}

impl Glicko2Rating {
    /// Constructs a validated Glicko-2 rating snapshot.
    pub fn new(rating: f64, rd: f64, volatility: f64) -> Result<Self, AppError> {
        if !rating.is_finite() || !rd.is_finite() || !volatility.is_finite() {
            return Err(AppError::new(
                ErrorCode::InvalidRatingParameter,
                ErrorCategory::DomainMath,
                "Rating values must be finite numbers.",
                false,
                "non-finite Glicko-2 input",
            ));
        }
        if rd <= 0.0 || volatility <= 0.0 {
            return Err(AppError::new(
                ErrorCode::InvalidRatingParameter,
                ErrorCategory::DomainMath,
                "Rating deviation and volatility must be greater than zero.",
                false,
                "non-positive RD or volatility",
            ));
        }
        Ok(Self {
            rating,
            rd,
            volatility,
        })
    }
}

/// Updates a player's Glicko-2 rating after a rating period of zero or more games.
pub fn update_glicko2(
    player: Glicko2Rating,
    outcomes: &[MatchOutcome],
    tau: f64,
) -> Result<Glicko2Rating, AppError> {
    if !tau.is_finite() || tau <= 0.0 {
        return Err(AppError::new(
            ErrorCode::InvalidRatingParameter,
            ErrorCategory::DomainMath,
            "System constant tau must be positive and finite.",
            false,
            "invalid Glicko-2 tau",
        ));
    }
    let _ = Glicko2Rating::new(player.rating, player.rd, player.volatility)?;

    let mu = (player.rating - DEFAULT_RATING) / GLICKO2_SCALE;
    let phi = player.rd / GLICKO2_SCALE;
    let sigma = player.volatility;

    // Step 6 (inactive period): if no games played, only RD increases via volatility.
    if outcomes.is_empty() {
        let phi_star = (phi * phi + sigma * sigma).sqrt();
        return Ok(Glicko2Rating {
            rating: player.rating,
            rd: (phi_star * GLICKO2_SCALE).min(DEFAULT_RD),
            volatility: sigma,
        });
    }

    let mut v_inv = 0.0;
    let mut delta_sum = 0.0;
    for outcome in outcomes {
        if !(0.0..=1.0).contains(&outcome.score) || !outcome.score.is_finite() {
            return Err(AppError::new(
                ErrorCode::InvalidRatingParameter,
                ErrorCategory::DomainMath,
                "Match score must be between 0.0 and 1.0.",
                false,
                "invalid Glicko-2 score",
            ));
        }
        let _ = Glicko2Rating::new(
            outcome.opponent.rating,
            outcome.opponent.rd,
            outcome.opponent.volatility,
        )?;
        let mu_j = (outcome.opponent.rating - DEFAULT_RATING) / GLICKO2_SCALE;
        let phi_j = outcome.opponent.rd / GLICKO2_SCALE;
        let g = g_fn(phi_j);
        let e = e_fn(mu, mu_j, phi_j);
        v_inv += g * g * e * (1.0 - e);
        delta_sum += g * (outcome.score - e);
    }

    if v_inv <= f64::EPSILON {
        return Err(AppError::new(
            ErrorCode::InvalidRatingParameter,
            ErrorCategory::DomainMath,
            "Rating update could not converge for the supplied opponents.",
            false,
            "zero Glicko-2 inverse variance",
        ));
    }

    let v = 1.0 / v_inv;
    let delta = v * delta_sum;

    let a = (sigma * sigma).ln();
    let tau_sq = tau * tau;
    let f = |x: f64| -> f64 {
        let exp_x = x.exp();
        let denom = phi * phi + v + exp_x;
        let left = exp_x * (delta * delta - phi * phi - v - exp_x) / (2.0 * denom * denom);
        let right = (x - a) / tau_sq;
        left - right
    };

    let mut bound_a = a;
    let mut bound_b = if delta * delta > phi * phi + v {
        (delta * delta - phi * phi - v).ln()
    } else {
        let mut k = 1.0;
        let mut candidate = a - k * tau;
        while f(candidate) < 0.0 && k < (MAX_SOLVER_ITERS as f64) {
            k += 1.0;
            candidate = a - k * tau;
        }
        candidate
    };

    let mut fa = f(bound_a);
    let mut fb = f(bound_b);

    let mut iters = 0usize;
    while (bound_b - bound_a).abs() > CONVERGENCE_EPS && iters < MAX_SOLVER_ITERS {
        let c = bound_a + (bound_a - bound_b) * fa / (fb - fa);
        let fc = f(c);
        if fc * fb <= 0.0 {
            bound_a = bound_b;
            fa = fb;
        } else {
            fa *= 0.5;
        }
        bound_b = c;
        fb = fc;
        iters += 1;
    }

    let new_sigma = (bound_a / 2.0).exp();
    let phi_star = (phi * phi + new_sigma * new_sigma).sqrt();
    let new_phi = 1.0 / (1.0 / (phi_star * phi_star) + 1.0 / v).sqrt();
    let new_mu = mu + new_phi * new_phi * delta_sum;

    Ok(Glicko2Rating {
        rating: DEFAULT_RATING + GLICKO2_SCALE * new_mu,
        rd: GLICKO2_SCALE * new_phi,
        volatility: new_sigma,
    })
}

fn g_fn(phi: f64) -> f64 {
    1.0 / (1.0 + 3.0 * phi * phi / (PI * PI)).sqrt()
}

fn e_fn(mu: f64, mu_j: f64, phi_j: f64) -> f64 {
    1.0 / (1.0 + (-g_fn(phi_j) * (mu - mu_j)).exp())
}

/// Pure local calendar-day daily streak tracker (`epoch_day` = days since local epoch).
///
/// Decoupled from system clocks so callers pass the user's local calendar day integer,
/// keeping domain logic completely deterministic across timezones and DST shifts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct DailyStreak {
    /// Current consecutive active days.
    pub current: u32,
    /// Highest consecutive active days recorded.
    pub longest: u32,
    /// Local calendar day index of the last recorded completion.
    pub last_day: Option<i64>,
}

impl DailyStreak {
    /// Records activity on `local_epoch_day` and returns the updated streak.
    pub fn record_day(&mut self, local_epoch_day: i64) {
        match self.last_day {
            None => {
                self.current = 1;
                self.longest = self.longest.max(1);
                self.last_day = Some(local_epoch_day);
            }
            Some(prev) if local_epoch_day == prev => {
                // Same calendar day: idempotent.
            }
            Some(prev) if local_epoch_day == prev.saturating_add(1) => {
                self.current = self.current.saturating_add(1);
                self.longest = self.longest.max(self.current);
                self.last_day = Some(local_epoch_day);
            }
            Some(prev) if local_epoch_day > prev.saturating_add(1) => {
                self.current = 1;
                self.longest = self.longest.max(1);
                self.last_day = Some(local_epoch_day);
            }
            Some(_) => {
                // Backdated / clock skew backward: do not corrupt current streak.
            }
        }
    }

    /// Returns the active streak as of `today_epoch_day` (`0` if more than 1 day elapsed).
    #[must_use]
    pub fn effective_streak(&self, today_epoch_day: i64) -> u32 {
        match self.last_day {
            Some(prev) if today_epoch_day <= prev.saturating_add(1) => self.current,
            _ => 0,
        }
    }
}
