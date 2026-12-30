//! Deterministic integration tests for `engine-host` (M2).
//!
//! Uses `?` error propagation (zero `.unwrap()`, `.expect()`, or `panic!()` calls) so tests
//! stay clean under strict workspace Clippy lints (`--all-targets -- -D warnings`).

use std::fs;
use std::io::{Cursor, Write};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chess_core::StrengthSelection;
use engine_host::engines::{
    MAX_UCI_LINE_BYTES, Maia3SessionConfig, Maia3SessionHost, build_stockfish_strength_commands,
    parse_uci_bestmove,
};
use engine_host::error::{HostError, HostErrorCode};
use engine_host::fs_atomic::{
    DiagnosticRecord, PackHealthLabel, atomic_write_bytes, format_redacted_diagnostic,
    quarantine_file,
};
use engine_host::packs::archive::{
    ArchiveLimits, extract_zip_safe, reject_text_markup_magic_bytes, validate_archive_entry_path,
    verify_file_bytes_integrity,
};
use engine_host::packs::{
    ModelManifestEntry, parse_manifest_fail_closed, require_unlocked_model, sha256_hex,
};
use engine_host::storage::{
    AnalysisCache, AnalysisCacheKey, GameRecord, LocalOnlySyncAdapter, LocalStore, OpenMode,
    SyncRepository, SyncStatus, WipeConfirmation,
};
use engine_host::timeouts::EngineTimeoutsConfig;
use zip::ZipWriter;
use zip::write::SimpleFileOptions;

fn temp_test_dir(tag: &str) -> Result<PathBuf, HostError> {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!("levis_castle_m2_{tag}_{nanos}"));
    fs::create_dir_all(&dir).map_err(|_| {
        HostError::new(HostErrorCode::IoFailure, "temp dir create failed", false, "tmp")
    })?;
    Ok(dir)
}

fn sample_game(id: &str, played_at: i64) -> GameRecord {
    GameRecord {
        id: id.to_owned(),
        white_label: "Clara".to_owned(),
        black_label: "Rowan".to_owned(),
        engine_kind: Some("maia3".to_owned()),
        target_elo: Some(1500),
        result: "1-0".to_owned(),
        termination: "checkmate".to_owned(),
        time_control: "5+0".to_owned(),
        initial_fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1".to_owned(),
        final_fen: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1".to_owned(),
        pgn_text: "[Event \"Test\"]\n[Site \"Local\"]\n[Date \"2026.12.30\"]\n[Round \"1\"]\n[White \"Clara\"]\n[Black \"Rowan\"]\n[Result \"*\"]\n\n1. e4 *\n".to_owned(),
        played_at,
        created_at: played_at,
    }
}

#[test]
fn atomic_write_quarantine_and_redacted_diagnostics() -> Result<(), HostError> {
    let dir = temp_test_dir("atomic")?;
    let target = dir.join("state.json");
    let report = atomic_write_bytes(&target, b"{\"ok\":true}")?;
    assert_eq!(report.target, target);
    assert_eq!(fs::read(&target).map_err(|_| HostError::new(HostErrorCode::IoFailure, "read", false, "read"))?, b"{\"ok\":true}");

    // Ensure no leftover .tmp files remain after commit.
    let entries: Vec<_> = fs::read_dir(&dir)
        .map_err(|_| HostError::new(HostErrorCode::IoFailure, "readdir", false, "readdir"))?
        .flatten()
        .collect();
    assert_eq!(entries.len(), 1);

    // Quarantine moves rather than deleting.
    let qdir = dir.join("quarantine");
    let moved = quarantine_file(&target, &qdir)?;
    assert!(!target.exists());
    assert!(moved.exists());

    // Redacted diagnostics scrub paths & colon segments.
    let diag = DiagnosticRecord {
        trace_id: "trace-123".to_owned(),
        error_code: "HOST_IO_FAILURE".to_owned(),
        app_version: "0.1.0".to_owned(),
        os: "linux".to_owned(),
        arch: "x86_64".to_owned(),
        pack_status: PackHealthLabel::NotInstalled,
    };
    let json = format_redacted_diagnostic(&diag)?;
    let text = String::from_utf8(json).map_err(|_| HostError::new(HostErrorCode::IoFailure, "utf8", false, "utf8"))?;
    assert!(text.contains("trace-123"));
    assert!(text.contains("NOT_INSTALLED"));

    let leaky = DiagnosticRecord {
        trace_id: "C:\\Users\\alice\\secret".to_owned(),
        error_code: "/home/alice/err".to_owned(),
        app_version: "0.1.0".to_owned(),
        os: "linux".to_owned(),
        arch: "x86_64".to_owned(),
        pack_status: PackHealthLabel::Error,
    };
    let scrubbed = String::from_utf8(format_redacted_diagnostic(&leaky)?)
        .map_err(|_| HostError::new(HostErrorCode::IoFailure, "utf8", false, "utf8"))?;
    assert!(!scrubbed.contains("alice"));
    assert!(scrubbed.contains("[redacted]"));

    let _ = fs::remove_dir_all(&dir);
    Ok(())
}

