//! Desktop engine host coordinator & fail-closed pack inspector (`RULE-05`, `RULE-06`, `RULE-09`).
//!
//! Coordinates Stockfish 19 UCI dispatch/review (`StockfishRunner`), fail-closed Maia-3 `5m`
//! manifest checks (`Maia3SessionHost`), bounded hash/thread caps, deterministic idle unload,
//! and redacted diagnostic report generation (`DiagnosticRecord`).

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use chess_core::{
    AppError, EngineKind, ErrorCategory, ErrorCode, MoveClassification, MoveTier,
    StrengthSelection, classify_move,
};
use engine_host::engines::{
    Maia3SessionConfig, Maia3SessionHost, StockfishRunner, StockfishSearchParams,
    build_stockfish_strength_commands,
};
use engine_host::packs::{
    ModelManifestEntry, PackState, import_local_model_pack, parse_manifest_fail_closed,
    require_unlocked_model,
};
use engine_host::{
    DiagnosticRecord, EngineTimeoutsConfig, HostError, HostErrorCode, PackHealthLabel,
    write_redacted_diagnostic,
};
use shakmaty::{Chess, Position, san::SanPlus, uci::UciMove};

/// Default bundled path for the fail-closed model manifest.
pub const BUNDLED_MANIFEST_PATH: &str = "assets/models/manifest.json";

/// Single analyzed move produced by Stockfish 19 Game Review.
#[derive(Debug, Clone, PartialEq)]
pub struct ReviewedMove {
    /// Zero-based half-move index.
    pub ply: usize,
    /// Move notation in SAN.
    pub san: String,
    /// Move notation in UCI.
    pub uci: String,
    /// Side-to-move normalized evaluation from White's perspective (centipawns).
    pub eval_white_cp: i32,
    /// Classification badge (Book/Brilliant/Great/Best/Excellent/Good/Inaccuracy/Mistake/Blunder).
    pub classification: MoveClassification,
    /// Engine's best alternative move (UCI).
    pub engine_best_uci: String,
}

/// Complete supervised desktop engine host holding active Stockfish/Maia-3 state.
pub struct DesktopEngineCoordinator {
    timeouts: EngineTimeoutsConfig,
    manifest_entry: Option<ModelManifestEntry>,
    maia_host: Maia3SessionHost,
    maia_state: PackState,
    stockfish_path: Option<PathBuf>,
    stockfish_state: PackState,
    stockfish_runner: Option<StockfishRunner>,
    hash_mb: u16,
    threads: u8,
    cancel_flag: Arc<AtomicBool>,
}

impl Default for DesktopEngineCoordinator {
    fn default() -> Self {
        Self::new()
    }
}

impl DesktopEngineCoordinator {
    /// Initializes coordinator and inspects `assets/models/manifest.json` fail-closed.
    #[must_use]
    pub fn new() -> Self {
        let timeouts = EngineTimeoutsConfig::desktop_defaults();
        let manifest_entry = load_maia3_manifest_entry(Path::new(BUNDLED_MANIFEST_PATH)).ok();
        let maia_state = match manifest_entry.as_ref() {
            Some(entry) if require_unlocked_model(entry).is_ok() => PackState::NotInstalled,
            _ => PackState::Degraded,
        };
        let detected_sf = detect_stockfish_binary();
        let stockfish_state = if detected_sf.is_some() {
            PackState::Ready
        } else {
            PackState::NotInstalled
        };
        Self {
            timeouts,
            manifest_entry,
            maia_host: Maia3SessionHost::new(timeouts),
            maia_state,
            stockfish_path: detected_sf,
            stockfish_state,
            stockfish_runner: None,
            hash_mb: 64,
            threads: 2,
            cancel_flag: Arc::new(AtomicBool::new(false)),
        }
    }

    /// Updates bounded Stockfish hash (`16..=1024` MiB) and threads (`1..=8`).
    pub fn set_resource_caps(&mut self, hash_mb: u16, threads: u8) {
        self.hash_mb = hash_mb.clamp(16, 1024);
        self.threads = threads.clamp(1, 8);
    }

    /// Current bounded hash table cap (MiB).
    #[must_use]
    pub const fn hash_mb(&self) -> u16 {
        self.hash_mb
    }

    /// Current bounded thread cap.
    #[must_use]
    pub const fn threads(&self) -> u8 {
        self.threads
    }

    /// Configures a user-supplied Stockfish 19 binary path cleanly (verified file existence only).
    pub fn set_stockfish_binary_path(&mut self, path: PathBuf) -> Result<(), HostError> {
        if !path.is_file() {
            self.stockfish_state = PackState::Error;
            return Err(HostError::new(
                HostErrorCode::NotFound,
                "No executable Stockfish 19 file was found at that path.",
                false,
                "user stockfish path missing",
            ));
        }
        self.unload_all();
        self.stockfish_path = Some(path);
        self.stockfish_state = PackState::Ready;
        Ok(())
    }

