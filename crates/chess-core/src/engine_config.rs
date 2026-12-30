//! Merged Engine Picker configuration, 12 original parlor bots, and pure Maia-3 `5m` contracts.
//!
//! No ONNX Runtime dependency is imported here; model execution lives in `engine-host` (`M2`).
//! Any upstream Maia-3 Chessformer tensor-shape details not yet verified against the official
//! checkpoint are explicitly flagged `TODO` / `Unverified`.

use std::collections::VecDeque;

use shakmaty::{Chess, Move, Position};

use crate::error::{AppError, ErrorCategory, ErrorCode};

/// Minimum Elo supported by the Maia-3 `5m` checkpoint.
pub const MAIA3_ELO_MIN: u16 = 600;
/// Maximum Elo supported by the Maia-3 `5m` checkpoint.
pub const MAIA3_ELO_MAX: u16 = 2600;

/// Minimum Elo on the Stockfish 19 slider.
pub const STOCKFISH_ELO_MIN: u16 = 250;
/// Maximum explicit numeric Elo on the Stockfish 19 slider (above this is `Max`).
pub const STOCKFISH_ELO_MAX: u16 = 3190;

/// Dynamic strength presets when `Human-like (Maia-3)` is ON.
pub const MAIA3_PRESETS: [u16; 7] = [600, 1000, 1300, 1600, 2000, 2300, 2600];
/// Dynamic strength presets when `Human-like (Maia-3)` is OFF (Stockfish 19).
pub const STOCKFISH_PRESETS: [u16; 7] = [500, 1000, 1350, 1600, 2000, 2500, 3000];

/// Chess engine selected by the Merged Engine Picker.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum EngineKind {
    /// Human-like neural policy network (Maia-3 `5m`, `600–2600` Elo).
    Maia3,
    /// Uncapped or strength-limited Stockfish 19 (`250–3190 + Max`).
    Stockfish19,
}

/// Strength slider value supporting explicit Elo or uncapped `Max` Stockfish 19.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum StrengthSelection {
    /// Numeric target Elo rating.
    Elo(u16),
    /// Uncapped full-strength Stockfish 19 (`Max`).
    Max,
}

impl StrengthSelection {
    /// Validates and normalizes the selection against the chosen engine's domain.
    pub fn normalize(self, engine: EngineKind) -> Result<Self, AppError> {
        match (engine, self) {
            (EngineKind::Maia3, Self::Elo(elo)) => Ok(Self::Elo(clamp_maia3_elo(elo))),
            (EngineKind::Maia3, Self::Max) => Err(AppError::new(
                ErrorCode::InvalidRatingParameter,
                ErrorCategory::Validation,
                "Max strength is only available when Human-like (Maia-3) is turned off.",
                false,
                "Max selected with EngineKind::Maia3",
            )),
            (EngineKind::Stockfish19, Self::Elo(elo)) => {
                Ok(Self::Elo(elo.clamp(STOCKFISH_ELO_MIN, STOCKFISH_ELO_MAX)))
            }
            (EngineKind::Stockfish19, Self::Max) => Ok(Self::Max),
        }
    }
}

/// Clamps an Elo value into the supported Maia-3 `5m` range `[600, 2600]`.
#[must_use]
pub const fn clamp_maia3_elo(elo: u16) -> u16 {
    if elo < MAIA3_ELO_MIN {
        MAIA3_ELO_MIN
    } else if elo > MAIA3_ELO_MAX {
        MAIA3_ELO_MAX
    } else {
        elo
    }
}

/// Returns the dynamic non-dead strength presets for the active toggle state.
#[must_use]
pub const fn elo_presets(human_like_maia3: bool) -> &'static [u16; 7] {
    if human_like_maia3 {
        &MAIA3_PRESETS
    } else {
        &STOCKFISH_PRESETS
    }
}

/// Engine-only badge payload for the picker pill.
///
/// Intentionally carries **no numeric Elo string** so the UI never duplicates Elo beside itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct EngineBadge {
    /// Engine family shown in the badge.
    pub engine: EngineKind,
    /// Short engine-only label (e.g., `"Maia-3"` or `"Stockfish 19"`).
    pub label: &'static str,
    /// EU AI Act Art. 50 transparency flag (neural human-imitation vs. classical search).
    pub is_neural_human_imitation: bool,
}

/// Formats the engine-only badge label without duplicating the numeric Elo rating.
#[must_use]
pub const fn format_engine_badge(engine: EngineKind) -> EngineBadge {
    match engine {
        EngineKind::Maia3 => EngineBadge {
            engine,
            label: "Maia-3",
            is_neural_human_imitation: true,
        },
        EngineKind::Stockfish19 => EngineBadge {
            engine,
            label: "Stockfish 19",
            is_neural_human_imitation: false,
        },
    }
}