#[test]
fn sqlite_schema_wal_pagination_export_import_wipe_and_sync_seam() -> Result<(), HostError> {
    let dir = temp_test_dir("sqlite")?;
    let db_path = dir.join("leviscastle.db");
    let mut store = LocalStore::open_file(&db_path)?;
    assert_eq!(store.mode(), OpenMode::ReadWrite);
    assert_eq!(store.journal_mode()?.to_ascii_lowercase(), "wal");

    let tables = store.list_tables()?;
    for expected in [
        "audit_events",
        "game_moves",
        "games",
        "installed_packs",
        "openings_progress",
        "puzzle_attempts",
        "puzzles",
        "settings",
        "stats_snapshots",
    ] {
        assert!(tables.contains(&expected.to_owned()));
    }

    for i in 1..=5 {
        store.upsert_game(&sample_game(&format!("g{i}"), 1_000 + i))?;
    }
    let p1 = store.list_games_page(None, Some(2))?;
    assert_eq!(p1.items.len(), 2);
    assert_eq!(p1.items[0].id, "g5");
    assert!(p1.next_cursor.is_some());

    let p2 = store.list_games_page(p1.next_cursor.as_ref(), Some(2))?;
    assert_eq!(p2.items.len(), 2);
    assert_eq!(p2.items[0].id, "g3");

    // Export + checksum tampering rejection
    let bundle = store.export_bundle()?;
    let mut tampered = bundle.clone();
    tampered.games_pgn.push(b'X');
    assert_eq!(
        store.import_bundle(&tampered).err().map(|e| e.code),
        Some(HostErrorCode::IntegrityCheckFailed)
    );

    // Wipe guard rejects missing confirmation
    assert_eq!(
        store
            .wipe_all_local_data(&WipeConfirmation {
                acknowledged: true,
                phrase: "wrong".to_owned(),
            })
            .err()
            .map(|e| e.code),
        Some(HostErrorCode::WipeConfirmationRequired)
    );
    store.wipe_all_local_data(&WipeConfirmation {
        acknowledged: true,
        phrase: "ERASE ALL LOCAL DATA".to_owned(),
    })?;
    assert!(store.list_games_page(None, None)?.items.is_empty());

    // Valid bundle re-import restores all 5 games
    let restored = store.import_bundle(&bundle)?;
    assert_eq!(restored, 5);

    // Sync seam reports strictly LocalOnly
    let sync = LocalOnlySyncAdapter;
    assert_eq!(sync.status(), SyncStatus::LocalOnly);
    assert_eq!(sync.pending_changes(), 0);

    // Bounded LRU cache eviction & pack invalidation
    let mut cache: AnalysisCache<i32> = AnalysisCache::new(20);
    let k1 = AnalysisCacheKey {
        workspace_key: "default".to_owned(),
        pack_version: "sf19".to_owned(),
        position_key: "p1".to_owned(),
    };
    let k2 = AnalysisCacheKey {
        workspace_key: "default".to_owned(),
        pack_version: "sf19".to_owned(),
        position_key: "p2".to_owned(),
    };
    let k3 = AnalysisCacheKey {
        workspace_key: "default".to_owned(),
        pack_version: "maia3".to_owned(),
        position_key: "p3".to_owned(),
    };
    cache.insert(k1.clone(), 1, 10);
    cache.insert(k2.clone(), 2, 10);
    cache.insert(k3.clone(), 3, 10); // Evicts k1
    assert!(cache.get(&k1).is_none());
    assert_eq!(cache.used_bytes(), 20);
    cache.invalidate_pack("sf19");
    assert!(cache.get(&k2).is_none());
    assert_eq!(cache.get(&k3), Some(&3));

    drop(store);
    // Corrupt DB detection + quarantine + start fresh
    let corrupt_path = dir.join("corrupt.db");
    atomic_write_bytes(&corrupt_path, b"not a sqlite file")?;
    assert_eq!(
        LocalStore::open_file(&corrupt_path).err().map(|e| e.code),
        Some(HostErrorCode::DatabaseCorrupt)
    );
    let qdir = dir.join("quarantine");
    let fresh = LocalStore::start_fresh(&corrupt_path, &qdir)?;
    assert_eq!(fresh.mode(), OpenMode::ReadWrite);
    assert!(qdir.exists());

    let _ = fs::remove_dir_all(&dir);
    Ok(())
}

