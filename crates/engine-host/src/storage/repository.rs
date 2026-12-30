//! Local SQLite repository with WAL, `PRAGMA quick_check`, rolling pre-migration backups,
//! fail-closed newer-schema guard, corrupt quarantine, cursor pagination, export/import,
//! and double-confirm local wipe.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OpenFlags, params};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::{HostError, HostErrorCode};
use crate::fs_atomic::{atomic_write_bytes, quarantine_file};
use crate::storage::schema::{MIGRATIONS, SCHEMA_VERSION};

/// Default page size for cursor-paginated game history.
pub const DEFAULT_PAGE_LIMIT: usize = 50;
/// Hard maximum page size for cursor-paginated game history.
pub const MAX_PAGE_LIMIT: usize = 200;
/// Number of rolling `<db>.bak-v<old>` pre-migration backups retained.
pub const MAX_PRE_MIGRATION_BACKUPS: usize = 3;
/// Explicit phrase required to execute a destructive wipe of all local data.
pub const WIPE_CONFIRM_PHRASE: &str = "ERASE ALL LOCAL DATA";

/// Mode under which [`LocalStore`] opened the SQLite database.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpenMode {
    /// Normal read/write access at [`SCHEMA_VERSION`].
    ReadWrite,
    /// Fail-closed read-only mode because on-disk schema version exceeds app version.
    ReadOnlyNewerSchema {
        /// Version stored inside the database header.
        on_disk_version: i32,
    },
}

/// Cursor tuple `(played_at DESC, id DESC)` for deterministic pagination.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GameCursor {
    /// Unix epoch timestamp of the last row on the previous page.
    pub played_at: i64,
    /// Game ID tie-breaker of the last row on the previous page.
    pub id: String,
}

/// Summary row for a stored game.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameRecord {
    /// Unique game identifier.
    pub id: String,
    /// White player label (non-PII).
    pub white_label: String,
    /// Black player label (non-PII).
    pub black_label: String,
    /// Optional engine family (`"maia3"` / `"stockfish19"`).
    pub engine_kind: Option<String>,
    /// Optional numeric target Elo.
    pub target_elo: Option<i64>,
    /// PGN result marker (`1-0`, `0-1`, `1/2-1/2`, `*`).
    pub result: String,
    /// Termination descriptor (e.g., `checkmate`, `timeout`, `resign`).
    pub termination: String,
    /// Time control label (e.g., `5+0`, `untimed`).
    pub time_control: String,
    /// Initial FEN.
    pub initial_fen: String,
    /// Final FEN.
    pub final_fen: String,
    /// Full PGN text.
    pub pgn_text: String,
    /// Played timestamp (Unix seconds).
    pub played_at: i64,
    /// Inserted timestamp (Unix seconds).
    pub created_at: i64,
}

/// Cursor-paginated response slice.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CursorPage<T> {
    /// Items for this page.
    pub items: Vec<T>,
    /// Cursor pointing to the next page, if more rows remain.
    pub next_cursor: Option<GameCursor>,
}

/// Double-confirmation guard preventing accidental deletion of all local data.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WipeConfirmation {
    /// First explicit boolean acknowledgment.
    pub acknowledged: bool,
    /// Exact typed confirmation phrase (`ERASE ALL LOCAL DATA`).
    pub phrase: String,
}

impl WipeConfirmation {
    /// Verifies both confirmation guards are satisfied.
    #[must_use]
    pub fn is_valid(&self) -> bool {
        self.acknowledged && self.phrase.trim() == WIPE_CONFIRM_PHRASE
    }
}

/// Export bundle written to disk as `games.pgn`, `data.json`, and `manifest.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExportManifest {
    /// Format version.
    pub format_version: u32,
    /// Creation timestamp (Unix seconds).
    pub exported_at: i64,
    /// Number of exported games.
    pub game_count: usize,
    /// Lowercase hex SHA-256 of `games.pgn`.
    pub games_pgn_sha256: String,
    /// Lowercase hex SHA-256 of `data.json`.
    pub data_json_sha256: String,
}

/// In-memory snapshot of exported file payloads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExportBundle {
    /// Combined PGN text (`games.pgn`).
    pub games_pgn: Vec<u8>,
    /// Structured JSON export (`data.json`).
    pub data_json: Vec<u8>,
    /// Checksum manifest (`manifest.json`).
    pub manifest_json: Vec<u8>,
}

/// Individual move + optional review metadata persisted in `game_moves`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GameMoveRow {
    /// Zero-based half-move ply index.
    pub ply: i32,
    /// Move in UCI notation.
    pub uci: String,
    /// Move in SAN notation.
    pub san: String,
    /// Optional Stockfish evaluation in centipawns (White perspective).
    pub eval_cp: Option<i32>,
    /// Optional serialized [`chess_core::MoveTier`] label.
    pub move_tier: Option<String>,
    /// Optional remaining clock milliseconds after this ply.
    pub clock_ms_left: Option<i64>,
}

/// Verified CC0 puzzle row stored in `puzzles` (zero unverified fabricated rows).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PuzzleRow {
    /// Unique puzzle ID.
    pub id: String,
    /// Source pack identifier.
    pub pack_id: String,
    /// Starting FEN position.
    pub fen: String,
    /// Space-separated solution moves in UCI notation.
    pub solution_uci: String,
    /// Puzzle Glicko-2 rating.
    pub rating: i32,
    /// Space-separated theme tags.
    pub themes: String,
    /// Verified SPDX license string (`CC0-1.0`).
    pub source_license: String,
}

