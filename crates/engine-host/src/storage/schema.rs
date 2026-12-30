//! Append-only SQLite schema definitions aligned with `docs/SPEC.md` §5.
//!
//! Zero PII columns are stored. All access uses parameterized queries (`RULE-02`).

/// Current application SQLite schema version (`PRAGMA user_version`).
pub const SCHEMA_VERSION: i32 = 1;

/// Append-only migration for schema version `1`.
pub const MIGRATION_V1_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS games (
    id              TEXT PRIMARY KEY NOT NULL,
    white_label     TEXT NOT NULL,
    black_label     TEXT NOT NULL,
    engine_kind     TEXT,
    target_elo      INTEGER,
    result          TEXT NOT NULL,
    termination     TEXT NOT NULL,
    time_control    TEXT NOT NULL,
    initial_fen     TEXT NOT NULL,
    final_fen       TEXT NOT NULL,
    pgn_text        TEXT NOT NULL,
    played_at       INTEGER NOT NULL,
    created_at      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_games_played_at_id
    ON games (played_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS game_moves (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id         TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply             INTEGER NOT NULL,
    uci             TEXT NOT NULL,
    san             TEXT NOT NULL,
    eval_cp         INTEGER,
    move_tier       TEXT,
    clock_ms_left   INTEGER,
    UNIQUE(game_id, ply)
);

CREATE INDEX IF NOT EXISTS idx_game_moves_game_ply
    ON game_moves (game_id, ply ASC);

CREATE TABLE IF NOT EXISTS puzzles (
    id              TEXT PRIMARY KEY NOT NULL,
    pack_id         TEXT NOT NULL,
    fen             TEXT NOT NULL,
    solution_uci    TEXT NOT NULL,
    rating          INTEGER NOT NULL,
    themes          TEXT NOT NULL,
    source_license  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_puzzles_rating
    ON puzzles (rating ASC, id ASC);

CREATE TABLE IF NOT EXISTS puzzle_attempts (
    id              TEXT PRIMARY KEY NOT NULL,
    puzzle_id       TEXT NOT NULL REFERENCES puzzles(id) ON DELETE CASCADE,
    solved          INTEGER NOT NULL CHECK (solved IN (0, 1)),
    elapsed_ms      INTEGER NOT NULL,
    rating_before   REAL NOT NULL,
    rating_after    REAL NOT NULL,
    attempted_at    INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_puzzle_attempts_time
    ON puzzle_attempts (attempted_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS openings_progress (
    line_id         TEXT PRIMARY KEY NOT NULL,
    pack_id         TEXT NOT NULL,
    repetitions     INTEGER NOT NULL DEFAULT 0,
    interval_days   INTEGER NOT NULL DEFAULT 0,
    ease_factor     REAL NOT NULL DEFAULT 2.5,
    due_epoch_day   INTEGER NOT NULL DEFAULT 0,
    updated_at      INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_openings_due
    ON openings_progress (due_epoch_day ASC, line_id ASC);

CREATE TABLE IF NOT EXISTS stats_snapshots (
    id              TEXT PRIMARY KEY NOT NULL,
    metric_group    TEXT NOT NULL,
    rating          REAL NOT NULL,
    rd              REAL NOT NULL,
    volatility      REAL NOT NULL,
    streak_current  INTEGER NOT NULL DEFAULT 0,
    streak_longest  INTEGER NOT NULL DEFAULT 0,
    captured_at     INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_stats_group_time
    ON stats_snapshots (metric_group, captured_at DESC);

CREATE TABLE IF NOT EXISTS settings (
    key             TEXT PRIMARY KEY NOT NULL,
    value_json      TEXT NOT NULL,
    updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS installed_packs (
    pack_id         TEXT PRIMARY KEY NOT NULL,
    version         TEXT NOT NULL,
    sha256          TEXT NOT NULL,
    size_bytes      INTEGER NOT NULL,
    status          TEXT NOT NULL,
    installed_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
    id              TEXT PRIMARY KEY NOT NULL,
    event_type      TEXT NOT NULL,
    severity        TEXT NOT NULL,
    detail_redacted TEXT NOT NULL,
    occurred_at     INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_occurred_id
    ON audit_events (occurred_at DESC, id DESC);
"#;

/// Ordered list of append-only migrations `(target_version, sql)`.
pub const MIGRATIONS: &[(i32, &str)] = &[(1, MIGRATION_V1_SQL)];
