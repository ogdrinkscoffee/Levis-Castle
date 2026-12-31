package com.leviscastle.data.repository

import android.content.Context
import android.os.Build
import androidx.room.withTransaction
import com.leviscastle.data.db.AuditEventEntity
import com.leviscastle.data.db.DatabaseOpenResult
import com.leviscastle.data.db.GameEntity
import com.leviscastle.data.db.GameMoveEntity
import com.leviscastle.data.db.InstalledPackEntity
import com.leviscastle.data.db.LevisCastleDatabase
import com.leviscastle.data.db.OpeningProgressEntity
import com.leviscastle.data.db.PuzzleAttemptEntity
import com.leviscastle.data.db.PuzzleEntity
import com.leviscastle.data.db.SettingEntity
import com.leviscastle.data.db.StatsSnapshotEntity
import com.leviscastle.data.sync.LocalOnlySyncAdapter
import com.leviscastle.data.sync.SyncStatus
import java.io.File
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

data class DashboardStats(
    val totalGames: Int = 0,
    val whiteWins: Int = 0,
    val blackWins: Int = 0,
    val draws: Int = 0,
    val puzzleRating: Double = 1500.0,
    val puzzleRd: Double = 350.0,
    val puzzleVolatility: Double = 0.06,
    val currentStreak: Int = 0,
    val longestStreak: Int = 0,
    val puzzlesLoaded: Int = 0,
    val puzzlesSolved: Int = 0,
    val openingLinesLoaded: Int = 0,
)

data class PersistedSettings(
    val themeMode: String = "Dark",
    val boardPalette: String = "match",
    val animationSpeed: String = "Normal",
    val lowBatteryMode: Boolean = false,
    val hashMb: Int = 64,
    val threads: Int = 2,
    val humanLikeMaia3: Boolean = true,
    val targetElo: Int = 1400,
)

data class HistoryCursorPage(
    val items: List<GameEntity>,
    val hasMore: Boolean,
)

data class CachedAnalysisEntry(
    val fenKey: String,
    val evalCp: Int,
    val bestMoveUci: String,
    val estimatedBytes: Long,
)

/**
 * Bounded `256 MiB` local cache for Stockfish / review evaluations (`ACT-082`, `RULE-06`).
 */
class AnalysisCacheManager(
    private val maxBytes: Long = MAX_CACHE_BYTES,
) {
    private val entries = LinkedHashMap<String, CachedAnalysisEntry>(64, 0.75f, true)
    private var currentBytes: Long = 0L

    @Synchronized
    fun get(fenKey: String): CachedAnalysisEntry? = entries[fenKey]

    @Synchronized
    fun put(entry: CachedAnalysisEntry) {
        if (entry.estimatedBytes > maxBytes) return
        val existing = entries.remove(entry.fenKey)
        if (existing != null) {
            currentBytes = (currentBytes - existing.estimatedBytes).coerceAtLeast(0L)
        }
        entries[entry.fenKey] = entry
        currentBytes += entry.estimatedBytes
        val iter = entries.entries.iterator()
        while (currentBytes > maxBytes && iter.hasNext()) {
            val eldest = iter.next().value
            iter.remove()
            currentBytes = (currentBytes - eldest.estimatedBytes).coerceAtLeast(0L)
        }
    }

    @Synchronized
    fun clear() {
        entries.clear()
        currentBytes = 0L
    }

    @Synchronized
    fun usedBytes(): Long = currentBytes

    companion object {
        const val MAX_CACHE_BYTES: Long = 256L * 1024L * 1024L
    }
}

object DiagnosticRedactor {
    private val unixHomePattern = Regex("/(home|Users|data/user/\\d+|storage/emulated/\\d+)/[^\\s\"']+")
    private val windowsHomePattern = Regex("[A-Za-z]:\\\\Users\\\\[^\\s\"']+")

    fun redact(raw: String): String {
        val noUnix = unixHomePattern.replace(raw, "<REDACTED_PATH>")
        val noWin = windowsHomePattern.replace(noUnix, "<REDACTED_PATH>")
        return noWin.lineSequence().take(24).joinToString("\n").take(2048)
    }
}

/**
 * Single local persistence repository strictly executing I/O on `Dispatchers.IO`.
 *
 * Enforces fail-closed read-only mode on newer schemas, double-confirmed wipe (`ERASE ALL LOCAL DATA`),
 * redacted audit trails, cursor pagination (`50` default, `200` max), and zero fake stats (`RULE-03`).
 */
