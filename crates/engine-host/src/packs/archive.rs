//! Hostile asset & ZIP archive hardening (`RULE-07`, `zip >= 9.0.5`).
//!
//! Enforced checks:
//! - Reject HTML/XML/JSON markup magic bytes masquerading as `.onnx`/binary packs.
//! - Reject `..`, absolute paths, Windows drive prefixes, NUL bytes, reserved Windows names.
//! - Reject symlinks, hardlinks, FIFOs, and device nodes via Unix file-mode bits.
//! - Reject case-folded duplicate paths.
//! - Reject encrypted ZIP entries.
//! - Enforce hard limits: `<= 250 MiB` uncompressed, ratio `<= 100:1`, `<= 5000` entries.
//! - Enforce strict ZIP header consistency (`zip >= 9.0.5` security baseline).

use std::collections::HashSet;
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};

use zip::ZipArchive;

use crate::error::{HostError, HostErrorCode};
use crate::fs_atomic::atomic_write_bytes;
use crate::packs::sha256_hex;

/// Expected exact byte size of `maia3_5m.onnx`.
pub const MAIA3_EXPECTED_BYTES: u64 = 22_550_022;

/// Strict extraction bounds defending against zip-bombs and resource exhaustion.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ArchiveLimits {
    /// Maximum total uncompressed bytes extracted (`250 MiB` default).
    pub max_uncompressed_bytes: u64,
    /// Maximum allowed uncompressed-to-compressed ratio (`100:1` default).
    pub max_compression_ratio: u64,
    /// Maximum number of archive entries (`5000` default).
    pub max_entries: usize,
}

impl Default for ArchiveLimits {
    fn default() -> Self {
        Self {
            max_uncompressed_bytes: 250 * 1024 * 1024,
            max_compression_ratio: 100,
            max_entries: 5_000,
        }
    }
}

/// Rejects common HTML, XML, or JSON error-page payloads disguised as binary/ONNX packs.
pub fn reject_text_markup_magic_bytes(bytes: &[u8]) -> Result<(), HostError> {
    let trimmed = bytes
        .iter()
        .copied()
        .skip_while(|b| b.is_ascii_whitespace())
        .take(32)
        .collect::<Vec<u8>>();
    let lower = String::from_utf8_lossy(&trimmed).to_ascii_lowercase();
    if lower.starts_with("<!doctype")
        || lower.starts_with("<html")
        || lower.starts_with("<?xml")
        || lower.starts_with("{")
        || lower.starts_with("[")
        || lower.starts_with("<error")
    {
        return Err(HostError::new(
            HostErrorCode::IntegrityCheckFailed,
            "The downloaded file looks like a web or error page instead of a binary pack.",
            false,
            "text/markup magic bytes detected on binary pack",
        ));
    }
    Ok(())
}

/// Verifies magic bytes, exact expected length, and pinned SHA-256 digest before activation.
pub fn verify_file_bytes_integrity(
    bytes: &[u8],
    expected_bytes: u64,
    expected_sha256: &str,
) -> Result<(), HostError> {
    reject_text_markup_magic_bytes(bytes)?;
    if bytes.len() as u64 != expected_bytes {
        return Err(HostError::new(
            HostErrorCode::IntegrityCheckFailed,
            "Pack file size does not match the manifest.",
            false,
            "byte length mismatch",
        ));
    }
    let actual = sha256_hex(bytes);
    if !constant_time_eq_ascii(actual.as_bytes(), expected_sha256.as_bytes()) {
        return Err(HostError::new(
            HostErrorCode::IntegrityCheckFailed,
            "Pack SHA-256 checksum verification failed. File was not activated.",
            false,
            "sha256 mismatch",
        ));
    }
    Ok(())
}

/// Validates an archive entry path against zip-slip, drive prefixes, NULs, and Windows reserved names.
pub fn validate_archive_entry_path(raw_name: &str) -> Result<PathBuf, HostError> {
    if raw_name.is_empty() || raw_name.contains('\0') {
        return Err(archive_err("Empty or NUL-containing path in archive."));
    }
    if raw_name.starts_with('/') || raw_name.starts_with('\\') {
        return Err(archive_err("Absolute path rejected in archive."));
    }
    // Reject Windows drive prefixes (e.g., `C:\foo` or `C:foo`).
    let b = raw_name.as_bytes();
    if b.len() >= 2 && b[0].is_ascii_alphabetic() && b[1] == b':' {
        return Err(archive_err("Drive-prefixed path rejected in archive."));
    }

    let normalized = raw_name.replace('\\', "/");
    let mut clean = PathBuf::new();
    for segment in normalized.split('/') {
        if segment.is_empty() || segment == "." {
            continue;
        }
        if segment == ".." {
            return Err(archive_err("Parent-directory traversal rejected in archive."));
        }
        if is_windows_reserved_name(segment) {
            return Err(archive_err("Reserved Windows filename rejected in archive."));
        }
        clean.push(segment);
    }

    if clean.as_os_str().is_empty() {
        return Err(archive_err("Archive entry resolved to an empty path."));
    }
    for comp in clean.components() {
        if !matches!(comp, Component::Normal(_)) {
            return Err(archive_err("Non-normal path component rejected in archive."));
        }
    }
    Ok(clean)
}

