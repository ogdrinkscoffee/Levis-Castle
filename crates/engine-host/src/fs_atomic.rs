//! Atomic file writes (`RULE-04`), corrupt-file quarantine, and redacted diagnostics (`RULE-11`).
//!
//! Write sequence:
//! 1. Create unique sibling temporary file in target directory.
//! 2. Write payload bytes + flush + `sync_all()`.
//! 3. Atomic rename into target path with bounded 3× jittered retry (`20ms`, `50ms`, `120ms`)
//!    for transient Windows file locks.
//! 4. Best-effort parent directory `sync_all()` (logs explicit warning on platforms where
//!    directory fsync is unsupported; never swallows silently per `RULE-01`).
//! 5. Remove sibling temp file on every failure path.

use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;

use crate::error::{HostError, HostErrorCode};

/// Fixed bounded backoff delays (milliseconds) for transient rename locks.
pub const RENAME_RETRY_DELAYS_MS: [u64; 3] = [20, 50, 120];

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(1);

/// Summary of the atomic write outcome, including any non-fatal parent-dir sync warning.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AtomicWriteReport {
    /// Final committed target path.
    pub target: PathBuf,
    /// Number of rename retry attempts performed (`0` when first rename succeeded).
    pub rename_retries: u8,
    /// Optional non-fatal warning when parent-directory sync is unsupported by the OS.
    pub parent_sync_warning: Option<String>,
}

/// Writes `bytes` to `target` atomically using a sibling temp file, `sync_all()`, and
/// bounded rename retries. Always removes the temporary file if any step fails.
pub fn atomic_write_bytes(target: &Path, bytes: &[u8]) -> Result<AtomicWriteReport, HostError> {
    let parent = target.parent().ok_or_else(|| {
        HostError::new(
            HostErrorCode::InvalidInput,
            "Target file path must include a parent directory.",
            false,
            "missing parent directory",
        )
    })?;

    fs::create_dir_all(parent).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not create the storage folder for this file.",
            false,
            "create_dir_all failed",
        )
    })?;

    let tmp_path = build_sibling_temp_path(parent, target)?;

    let write_res = (|| -> Result<(), HostError> {
        let mut tmp_file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)
            .map_err(|_| {
                HostError::new(
                    HostErrorCode::IoFailure,
                    "Could not create a temporary file to save safely.",
                    true,
                    "temp file open failed",
                )
            })?;

        tmp_file.write_all(bytes).map_err(|_| {
            HostError::new(
                HostErrorCode::IoFailure,
                "Could not finish writing data to disk.",
                true,
                "temp write_all failed",
            )
        })?;
        tmp_file.flush().map_err(|_| {
            HostError::new(
                HostErrorCode::IoFailure,
                "Could not flush saved data to disk.",
                true,
                "temp flush failed",
            )
        })?;
        tmp_file.sync_all().map_err(|_| {
            HostError::new(
                HostErrorCode::IoFailure,
                "Could not sync saved data to disk.",
                true,
                "temp sync_all failed",
            )
        })?;
        Ok(())
    })();

    if let Err(err) = write_res {
        cleanup_temp_file(&tmp_path);
        return Err(err);
    }

    let rename_retries = match rename_with_bounded_retry(&tmp_path, target) {
        Ok(retries) => retries,
        Err(err) => {
            cleanup_temp_file(&tmp_path);
            return Err(err);
        }
    };

    let parent_sync_warning = sync_parent_dir_best_effort(parent);
    Ok(AtomicWriteReport {
        target: target.to_path_buf(),
        rename_retries,
        parent_sync_warning,
    })
}

fn build_sibling_temp_path(parent: &Path, target: &Path) -> Result<PathBuf, HostError> {
    let base_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| {
            HostError::new(
                HostErrorCode::InvalidInput,
                "Target file name is missing or invalid.",
                false,
                "invalid target filename",
            )
        })?;
    let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    Ok(parent.join(format!(".{base_name}.{pid}.{seq}.{nanos}.tmp")))
}

fn rename_with_bounded_retry(tmp_path: &Path, target: &Path) -> Result<u8, HostError> {
    let mut last_kind = None;
    for attempt in 0..=RENAME_RETRY_DELAYS_MS.len() {
        match fs::rename(tmp_path, target) {
            Ok(()) => return Ok(attempt as u8),
            Err(err) => {
                let kind = err.kind();
                last_kind = Some(kind);
                let retryable = matches!(
                    kind,
                    std::io::ErrorKind::PermissionDenied
                        | std::io::ErrorKind::WouldBlock
                        | std::io::ErrorKind::Interrupted
                );
                if !retryable || attempt == RENAME_RETRY_DELAYS_MS.len() {
                    break;
                }
                // Deterministic small jitter derived from counter + attempt (zero external RNG).
                let base_ms = RENAME_RETRY_DELAYS_MS[attempt];
                let jitter_ms = (TEMP_COUNTER.load(Ordering::Relaxed) + attempt as u64) % 11;
                thread::sleep(Duration::from_millis(base_ms + jitter_ms));
            }
        }
    }
    Err(HostError::new(
        HostErrorCode::IoFailure,
        "Could not replace the target file safely. Close any app holding it open and retry.",
        true,
        format!("rename failed: {last_kind:?}"),
    ))
}

