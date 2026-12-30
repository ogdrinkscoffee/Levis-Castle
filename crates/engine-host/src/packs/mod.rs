//! Fail-closed offline pack manager and archive hardening (`RULE-07`, `RULE-09`, `ADR-0004`).
//!
//! While `assets/models/manifest.json` keeps `maia3_5m.onnx` at `enabled: false` and
//! `sha256: null`, download and activation are strictly refused with
//! [`HostErrorCode::ModelManifestLocked`]. No fake hashes or silent Stockfish fallback.

pub mod archive;

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::{HostError, HostErrorCode};
use crate::fs_atomic::atomic_write_bytes;
use crate::timeouts::EngineTimeoutsConfig;

pub use archive::{
    ArchiveLimits, MAIA3_EXPECTED_BYTES, extract_zip_safe, reject_text_markup_magic_bytes,
    verify_file_bytes_integrity,
};

/// Extra disk headroom required before downloading/extracting any pack (`128 MiB`).
pub const DISK_HEADROOM_BYTES: u64 = 128 * 1024 * 1024;

/// Lifecycle state machine for an offline model or dataset pack.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum PackState {
    /// Pack is not yet downloaded or imported.
    NotInstalled,
    /// Pack `.part` download is actively streaming.
    Downloading,
    /// Pack size, magic bytes, and pinned SHA-256 are being verified.
    Verifying,
    /// Verified archive is being safely extracted.
    Extracting,
    /// Pack is verified and ready for local loading.
    Ready,
    /// Pack is present but degraded (e.g., manifest mismatch or stale version).
    Degraded,
    /// Last operation failed; safe retry or manual re-import available.
    Error,
}

/// Top-level `assets/models/manifest.json` schema.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelManifest {
    /// Manifest format version.
    #[serde(rename = "$schema_version")]
    pub schema_version: u32,
    /// Project name.
    pub project: String,
    /// Integrity policy (`"fail-closed"`).
    pub policy: String,
    /// Human-readable status note.
    pub note: Option<String>,
    /// Declared model entries.
    pub models: Vec<ModelManifestEntry>,
}

/// Individual model entry inside `assets/models/manifest.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ModelManifestEntry {
    /// Stable model ID (e.g., `"maia3_5m"`).
    pub id: String,
    /// Expected filename (e.g., `"maia3_5m.onnx"`).
    pub filename: String,
    /// Exact expected byte size.
    #[serde(rename = "expectedBytes")]
    pub expected_bytes: u64,
    /// Pinned lowercase 64-char hex SHA-256 digest (`null` = locked / fail-closed).
    pub sha256: Option<String>,
    /// Verified upstream weight license (`null` = locked / fail-closed).
    pub upstream_license: Option<String>,
    /// Official HTTPS download URL (`null` = locked / fail-closed).
    pub source_url: Option<String>,
    /// Whether automated download/activation is allowed.
    pub enabled: bool,
    /// Human-readable gate status.
    pub status: String,
}

/// Parses `assets/models/manifest.json` strictly under fail-closed policy (`RULE-09`).
pub fn parse_manifest_fail_closed(json_text: &str) -> Result<ModelManifest, HostError> {
    let manifest: ModelManifest = serde_json::from_str(json_text).map_err(|_| {
        HostError::new(
            HostErrorCode::IntegrityCheckFailed,
            "The model manifest file is unreadable or malformed.",
            false,
            "manifest json parse failed",
        )
    })?;
    if manifest.policy != "fail-closed" {
        return Err(HostError::new(
            HostErrorCode::IntegrityCheckFailed,
            "Model manifest policy must be set to fail-closed.",
            false,
            "manifest policy not fail-closed",
        ));
    }
    Ok(manifest)
}