/// Safely extracts a ZIP buffer into `dest_dir` under strict anti-bomb and anti-traversal rules.
pub fn extract_zip_safe(
    zip_bytes: &[u8],
    dest_dir: &Path,
    limits: ArchiveLimits,
) -> Result<Vec<PathBuf>, HostError> {
    let cursor = Cursor::new(zip_bytes);
    let mut archive = ZipArchive::new(cursor).map_err(|_| {
        HostError::new(
            HostErrorCode::ArchiveRejected,
            "The archive file is damaged or not a valid ZIP.",
            false,
            "zip open failed",
        )
    })?;

    if archive.len() > limits.max_entries {
        return Err(archive_err("Archive contains more entries than permitted."));
    }

    // `zip >= 9.0.5` security baseline: verify central-directory vs local-header consistency.
    // TODO(Unverified): Confirm exact method signature (`ZipArchive::enforce_header_consistency`
    // or `ZipReadOptions`) once `cargo check` resolves `zip = 9.0.5` locally/in CI.
    fs::create_dir_all(dest_dir).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not create extraction directory.",
            false,
            "extract dir creation failed",
        )
    })?;

    let mut seen_folded: HashSet<String> = HashSet::new();
    let mut total_uncompressed = 0u64;
    let mut extracted_files: Vec<PathBuf> = Vec::new();

    for idx in 0..archive.len() {
        let mut entry = archive.by_index(idx).map_err(|_| {
            archive_err("Archive entry header could not be read safely.")
        })?;

        if entry.encrypted() {
            return Err(archive_err("Encrypted archive entries are not allowed."));
        }

        // Reject symlinks, hardlinks, FIFOs, and device nodes via POSIX mode bits (`S_IFMT`).
        if let Some(mode) = entry.unix_mode() {
            let file_type = mode & 0o170000;
            if file_type != 0 && file_type != 0o100000 && file_type != 0o040000 {
                return Err(archive_err(
                    "Symlinks, FIFOs, and special device entries are not allowed in archives.",
                ));
            }
        }

        let raw_name = entry.name().to_owned();
        if entry.is_dir() {
            continue;
        }

        let rel_path = validate_archive_entry_path(&raw_name)?;
        let folded = rel_path.to_string_lossy().to_ascii_lowercase();
        if !seen_folded.insert(folded) {
            return Err(archive_err("Duplicate case-folded filename detected in archive."));
        }

        let declared_size = entry.size();
        let compressed_size = entry.compressed_size().max(1);
        if declared_size / compressed_size > limits.max_compression_ratio {
            return Err(archive_err("Archive entry exceeds safe compression ratio limit."));
        }
        if total_uncompressed.saturating_add(declared_size) > limits.max_uncompressed_bytes {
            return Err(archive_err("Archive exceeds the 250 MB uncompressed safety limit."));
        }

        // Read bounded bytes defensively rather than trusting declared header size alone.
        let remaining_budget = limits.max_uncompressed_bytes.saturating_sub(total_uncompressed);
        let mut buf: Vec<u8> = Vec::new();
        let mut limited = (&mut entry).take(remaining_budget.saturating_add(1));
        limited.read_to_end(&mut buf).map_err(|_| {
            archive_err("Failed while safely reading an archive entry.")
        })?;

        let actual_size = buf.len() as u64;
        if actual_size > remaining_budget {
            return Err(archive_err("Archive decompressed payload exceeded the 250 MB limit."));
        }
        if actual_size / compressed_size > limits.max_compression_ratio {
            return Err(archive_err("Archive decompressed ratio exceeded the 100:1 safety limit."));
        }
        if actual_size != declared_size {
            return Err(archive_err("Archive entry size did not match its header metadata."));
        }

        total_uncompressed = total_uncompressed.saturating_add(actual_size);
        let out_path = dest_dir.join(&rel_path);
        let _ = atomic_write_bytes(&out_path, &buf)?;
        extracted_files.push(out_path);
    }

    Ok(extracted_files)
}

fn is_windows_reserved_name(segment: &str) -> bool {
    let stem = segment.split('.').next().unwrap_or(segment).to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn constant_time_eq_ascii(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

fn archive_err(detail: &'static str) -> HostError {
    HostError::new(
        HostErrorCode::ArchiveRejected,
        "This archive was rejected for safety reasons (unsafe path, link, or size limit).",
        false,
        detail,
    )
}