    /// Returns whether Maia-3 weights are unlocked and verified ready.
    #[must_use]
    pub fn is_maia3_ready(&self) -> bool {
        matches!(self.maia_state, PackState::Ready)
    }

    /// Current Maia-3 pack lifecycle state.
    #[must_use]
    pub const fn maia_state(&self) -> PackState {
        self.maia_state
    }

    /// Current Stockfish 19 pack lifecycle state.
    #[must_use]
    pub const fn stockfish_state(&self) -> PackState {
        self.stockfish_state
    }

    /// Manifest status note shown cleanly inside Settings -> Pack Manager.
    #[must_use]
    pub fn maia_manifest_summary(&self) -> String {
        match &self.manifest_entry {
            Some(entry) => {
                if entry.enabled && entry.sha256.is_some() {
                    format!("{} ({} bytes) unlocked.", entry.filename, entry.expected_bytes)
                } else {
                    format!(
                        "{} ({} bytes): locked ({})",
                        entry.filename, entry.expected_bytes, entry.status
                    )
                }
            }
            None => "Manifest assets/models/manifest.json could not be loaded (fail-closed).".to_owned(),
        }
    }

    /// Attempts local manual import of `maia3_5m.onnx`; strictly fails closed while locked.
    pub fn import_maia3_from_path(
        &mut self,
        source_path: &Path,
        dest_dir: &Path,
    ) -> Result<PathBuf, HostError> {
        let entry = self.manifest_entry.clone().ok_or_else(|| {
            HostError::new(
                HostErrorCode::ModelManifestLocked,
                "Model manifest is unavailable; Maia-3 import remains locked.",
                false,
                "missing manifest entry",
            )
        })?;
        self.maia_state = PackState::Verifying;
        // Require at least 256 MiB simulated headroom check when filesystem query isn't bound yet.
        let approx_disk_ok = entry.expected_bytes.saturating_add(256 * 1024 * 1024);
        match import_local_model_pack(&entry, source_path, dest_dir, approx_disk_ok) {
            Ok(installed) => {
                let cfg = Maia3SessionConfig::cpu_default(installed.clone(), self.timeouts);
                match self.maia_host.load_verified(&entry, &cfg) {
                    Ok(()) => {
                        self.maia_state = PackState::Ready;
                        Ok(installed)
                    }
                    Err(err) => {
                        self.maia_state = PackState::Error;
                        Err(err)
                    }
                }
            }
            Err(err) => {
                self.maia_state = if err.code == HostErrorCode::ModelManifestLocked {
                    PackState::Degraded
                } else {
                    PackState::Error
                };
                Err(err)
            }
        }
    }

    /// Checks whether the selected engine can serve moves; fails closed for locked Maia-3 (`RULE-03`).
    pub fn verify_engine_available(&self, engine: EngineKind) -> Result<(), HostError> {
        match engine {
            EngineKind::Maia3 => {
                if let Some(entry) = &self.manifest_entry {
                    let _ = require_unlocked_model(entry)?;
                } else {
                    return Err(HostError::new(
                        HostErrorCode::ModelManifestLocked,
                        "Maia-3 weights are locked until the official SHA-256 hash and license are verified.",
                        false,
                        "manifest entry missing",
                    ));
                }
                if self.maia_state != PackState::Ready {
                    return Err(HostError::new(
                        HostErrorCode::NotFound,
                        "Maia-3 ONNX weights are not installed. Open Settings -> Pack Manager.",
                        false,
                        "maia3 not ready",
                    ));
                }
                Ok(())
            }
            EngineKind::Stockfish19 => {
                if self.stockfish_path.is_some() {
                    Ok(())
                } else {
                    Err(HostError::new(
                        HostErrorCode::NotFound,
                        "Stockfish 19 binary is not configured. Add its path in Settings -> Pack Manager.",
                        false,
                        "stockfish binary not installed",
                    ))
                }
            }
        }
    }