fn sync_parent_dir_best_effort(parent: &Path) -> Option<String> {
    match File::open(parent).and_then(|dir| dir.sync_all()) {
        Ok(()) => None,
        Err(err) => {
            let msg = format!(
                "Warning: parent directory sync unavailable on this platform ({})",
                err.kind()
            );
            eprintln!("[engine-host] {msg}");
            Some(msg)
        }
    }
}

fn cleanup_temp_file(tmp_path: &Path) {
    if let Err(err) = fs::remove_file(tmp_path)
        && err.kind() != std::io::ErrorKind::NotFound
    {
        eprintln!(
            "[engine-host] Warning: failed to remove temporary file ({})",
            err.kind()
        );
    }
}

/// Moves a corrupt file into `<quarantine_dir>/<utc-epoch-sec>-<sanitized-name>`.
/// Never silently deletes user data.
pub fn quarantine_file(source: &Path, quarantine_dir: &Path) -> Result<PathBuf, HostError> {
    if !source.exists() {
        return Err(HostError::new(
            HostErrorCode::NotFound,
            "The file to quarantine does not exist.",
            false,
            "quarantine source missing",
        ));
    }
    fs::create_dir_all(quarantine_dir).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not create the quarantine directory.",
            false,
            "quarantine dir creation failed",
        )
    })?;

    let raw_name = source
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("corrupt-file");
    let safe_name: String = raw_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let dest = quarantine_dir.join(format!("{ts}-{seq}-{safe_name}"));

    fs::rename(source, &dest).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not move the damaged file into quarantine.",
            true,
            "quarantine rename failed",
        )
    })?;
    let _ = sync_parent_dir_best_effort(quarantine_dir);
    Ok(dest)
}

/// Strict allowlisted pack health label permitted inside redacted diagnostics.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum PackHealthLabel {
    /// Pack is not installed.
    NotInstalled,
    /// Pack is downloading.
    Downloading,
    /// Pack integrity verification is running.
    Verifying,
    /// Pack archive extraction is running.
    Extracting,
    /// Pack is verified and ready.
    Ready,
    /// Pack is degraded or awaiting update.
    Degraded,
    /// Pack verification or load failed.
    Error,
}

/// Strict allowlist diagnostic payload (`RULE-11`).
///
/// Explicitly excludes `<HOME>`, full file paths, engine `stderr`, PGN contents, and stack traces.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DiagnosticRecord {
    /// Correlation trace identifier (sanitized).
    pub trace_id: String,
    /// Stable error code.
    pub error_code: String,
    /// Semantic app version string.
    pub app_version: String,
    /// OS identifier (`std::env::consts::OS`).
    pub os: String,
    /// CPU architecture (`std::env::consts::ARCH`).
    pub arch: String,
    /// Allowlisted pack status enum.
    pub pack_status: PackHealthLabel,
}

/// Formats a [`DiagnosticRecord`] as safe, pretty-printed JSON after token sanitization.
pub fn format_redacted_diagnostic(record: &DiagnosticRecord) -> Result<Vec<u8>, HostError> {
    let clean = DiagnosticRecord {
        trace_id: sanitize_token(&record.trace_id),
        error_code: sanitize_token(&record.error_code),
        app_version: sanitize_token(&record.app_version),
        os: sanitize_token(&record.os),
        arch: sanitize_token(&record.arch),
        pack_status: record.pack_status,
    };
    serde_json::to_vec_pretty(&clean).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not format the diagnostic report.",
            false,
            "diagnostic json serialize failed",
        )
    })
}

/// Atomically writes a redacted diagnostic record to `target`.
pub fn write_redacted_diagnostic(
    target: &Path,
    record: &DiagnosticRecord,
) -> Result<AtomicWriteReport, HostError> {
    let bytes = format_redacted_diagnostic(record)?;
    atomic_write_bytes(target, &bytes)
}

fn sanitize_token(raw: &str) -> String {
    const MAX_LEN: usize = 64;
    // Strip path separators or home-directory patterns strictly.
    if raw.contains('/') || raw.contains('\\') || raw.contains(':') {
        return "[redacted]".to_owned();
    }
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(MAX_LEN)
        .collect()
}