/// Single puzzle solve attempt persisted in `puzzle_attempts`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PuzzleAttemptRow {
    /// Unique attempt ID.
    pub id: String,
    /// Target puzzle ID.
    pub puzzle_id: String,
    /// Whether the user solved the puzzle cleanly.
    pub solved: bool,
    /// Elapsed solve time in milliseconds.
    pub elapsed_ms: i64,
    /// User puzzle rating before attempt.
    pub rating_before: f64,
    /// User puzzle rating after attempt.
    pub rating_after: f64,
    /// Unix seconds timestamp.
    pub attempted_at: i64,
}

/// Spaced-repetition progress row for an opening line in `openings_progress`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OpeningProgressRow {
    /// Stable opening line identifier.
    pub line_id: String,
    /// Source opening pack identifier.
    pub pack_id: String,
    /// Successful consecutive reviews.
    pub repetitions: i32,
    /// Interval days until next review.
    pub interval_days: i32,
    /// SM-2 ease factor (`>= 1.3`).
    pub ease_factor: f64,
    /// Due local calendar epoch day.
    pub due_epoch_day: i64,
    /// Updated Unix seconds timestamp.
    pub updated_at: i64,
}

/// Glicko-2 & daily-streak history snapshot row in `stats_snapshots`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StatsSnapshotRow {
    /// Unique snapshot ID.
    pub id: String,
    /// Metric category (`"puzzle"` or game mode slug).
    pub metric_group: String,
    /// Glicko-2 rating estimate.
    pub rating: f64,
    /// Glicko-2 rating deviation.
    pub rd: f64,
    /// Glicko-2 volatility.
    pub volatility: f64,
    /// Current daily streak count.
    pub streak_current: i32,
    /// Best daily streak count.
    pub streak_longest: i32,
    /// Capture timestamp (Unix seconds).
    pub captured_at: i64,
}

/// Installed model/dataset pack record in `installed_packs`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InstalledPackRow {
    /// Pack identifier (e.g. `"maia3_5m"`, `"stockfish_19"`).
    pub pack_id: String,
    /// Pack version string.
    pub version: String,
    /// Lowercase SHA-256 hex digest (or `"locked"` when disabled).
    pub sha256: String,
    /// Payload byte size.
    pub size_bytes: i64,
    /// Serialized [`crate::packs::PackState`] name.
    pub status: String,
    /// Install/check timestamp (Unix seconds).
    pub installed_at: i64,
}

/// Live local statistics aggregated directly from SQLite (`RULE-03`: zero fake numbers).
#[derive(Debug, Clone, PartialEq)]
pub struct DashboardStats {
    /// Total saved games in SQLite.
    pub total_games: usize,
    /// White wins (`1-0`).
    pub white_wins: usize,
    /// Black wins (`0-1`).
    pub black_wins: usize,
    /// Drawn completed games (`1/2-1/2`).
    pub draws: usize,
    /// Unfinished ongoing games (`*`).
    pub ongoing: usize,
    /// Total verified puzzles currently imported.
    pub puzzle_count: usize,
    /// Total recorded puzzle attempts.
    pub puzzle_attempts: usize,
    /// Solved puzzle attempts.
    pub puzzle_solved: usize,
    /// Latest puzzle Glicko-2 rating (`1500.0` default when unrated).
    pub puzzle_rating: f64,
    /// Current puzzle daily streak.
    pub current_streak: i32,
    /// Longest puzzle daily streak.
    pub best_streak: i32,
    /// Total tracked opening repertoire lines.
    pub opening_lines: usize,
    /// Recent rating history points for dashboard summary.
    pub recent_snapshots: Vec<StatsSnapshotRow>,
}

/// Local SQLite store handle enforcing durability, safety pragmas, and zero raw SQL concatenation.
pub struct LocalStore {
    conn: Connection,
    db_path: Option<PathBuf>,
    mode: OpenMode,
}

impl LocalStore {
    /// Opens an in-memory store (used primarily for deterministic tests).
    pub fn open_in_memory() -> Result<Self, HostError> {
        let conn = Connection::open_in_memory().map_err(|_| {
            HostError::new(
                HostErrorCode::StorageFailure,
                "Could not initialize local storage in memory.",
                false,
                "sqlite open_in_memory failed",
            )
        })?;
        apply_pragmas(&conn, false)?;
        apply_migrations(&conn, None)?;
        Ok(Self {
            conn,
            db_path: None,
            mode: OpenMode::ReadWrite,
        })
    }

    /// Opens or creates a durable file-backed SQLite database at `db_path`.
    ///
    /// Performs `PRAGMA quick_check`, backs up prior to migrations (retaining last `3`),
    /// and switches to fail-closed read-only mode if `onDiskVersion > SCHEMA_VERSION`.
    pub fn open_file(db_path: &Path) -> Result<Self, HostError> {
        if let Some(parent) = db_path.parent() {
            fs::create_dir_all(parent).map_err(|_| {
                HostError::new(
                    HostErrorCode::IoFailure,
                    "Could not create the database storage directory.",
                    false,
                    "db parent create_dir_all failed",
                )
            })?;
        }

        let existed = db_path.exists();
        let conn = Connection::open(db_path).map_err(|_| {
            HostError::new(
                HostErrorCode::DatabaseCorrupt,
                "Could not open the local database file.",
                false,
                "sqlite open failed",
            )
        })?;

        if !quick_check_ok(&conn) {
            return Err(HostError::new(
                HostErrorCode::DatabaseCorrupt,
                "The local database appears damaged and should be quarantined before restoring or starting fresh.",
                false,
                "PRAGMA quick_check failed",
            ));
        }

        let on_disk_version: i32 = conn
            .query_row("PRAGMA user_version;", [], |row| row.get(0))
            .map_err(|_| {
                HostError::new(
                    HostErrorCode::StorageFailure,
                    "Could not read the local database schema version.",
                    false,
                    "read user_version failed",
                )
            })?;

        if on_disk_version > SCHEMA_VERSION {
            drop(conn);
            let ro = Connection::open_with_flags(
                db_path,
                OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
            )
            .map_err(|_| {
                HostError::new(
                    HostErrorCode::SchemaTooNew,
                    "This database was created by a newer version of Levi's Castle and cannot be opened read-only.",
                    false,
                    "failed read-only open for newer schema",
                )
            })?;
            return Ok(Self {
                conn: ro,
                db_path: Some(db_path.to_path_buf()),
                mode: OpenMode::ReadOnlyNewerSchema { on_disk_version },
            });
        }

        apply_pragmas(&conn, true)?;
        let backup_source = if existed && on_disk_version < SCHEMA_VERSION {
            Some((db_path, on_disk_version))
        } else {
            None
        };
        apply_migrations(&conn, backup_source)?;

        Ok(Self {
            conn,
            db_path: Some(db_path.to_path_buf()),
            mode: OpenMode::ReadWrite,
        })
    }