/// Validates that a model entry is explicitly unlocked with a real pinned SHA-256 and HTTPS URL.
///
/// While `enabled == false` or `sha256 == None`, returns [`HostErrorCode::ModelManifestLocked`].
pub fn require_unlocked_model(entry: &ModelManifestEntry) -> Result<&str, HostError> {
    if !entry.enabled {
        return Err(HostError::new(
            HostErrorCode::ModelManifestLocked,
            "Maia-3 weights are locked until the official SHA-256 hash and weight license are verified.",
            false,
            format!("model {} disabled in manifest", entry.id),
        ));
    }
    let sha = entry.sha256.as_deref().ok_or_else(|| {
        HostError::new(
            HostErrorCode::ModelManifestLocked,
            "Maia-3 weights have no pinned SHA-256 digest and cannot be activated yet.",
            false,
            format!("model {} missing sha256", entry.id),
        )
    })?;
    if !is_valid_sha256_hex(sha) {
        return Err(HostError::new(
            HostErrorCode::IntegrityCheckFailed,
            "Model manifest contains an invalid SHA-256 digest format.",
            false,
            format!("model {} invalid sha256 hex", entry.id),
        ));
    }
    if entry.upstream_license.as_deref().unwrap_or("").trim().is_empty() {
        return Err(HostError::new(
            HostErrorCode::ModelManifestLocked,
            "Model upstream weight license must be verified before activation.",
            false,
            format!("model {} missing upstream_license", entry.id),
        ));
    }
    Ok(sha)
}

/// Validates an official HTTPS download URL (rejects plaintext HTTP, credentials, or empty URLs).
pub fn validate_https_download_url(url: &str) -> Result<(), HostError> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") {
        return Err(HostError::new(
            HostErrorCode::InvalidInput,
            "Pack downloads require an official HTTPS URL.",
            false,
            "rejected non-https download url",
        ));
    }
    let rest = &trimmed["https://".len()..];
    if rest.is_empty() || rest.contains('@') || rest.chars().any(char::is_control) {
        return Err(HostError::new(
            HostErrorCode::InvalidInput,
            "Download URL format is invalid or contains unsupported characters.",
            false,
            "malformed download url",
        ));
    }
    Ok(())
}

/// Checks free disk space headroom before downloading or extracting a pack.
pub fn check_free_space(
    available_bytes: u64,
    compressed_bytes: u64,
    installed_bytes: u64,
) -> Result<(), HostError> {
    let required = compressed_bytes
        .saturating_add(installed_bytes)
        .saturating_add(DISK_HEADROOM_BYTES);
    if available_bytes < required {
        return Err(HostError::new(
            HostErrorCode::InsufficientDiskSpace,
            "Not enough free disk space to download and verify this pack safely.",
            false,
            "free space below required headroom",
        ));
    }
    Ok(())
}

/// Verifies and imports a user-supplied local model pack file atomically.
///
/// Refuses locked manifests (`MODEL_MANIFEST_LOCKED`), text/markup spoofed payloads,
/// wrong byte lengths, and mismatched SHA-256 digests.
pub fn import_local_model_pack(
    entry: &ModelManifestEntry,
    source_path: &Path,
    dest_dir: &Path,
    available_disk_bytes: u64,
) -> Result<PathBuf, HostError> {
    let expected_sha = require_unlocked_model(entry)?;
    check_free_space(available_disk_bytes, 0, entry.expected_bytes)?;

    let bytes = fs::read(source_path).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not read the selected local pack file.",
            false,
            "local pack read failed",
        )
    })?;
    verify_file_bytes_integrity(&bytes, entry.expected_bytes, expected_sha)?;

    let dest = dest_dir.join(&entry.filename);
    let _ = atomic_write_bytes(&dest, &bytes)?;
    Ok(dest)
}

/// Transport abstraction for resumable HTTPS `.part` pack downloads.
///
/// Kept trait-based so no unverified TLS dependency is pulled into `engine-host` before lockfile
/// generation; real HTTPS client wires behind this trait in CI/desktop integration.
pub trait DownloadTransport {
    /// Streams bytes from `url` starting at HTTP `Range: bytes=<offset>-`.
    fn fetch_range(
        &mut self,
        url: &str,
        offset: u64,
        connect_timeout: Duration,
        read_timeout: Duration,
    ) -> Result<Vec<u8>, HostError>;
}

