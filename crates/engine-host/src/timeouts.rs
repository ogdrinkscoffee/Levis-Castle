//! Unified engine and transport timeout configuration.
//!
//! Reconciles earlier spec notes (`30s` Stockfish idle vs. `120s` Maia-3/SF19 idle) into one
//! single source of truth with explicit, validated defaults.

use std::time::Duration;

/// Centralized timeout policy for local chess engines and pack downloads.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EngineTimeoutsConfig {
    /// Maximum wait for a single Stockfish UCI command (`go`, `isready`, `uciok`).
    pub stockfish_command_timeout: Duration,
    /// Grace window after sending `stop`/`quit` before forced watchdog termination.
    pub stockfish_stop_grace: Duration,
    /// Idle duration after which an inactive Stockfish 19 worker is shut down to free RAM.
    ///
    /// Unified default: **`120s`** (supersedes the older `30s` note; call
    /// [`Self::low_memory_mobile()`] when mobile RAM pressure favors faster `30s` teardown).
    pub stockfish_idle_unload: Duration,
    /// Idle duration after which an inactive Maia-3 ONNX session is unloaded from memory.
    pub maia3_idle_unload: Duration,
    /// Maximum wait for a single Maia-3 inference pass.
    pub maia3_inference_timeout: Duration,
    /// HTTPS connect timeout for resumable pack downloads.
    pub download_connect_timeout: Duration,
    /// Per-read HTTPS timeout for resumable pack downloads.
    pub download_read_timeout: Duration,
    /// Maximum retry attempts on transient download or Windows rename locks.
    pub max_transient_retries: u8,
}

impl Default for EngineTimeoutsConfig {
    /// Balanced desktop default (`120s` idle unload for both Stockfish 19 and Maia-3).
    fn default() -> Self {
        Self {
            stockfish_command_timeout: Duration::from_secs(15),
            stockfish_stop_grace: Duration::from_secs(2),
            stockfish_idle_unload: Duration::from_secs(120),
            maia3_idle_unload: Duration::from_secs(120),
            maia3_inference_timeout: Duration::from_secs(10),
            download_connect_timeout: Duration::from_secs(10),
            download_read_timeout: Duration::from_secs(30),
            max_transient_retries: 3,
        }
    }
}

impl EngineTimeoutsConfig {
    /// Tighter memory-saving profile (`30s` idle unload) suited for mobile/low-RAM devices.
    #[must_use]
    pub const fn low_memory_mobile() -> Self {
        Self {
            stockfish_command_timeout: Duration::from_secs(15),
            stockfish_stop_grace: Duration::from_secs(2),
            stockfish_idle_unload: Duration::from_secs(30),
            maia3_idle_unload: Duration::from_secs(30),
            maia3_inference_timeout: Duration::from_secs(10),
            download_connect_timeout: Duration::from_secs(10),
            download_read_timeout: Duration::from_secs(30),
            max_transient_retries: 3,
        }
    }
}