    /// Moves a corrupt database (and WAL/SHM siblings if present) into `quarantine_dir`.
    /// Never silently deletes user data.
    pub fn quarantine_corrupt_db(
        db_path: &Path,
        quarantine_dir: &Path,
    ) -> Result<PathBuf, HostError> {
        let quarantined = quarantine_file(db_path, quarantine_dir)?;
        for suffix in ["-wal", "-shm"] {
            let sidecar = PathBuf::from(format!("{}{suffix}", db_path.display()));
            if sidecar.exists() {
                let _ = quarantine_file(&sidecar, quarantine_dir)?;
            }
        }
        Ok(quarantined)
    }

    /// Restores a database atomically from a chosen backup file after verifying integrity.
    pub fn restore_from_backup(backup_path: &Path, target_db_path: &Path) -> Result<Self, HostError> {
        let bytes = fs::read(backup_path).map_err(|_| {
            HostError::new(
                HostErrorCode::IoFailure,
                "Could not read the selected backup file.",
                false,
                "backup read failed",
            )
        })?;
        // Verify candidate backup passes quick_check before replacing live DB.
        let check_conn = Connection::open_with_flags(
            backup_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(|_| {
            HostError::new(
                HostErrorCode::DatabaseCorrupt,
                "The selected backup file is not a valid SQLite database.",
                false,
                "backup sqlite open failed",
            )
        })?;
        if !quick_check_ok(&check_conn) {
            return Err(HostError::new(
                HostErrorCode::DatabaseCorrupt,
                "The selected backup file failed its integrity check.",
                false,
                "backup quick_check failed",
            ));
        }
        drop(check_conn);

        let _ = atomic_write_bytes(target_db_path, &bytes)?;
        Self::open_file(target_db_path)
    }

    /// Starts a fresh empty database at `target_db_path`, quarantining any existing file first.
    pub fn start_fresh(target_db_path: &Path, quarantine_dir: &Path) -> Result<Self, HostError> {
        if target_db_path.exists() {
            let _ = Self::quarantine_corrupt_db(target_db_path, quarantine_dir)?;
        }
        Self::open_file(target_db_path)
    }

    /// Returns the active [`OpenMode`].
    #[must_use]
    pub const fn mode(&self) -> OpenMode {
        self.mode
    }

    /// Returns the backing database path if file-backed.
    #[must_use]
    pub fn db_path(&self) -> Option<&Path> {
        self.db_path.as_deref()
    }

    fn ensure_writable(&self) -> Result<(), HostError> {
        match self.mode {
            OpenMode::ReadWrite => Ok(()),
            OpenMode::ReadOnlyNewerSchema { .. } => Err(HostError::new(
                HostErrorCode::SchemaTooNew,
                "Database is opened read-only because it uses a newer schema version.",
                false,
                "write rejected in read-only newer-schema mode",
            )),
        }
    }

    /// Inserts or replaces a game record using parameterized SQL (`RULE-02`).
    pub fn upsert_game(&self, game: &GameRecord) -> Result<(), HostError> {
        self.ensure_writable()?;
        self.conn
            .execute(
                "INSERT INTO games (
                    id, white_label, black_label, engine_kind, target_elo,
                    result, termination, time_control, initial_fen, final_fen,
                    pgn_text, played_at, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                ON CONFLICT(id) DO UPDATE SET
                    white_label = excluded.white_label,
                    black_label = excluded.black_label,
                    engine_kind = excluded.engine_kind,
                    target_elo = excluded.target_elo,
                    result = excluded.result,
                    termination = excluded.termination,
                    time_control = excluded.time_control,
                    initial_fen = excluded.initial_fen,
                    final_fen = excluded.final_fen,
                    pgn_text = excluded.pgn_text,
                    played_at = excluded.played_at;",
                params![
                    game.id,
                    game.white_label,
                    game.black_label,
                    game.engine_kind,
                    game.target_elo,
                    game.result,
                    game.termination,
                    game.time_control,
                    game.initial_fen,
                    game.final_fen,
                    game.pgn_text,
                    game.played_at,
                    game.created_at,
                ],
            )
            .map_err(|_| {
                HostError::new(
                    HostErrorCode::StorageFailure,
                    "Could not save the game to local storage.",
                    true,
                    "upsert_game failed",
                )
            })?;
        Ok(())
    }

    /// Lists games ordered by `(played_at DESC, id DESC)` using cursor pagination.
    ///
    /// Default limit is `50`, hard-clamped to `200`.
    pub fn list_games_page(
        &self,
        cursor: Option<&GameCursor>,
        requested_limit: Option<usize>,
    ) -> Result<CursorPage<GameRecord>, HostError> {
        let limit = requested_limit
            .unwrap_or(DEFAULT_PAGE_LIMIT)
            .clamp(1, MAX_PAGE_LIMIT);
        let fetch_limit = (limit + 1) as i64;

        let mut items: Vec<GameRecord> = Vec::with_capacity(limit + 1);
        if let Some(c) = cursor {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT id, white_label, black_label, engine_kind, target_elo,
                            result, termination, time_control, initial_fen, final_fen,
                            pgn_text, played_at, created_at
                     FROM games
                     WHERE (played_at < ?1) OR (played_at = ?1 AND id < ?2)
                     ORDER BY played_at DESC, id DESC
                     LIMIT ?3;",
                )
                .map_err(|_| storage_err("prepare cursor query failed"))?;
            let rows = stmt
                .query_map(params![c.played_at, c.id, fetch_limit], row_to_game)
                .map_err(|_| storage_err("execute cursor query failed"))?;
            for row in rows {
                items.push(row.map_err(|_| storage_err("decode game row failed"))?);
            }
        } else {
            let mut stmt = self
                .conn
                .prepare(
                    "SELECT id, white_label, black_label, engine_kind, target_elo,
                            result, termination, time_control, initial_fen, final_fen,
                            pgn_text, played_at, created_at
                     FROM games
                     ORDER BY played_at DESC, id DESC
                     LIMIT ?1;",
                )
                .map_err(|_| storage_err("prepare initial page query failed"))?;
            let rows = stmt
                .query_map(params![fetch_limit], row_to_game)
                .map_err(|_| storage_err("execute initial page query failed"))?;
            for row in rows {
                items.push(row.map_err(|_| storage_err("decode game row failed"))?);
            }
        }

        let has_more = items.len() > limit;
        if has_more {
            items.truncate(limit);
        }
        let next_cursor = if has_more {
            items.last().map(|g| GameCursor {
                played_at: g.played_at,
                id: g.id.clone(),
            })
        } else {
            None
        };

        Ok(CursorPage { items, next_cursor })
    }

