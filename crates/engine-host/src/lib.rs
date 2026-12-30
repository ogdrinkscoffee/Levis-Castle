//! Levi's Castle local engine host, SQLite storage, and fail-closed pack manager (`M2`).
//!
//! **Invariants:**
//! - Zero Firebase, zero HTTP server, zero RFC 9457, zero fake mocks in live code (`RULE-03`).
//! - Atomic file writes with sibling temp + `sync_all()` + bounded rename retries (`RULE-04`).
//! - Parameterized SQLite queries only (`RULE-02`), WAL + `synchronous = FULL`.
//! - Fail-closed SHA-256 verification before activating packs or loading ONNX weights (`RULE-09`).
//! - Redacted diagnostics allowlist with zero raw paths, `stderr`, or stack traces (`RULE-11`).

pub mod engines;
pub mod error;
pub mod fs_atomic;
pub mod packs;
pub mod storage;
pub mod timeouts;

pub use error::{HostError, HostErrorCode};
pub use fs_atomic::{
    DiagnosticRecord, PackHealthLabel, atomic_write_bytes, format_redacted_diagnostic,
    quarantine_file, write_redacted_diagnostic,
};
pub use timeouts::EngineTimeoutsConfig;

/// Semantic milestone identifier for the host/storage/engine crate.
pub const HOST_MILESTONE: &str = "M2";
