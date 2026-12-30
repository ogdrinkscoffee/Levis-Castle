//! Fail-closed Maia-3 `5m` session host (PC desktop).
//!
//! `ort = "=2.0.0-rc.15"` is strictly gated behind the opt-in `onnx` Cargo feature flag.
//! In default builds (and whenever `assets/models/manifest.json` keeps `enabled: false` /
//! `sha256: null`), this host refuses to load or produce fake replies (`RULE-03`, `RULE-09`).
//!
//! **TODO(Unverified):** Exact Chessformer input/output tensor names, shapes, and move-index
//! vocabulary MUST be verified directly against the official `maia3_5m.onnx` checkpoint metadata
//! once its upstream SHA-256 hash and weight distribution license are pinned (`ADR-0004`).

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Instant;

use chess_core::{
    Maia3MoveCandidate, Maia3SamplingConfig, SeededRng, clamp_maia3_elo, mask_and_sample_maia3,
};
use shakmaty::Chess;

use crate::error::{HostError, HostErrorCode};
use crate::packs::{ModelManifestEntry, require_unlocked_model, verify_file_bytes_integrity};
use crate::timeouts::EngineTimeoutsConfig;

/// Configuration for a CPU-default Maia-3 `5m` ONNX Runtime session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Maia3SessionConfig {
    /// Verified local path to `maia3_5m.onnx`.
    pub model_path: PathBuf,
    /// Timeout & idle-unload policy.
    pub timeouts: EngineTimeoutsConfig,
    /// CPU execution provider thread cap (`1..=4`).
    pub intra_op_threads: u8,
}

impl Maia3SessionConfig {
    /// Creates a CPU-default session configuration.
    #[must_use]
    pub fn cpu_default(model_path: PathBuf, timeouts: EngineTimeoutsConfig) -> Self {
        Self {
            model_path,
            timeouts,
            intra_op_threads: 2,
        }
    }
}

/// Fail-closed session wrapper managing integrity checks, idle unloading, and legal-move masking.
pub struct Maia3SessionHost {
    loaded_path: Option<PathBuf>,
    last_used: Option<Instant>,
    timeouts: EngineTimeoutsConfig,
    #[cfg(feature = "onnx")]
    session_active: bool,
}

impl Maia3SessionHost {
    /// Creates an unloaded session host.
    #[must_use]
    pub fn new(timeouts: EngineTimeoutsConfig) -> Self {
        Self {
            loaded_path: None,
            last_used: None,
            timeouts,
            #[cfg(feature = "onnx")]
            session_active: false,
        }
    }

    /// Validates manifest lock + file integrity before attempting to open an ONNX session.
    ///
    /// Fails closed with [`HostErrorCode::ModelManifestLocked`] while `maia3_5m.onnx` has
    /// `enabled: false` or `sha256: null`. Never substitutes Stockfish silently (`RULE-03`).
    pub fn load_verified(
        &mut self,
        entry: &ModelManifestEntry,
        config: &Maia3SessionConfig,
    ) -> Result<(), HostError> {
        let expected_sha = require_unlocked_model(entry)?;
        let model_bytes = fs::read(&config.model_path).map_err(|_| {
            HostError::new(
                HostErrorCode::NotFound,
                "Maia-3 weights file could not be found on disk.",
                false,
                "maia3 model read failed",
            )
        })?;
        verify_file_bytes_integrity(&model_bytes, entry.expected_bytes, expected_sha)?;

        #[cfg(not(feature = "onnx"))]
        {
            let _ = config.intra_op_threads;
            Err(HostError::new(
                HostErrorCode::EngineFailure,
                "Maia-3 runtime support is not enabled in this build (compile with --features onnx).",
                false,
                "onnx feature disabled",
            ))
        }

        #[cfg(feature = "onnx")]
        {
            // TODO(Unverified): Replace with actual `ort::session::Session::builder()` CPU
            // execution-provider initialization once `ort = "=2.0.0-rc.15"` API and official
            // `maia3_5m.onnx` Chessformer tensor names/shapes are verified locally.
            let _ = model_bytes;
            let _ = config.intra_op_threads.clamp(1, 4);
            self.loaded_path = Some(config.model_path.clone());
            self.last_used = Some(Instant::now());
            self.session_active = false;
            Err(HostError::new(
                HostErrorCode::EngineFailure,
                "Maia-3 Chessformer tensor bindings await official checkpoint verification.",
                false,
                "TODO(Unverified): ort RC tensor bindings pending",
            ))
        }
    }

    /// Selects a move strictly via legal-move masking over model policy logits.
    pub fn select_from_logits(
        &mut self,
        position: &Chess,
        candidates: &[Maia3MoveCandidate],
        elo: u16,
        temperature: f64,
        rng: &mut SeededRng,
    ) -> Result<shakmaty::Move, HostError> {
        let clamped_elo = clamp_maia3_elo(elo);
        let cfg = Maia3SamplingConfig::new(clamped_elo, temperature)?;
        let mv = mask_and_sample_maia3(position, candidates, cfg, rng)?;
        self.last_used = Some(Instant::now());
        Ok(mv)
    }

    /// Unloads the session automatically if idle beyond `timeouts.maia3_idle_unload`.
    pub fn unload_if_idle(&mut self) -> bool {
        if let Some(ts) = self.last_used
            && ts.elapsed() >= self.timeouts.maia3_idle_unload
        {
            self.unload();
            return true;
        }
        false
    }

    /// Deterministically releases any loaded session handle.
    pub fn unload(&mut self) {
        self.loaded_path = None;
        self.last_used = None;
        #[cfg(feature = "onnx")]
        {
            self.session_active = false;
        }
    }

    /// Returns the currently loaded model path, if any.
    #[must_use]
    pub fn loaded_path(&self) -> Option<&Path> {
        self.loaded_path.as_deref()
    }
}

impl Drop for Maia3SessionHost {
    fn drop(&mut self) {
        self.unload();
    }
}