    /// Exports all stored games into `games.pgn`, `data.json`, and checksummed `manifest.json`.
    pub fn export_bundle(&self) -> Result<ExportBundle, HostError> {
        let mut all_games: Vec<GameRecord> = Vec::new();
        let mut cursor: Option<GameCursor> = None;
        loop {
            let page = self.list_games_page(cursor.as_ref(), Some(MAX_PAGE_LIMIT))?;
            all_games.extend(page.items);
            if let Some(next) = page.next_cursor {
                cursor = Some(next);
            } else {
                break;
            }
        }

        let mut pgn_text = String::new();
        for game in &all_games {
            pgn_text.push_str(game.pgn_text.trim());
            pgn_text.push_str("\n\n");
        }
        let games_pgn = pgn_text.into_bytes();
        let data_json = serde_json::to_vec_pretty(&all_games).map_err(|_| {
            HostError::new(
                HostErrorCode::StorageFailure,
                "Could not serialize games to JSON.",
                false,
                "export data.json failed",
            )
        })?;
        let now = current_unix_secs();
        let manifest = ExportManifest {
            format_version: 1,
            exported_at: now,
            game_count: all_games.len(),
            games_pgn_sha256: sha256_hex(&games_pgn),
            data_json_sha256: sha256_hex(&data_json),
        };
        let manifest_json = serde_json::to_vec_pretty(&manifest).map_err(|_| {
            HostError::new(
                HostErrorCode::StorageFailure,
                "Could not serialize export manifest.",
                false,
                "export manifest.json failed",
            )
        })?;

        Ok(ExportBundle {
            games_pgn,
            data_json,
            manifest_json,
        })
    }

    /// Writes an export bundle atomically to `output_dir`.
    pub fn export_to_dir(&self, output_dir: &Path) -> Result<ExportManifest, HostError> {
        let bundle = self.export_bundle()?;
        let _ = atomic_write_bytes(&output_dir.join("games.pgn"), &bundle.games_pgn)?;
        let _ = atomic_write_bytes(&output_dir.join("data.json"), &bundle.data_json)?;
        let _ = atomic_write_bytes(&output_dir.join("manifest.json"), &bundle.manifest_json)?;
        serde_json::from_slice(&bundle.manifest_json).map_err(|_| {
            HostError::new(
                HostErrorCode::StorageFailure,
                "Could not verify the exported manifest.",
                false,
                "manifest round-trip failed",
            )
        })
    }

    /// Safely re-imports a checksum-verified [`ExportBundle`] in a single transaction.
    pub fn import_bundle(&mut self, bundle: &ExportBundle) -> Result<usize, HostError> {
        self.ensure_writable()?;
        let manifest: ExportManifest = serde_json::from_slice(&bundle.manifest_json).map_err(|_| {
            HostError::new(
                HostErrorCode::IntegrityCheckFailed,
                "Export manifest is unreadable or corrupted.",
                false,
                "manifest json parse failed",
            )
        })?;

        if sha256_hex(&bundle.games_pgn) != manifest.games_pgn_sha256 {
            return Err(HostError::new(
                HostErrorCode::IntegrityCheckFailed,
                "games.pgn checksum does not match manifest.json. Import aborted.",
                false,
                "games.pgn sha256 mismatch",
            ));
        }
        if sha256_hex(&bundle.data_json) != manifest.data_json_sha256 {
            return Err(HostError::new(
                HostErrorCode::IntegrityCheckFailed,
                "data.json checksum does not match manifest.json. Import aborted.",
                false,
                "data.json sha256 mismatch",
            ));
        }

        let games: Vec<GameRecord> = serde_json::from_slice(&bundle.data_json).map_err(|_| {
            HostError::new(
                HostErrorCode::InvalidInput,
                "data.json does not contain a valid game list.",
                false,
                "data.json parse failed",
            )
        })?;

        let tx = self.conn.transaction().map_err(|_| storage_err("begin import tx failed"))?;
        let mut imported = 0usize;
        for game in &games {
            // Validate every PGN before inserting into the local database (`RULE-07`).
            let _ = chess_core::parse_pgn(&game.pgn_text)?;
            tx.execute(
                "INSERT INTO games (
                    id, white_label, black_label, engine_kind, target_elo,
                    result, termination, time_control, initial_fen, final_fen,
                    pgn_text, played_at, created_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
                ON CONFLICT(id) DO UPDATE SET
                    result = excluded.result,
                    termination = excluded.termination,
                    final_fen = excluded.final_fen,
                    pgn_text = excluded.pgn_text;",
                params![
                    game.id,
                    game.white_label,
                    game.black_label,
                    game.engine_kind,
                    game.target_elo,
                    game.result,
                    game.termination,
                    game.time_control,
                    game.initial_fen,
                    game.final_fen,
                    game.pgn_text,
                    game.played_at,
                    game.created_at,
                ],
            )
            .map_err(|_| storage_err("insert imported game failed"))?;
            imported += 1;
        }
        tx.commit().map_err(|_| storage_err("commit import tx failed"))?;
        Ok(imported)
    }