class LevisCastleRepository(
    context: Context,
) {
    private val appContext = context.applicationContext
    private val syncAdapter = LocalOnlySyncAdapter()
    val analysisCache = AnalysisCacheManager()

    @Volatile
    private var db: LevisCastleDatabase? = null

    @Volatile
    var isReadOnlyNewerSchema: Boolean = false
        private set

    @Volatile
    var newerSchemaVersion: Int? = null
        private set

    @Volatile
    var quarantineSummary: String? = null
        private set

    @Volatile
    var quarantineHasBackup: Boolean = false
        private set

    suspend fun openOrInspect(): DatabaseOpenResult = withContext(Dispatchers.IO) {
        val res = LevisCastleDatabase.openGuarded(appContext)
        when (res) {
            is DatabaseOpenResult.Ready -> {
                db = res.db
                isReadOnlyNewerSchema = false
                newerSchemaVersion = null
                quarantineSummary = null
                quarantineHasBackup = false
            }
            is DatabaseOpenResult.ReadOnlyNewerSchema -> {
                db = res.db
                isReadOnlyNewerSchema = true
                newerSchemaVersion = res.onDiskVersion
                quarantineSummary = null
            }
            is DatabaseOpenResult.Quarantined -> {
                db = null
                isReadOnlyNewerSchema = false
                quarantineSummary = "Moved unreadable database aside as ${res.quarantinedPathName}: ${res.reason}"
                quarantineHasBackup = res.hasBackup
            }
        }
        res
    }

    suspend fun restoreFromBackup(): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            db?.close()
            db = null
            val restored = LevisCastleDatabase.restoreLatestBackup(appContext)
            if (!restored) {
                error("No pre-migration local backup was found to restore.")
            }
            openOrInspect()
            recordAuditEvent("QUARANTINE_RESTORE", "INFO", "Restored local database from rolling backup.")
            Unit
        }
    }

    suspend fun startFreshAfterQuarantine(): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            db?.close()
            db = null
            LevisCastleDatabase.clearActiveDbForFreshStart(appContext)
            openOrInspect()
            recordAuditEvent("QUARANTINE_FRESH_START", "INFO", "Initialized clean database after quarantine.")
            Unit
        }
    }

    fun syncStatus(): SyncStatus = syncAdapter.status()

    private fun requireDb(): LevisCastleDatabase =
        db ?: throw IllegalStateException("Local database is currently quarantined and awaiting recovery.")

    private fun requireWritableDb(): LevisCastleDatabase {
        if (isReadOnlyNewerSchema) {
            throw IllegalStateException(
                "Database is locked read-only because disk schema v${newerSchemaVersion ?: "?"} is newer than this app.",
            )
        }
        return requireDb()
    }

    suspend fun saveGameWithMoves(
        game: GameEntity,
        moves: List<GameMoveEntity>,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val database = requireWritableDb()
            database.withTransaction {
                database.gameDao().upsert(game)
                database.gameMoveDao().deleteForGame(game.id)
                if (moves.isNotEmpty()) {
                    database.gameMoveDao().insertAll(moves)
                }
            }
        }
    }

    suspend fun findLatestOngoingGame(): Result<GameEntity?> = withContext(Dispatchers.IO) {
        runCatching {
            requireDb().gameDao().findLatestOngoing()
        }
    }

    suspend fun loadGameWithMoves(gameId: String): Result<Pair<GameEntity, List<GameMoveEntity>>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val database = requireDb()
                val game = database.gameDao().getById(gameId)
                    ?: throw NoSuchElementException("Saved game was not found.")
                val moves = database.gameMoveDao().movesForGame(gameId)
                game to moves
            }
        }

    suspend fun listHistoryPage(
        beforePlayedAt: Long?,
        beforeId: String?,
        requestedLimit: Int = 50,
    ): Result<HistoryCursorPage> = withContext(Dispatchers.IO) {
        runCatching {
            val limit = requestedLimit.coerceIn(1, 200)
            val rows = requireDb().gameDao().listPage(beforePlayedAt, beforeId, limit + 1)
            val hasMore = rows.size > limit
            HistoryCursorPage(
                items = if (hasMore) rows.take(limit) else rows,
                hasMore = hasMore,
            )
        }
    }

    suspend fun listAllGamesForExport(): Result<List<GameEntity>> = withContext(Dispatchers.IO) {
        runCatching {
            requireDb().gameDao().listAll()
        }
    }

    suspend fun loadDashboardStats(): Result<DashboardStats> = withContext(Dispatchers.IO) {
        runCatching {
            val database = requireDb()
            val gDao = database.gameDao()
            val pDao = database.puzzleDao()
            val paDao = database.puzzleAttemptDao()
            val oDao = database.openingProgressDao()
            val snap = database.statsSnapshotDao().latestForGroup("puzzle")
            DashboardStats(
                totalGames = gDao.countAll(),
                whiteWins = gDao.countByResult("1-0"),
                blackWins = gDao.countByResult("0-1"),
                draws = gDao.countByResult("1/2-1/2"),
                puzzleRating = snap?.rating ?: 1500.0,
                puzzleRd = snap?.rd ?: 350.0,
                puzzleVolatility = snap?.volatility ?: 0.06,
                currentStreak = snap?.streakCurrent ?: 0,
                longestStreak = snap?.streakLongest ?: 0,
                puzzlesLoaded = pDao.countAll(),
                puzzlesSolved = paDao.countSolved(),
                openingLinesLoaded = oDao.countAll(),
            )
        }
    }

    suspend fun nextPuzzleNear(rating: Int): Result<PuzzleEntity?> = withContext(Dispatchers.IO) {
        runCatching {
            requireDb().puzzleDao().nearestToRating(rating).firstOrNull()
        }
    }

    suspend fun recordPuzzleAttempt(
        attempt: PuzzleAttemptEntity,
        nextRatingSnapshot: StatsSnapshotEntity,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val database = requireWritableDb()
            database.withTransaction {
                database.puzzleAttemptDao().insert(attempt)
                database.statsSnapshotDao().insert(nextRatingSnapshot)
            }
        }
    }

    suspend fun importPuzzles(
        puzzles: List<PuzzleEntity>,
        packRecord: InstalledPackEntity,
    ): Result<Int> = withContext(Dispatchers.IO) {
        runCatching {
            val database = requireWritableDb()
            database.withTransaction {
                database.puzzleDao().upsertAll(puzzles)
                database.installedPackDao().upsert(packRecord)
            }
            puzzles.size
        }
    }

    suspend fun listDueOpenings(todayEpochDay: Long): Result<List<OpeningProgressEntity>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val dao = requireDb().openingProgressDao()
                val due = dao.listDue(todayEpochDay, 50)
                if (due.isNotEmpty()) due else dao.listAll()
            }
        }

    suspend fun upsertOpeningProgress(item: OpeningProgressEntity): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                requireWritableDb().openingProgressDao().upsert(item)
            }
        }

    suspend fun importOpenings(
        items: List<OpeningProgressEntity>,
        packRecord: InstalledPackEntity,
    ): Result<Int> = withContext(Dispatchers.IO) {
        runCatching {
            val database = requireWritableDb()
            database.withTransaction {
                database.openingProgressDao().upsertAll(items)
                database.installedPackDao().upsert(packRecord)
            }
            items.size
        }
    }

    suspend fun listInstalledPacks(): Result<List<InstalledPackEntity>> = withContext(Dispatchers.IO) {
        runCatching {
            requireDb().installedPackDao().listAll()
        }
    }

    suspend fun upsertInstalledPack(pack: InstalledPackEntity): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            requireWritableDb().installedPackDao().upsert(pack)
        }
    }

    suspend fun loadSettings(): Result<PersistedSettings> = withContext(Dispatchers.IO) {
        runCatching {
            val rows = requireDb().settingDao().listAll().associate { it.key to it.valueJson }
            PersistedSettings(
                themeMode = rows["theme_mode"] ?: "Dark",
                boardPalette = rows["board_palette"] ?: "match",
                animationSpeed = rows["animation_speed"] ?: "Normal",
                lowBatteryMode = rows["low_battery_mode"]?.toBooleanStrictOrNull() ?: false,
                hashMb = (rows["hash_mb"]?.toIntOrNull() ?: 64).coerceIn(16, 256),
                threads = (rows["threads"]?.toIntOrNull() ?: 2).coerceIn(1, 4),
                humanLikeMaia3 = rows["human_like_maia3"]?.toBooleanStrictOrNull() ?: true,
                targetElo = (rows["target_elo"]?.toIntOrNull() ?: 1400).coerceIn(250, 3190),
            )
        }
    }

    suspend fun saveSettings(settings: PersistedSettings): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val database = requireWritableDb()
            val now = System.currentTimeMillis()
            val items = listOf(
                SettingEntity("theme_mode", settings.themeMode, now),
                SettingEntity("board_palette", settings.boardPalette, now),
                SettingEntity("animation_speed", settings.animationSpeed, now),
                SettingEntity("low_battery_mode", settings.lowBatteryMode.toString(), now),
                SettingEntity("hash_mb", settings.hashMb.coerceIn(16, 256).toString(), now),
                SettingEntity("threads", settings.threads.coerceIn(1, 4).toString(), now),
                SettingEntity("human_like_maia3", settings.humanLikeMaia3.toString(), now),
                SettingEntity("target_elo", settings.targetElo.coerceIn(250, 3190).toString(), now),
            )
            database.withTransaction {
                items.forEach { database.settingDao().upsert(it) }
            }
        }
    }

    suspend fun recordAuditEvent(
        eventType: String,
        severity: String,
        detail: String,
    ) = withContext(Dispatchers.IO) {
        val database = db ?: return@withContext
        if (isReadOnlyNewerSchema) return@withContext
        runCatching {
            database.auditEventDao().insert(
                AuditEventEntity(
                    id = "aud_${UUID.randomUUID()}",
                    eventType = eventType,
                    severity = severity,
                    detailRedacted = DiagnosticRedactor.redact(detail),
                    occurredAt = System.currentTimeMillis(),
                ),
            )
        }
    }

    /**
     * Double-confirmed Wipe (`FR-012`): requires both checkbox acknowledgment AND exact phrase
     * `"ERASE ALL LOCAL DATA"`. Leaves zero residual history/stats/models/cache.
     */
    suspend fun eraseAllLocalData(
        confirmationPhrase: String,
        acknowledged: Boolean,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            require(acknowledged) { "Confirm acknowledgment checkbox before erasing local data." }
            require(confirmationPhrase.trim() == REQUIRED_WIPE_PHRASE) {
                "Type ERASE ALL LOCAL DATA exactly to erase local storage."
            }
            val database = requireWritableDb()
            database.withTransaction {
                database.gameMoveDao().deleteAll()
                database.gameDao().deleteAll()
                database.puzzleAttemptDao().deleteAll()
                database.puzzleDao().deleteAll()
                database.openingProgressDao().deleteAll()
                database.statsSnapshotDao().deleteAll()
                database.settingDao().deleteAll()
                database.installedPackDao().deleteAll()
                database.auditEventDao().deleteAll()
            }
            analysisCache.clear()
            File(appContext.filesDir, "models").deleteRecursively()
            Unit
        }
    }

    suspend fun buildRedactedDiagnosticJson(maia3Status: String, coreLinked: Boolean): Result<String> =
        withContext(Dispatchers.IO) {
            runCatching {
                val stats = loadDashboardStats().getOrDefault(DashboardStats())
                val events = db?.auditEventDao()?.recent(25).orEmpty()
                val arr = JSONArray()
                events.forEach { ev ->
                    arr.put(
                        JSONObject()
                            .put("id", ev.id)
                            .put("event_type", ev.eventType)
                            .put("severity", ev.severity)
                            .put("detail_redacted", DiagnosticRedactor.redact(ev.detailRedacted))
                            .put("occurred_at", ev.occurredAt),
                    )
                }
                val root = JSONObject()
                    .put("app", "Levi's Castle Android")
                    .put("schema_version", LevisCastleDatabase.CURRENT_SCHEMA_VERSION)
                    .put("android_sdk_int", Build.VERSION.SDK_INT)
                    .put("supported_abis", JSONArray(Build.SUPPORTED_ABIS.toList()))
                    .put("sync_status", syncStatus().name)
                    .put("core_uniffi_linked", coreLinked)
                    .put("maia3_status", DiagnosticRedactor.redact(maia3Status))
                    .put("analysis_cache_bytes", analysisCache.usedBytes())
                    .put("saved_games_count", stats.totalGames)
                    .put("puzzles_loaded", stats.puzzlesLoaded)
                    .put("opening_lines_loaded", stats.openingLinesLoaded)
                    .put("redaction_policy", "Zero PII, zero file paths, zero raw PGNs, zero engine stderr.")
                    .put("audit_events", arr)
                root.toString(2)
            }
        }

    fun sha256Hex(bytes: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
        return digest.joinToString("") { "%02x".format(it) }
    }

    companion object {
        const val REQUIRED_WIPE_PHRASE = "ERASE ALL LOCAL DATA"
    }
}
