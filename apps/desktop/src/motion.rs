//! Strictly 2D parlor choreography & reduced-motion controller (`DESIGN.md` §5).
//!
//! Honors OS `prefers_reduced_motion`, Low Battery Mode, and user `AnimationSpeed`
//! setting — automatically collapsing all animation durations to `0ms` static highlights.
//! Defeated King tilt always takes precedence over check tremor.

use std::time::Duration;

/// User-selectable animation pace.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum AnimationSpeed {
    /// Standard calm parlor motion (`120–320ms`).
    #[default]
    Normal,
    /// Snappy motion (`60–160ms`).
    Fast,
    /// Zero-motion static highlights (`0ms`).
    Instant,
}

/// Active motion preference snapshot combining user setting and OS overrides.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct MotionPreferences {
    /// User-selected animation speed.
    pub speed: AnimationSpeed,
    /// OS `prefers-reduced-motion` / reduced-animator-scale flag.
    pub os_reduced_motion: bool,
    /// Low Battery / power-saver mode flag.
    pub low_battery_mode: bool,
}

impl MotionPreferences {
    /// Returns `true` when all non-essential motion must collapse to `0ms` static state.
    #[must_use]
    pub const fn is_static(&self) -> bool {
        self.os_reduced_motion
            || self.low_battery_mode
            || matches!(self.speed, AnimationSpeed::Instant)
    }

    /// Resolves duration for a named choreography beat.
    #[must_use]
    pub const fn duration_for(&self, effect: ChoreographyEffect) -> Duration {
        if self.is_static() {
            return Duration::ZERO;
        }
        let base_ms = effect.base_duration_ms();
        let ms = match self.speed {
            AnimationSpeed::Normal => base_ms,
            AnimationSpeed::Fast => base_ms / 2,
            AnimationSpeed::Instant => 0,
        };
        Duration::from_millis(ms)
    }
}

/// Named strictly-2D compositor-only board choreography effects.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ChoreographyEffect {
    /// FLIP move flight and settle along flat board coordinates.
    MoveFlight,
    /// Synchronized King + Rook double glide when castling.
    CastlingGlide,
    /// En passant sweep capture transition.
    EnPassantSweep,
    /// Soft brass selection aura around active square.
    SelectionAura,
    /// Capture pop ring + micro-recoil.
    CaptureBurst,
    /// Promotion halo ring.
    PromotionHalo,
    /// Subtle horizontal tremor on checked King.
    CheckTremor,
    /// Gentle 2D tilt on defeated King after checkmate (takes precedence over `CheckTremor`).
    DefeatedKingTilt,
    /// Low-contrast warmup shimmer hairline inside zero-CLS skeletons.
    WarmupShimmer,
}

impl ChoreographyEffect {
    /// Nominal duration (ms) in `AnimationSpeed::Normal`.
    #[must_use]
    pub const fn base_duration_ms(self) -> u64 {
        match self {
            Self::MoveFlight => 200,
            Self::CastlingGlide => 260,
            Self::EnPassantSweep => 220,
            Self::SelectionAura => 120,
            Self::CaptureBurst => 180,
            Self::PromotionHalo => 320,
            Self::CheckTremor => 240,
            Self::DefeatedKingTilt => 320,
            Self::WarmupShimmer => 1_200,
        }
    }
}

/// Precedence resolver ensuring defeated King tilt overrides check tremor on checkmate.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct KingCueState {
    /// Whether the King is currently in check.
    pub in_check: bool,
    /// Whether the King has been checkmated.
    pub checkmated: bool,
}

impl KingCueState {
    /// Returns the winning visual cue effect (never plays tremor and tilt simultaneously).
    #[must_use]
    pub const fn active_effect(&self) -> Option<ChoreographyEffect> {
        if self.checkmated {
            Some(ChoreographyEffect::DefeatedKingTilt)
        } else if self.in_check {
            Some(ChoreographyEffect::CheckTremor)
        } else {
            None
        }
    }
}