    /// Dispatches a real Stockfish 19 UCI search or fails closed cleanly (`RULE-03`, `RULE-09`).
    pub fn compute_engine_move(
        &mut self,
        engine: EngineKind,
        strength: StrengthSelection,
        position: &Chess,
    ) -> Result<shakmaty::Move, HostError> {
        self.verify_engine_available(engine)?;
        match engine {
            EngineKind::Maia3 => Err(HostError::new(
                HostErrorCode::ModelManifestLocked,
                "Maia-3 Chessformer inference awaits verified checkpoint activation (no silent Stockfish fallback).",
                false,
                "maia3 inference fail-closed",
            )),
            EngineKind::Stockfish19 => {
                let normalized = strength.normalize(EngineKind::Stockfish19)?;
                let _preview_opts = build_stockfish_strength_commands(normalized);
                let runner = self.ensure_stockfish_runner()?;
                let fen = shakmaty::fen::Fen::from_position(
                    position,
                    shakmaty::EnPassantMode::Legal,
                )
                .to_string();
                let params = StockfishSearchParams {
                    strength: normalized,
                    depth: Some(12),
                    movetime_ms: Some(900),
                    hash_mb: self.hash_mb,
                    threads: self.threads,
                };
                let best = runner.search_position(&fen, params)?;
                let uci: UciMove = best.best_move.parse().map_err(|_| {
                    HostError::new(
                        HostErrorCode::EngineFailure,
                        "Stockfish returned an unreadable move notation.",
                        true,
                        "invalid uci from engine",
                    )
                })?;
                uci.to_move(position).map_err(|_| {
                    HostError::new(
                        HostErrorCode::EngineFailure,
                        "Stockfish returned an illegal move for this board.",
                        true,
                        "illegal uci move from engine",
                    )
                })
            }
        }
    }

    /// Runs cancelable Stockfish 19 position-by-position Game Review across a saved game.
    pub fn analyze_game_moves(
        &mut self,
        initial: &Chess,
        moves: &[shakmaty::Move],
        depth: u8,
    ) -> Result<Vec<ReviewedMove>, HostError> {
        self.verify_engine_available(EngineKind::Stockfish19)?;
        self.cancel_flag.store(false, Ordering::SeqCst);
        let hash_mb = self.hash_mb;
        let threads = self.threads;
        let cancel = Arc::clone(&self.cancel_flag);
        let runner = self.ensure_stockfish_runner()?;

        let mut pos = initial.clone();
        let mut reviewed = Vec::with_capacity(moves.len());
        let mut prev_white_cp = 20i32;

        for (ply, &mv) in moves.iter().enumerate() {
            if cancel.load(Ordering::SeqCst) {
                runner.force_stop();
                return Err(HostError::from(AppError::new(
                    ErrorCode::Cancelled,
                    ErrorCategory::Lifecycle,
                    "Game review was cancelled.",
                    false,
                    "review cancelled by user",
                )));
            }

            let san = SanPlus::from_move(pos.clone(), mv).to_string();
            let uci = UciMove::from_move(mv, shakmaty::CastlingMode::Standard).to_string();
            let fen_before =
                shakmaty::fen::Fen::from_position(&pos, shakmaty::EnPassantMode::Legal).to_string();
            let before_eval = runner.evaluate_position(&fen_before, depth, Some(350), hash_mb, threads)?;
            let mover_is_white = pos.turn() == shakmaty::Color::White;
            let eval_before_mover = normalize_eval_cp(before_eval.score_cp, before_eval.mate_in);

            let next_pos = pos.clone().play(mv).map_err(|_| {
                HostError::new(
                    HostErrorCode::InvalidInput,
                    "Encountered an illegal move while reviewing this game.",
                    false,
                    "play failed during review",
                )
            })?;
            let fen_after =
                shakmaty::fen::Fen::from_position(&next_pos, shakmaty::EnPassantMode::Legal)
                    .to_string();
            let after_eval = runner.evaluate_position(&fen_after, depth, Some(350), hash_mb, threads)?;
            let eval_after_opponent = normalize_eval_cp(after_eval.score_cp, after_eval.mate_in);
            let eval_after_mover = -eval_after_opponent;

            let is_best = before_eval.best_move == uci;
            let is_book = ply < 6 && prev_white_cp.abs() < 80;
            let classification = classify_move(
                f64::from(eval_before_mover),
                f64::from(eval_after_mover),
                None,
                is_book,
                is_best,
                false,
            );

            let eval_white_cp = if mover_is_white {
                eval_after_mover
            } else {
                -eval_after_mover
            };
            prev_white_cp = eval_white_cp;
            reviewed.push(ReviewedMove {
                ply,
                san,
                uci,
                eval_white_cp,
                classification,
                engine_best_uci: before_eval.best_move,
            });
            pos = next_pos;
        }
        Ok(reviewed)
    }

    /// Signals cancellation for active review/engine work (`RULE-05`).
    pub fn request_cancel(&self) {
        self.cancel_flag.store(true, Ordering::SeqCst);
    }

    /// Enforces deterministic idle unload (`120s` desktop policy, `RULE-06`).
    pub fn tick_idle_unload(&mut self) -> bool {
        let mut unloaded = self.maia_host.unload_if_idle();
        let sf_expired = self
            .stockfish_runner
            .as_ref()
            .is_some_and(StockfishRunner::is_idle_expired);
        if sf_expired {
            self.stockfish_runner = None;
            unloaded = true;
        }
        unloaded
    }