/// Descriptor for one of the 12 original Levi's Castle parlor bot personalities.
///
/// Zero copyrighted or third-party trademarked persona names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BotDescriptor {
    /// Stable slug identifier.
    pub id: &'static str,
    /// Original display name.
    pub name: &'static str,
    /// Target Elo rating.
    pub elo: u16,
    /// Backing engine family.
    pub engine: EngineKind,
    /// Short plain-English playing style description (sentence case).
    pub style: &'static str,
    /// Optional Stockfish search/contempt tuning hint (`0` when Maia-3).
    pub skill_hint: i8,
}

/// Twelve original parlor bots spanning beginner to maximum strength.
pub const PARLOR_BOTS: [BotDescriptor; 12] = [
    BotDescriptor {
        id: "bot_pip",
        name: "Pip",
        elo: 600,
        engine: EngineKind::Maia3,
        style: "Just learned the parlor rules; plays lively, forgiving chess.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_bramble",
        name: "Bramble",
        elo: 800,
        engine: EngineKind::Maia3,
        style: "Loves pushing flank pawns and trading pieces early.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_clara",
        name: "Clara",
        elo: 1000,
        engine: EngineKind::Maia3,
        style: "Develops knights before bishops and castles promptly.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_tomas",
        name: "Tomas",
        elo: 1150,
        engine: EngineKind::Maia3,
        style: "Direct attacker who hunts undefended pieces.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_maren",
        name: "Maren",
        elo: 1300,
        engine: EngineKind::Maia3,
        style: "Calm club player favoring solid pawn structures.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_rowan",
        name: "Rowan",
        elo: 1500,
        engine: EngineKind::Maia3,
        style: "Spots simple forks and enjoys open central files.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_nadia",
        name: "Nadia",
        elo: 1700,
        engine: EngineKind::Maia3,
        style: "Balances tactical counterplay with tidy endgame technique.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_gideon",
        name: "Gideon",
        elo: 1900,
        engine: EngineKind::Maia3,
        style: "Patient positional grinder who targets weak squares.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_sora",
        name: "Sora",
        elo: 2100,
        engine: EngineKind::Maia3,
        style: "Dynamic calculator comfortable with imbalanced positions.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_harlow",
        name: "Harlow",
        elo: 2350,
        engine: EngineKind::Maia3,
        style: "Sharp tactician punishing slow development immediately.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_verona",
        name: "Verona",
        elo: 2600,
        engine: EngineKind::Maia3,
        style: "Strongest human-like Maia-3 parlor opponent.",
        skill_hint: 0,
    },
    BotDescriptor {
        id: "bot_archivist",
        name: "The Archivist",
        elo: STOCKFISH_ELO_MAX,
        engine: EngineKind::Stockfish19,
        style: "Uncapped analytical Stockfish 19 opponent for deep testing.",
        skill_hint: 20,
    },
];

// -----------------------------------------------------------------------------
// Pure Maia-3 `5m` Input/Output Contract (Zero ONNX Dependency)
// -----------------------------------------------------------------------------

/// TODO(Unverified): Confirm exact Chessformer history-ply depth, plane layout, and
/// move-index vocabulary directly against the official `maia3_5m.onnx` checkpoint metadata
/// once the upstream SHA-256 and weight license are verified (ADR-0004, Q30).
pub const MAIA3_DEFAULT_HISTORY_WINDOW: usize = 8;

/// Fixed-capacity sliding window of recent positions supplied to Maia-3.
#[derive(Debug, Clone)]
pub struct Maia3HistoryWindow {
    max_len: usize,
    frames: VecDeque<Chess>,
}

impl Default for Maia3HistoryWindow {
    fn default() -> Self {
        Self::new(MAIA3_DEFAULT_HISTORY_WINDOW)
    }
}

impl Maia3HistoryWindow {
    /// Creates a sliding history buffer keeping the latest `max_len` positions (minimum `1`).
    #[must_use]
    pub fn new(max_len: usize) -> Self {
        let cap = max_len.max(1);
        Self {
            max_len: cap,
            frames: VecDeque::with_capacity(cap),
        }
    }

    /// Pushes a position, evicting the oldest frame if the window is full.
    pub fn push(&mut self, position: Chess) {
        if self.frames.len() >= self.max_len {
            let _ = self.frames.pop_front();
        }
        self.frames.push_back(position);
    }

    /// Returns the number of positions currently retained.
    #[must_use]
    pub fn len(&self) -> usize {
        self.frames.len()
    }