/// Downloads a pack to `<filename>.part` with bounded jittered retries, verifies exact size
/// + magic bytes + pinned SHA-256, and commits atomically ONLY after verification passes.
pub fn download_pack_resumable(
    entry: &ModelManifestEntry,
    dest_dir: &Path,
    available_disk_bytes: u64,
    timeouts: EngineTimeoutsConfig,
    transport: &mut dyn DownloadTransport,
) -> Result<(PathBuf, PackState), HostError> {
    let expected_sha = require_unlocked_model(entry)?;
    let url = entry.source_url.as_deref().ok_or_else(|| {
        HostError::new(
            HostErrorCode::ModelManifestLocked,
            "No verified download URL is configured for this model pack.",
            false,
            "missing source_url",
        )
    })?;
    validate_https_download_url(url)?;
    check_free_space(available_disk_bytes, entry.expected_bytes, entry.expected_bytes)?;

    fs::create_dir_all(dest_dir).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not create the pack directory.",
            false,
            "pack dir creation failed",
        )
    })?;
    let part_path = dest_dir.join(format!("{}.part", entry.filename));
    let mut offset = fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
    if offset > entry.expected_bytes {
        let _ = fs::remove_file(&part_path);
        offset = 0;
    }

    let mut attempt = 0u8;
    while offset < entry.expected_bytes {
        match transport.fetch_range(
            url,
            offset,
            timeouts.download_connect_timeout,
            timeouts.download_read_timeout,
        ) {
            Ok(chunk) if !chunk.is_empty() => {
                if offset.saturating_add(chunk.len() as u64) > entry.expected_bytes {
                    let _ = fs::remove_file(&part_path);
                    return Err(HostError::new(
                        HostErrorCode::IntegrityCheckFailed,
                        "Downloaded pack exceeded its expected size and was discarded.",
                        false,
                        "download exceeded expected_bytes",
                    ));
                }
                let mut part_file = OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&part_path)
                    .map_err(|_| {
                        HostError::new(
                            HostErrorCode::IoFailure,
                            "Could not open the partial download file.",
                            true,
                            "part open failed",
                        )
                    })?;
                part_file.write_all(&chunk).map_err(|_| {
                    HostError::new(
                        HostErrorCode::IoFailure,
                        "Could not write downloaded bytes to disk.",
                        true,
                        "part write failed",
                    )
                })?;
                part_file.sync_all().map_err(|_| {
                    HostError::new(
                        HostErrorCode::IoFailure,
                        "Could not flush downloaded bytes to disk.",
                        true,
                        "part sync_all failed",
                    )
                })?;
                offset = offset.saturating_add(chunk.len() as u64);
                attempt = 0;
            }
            Ok(_) | Err(_) => {
                attempt = attempt.saturating_add(1);
                if attempt > timeouts.max_transient_retries {
                    return Err(HostError::new(
                        HostErrorCode::DownloadFailed,
                        "Pack download failed after retries. Check your connection and resume.",
                        true,
                        "download retries exhausted",
                    ));
                }
                let backoff_ms = 50u64.saturating_mul(1u64 << attempt.min(4));
                thread::sleep(Duration::from_millis(backoff_ms));
            }
        }
    }

    let bytes = fs::read(&part_path).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not read the downloaded pack for verification.",
            false,
            "part read for verify failed",
        )
    })?;
    if let Err(err) = verify_file_bytes_integrity(&bytes, entry.expected_bytes, expected_sha) {
        let _ = fs::remove_file(&part_path);
        return Err(err);
    }

    let final_path = dest_dir.join(&entry.filename);
    let _ = atomic_write_bytes(&final_path, &bytes)?;
    let _ = fs::remove_file(&part_path);
    Ok((final_path, PackState::Ready))
}

/// Checks whether `hex` is a strict 64-character lowercase SHA-256 hex digest.
#[must_use]
pub fn is_valid_sha256_hex(hex: &str) -> bool {
    hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// Computes lowercase hex SHA-256 for `bytes`.
#[must_use]
pub fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{b:02x}"));
    }
    out
}
