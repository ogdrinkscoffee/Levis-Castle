//! Typed error contract (`AppError`) and strongly typed domain identifiers.
//!
//! Raw filesystem paths, stack traces, and sensitive details are never exposed in
//! [`AppError::user_message`]. Internal causes are redacted before storage.

use std::fmt;

/// Stable machine-readable error code for cross-platform handling and diagnostics.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ErrorCode {
    /// Input exceeded a strict security or parsing size bound.
    InputTooLarge,
    /// Input contained invalid UTF-8 or a forbidden NUL byte.
    InvalidEncoding,
    /// FEN string failed syntax or Board Editor legality validation.
    InvalidFen,
    /// PGN document failed syntax or nesting validation.
    InvalidPgn,
    /// SAN or UCI move string could not be parsed or is illegal.
    InvalidMove,
    /// Game has already ended or cannot apply the requested transition.
    InvalidGameState,
    /// Undo requested with an empty move history.
    EmptyHistory,
    /// Engine strength or rating parameter is outside its supported domain.
    InvalidRatingParameter,
    /// Model inference logits or candidate slice were malformed or had no legal move.
    InvalidPolicyOutput,
    /// Clock update or configuration received invalid parameters.
    InvalidClockConfig,
}

impl ErrorCode {
    /// Returns a stable uppercase identifier string suitable for logs or telemetry.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::InputTooLarge => "CHESS_INPUT_TOO_LARGE",
            Self::InvalidEncoding => "CHESS_INVALID_ENCODING",
            Self::InvalidFen => "CHESS_INVALID_FEN",
            Self::InvalidPgn => "CHESS_INVALID_PGN",
            Self::InvalidMove => "CHESS_INVALID_MOVE",
            Self::InvalidGameState => "CHESS_INVALID_GAME_STATE",
            Self::EmptyHistory => "CHESS_EMPTY_HISTORY",
            Self::InvalidRatingParameter => "CHESS_INVALID_RATING_PARAMETER",
            Self::InvalidPolicyOutput => "CHESS_INVALID_POLICY_OUTPUT",
            Self::InvalidClockConfig => "CHESS_INVALID_CLOCK_CONFIG",
        }
    }
}

/// High-level error category guiding UI presentation and retry policy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum ErrorCategory {
    /// Caller supplied malformed, unsafe, or out-of-range input.
    Validation,
    /// Domain rules rejected an illegal chess transition.
    RuleViolation,
    /// Numeric or statistical input violated domain preconditions.
    DomainMath,
    /// Neural engine output failed contract validation.
    EngineContract,
}

/// Structured, safe error value propagated across `chess-core` boundaries.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppError {
    /// Stable machine-readable error code.
    pub code: ErrorCode,
    /// High-level classification category.
    pub category: ErrorCategory,
    /// Plain, actionable, user-facing message (zero paths/stacks/secrets).
    pub user_message: String,
    /// Whether retrying with the same or corrected input can succeed.
    pub retryable: bool,
    /// Optional correlation identifier supplied by the calling layer.
    pub trace_id: Option<String>,
    /// Redacted internal diagnostic context (never rendered directly to end users).
    internal_cause: Option<String>,
}

impl AppError {
    /// Creates a new [`AppError`] with a redacted internal cause.
    #[must_use]
    pub fn new(
        code: ErrorCode,
        category: ErrorCategory,
        user_message: impl Into<String>,
        retryable: bool,
        cause: impl Into<String>,
    ) -> Self {
        let raw_cause = cause.into();
        let redacted = redact_internal_cause(&raw_cause);
        Self {
            code,
            category,
            user_message: user_message.into(),
            retryable,
            trace_id: None,
            internal_cause: if redacted.is_empty() {
                None
            } else {
                Some(redacted)
            },
        }
    }

    /// Attaches a trace correlation identifier.
    #[must_use]
    pub fn with_trace_id(mut self, trace_id: impl Into<String>) -> Self {
        let trimmed = trace_id.into().trim().to_owned();
        if !trimmed.is_empty() {
            self.trace_id = Some(trimmed);
        }
        self
    }

    /// Returns the redacted internal cause for structured diagnostics only.
    #[must_use]
    pub fn redacted_cause(&self) -> Option<&str> {
        self.internal_cause.as_deref()
    }
}

impl fmt::Display for AppError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[{}] {}", self.code.as_str(), self.user_message)
    }
}

impl std::error::Error for AppError {}

/// Strips absolute path-like segments, control characters, and caps diagnostic length.
fn redact_internal_cause(raw: &str) -> String {
    const MAX_CAUSE_LEN: usize = 160;
    let mut cleaned = String::with_capacity(raw.len().min(MAX_CAUSE_LEN));
    for ch in raw.chars() {
        if cleaned.len() >= MAX_CAUSE_LEN {
            break;
        }
        if ch.is_control() {
            cleaned.push(' ');
        } else {
            cleaned.push(ch);
        }
    }
    let normalized = cleaned.trim();
    if normalized.contains(":\\") || normalized.contains("/home/") || normalized.contains("/Users/") {
        return "[redacted-path]".to_owned();
    }
    normalized.to_owned()
}

/// Generates a strongly typed wrapper around a validated non-empty identifier string.
macro_rules! define_id {
    ($(#[$meta:meta])* $name:ident) => {
        $(#[$meta])*
        #[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord)]
        pub struct $name(String);

        impl $name {
            /// Constructs a validated non-empty identifier containing no NUL or control bytes.
            pub fn new(raw: impl Into<String>) -> Result<Self, AppError> {
                const MAX_ID_LEN: usize = 96;
                let value = raw.into();
                let trimmed = value.trim();
                if trimmed.is_empty() || trimmed.len() > MAX_ID_LEN {
                    return Err(AppError::new(
                        ErrorCode::InvalidEncoding,
                        ErrorCategory::Validation,
                        "Identifier must be between 1 and 96 characters.",
                        false,
                        concat!(stringify!($name), " length violation"),
                    ));
                }
                if trimmed.chars().any(|c| c == '\0' || c.is_control()) {
                    return Err(AppError::new(
                        ErrorCode::InvalidEncoding,
                        ErrorCategory::Validation,
                        "Identifier contains unsupported control characters.",
                        false,
                        concat!(stringify!($name), " control char"),
                    ));
                }
                Ok(Self(trimmed.to_owned()))
            }

            /// Returns the underlying string slice.
            #[must_use]
            pub fn as_str(&self) -> &str {
                &self.0
            }
        }

        impl fmt::Display for $name {
            fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
                f.write_str(&self.0)
            }
        }
    };
}

define_id!(
    /// Identifier for a saved or active chess game.
    GameId
);
define_id!(
    /// Identifier for an offline model, puzzle, or opening pack.
    PackId
);
define_id!(
    /// Identifier for a tactical puzzle entry.
    PuzzleId
);
define_id!(
    /// Identifier for a spaced-repetition opening line.
    OpeningLineId
);
define_id!(
    /// Identifier for a parlor bot personality.
    BotId
);