    /// Atomically erases all local tables after double-confirmation verification.
    pub fn wipe_all_local_data(&mut self, confirm: &WipeConfirmation) -> Result<(), HostError> {
        self.ensure_writable()?;
        if !confirm.is_valid() {
            return Err(HostError::new(
                HostErrorCode::WipeConfirmationRequired,
                "Type ERASE ALL LOCAL DATA and confirm to wipe local storage.",
                false,
                "wipe confirmation guard rejected",
            ));
        }
        let tx = self.conn.transaction().map_err(|_| storage_err("begin wipe tx failed"))?;
        for sql in [
            "DELETE FROM game_moves;",
            "DELETE FROM games;",
            "DELETE FROM puzzle_attempts;",
            "DELETE FROM puzzles;",
            "DELETE FROM openings_progress;",
            "DELETE FROM stats_snapshots;",
            "DELETE FROM settings;",
            "DELETE FROM installed_packs;",
            "DELETE FROM audit_events;",
        ] {
            tx.execute(sql, [])
                .map_err(|_| storage_err("wipe table delete failed"))?;
        }
        tx.commit().map_err(|_| storage_err("commit wipe tx failed"))?;
        Ok(())
    }

    /// Records a redacted audit event row (`RULE-11`).
    pub fn record_audit_event(
        &self,
        id: &str,
        event_type: &str,
        severity: &str,
        detail_redacted: &str,
    ) -> Result<(), HostError> {
        self.ensure_writable()?;
        let scrubbed = crate::error::scrub_detail(detail_redacted);
        self.conn
            .execute(
                "INSERT INTO audit_events (id, event_type, severity, detail_redacted, occurred_at)
                 VALUES (?1, ?2, ?3, ?4, ?5);",
                params![id, event_type, severity, scrubbed, current_unix_secs()],
            )
            .map_err(|_| storage_err("insert audit event failed"))?;
        Ok(())
    }

