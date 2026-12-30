//! Structured, redacted error types for `engine-host` (`RULE-01`, `RULE-11`).

use std::fmt;

/// Stable machine-readable error code for storage, pack, filesystem, and engine layers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum HostErrorCode {
    /// Filesystem I/O or atomic rename failed.
    IoFailure,
    /// SQLite database operation failed.
    StorageFailure,
    /// On-disk schema version is newer than this app build (fail-closed read-only).
    SchemaTooNew,
    /// On-disk database failed integrity checks and was quarantined.
    DatabaseCorrupt,
    /// Explicit wipe confirmation guard was not satisfied.
    WipeConfirmationRequired,
    /// Model manifest intentionally locks download/activation (`enabled: false` or `sha256: null`).
    ModelManifestLocked,
    /// Checksum, size, or magic-byte integrity check failed.
    IntegrityCheckFailed,
    /// Hostile archive entry rejected (traversal, bomb, link, encryption, header mismatch).
    ArchiveRejected,
    /// Insufficient free disk space before download or extraction.
    InsufficientDiskSpace,
    /// Network or download transport failed after bounded retries.
    DownloadFailed,
    /// Engine process/session timed out, exited unexpectedly, or failed to start.
    EngineFailure,
    /// Operation was canceled by the caller.
    Canceled,
    /// Caller supplied invalid input parameters.
    InvalidInput,
    /// Requested entity or pack was not found.
    NotFound,
}

impl HostErrorCode {
    /// Returns the stable uppercase identifier string.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::IoFailure => "HOST_IO_FAILURE",
            Self::StorageFailure => "HOST_STORAGE_FAILURE",
            Self::SchemaTooNew => "HOST_SCHEMA_TOO_NEW",
            Self::DatabaseCorrupt => "HOST_DATABASE_CORRUPT",
            Self::WipeConfirmationRequired => "HOST_WIPE_CONFIRM_REQUIRED",
            Self::ModelManifestLocked => "MODEL_MANIFEST_LOCKED",
            Self::IntegrityCheckFailed => "HOST_INTEGRITY_FAILED",
            Self::ArchiveRejected => "HOST_ARCHIVE_REJECTED",
            Self::InsufficientDiskSpace => "HOST_INSUFFICIENT_DISK_SPACE",
            Self::DownloadFailed => "HOST_DOWNLOAD_FAILED",
            Self::EngineFailure => "HOST_ENGINE_FAILURE",
            Self::Canceled => "HOST_CANCELED",
            Self::InvalidInput => "HOST_INVALID_INPUT",
            Self::NotFound => "HOST_NOT_FOUND",
        }
    }
}

/// Safe, redacted error propagated out of `engine-host`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HostError {
    /// Stable machine-readable error code.
    pub code: HostErrorCode,
    /// Actionable plain-English user message (zero paths, `stderr`, or stack traces).
    pub user_message: String,
    /// Whether retrying later may succeed.
    pub retryable: bool,
    /// Optional correlation ID.
    pub trace_id: Option<String>,
    /// Redacted internal diagnostic context.
    internal_detail: Option<String>,
}

impl HostError {
    /// Constructs a new [`HostError`] with scrubbed internal diagnostics.
    #[must_use]
    pub fn new(
        code: HostErrorCode,
        user_message: impl Into<String>,
        retryable: bool,
        detail: impl Into<String>,
    ) -> Self {
        let scrubbed = scrub_detail(&detail.into());
        Self {
            code,
            user_message: user_message.into(),
            retryable,
            trace_id: None,
            internal_detail: if scrubbed.is_empty() {
                None
            } else {
                Some(scrubbed)
            },
        }
    }

    /// Attaches a trace identifier.
    #[must_use]
    pub fn with_trace_id(mut self, trace_id: impl Into<String>) -> Self {
        let trimmed = trace_id.into().trim().to_owned();
        if !trimmed.is_empty() {
            self.trace_id = Some(trimmed);
        }
        self
    }

    /// Returns scrubbed internal detail for structured logs only.
    #[must_use]
    pub fn redacted_detail(&self) -> Option<&str> {
        self.internal_detail.as_deref()
    }
}

impl fmt::Display for HostError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "[{}] {}", self.code.as_str(), self.user_message)
    }
}

impl std::error::Error for HostError {}

impl From<chess_core::AppError> for HostError {
    fn from(err: chess_core::AppError) -> Self {
        Self::new(
            HostErrorCode::InvalidInput,
            err.user_message,
            err.retryable,
            err.code.as_str(),
        )
    }
}

/// Scrubs home directories, Windows/POSIX absolute paths, and control characters.
#[must_use]
pub fn scrub_detail(raw: &str) -> String {
    const MAX_LEN: usize = 160;
    let mut out = String::with_capacity(raw.len().min(MAX_LEN));
    for ch in raw.chars() {
        if out.len() >= MAX_LEN {
            break;
        }
        out.push(if ch.is_control() { ' ' } else { ch });
    }
    let trimmed = out.trim();
    if trimmed.contains(":\\")
        || trimmed.contains("/home/")
        || trimmed.contains("/Users/")
        || trimmed.contains("stack backtrace")
    {
        return "[redacted]".to_owned();
    }
    trimmed.to_owned()
}