    /// Returns `true` when no positions have been pushed.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.frames.is_empty()
    }

    /// Returns the retained positions from oldest to newest.
    #[must_use]
    pub fn frames(&self) -> &VecDeque<Chess> {
        &self.frames
    }
}

/// Candidate move paired with its raw model policy logit.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Maia3MoveCandidate {
    /// Candidate move.
    pub mv: Move,
    /// Raw unnormalized policy logit from the neural model.
    pub logit: f32,
}

/// Temperature sampling configuration for Maia-3 policy outputs.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Maia3SamplingConfig {
    /// Target self/opponent Elo clamped to `[600, 2600]`.
    pub elo: u16,
    /// Softmax temperature (`0.0` picks argmax deterministically).
    pub temperature: f64,
}

impl Maia3SamplingConfig {
    /// Builds a validated configuration with clamped Maia-3 Elo.
    pub fn new(elo: u16, temperature: f64) -> Result<Self, AppError> {
        if !temperature.is_finite() || temperature < 0.0 {
            return Err(AppError::new(
                ErrorCode::InvalidPolicyOutput,
                ErrorCategory::EngineContract,
                "Sampling temperature must be zero or positive.",
                false,
                "negative or non-finite Maia-3 temperature",
            ));
        }
        Ok(Self {
            elo: clamp_maia3_elo(elo),
            temperature,
        })
    }
}

/// Deterministic SplitMix64 PRNG for reproducible tests and seeded policy sampling.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SeededRng {
    state: u64,
}

impl SeededRng {
    /// Creates a deterministic PRNG from a 64-bit seed.
    #[must_use]
    pub const fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    /// Returns the next uniformly distributed `u64`.
    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    /// Returns a floating-point value uniformly distributed in `[0.0, 1.0)`.
    pub fn next_unit_f64(&mut self) -> f64 {
        let bits = self.next_u64() >> 11; // 53-bit precision
        (bits as f64) * (1.0 / ((1u64 << 53) as f64))
    }
}

/// Filters candidate logits strictly to legal moves in `position` and samples one move.
///
/// Fails closed with [`ErrorCode::InvalidPolicyOutput`] if no finite legal-move logit exists.
pub fn mask_and_sample_maia3(
    position: &Chess,
    candidates: &[Maia3MoveCandidate],
    config: Maia3SamplingConfig,
    rng: &mut SeededRng,
) -> Result<Move, AppError> {
    if !config.temperature.is_finite() || config.temperature < 0.0 {
        return Err(AppError::new(
            ErrorCode::InvalidPolicyOutput,
            ErrorCategory::EngineContract,
            "Sampling temperature must be zero or positive.",
            false,
            "invalid temperature in mask_and_sample_maia3",
        ));
    }

    let mut legal_candidates: Vec<(Move, f64)> = Vec::new();
    for cand in candidates {
        if cand.logit.is_finite() && position.is_legal(cand.mv) {
            legal_candidates.push((cand.mv, f64::from(cand.logit)));
        }
    }

    if legal_candidates.is_empty() {
        return Err(AppError::new(
            ErrorCode::InvalidPolicyOutput,
            ErrorCategory::EngineContract,
            "Engine output contained no legal moves for this position.",
            true,
            "zero finite legal candidates after Maia-3 mask",
        ));
    }

    // Greedy argmax when temperature is zero (or near-zero).
    if config.temperature <= 1e-6 {
        let mut best = legal_candidates[0];
        for &entry in &legal_candidates[1..] {
            if entry.1 > best.1 {
                best = entry;
            }
        }
        return Ok(best.0);
    }

    // Numerically stable temperature softmax.
    let inv_t = 1.0 / config.temperature;
    let mut max_scaled = f64::NEG_INFINITY;
    for &(_, logit) in &legal_candidates {
        let scaled = logit * inv_t;
        if scaled > max_scaled {
            max_scaled = scaled;
        }
    }

    let mut weights: Vec<f64> = Vec::with_capacity(legal_candidates.len());
    let mut total_weight = 0.0;
    for &(_, logit) in &legal_candidates {
        let w = (logit * inv_t - max_scaled).exp();
        weights.push(w);
        total_weight += w;
    }

    if !total_weight.is_finite() || total_weight <= 0.0 {
        return Ok(legal_candidates[0].0);
    }

    let target = rng.next_unit_f64() * total_weight;
    let mut cumulative = 0.0;
    for (i, &(mv, _)) in legal_candidates.iter().enumerate() {
        cumulative += weights[i];
        if target < cumulative {
            return Ok(mv);
        }
    }

    Ok(legal_candidates[legal_candidates.len() - 1].0)
}