    /// Lists table names currently present (used in schema verification tests).
    pub fn list_tables(&self) -> Result<Vec<String>, HostError> {
        let mut stmt = self
            .conn
            .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;")
            .map_err(|_| storage_err("prepare list_tables failed"))?;
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|_| storage_err("execute list_tables failed"))?;
        let mut names = Vec::new();
        for r in rows {
            names.push(r.map_err(|_| storage_err("decode table name failed"))?);
        }
        Ok(names)
    }

    /// Reads the active SQLite `journal_mode` pragma.
    pub fn journal_mode(&self) -> Result<String, HostError> {
        self.conn
            .query_row("PRAGMA journal_mode;", [], |row| row.get(0))
            .map_err(|_| storage_err("read journal_mode failed"))
    }

    /// Loads the most recently played unfinished game (`result = '*'`) for instant Resume.
    pub fn load_latest_ongoing_game(&self) -> Result<Option<GameRecord>, HostError> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, white_label, black_label, engine_kind, target_elo,
                        result, termination, time_control, initial_fen, final_fen,
                        pgn_text, played_at, created_at
                 FROM games
                 WHERE result = '*'
                 ORDER BY played_at DESC, id DESC
                 LIMIT 1;",
            )
            .map_err(|_| storage_err("prepare load_latest_ongoing_game failed"))?;
        let mut rows = stmt
            .query_map([], row_to_game)
            .map_err(|_| storage_err("execute load_latest_ongoing_game failed"))?;
        match rows.next() {
            Some(Ok(g)) => Ok(Some(g)),
            Some(Err(_)) => Err(storage_err("decode ongoing game failed")),
            None => Ok(None),
        }
    }

    /// Atomically replaces all move rows for `game_id` inside one transaction.
    pub fn replace_game_moves(
        &mut self,
        game_id: &str,
        moves: &[GameMoveRow],
    ) -> Result<(), HostError> {
        self.ensure_writable()?;
        let tx = self
            .conn
            .transaction()
            .map_err(|_| storage_err("begin replace_game_moves tx failed"))?;
        tx.execute("DELETE FROM game_moves WHERE game_id = ?1;", params![game_id])
            .map_err(|_| storage_err("delete game_moves failed"))?;
        for mv in moves {
            tx.execute(
                "INSERT INTO game_moves (game_id, ply, uci, san, eval_cp, move_tier, clock_ms_left)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7);",
                params![
                    game_id,
                    mv.ply,
                    mv.uci,
                    mv.san,
                    mv.eval_cp,
                    mv.move_tier,
                    mv.clock_ms_left
                ],
            )
            .map_err(|_| storage_err("insert game_move failed"))?;
        }
        tx.commit()
            .map_err(|_| storage_err("commit replace_game_moves tx failed"))?;
        Ok(())
    }

    /// Lists ordered half-moves for `game_id`.
    pub fn list_game_moves(&self, game_id: &str) -> Result<Vec<GameMoveRow>, HostError> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT ply, uci, san, eval_cp, move_tier, clock_ms_left
                 FROM game_moves
                 WHERE game_id = ?1
                 ORDER BY ply ASC;",
            )
            .map_err(|_| storage_err("prepare list_game_moves failed"))?;
        let rows = stmt
            .query_map(params![game_id], |row| {
                Ok(GameMoveRow {
                    ply: row.get(0)?,
                    uci: row.get(1)?,
                    san: row.get(2)?,
                    eval_cp: row.get(3)?,
                    move_tier: row.get(4)?,
                    clock_ms_left: row.get(5)?,
                })
            })
            .map_err(|_| storage_err("execute list_game_moves failed"))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|_| storage_err("decode game_move row failed"))?);
        }
        Ok(out)
    }

    /// Inserts or updates a verified CC0 puzzle row (`RULE-03` — never calls with fake data).
    pub fn upsert_puzzle(&self, puzzle: &PuzzleRow) -> Result<(), HostError> {
        self.ensure_writable()?;
        self.conn
            .execute(
                "INSERT INTO puzzles (id, pack_id, fen, solution_uci, rating, themes, source_license)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(id) DO UPDATE SET
                    pack_id = excluded.pack_id,
                    fen = excluded.fen,
                    solution_uci = excluded.solution_uci,
                    rating = excluded.rating,
                    themes = excluded.themes,
                    source_license = excluded.source_license;",
                params![
                    puzzle.id,
                    puzzle.pack_id,
                    puzzle.fen,
                    puzzle.solution_uci,
                    puzzle.rating,
                    puzzle.themes,
                    puzzle.source_license,
                ],
            )
            .map_err(|_| storage_err("upsert_puzzle failed"))?;
        Ok(())
    }

    /// Lists imported puzzles ordered by rating ascending.
    pub fn list_puzzles(&self, requested_limit: usize) -> Result<Vec<PuzzleRow>, HostError> {
        let limit = requested_limit.clamp(1, MAX_PAGE_LIMIT) as i64;
        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, pack_id, fen, solution_uci, rating, themes, source_license
                 FROM puzzles
                 ORDER BY rating ASC, id ASC
                 LIMIT ?1;",
            )
            .map_err(|_| storage_err("prepare list_puzzles failed"))?;
        let rows = stmt
            .query_map(params![limit], |row| {
                Ok(PuzzleRow {
                    id: row.get(0)?,
                    pack_id: row.get(1)?,
                    fen: row.get(2)?,
                    solution_uci: row.get(3)?,
                    rating: row.get(4)?,
                    themes: row.get(5)?,
                    source_license: row.get(6)?,
                })
            })
            .map_err(|_| storage_err("execute list_puzzles failed"))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|_| storage_err("decode puzzle row failed"))?);
        }
        Ok(out)
    }

    /// Records a puzzle solve attempt in `puzzle_attempts`.
    pub fn record_puzzle_attempt(&self, attempt: &PuzzleAttemptRow) -> Result<(), HostError> {
        self.ensure_writable()?;
        let solved_int: i32 = if attempt.solved { 1 } else { 0 };
        self.conn
            .execute(
                "INSERT INTO puzzle_attempts (
                    id, puzzle_id, solved, elapsed_ms, rating_before, rating_after, attempted_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7);",
                params![
                    attempt.id,
                    attempt.puzzle_id,
                    solved_int,
                    attempt.elapsed_ms,
                    attempt.rating_before,
                    attempt.rating_after,
                    attempt.attempted_at,
                ],
            )
            .map_err(|_| storage_err("record_puzzle_attempt failed"))?;
        Ok(())
    }

    /// Inserts or updates SM-2 spaced-repetition state for an opening line.
    pub fn upsert_opening_progress(&self, row: &OpeningProgressRow) -> Result<(), HostError> {
        self.ensure_writable()?;
        self.conn
            .execute(
                "INSERT INTO openings_progress (
                    line_id, pack_id, repetitions, interval_days, ease_factor, due_epoch_day, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                ON CONFLICT(line_id) DO UPDATE SET
                    pack_id = excluded.pack_id,
                    repetitions = excluded.repetitions,
                    interval_days = excluded.interval_days,
                    ease_factor = excluded.ease_factor,
                    due_epoch_day = excluded.due_epoch_day,
                    updated_at = excluded.updated_at;",
                params![
                    row.line_id,
                    row.pack_id,
                    row.repetitions,
                    row.interval_days,
                    row.ease_factor,
                    row.due_epoch_day,
                    row.updated_at,
                ],
            )
            .map_err(|_| storage_err("upsert_opening_progress failed"))?;
        Ok(())
    }

    /// Lists tracked opening lines ordered by due epoch day ascending.
    pub fn list_openings_progress(
        &self,
        requested_limit: usize,
    ) -> Result<Vec<OpeningProgressRow>, HostError> {
        let limit = requested_limit.clamp(1, MAX_PAGE_LIMIT) as i64;
        let mut stmt = self
            .conn
            .prepare(
                "SELECT line_id, pack_id, repetitions, interval_days, ease_factor, due_epoch_day, updated_at
                 FROM openings_progress
                 ORDER BY due_epoch_day ASC, line_id ASC
                 LIMIT ?1;",
            )
            .map_err(|_| storage_err("prepare list_openings_progress failed"))?;
        let rows = stmt
            .query_map(params![limit], |row| {
                Ok(OpeningProgressRow {
                    line_id: row.get(0)?,
                    pack_id: row.get(1)?,
                    repetitions: row.get(2)?,
                    interval_days: row.get(3)?,
                    ease_factor: row.get(4)?,
                    due_epoch_day: row.get(5)?,
                    updated_at: row.get(6)?,
                })
            })
            .map_err(|_| storage_err("execute list_openings_progress failed"))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|_| storage_err("decode opening_progress row failed"))?);
        }
        Ok(out)
    }

    /// Inserts a Glicko-2 & streak snapshot row into `stats_snapshots`.
    pub fn record_stats_snapshot(&self, snap: &StatsSnapshotRow) -> Result<(), HostError> {
        self.ensure_writable()?;
        self.conn
            .execute(
                "INSERT INTO stats_snapshots (
                    id, metric_group, rating, rd, volatility, streak_current, streak_longest, captured_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8);",
                params![
                    snap.id,
                    snap.metric_group,
                    snap.rating,
                    snap.rd,
                    snap.volatility,
                    snap.streak_current,
                    snap.streak_longest,
                    snap.captured_at,
                ],
            )
            .map_err(|_| storage_err("record_stats_snapshot failed"))?;
        Ok(())
    }

    /// Aggregates live local statistics from SQLite (`RULE-03`: zero fake numbers).
    pub fn load_dashboard_stats(&self) -> Result<DashboardStats, HostError> {
        let total_games: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM games;", [], |r| r.get(0))
            .map_err(|_| storage_err("count games failed"))?;
        let white_wins: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM games WHERE result = '1-0';", [], |r| r.get(0))
            .map_err(|_| storage_err("count white_wins failed"))?;
        let black_wins: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM games WHERE result = '0-1';", [], |r| r.get(0))
            .map_err(|_| storage_err("count black_wins failed"))?;
        let draws: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM games WHERE result = '1/2-1/2';", [], |r| r.get(0))
            .map_err(|_| storage_err("count draws failed"))?;
        let ongoing: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM games WHERE result = '*';", [], |r| r.get(0))
            .map_err(|_| storage_err("count ongoing failed"))?;
        let puzzle_count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM puzzles;", [], |r| r.get(0))
            .map_err(|_| storage_err("count puzzles failed"))?;
        let puzzle_attempts: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM puzzle_attempts;", [], |r| r.get(0))
            .map_err(|_| storage_err("count puzzle_attempts failed"))?;
        let puzzle_solved: i64 = self
            .conn
            .query_row(
                "SELECT COUNT(*) FROM puzzle_attempts WHERE solved = 1;",
                [],
                |r| r.get(0),
            )
            .map_err(|_| storage_err("count puzzle_solved failed"))?;
        let opening_lines: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM openings_progress;", [], |r| r.get(0))
            .map_err(|_| storage_err("count openings failed"))?;

        let mut stmt = self
            .conn
            .prepare(
                "SELECT id, metric_group, rating, rd, volatility, streak_current, streak_longest, captured_at
                 FROM stats_snapshots
                 ORDER BY captured_at DESC
                 LIMIT 20;",
            )
            .map_err(|_| storage_err("prepare recent_snapshots failed"))?;
        let snap_rows = stmt
            .query_map([], |row| {
                Ok(StatsSnapshotRow {
                    id: row.get(0)?,
                    metric_group: row.get(1)?,
                    rating: row.get(2)?,
                    rd: row.get(3)?,
                    volatility: row.get(4)?,
                    streak_current: row.get(5)?,
                    streak_longest: row.get(6)?,
                    captured_at: row.get(7)?,
                })
            })
            .map_err(|_| storage_err("query recent_snapshots failed"))?;
        let mut recent_snapshots = Vec::new();
        for s in snap_rows {
            recent_snapshots.push(s.map_err(|_| storage_err("decode snapshot failed"))?);
        }

        let latest_puzzle = recent_snapshots
            .iter()
            .find(|s| s.metric_group == "puzzle");
        let puzzle_rating = latest_puzzle.map_or(1500.0, |s| s.rating);
        let current_streak = latest_puzzle.map_or(0, |s| s.streak_current);
        let best_streak = recent_snapshots
            .iter()
            .map(|s| s.streak_longest)
            .max()
            .unwrap_or(0);

        Ok(DashboardStats {
            total_games: total_games.max(0) as usize,
            white_wins: white_wins.max(0) as usize,
            black_wins: black_wins.max(0) as usize,
            draws: draws.max(0) as usize,
            ongoing: ongoing.max(0) as usize,
            puzzle_count: puzzle_count.max(0) as usize,
            puzzle_attempts: puzzle_attempts.max(0) as usize,
            puzzle_solved: puzzle_solved.max(0) as usize,
            puzzle_rating,
            current_streak,
            best_streak,
            opening_lines: opening_lines.max(0) as usize,
            recent_snapshots,
        })
    }

    /// Reads a JSON setting value from `settings`.
    pub fn get_setting(&self, key: &str) -> Result<Option<String>, HostError> {
        let mut stmt = self
            .conn
            .prepare("SELECT value_json FROM settings WHERE key = ?1 LIMIT 1;")
            .map_err(|_| storage_err("prepare get_setting failed"))?;
        let mut rows = stmt
            .query_map(params![key], |row| row.get::<_, String>(0))
            .map_err(|_| storage_err("execute get_setting failed"))?;
        match rows.next() {
            Some(Ok(v)) => Ok(Some(v)),
            Some(Err(_)) => Err(storage_err("decode setting failed")),
            None => Ok(None),
        }
    }

    /// Upserts a JSON setting value into `settings`.
    pub fn set_setting(&self, key: &str, value_json: &str) -> Result<(), HostError> {
        self.ensure_writable()?;
        self.conn
            .execute(
                "INSERT INTO settings (key, value_json, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(key) DO UPDATE SET
                    value_json = excluded.value_json,
                    updated_at = excluded.updated_at;",
                params![key, value_json, current_unix_secs()],
            )
            .map_err(|_| storage_err("set_setting failed"))?;
        Ok(())
    }

    /// Upserts an installed pack record in `installed_packs`.
    pub fn upsert_installed_pack(&self, pack: &InstalledPackRow) -> Result<(), HostError> {
        self.ensure_writable()?;
        self.conn
            .execute(
                "INSERT INTO installed_packs (pack_id, version, sha256, size_bytes, status, installed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(pack_id) DO UPDATE SET
                    version = excluded.version,
                    sha256 = excluded.sha256,
                    size_bytes = excluded.size_bytes,
                    status = excluded.status,
                    installed_at = excluded.installed_at;",
                params![
                    pack.pack_id,
                    pack.version,
                    pack.sha256,
                    pack.size_bytes,
                    pack.status,
                    pack.installed_at,
                ],
            )
            .map_err(|_| storage_err("upsert_installed_pack failed"))?;
        Ok(())
    }

    /// Lists recorded engine/dataset packs ordered by `pack_id`.
    pub fn list_installed_packs(&self) -> Result<Vec<InstalledPackRow>, HostError> {
        let mut stmt = self
            .conn
            .prepare(
                "SELECT pack_id, version, sha256, size_bytes, status, installed_at
                 FROM installed_packs
                 ORDER BY pack_id ASC;",
            )
            .map_err(|_| storage_err("prepare list_installed_packs failed"))?;
        let rows = stmt
            .query_map([], |row| {
                Ok(InstalledPackRow {
                    pack_id: row.get(0)?,
                    version: row.get(1)?,
                    sha256: row.get(2)?,
                    size_bytes: row.get(3)?,
                    status: row.get(4)?,
                    installed_at: row.get(5)?,
                })
            })
            .map_err(|_| storage_err("execute list_installed_packs failed"))?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|_| storage_err("decode installed_pack failed"))?);
        }
        Ok(out)
    }
}