    /// Deterministically shuts down Stockfish subprocess & releases Maia-3 session (`RULE-06`).
    pub fn unload_all(&mut self) {
        self.request_cancel();
        self.stockfish_runner = None;
        self.maia_host.unload();
    }

    /// Writes a strict allowlisted diagnostic JSON file with zero paths/stderr/PGN (`RULE-11`).
    pub fn export_redacted_diagnostics(
        &self,
        dest_path: &Path,
        last_error: Option<&AppError>,
    ) -> Result<(), HostError> {
        let health = match self.maia_state {
            PackState::NotInstalled => PackHealthLabel::NotInstalled,
            PackState::Downloading => PackHealthLabel::Downloading,
            PackState::Verifying => PackHealthLabel::Verifying,
            PackState::Extracting => PackHealthLabel::Extracting,
            PackState::Ready => PackHealthLabel::Ready,
            PackState::Degraded => PackHealthLabel::Degraded,
            PackState::Error => PackHealthLabel::Error,
        };
        let record = DiagnosticRecord {
            trace_id: last_error.map_or_else(|| "desktop-session".to_owned(), |e| e.trace_id.clone()),
            error_code: last_error.map_or_else(|| "NONE".to_owned(), |e| format!("{:?}", e.code)),
            app_version: env!("CARGO_PKG_VERSION").to_owned(),
            os: std::env::consts::OS.to_owned(),
            arch: std::env::consts::ARCH.to_owned(),
            pack_status: health,
        };
        let _ = write_redacted_diagnostic(dest_path, &record)?;
        Ok(())
    }

    fn ensure_stockfish_runner(&mut self) -> Result<&mut StockfishRunner, HostError> {
        if self.stockfish_runner.is_none() {
            let path = self.stockfish_path.as_ref().ok_or_else(|| {
                HostError::new(
                    HostErrorCode::NotFound,
                    "Stockfish 19 binary is not configured.",
                    false,
                    "stockfish path none",
                )
            })?;
            let runner = StockfishRunner::spawn(path, self.timeouts)?;
            self.stockfish_runner = Some(runner);
        }
        self.stockfish_runner.as_mut().ok_or_else(|| {
            HostError::new(
                HostErrorCode::EngineFailure,
                "Could not acquire the Stockfish 19 runner.",
                true,
                "runner missing after spawn",
            )
        })
    }
}

impl Drop for DesktopEngineCoordinator {
    fn drop(&mut self) {
        self.unload_all();
    }
}

fn load_maia3_manifest_entry(path: &Path) -> Result<ModelManifestEntry, HostError> {
    let raw = fs::read_to_string(path).map_err(|_| {
        HostError::new(
            HostErrorCode::NotFound,
            "Could not read assets/models/manifest.json.",
            false,
            "manifest read failed",
        )
    })?;
    let parsed = parse_manifest_fail_closed(&raw)?;
    parsed.models.into_iter().next().ok_or_else(|| {
        HostError::new(
            HostErrorCode::ModelManifestLocked,
            "No model entry found in assets/models/manifest.json.",
            false,
            "empty models list",
        )
    })
}

fn detect_stockfish_binary() -> Option<PathBuf> {
    let candidates = [
        Path::new("assets/engines/stockfish"),
        Path::new("assets/engines/stockfish.exe"),
        Path::new("assets/engines/stockfish-19"),
        Path::new("/usr/games/stockfish"),
        Path::new("/usr/bin/stockfish"),
        Path::new("/usr/local/bin/stockfish"),
    ];
    candidates.iter().find(|p| p.is_file()).map(|p| p.to_path_buf())
}

fn normalize_eval_cp(score_cp: Option<i32>, mate_in: Option<i32>) -> i32 {
    if let Some(m) = mate_in {
        if m >= 0 {
            10_000 - m.min(100) * 10
        } else {
            -10_000 - m.max(-100) * 10
        }
    } else {
        score_cp.unwrap_or(0)
    }
}

/// Maps a persisted tier string back to [`MoveTier`] cleanly for Review display.
#[must_use]
pub fn parse_move_tier_label(label: &str) -> MoveTier {
    match label {
        "Book" => MoveTier::Book,
        "Brilliant" => MoveTier::Brilliant,
        "Great" => MoveTier::Great,
        "Best" => MoveTier::Best,
        "Excellent" => MoveTier::Excellent,
        "Good" => MoveTier::Good,
        "Inaccuracy" => MoveTier::Inaccuracy,
        "Mistake" => MoveTier::Mistake,
        _ => MoveTier::Blunder,
    }
}