#[test]
fn fail_closed_manifest_and_hostile_archive_rejections() -> Result<(), HostError> {
    let manifest_raw = include_str!("../../../assets/models/manifest.json");
    let manifest = parse_manifest_fail_closed(manifest_raw)?;
    let entry = manifest
        .models
        .first()
        .ok_or_else(|| HostError::new(HostErrorCode::NotFound, "missing model", false, "empty"))?;
    assert_eq!(
        require_unlocked_model(entry).err().map(|e| e.code),
        Some(HostErrorCode::ModelManifestLocked)
    );

    // HTML / XML / JSON masquerading as binary ONNX pack
    for spoof in [
        b"<!doctype html><html>error</html>".as_slice(),
        b"  <?xml version=\"1.0\"?><Error/>".as_slice(),
        b"{\"error\":\"not found\"}".as_slice(),
    ] {
        assert_eq!(
            reject_text_markup_magic_bytes(spoof).err().map(|e| e.code),
            Some(HostErrorCode::IntegrityCheckFailed)
        );
    }

    let valid_bin = b"\x08\x07\x12\x06maia3\x00";
    let digest = sha256_hex(valid_bin);
    verify_file_bytes_integrity(valid_bin, valid_bin.len() as u64, &digest)?;
    assert!(verify_file_bytes_integrity(valid_bin, valid_bin.len() as u64 + 1, &digest).is_err());

    // Archive path traversal & Windows reserved name rejections
    for bad_path in [
        "../escape.txt",
        "/etc/passwd",
        "\\Windows\\System32\\cmd.exe",
        "C:\\temp\\bad.txt",
        "sub/CON.txt",
        "sub/nul",
        "good\0bad.txt",
    ] {
        assert!(validate_archive_entry_path(bad_path).is_err());
    }

    // Build small malicious zip with duplicate case-folded entry names
    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zw = ZipWriter::new(&mut cursor);
        let opts = SimpleFileOptions::default();
        zw.start_file("packs/Data.bin", opts)
            .map_err(|_| HostError::new(HostErrorCode::ArchiveRejected, "zip", false, "start1"))?;
        zw.write_all(b"abc")
            .map_err(|_| HostError::new(HostErrorCode::ArchiveRejected, "zip", false, "w1"))?;
        zw.start_file("packs/data.bin", opts)
            .map_err(|_| HostError::new(HostErrorCode::ArchiveRejected, "zip", false, "start2"))?;
        zw.write_all(b"def")
            .map_err(|_| HostError::new(HostErrorCode::ArchiveRejected, "zip", false, "w2"))?;
        zw.finish()
            .map_err(|_| HostError::new(HostErrorCode::ArchiveRejected, "zip", false, "fin"))?;
    }
    let dir = temp_test_dir("zip")?;
    assert_eq!(
        extract_zip_safe(cursor.get_ref(), &dir, ArchiveLimits::default())
            .err()
            .map(|e| e.code),
        Some(HostErrorCode::ArchiveRejected)
    );
    let _ = fs::remove_dir_all(&dir);
    Ok(())
}

#[test]
fn engine_timeouts_uci_parser_strength_map_and_maia_gate() -> Result<(), HostError> {
    let desktop = EngineTimeoutsConfig::default();
    assert_eq!(desktop.stockfish_idle_unload, Duration::from_secs(120));
    assert_eq!(desktop.maia3_idle_unload, Duration::from_secs(120));
    assert_eq!(desktop.stockfish_command_timeout, Duration::from_secs(15));

    let mobile = EngineTimeoutsConfig::low_memory_mobile();
    assert_eq!(mobile.stockfish_idle_unload, Duration::from_secs(30));
    assert_eq!(mobile.maia3_idle_unload, Duration::from_secs(30));

    let bm = parse_uci_bestmove("bestmove e2e4 ponder e7e5")?;
    assert_eq!(bm.as_ref().map(|b| b.best_move.as_str()), Some("e2e4"));
    assert_eq!(bm.and_then(|b| b.ponder), Some("e7e5".to_owned()));
    assert!(parse_uci_bestmove("bestmove (none)").is_err());
    assert!(parse_uci_bestmove(&"a".repeat(MAX_UCI_LINE_BYTES + 1)).is_err());

    let max_cmds = build_stockfish_strength_commands(StrengthSelection::Max);
    assert!(max_cmds.iter().any(|c| c.contains("UCI_LimitStrength value false")));
    let elo_cmds = build_stockfish_strength_commands(StrengthSelection::Elo(1800));
    assert!(elo_cmds.iter().any(|c| c.contains("UCI_Elo value 1800")));
    let low_cmds = build_stockfish_strength_commands(StrengthSelection::Elo(500));
    assert!(low_cmds.iter().any(|c| c.contains("Skill Level")));

    // Maia-3 host refuses locked manifest honestly.
    let mut host = Maia3SessionHost::new(desktop);
    let locked = ModelManifestEntry {
        id: "maia3_5m".to_owned(),
        filename: "maia3_5m.onnx".to_owned(),
        expected_bytes: 22_550_022,
        sha256: None,
        upstream_license: None,
        source_url: None,
        enabled: false,
        status: "BLOCKED".to_owned(),
    };
    let cfg = Maia3SessionConfig::cpu_default(PathBuf::from("nonexistent.onnx"), desktop);
    assert_eq!(
        host.load_verified(&locked, &cfg).err().map(|e| e.code),
        Some(HostErrorCode::ModelManifestLocked)
    );
    Ok(())
}