fn apply_pragmas(conn: &Connection, file_backed: bool) -> Result<(), HostError> {
    if file_backed {
        let _: String = conn
            .query_row("PRAGMA journal_mode = WAL;", [], |row| row.get(0))
            .map_err(|_| storage_err("enable WAL mode failed"))?;
    }
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA synchronous = FULL;
         PRAGMA busy_timeout = 5000;",
    )
    .map_err(|_| storage_err("apply safety pragmas failed"))?;
    Ok(())
}

fn quick_check_ok(conn: &Connection) -> bool {
    conn.query_row("PRAGMA quick_check(1);", [], |row| row.get::<_, String>(0))
        .map(|s| s.eq_ignore_ascii_case("ok"))
        .unwrap_or(false)
}

fn apply_migrations(
    conn: &Connection,
    backup_target: Option<(&Path, i32)>,
) -> Result<(), HostError> {
    let mut current_version: i32 = conn
        .query_row("PRAGMA user_version;", [], |row| row.get(0))
        .map_err(|_| storage_err("read user_version failed"))?;

    if current_version >= SCHEMA_VERSION {
        return Ok(());
    }

    if let Some((db_path, old_ver)) = backup_target {
        create_rolling_backup(db_path, old_ver)?;
    }

    for &(target_ver, sql) in MIGRATIONS {
        if target_ver > current_version {
            conn.execute_batch(sql)
                .map_err(|_| storage_err("migration SQL execution failed"))?;
            conn.execute_batch(&format!("PRAGMA user_version = {target_ver};"))
                .map_err(|_| storage_err("update user_version failed"))?;
            current_version = target_ver;
        }
    }
    Ok(())
}

