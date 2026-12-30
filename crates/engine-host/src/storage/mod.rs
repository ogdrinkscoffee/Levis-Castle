//! Local-first SQLite storage, bounded `256 MB` analysis cache, and `SyncPort` seam.
//!
//! Zero Firebase, zero cloud calls, zero fake sync (`RULE-03`).

pub mod repository;
pub mod schema;

use std::collections::{HashMap, VecDeque};

pub use repository::{
    CursorPage, DashboardStats, ExportBundle, GameCursor, GameMoveRow, GameRecord,
    InstalledPackRow, LocalStore, OpenMode, OpeningProgressRow, PuzzleAttemptRow, PuzzleRow,
    StatsSnapshotRow, WipeConfirmation,
};
pub use schema::{SCHEMA_VERSION, MIGRATION_V1_SQL};

/// Maximum memory budget for the bounded in-memory analysis cache (`256 MiB`).
pub const ANALYSIS_CACHE_MAX_BYTES: usize = 256 * 1024 * 1024;

/// Sync adapter status (strictly `LocalOnly` in v1.0).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SyncStatus {
    /// Data lives strictly on the local device with zero network sync.
    LocalOnly,
}

/// Future cloud-sync boundary kept unimplemented in local-first builds (`ADR-0004`).
pub trait SyncRepository: Send + Sync {
    /// Reports the current synchronization mode.
    fn status(&self) -> SyncStatus;

    /// Returns count of locally pending items (always `0` for `LocalOnlySyncAdapter`).
    fn pending_changes(&self) -> usize;
}

/// Default local-only adapter performing zero network activity and zero fake sync.
#[derive(Debug, Clone, Copy, Default)]
pub struct LocalOnlySyncAdapter;

impl SyncRepository for LocalOnlySyncAdapter {
    fn status(&self) -> SyncStatus {
        SyncStatus::LocalOnly
    }

    fn pending_changes(&self) -> usize {
        0
    }
}

/// Cache key scoped to workspace + engine/pack version + position so entries never collide.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct AnalysisCacheKey {
    /// Logical workspace or profile scope (`"default"` in single-user mode).
    pub workspace_key: String,
    /// Engine/pack identifier + version (e.g., `"stockfish-19"`).
    pub pack_version: String,
    /// Position identifier (FEN or Zobrist key).
    pub position_key: String,
}

/// Bounded LRU cache enforcing a hard byte cap (`256 MiB` default).
#[derive(Debug)]
pub struct AnalysisCache<V> {
    max_bytes: usize,
    used_bytes: usize,
    entries: HashMap<AnalysisCacheKey, (V, usize)>,
    order: VecDeque<AnalysisCacheKey>,
}

impl<V> Default for AnalysisCache<V> {
    fn default() -> Self {
        Self::new(ANALYSIS_CACHE_MAX_BYTES)
    }
}

impl<V> AnalysisCache<V> {
    /// Creates an empty LRU cache capped at `max_bytes`.
    #[must_use]
    pub fn new(max_bytes: usize) -> Self {
        Self {
            max_bytes,
            used_bytes: 0,
            entries: HashMap::new(),
            order: VecDeque::new(),
        }
    }

    /// Returns total bytes currently accounted for in the cache.
    #[must_use]
    pub const fn used_bytes(&self) -> usize {
        self.used_bytes
    }

    /// Returns number of cached entries.
    #[must_use]
    pub fn len(&self) -> usize {
        self.entries.len()
    }

    /// Returns `true` when the cache is empty.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// Inserts or updates a cache entry, evicting least-recently-used keys until under budget.
    ///
    /// Entries larger than `max_bytes` are ignored safely without evicting the entire cache.
    pub fn insert(&mut self, key: AnalysisCacheKey, value: V, approx_bytes: usize) {
        if approx_bytes > self.max_bytes {
            return;
        }
        if let Some((_, old_bytes)) = self.entries.remove(&key) {
            self.used_bytes = self.used_bytes.saturating_sub(old_bytes);
            self.order.retain(|k| k != &key);
        }
        while self.used_bytes.saturating_add(approx_bytes) > self.max_bytes {
            if let Some(evicted_key) = self.order.pop_front() {
                if let Some((_, evicted_bytes)) = self.entries.remove(&evicted_key) {
                    self.used_bytes = self.used_bytes.saturating_sub(evicted_bytes);
                }
            } else {
                break;
            }
        }
        self.used_bytes = self.used_bytes.saturating_add(approx_bytes);
        self.order.push_back(key.clone());
        self.entries.insert(key, (value, approx_bytes));
    }

    /// Fetches a cached entry and refreshes its recency position.
    pub fn get(&mut self, key: &AnalysisCacheKey) -> Option<&V> {
        if !self.entries.contains_key(key) {
            return None;
        }
        self.order.retain(|k| k != key);
        self.order.push_back(key.clone());
        self.entries.get(key).map(|(v, _)| v)
    }

    /// Removes all entries belonging to a specific pack version (e.g., on engine upgrade).
    pub fn invalidate_pack(&mut self, pack_version: &str) {
        let doomed: Vec<AnalysisCacheKey> = self
            .entries
            .keys()
            .filter(|k| k.pack_version == pack_version)
            .cloned()
            .collect();
        for key in doomed {
            if let Some((_, bytes)) = self.entries.remove(&key) {
                self.used_bytes = self.used_bytes.saturating_sub(bytes);
            }
            self.order.retain(|k| k != &key);
        }
    }

    /// Clears the entire cache.
    pub fn clear(&mut self) {
        self.entries.clear();
        self.order.clear();
        self.used_bytes = 0;
    }
}