fn create_rolling_backup(db_path: &Path, old_version: i32) -> Result<(), HostError> {
    let bytes = fs::read(db_path).map_err(|_| {
        HostError::new(
            HostErrorCode::IoFailure,
            "Could not back up the database prior to migration.",
            false,
            "pre-migration backup read failed",
        )
    })?;
    let parent = db_path.parent().ok_or_else(|| {
        HostError::new(
            HostErrorCode::InvalidInput,
            "Database path must include a parent directory.",
            false,
            "backup missing parent dir",
        )
    })?;
    let file_name = db_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("leviscastle.db");
    let backup_path = parent.join(format!("{file_name}.bak-v{old_version}"));
    let _ = atomic_write_bytes(&backup_path, &bytes)?;

    // Prune older backups, retaining strictly the most recent MAX_PRE_MIGRATION_BACKUPS.
    let prefix = format!("{file_name}.bak-v");
    let mut backups: Vec<(SystemTime, PathBuf)> = Vec::new();
    if let Ok(entries) = fs::read_dir(parent) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            if let Some(s) = name.to_str()
                && s.starts_with(&prefix)
            {
                let mtime = entry
                    .metadata()
                    .and_then(|m| m.modified())
                    .unwrap_or(UNIX_EPOCH);
                backups.push((mtime, entry.path()));
            }
        }
    }
    backups.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, stale) in backups.into_iter().skip(MAX_PRE_MIGRATION_BACKUPS) {
        if let Err(err) = fs::remove_file(&stale) {
            eprintln!(
                "[engine-host] Warning: failed pruning old backup ({})",
                err.kind()
            );
        }
    }
    Ok(())
}

fn row_to_game(row: &rusqlite::Row<'_>) -> rusqlite::Result<GameRecord> {
    Ok(GameRecord {
        id: row.get(0)?,
        white_label: row.get(1)?,
        black_label: row.get(2)?,
        engine_kind: row.get(3)?,
        target_elo: row.get(4)?,
        result: row.get(5)?,
        termination: row.get(6)?,
        time_control: row.get(7)?,
        initial_fen: row.get(8)?,
        final_fen: row.get(9)?,
        pgn_text: row.get(10)?,
        played_at: row.get(11)?,
        created_at: row.get(12)?,
    })
}

fn storage_err(detail: &'static str) -> HostError {
    HostError::new(
        HostErrorCode::StorageFailure,
        "A local storage error occurred. Your saved games were not altered.",
        false,
        detail,
    )
}

fn sha256_hex(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

fn current_unix_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}
