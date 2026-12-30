package com.leviscastle.data.db

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteException
import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.sqlite.db.SupportSQLiteDatabase
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException

/**
 * Zero-PII Room database mirroring `crates/engine-host/src/storage/schema.rs` (v1).
 * Exact table names: games, game_moves, puzzles, puzzle_attempts, openings_progress,
 * stats_snapshots, settings, installed_packs, audit_events.
 */
@Database(
    entities = [
        GameEntity::class,
        GameMoveEntity::class,
        PuzzleEntity::class,
        PuzzleAttemptEntity::class,
        OpeningProgressEntity::class,
        StatsSnapshotEntity::class,
        SettingEntity::class,
        InstalledPackEntity::class,
        AuditEventEntity::class,
    ],
    version = LevisCastleDatabase.CURRENT_SCHEMA_VERSION,
    exportSchema = true,
)
abstract class LevisCastleDatabase : RoomDatabase() {
    abstract fun gameDao(): GameDao
    abstract fun gameMoveDao(): GameMoveDao
    abstract fun puzzleDao(): PuzzleDao
    abstract fun puzzleAttemptDao(): PuzzleAttemptDao
    abstract fun openingProgressDao(): OpeningProgressDao
    abstract fun statsSnapshotDao(): StatsSnapshotDao
    abstract fun settingDao(): SettingDao
    abstract fun installedPackDao(): InstalledPackDao
    abstract fun auditEventDao(): AuditEventDao

    companion object {
        const val DB_FILE_NAME = "leviscastle.db"
        const val CURRENT_SCHEMA_VERSION = 1
        private const val MAX_ROLLING_BACKUPS = 3

        fun databaseFile(context: Context): File = context.getDatabasePath(DB_FILE_NAME)
        fun backupDir(context: Context): File = File(context.filesDir, "db_backups")
        fun quarantineDir(context: Context): File = File(context.filesDir, "quarantine")

        /**
         * Opens Room safely with WAL, `PRAGMA foreign_keys = ON`, `PRAGMA synchronous = FULL`,
         * pre-open `user_version` fail-closed newer-schema detection, rolling 3-generation backups,
         * and `PRAGMA quick_check` quarantine (`RULE-04`, `RULE-09`).
         */
        fun openGuarded(context: Context): DatabaseOpenResult {
            val dbFile = databaseFile(context)
            val backups = backupDir(context).also { it.mkdirs() }
            val quarantine = quarantineDir(context).also { it.mkdirs() }

            if (dbFile.exists()) {
                val inspect = inspectExistingDb(dbFile)
                when (inspect) {
                    is ExistingDbStatus.Corrupt -> {
                        val movedTo = quarantineDbFiles(dbFile, quarantine)
                        return DatabaseOpenResult.Quarantined(
                            quarantinedPathName = movedTo.name,
                            reason = inspect.reason,
                            hasBackup = listBackups(backups).isNotEmpty(),
                        )
                    }
                    is ExistingDbStatus.NewerSchema -> {
                        // Fail closed without destructively overwriting newer app data.
                        val readOnlyDb = buildRoom(context, readOnlyGuard = true)
                        return DatabaseOpenResult.ReadOnlyNewerSchema(
                            db = readOnlyDb,
                            onDiskVersion = inspect.version,
                        )
                    }
                    is ExistingDbStatus.Ok -> {
                        if (inspect.version in 1 until CURRENT_SCHEMA_VERSION) {
                            createRollingBackup(dbFile, backups, inspect.version)
                        }
                    }
                }
            }

            return DatabaseOpenResult.Ready(buildRoom(context, readOnlyGuard = false))
        }

        fun buildRoom(context: Context, readOnlyGuard: Boolean): LevisCastleDatabase {
            val builder = Room.databaseBuilder(
                context.applicationContext,
                LevisCastleDatabase::class.java,
                DB_FILE_NAME,
            )
                .setJournalMode(JournalMode.WRITE_AHEAD_LOGGING)
                .addCallback(
                    object : Callback() {
                        override fun onOpen(db: SupportSQLiteDatabase) {
                            super.onOpen(db)
                            db.query("PRAGMA foreign_keys = ON").close()
                            db.query("PRAGMA synchronous = FULL").close()
                            if (readOnlyGuard) {
                                db.query("PRAGMA query_only = ON").close()
                            }
                        }
                    },
                )
            return builder.build()
        }

        fun listBackups(backupDir: File): List<File> =
            backupDir.listFiles { f -> f.isFile && f.name.startsWith("leviscastle.db.bak-") }
                ?.sortedByDescending { it.lastModified() }
                ?: emptyList()

        fun listQuarantined(quarantineDir: File): List<File> =
            quarantineDir.listFiles { f -> f.isFile && f.name.endsWith("-leviscastle.db") }
                ?.sortedByDescending { it.lastModified() }
                ?: emptyList()

        fun restoreLatestBackup(context: Context): Boolean {
            val latest = listBackups(backupDir(context)).firstOrNull() ?: return false
            val target = databaseFile(context)
            target.parentFile?.mkdirs()
            deleteSidecars(target)
            return atomicCopyFile(latest, target)
        }

        fun clearActiveDbForFreshStart(context: Context) {
            val target = databaseFile(context)
            deleteSidecars(target)
            if (target.exists()) {
                target.delete()
            }
        }

        private fun inspectExistingDb(dbFile: File): ExistingDbStatus {
            var sqlDb: SQLiteDatabase? = null
            return try {
                sqlDb = SQLiteDatabase.openDatabase(
                    dbFile.absolutePath,
                    null,
                    SQLiteDatabase.OPEN_READONLY,
                )
                val version = sqlDb.version
                if (version > CURRENT_SCHEMA_VERSION) {
                    ExistingDbStatus.NewerSchema(version)
                } else {
                    sqlDb.rawQuery("PRAGMA quick_check(1)", null).use { cursor ->
                        if (cursor.moveToFirst()) {
                            val res = cursor.getString(0)
                            if (res.equals("ok", ignoreCase = true)) {
                                ExistingDbStatus.Ok(version)
                            } else {
                                ExistingDbStatus.Corrupt("SQLite integrity check reported issues.")
                            }
                        } else {
                            ExistingDbStatus.Corrupt("SQLite integrity check returned empty status.")
                        }
                    }
                }
            } catch (_: SQLiteException) {
                ExistingDbStatus.Corrupt("Existing local database could not be opened safely.")
            } finally {
                sqlDb?.close()
            }
        }

        private fun createRollingBackup(dbFile: File, backupDir: File, version: Int) {
            val stamp = System.currentTimeMillis()
            val dest = File(backupDir, "leviscastle.db.bak-v$version-$stamp")
            if (atomicCopyFile(dbFile, dest)) {
                val existing = listBackups(backupDir)
                existing.drop(MAX_ROLLING_BACKUPS).forEach { stale ->
                    stale.delete()
                }
            }
        }

        private fun quarantineDbFiles(dbFile: File, quarantineDir: File): File {
            val stamp = System.currentTimeMillis()
            val movedMain = File(quarantineDir, "$stamp-leviscastle.db")
            if (dbFile.exists() && !dbFile.renameTo(movedMain)) {
                if (atomicCopyFile(dbFile, movedMain)) {
                    dbFile.delete()
                }
            }
            listOf("-wal", "-shm").forEach { suffix ->
                val sidecar = File(dbFile.absolutePath + suffix)
                if (sidecar.exists()) {
                    val dest = File(quarantineDir, "$stamp-leviscastle.db$suffix")
                    if (!sidecar.renameTo(dest)) {
                        sidecar.delete()
                    }
                }
            }
            return movedMain
        }

        private fun deleteSidecars(dbFile: File) {
            listOf("-wal", "-shm").forEach { suffix ->
                val sidecar = File(dbFile.absolutePath + suffix)
                if (sidecar.exists()) {
                    sidecar.delete()
                }
            }
        }

        private fun atomicCopyFile(src: File, dest: File): Boolean {
            val parent = dest.parentFile ?: return false
            parent.mkdirs()
            val tmp = File(parent, "${dest.name}.tmp")
            return try {
                FileInputStream(src).use { input ->
                    FileOutputStream(tmp).use { output ->
                        val buf = ByteArray(16 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            output.write(buf, 0, n)
                        }
                        output.flush()
                        output.fd.sync()
                    }
                }
                if (dest.exists()) {
                    dest.delete()
                }
                if (!tmp.renameTo(dest)) {
                    tmp.delete()
                    false
                } else {
                    true
                }
            } catch (_: IOException) {
                tmp.delete()
                false
            }
        }

        private sealed interface ExistingDbStatus {
            data class Ok(val version: Int) : ExistingDbStatus
            data class NewerSchema(val version: Int) : ExistingDbStatus
            data class Corrupt(val reason: String) : ExistingDbStatus
        }
    }
}

sealed interface DatabaseOpenResult {
    data class Ready(val db: LevisCastleDatabase) : DatabaseOpenResult
    data class ReadOnlyNewerSchema(
        val db: LevisCastleDatabase,
        val onDiskVersion: Int,
    ) : DatabaseOpenResult
    data class Quarantined(
        val quarantinedPathName: String,
        val reason: String,
        val hasBackup: Boolean,
    ) : DatabaseOpenResult
}

@Dao
interface GameDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(game: GameEntity)

    @Query("SELECT * FROM games WHERE id = :gameId LIMIT 1")
    suspend fun getById(gameId: String): GameEntity?

    @Query("SELECT * FROM games WHERE result = '*' ORDER BY played_at DESC, id DESC LIMIT 1")
    suspend fun findLatestOngoing(): GameEntity?

    @Query(
        """
        SELECT * FROM games
        WHERE (
            :beforePlayedAt IS NULL
            OR played_at < :beforePlayedAt
            OR (played_at = :beforePlayedAt AND id < :beforeId)
        )
        ORDER BY played_at DESC, id DESC
        LIMIT :limit
        """,
    )
    suspend fun listPage(
        beforePlayedAt: Long?,
        beforeId: String?,
        limit: Int,
    ): List<GameEntity>

    @Query("SELECT * FROM games ORDER BY played_at DESC, id DESC")
    suspend fun listAll(): List<GameEntity>

    @Query("SELECT COUNT(*) FROM games")
    suspend fun countAll(): Int

    @Query("SELECT COUNT(*) FROM games WHERE result = :result")
    suspend fun countByResult(result: String): Int

    @Query("DELETE FROM games")
    suspend fun deleteAll()
}

@Dao
interface GameMoveDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(moves: List<GameMoveEntity>)

    @Query("SELECT * FROM game_moves WHERE game_id = :gameId ORDER BY ply ASC")
    suspend fun movesForGame(gameId: String): List<GameMoveEntity>

    @Query("DELETE FROM game_moves WHERE game_id = :gameId")
    suspend fun deleteForGame(gameId: String)

    @Query("DELETE FROM game_moves")
    suspend fun deleteAll()
}

@Dao
interface PuzzleDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(puzzles: List<PuzzleEntity>)

    @Query("SELECT COUNT(*) FROM puzzles")
    suspend fun countAll(): Int

    @Query("SELECT * FROM puzzles ORDER BY ABS(rating - :targetRating) ASC, id ASC LIMIT 25")
    suspend fun nearestToRating(targetRating: Int): List<PuzzleEntity>

    @Query("SELECT * FROM puzzles")
    suspend fun listAll(): List<PuzzleEntity>

    @Query("DELETE FROM puzzles")
    suspend fun deleteAll()
}

@Dao
interface PuzzleAttemptDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(attempt: PuzzleAttemptEntity)

    @Query("SELECT COUNT(*) FROM puzzle_attempts WHERE solved = 1")
    suspend fun countSolved(): Int

    @Query("SELECT COUNT(*) FROM puzzle_attempts")
    suspend fun countAll(): Int

    @Query("DELETE FROM puzzle_attempts")
    suspend fun deleteAll()
}

@Dao
interface OpeningProgressDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<OpeningProgressEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: OpeningProgressEntity)

    @Query("SELECT COUNT(*) FROM openings_progress")
    suspend fun countAll(): Int

    @Query("SELECT * FROM openings_progress WHERE due_epoch_day <= :todayEpochDay ORDER BY due_epoch_day ASC, line_id ASC LIMIT :limit")
    suspend fun listDue(todayEpochDay: Long, limit: Int): List<OpeningProgressEntity>

    @Query("SELECT * FROM openings_progress ORDER BY due_epoch_day ASC, line_id ASC LIMIT 100")
    suspend fun listAll(): List<OpeningProgressEntity>

    @Query("DELETE FROM openings_progress")
    suspend fun deleteAll()
}

@Dao
interface StatsSnapshotDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(snapshot: StatsSnapshotEntity)

    @Query("SELECT * FROM stats_snapshots WHERE metric_group = :metricGroup ORDER BY captured_at DESC LIMIT 1")
    suspend fun latestForGroup(metricGroup: String): StatsSnapshotEntity?

    @Query("DELETE FROM stats_snapshots")
    suspend fun deleteAll()
}

@Dao
interface SettingDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(setting: SettingEntity)

    @Query("SELECT * FROM settings WHERE key = :key LIMIT 1")
    suspend fun get(key: String): SettingEntity?

    @Query("SELECT * FROM settings")
    suspend fun listAll(): List<SettingEntity>

    @Query("DELETE FROM settings")
    suspend fun deleteAll()
}

@Dao
interface InstalledPackDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(pack: InstalledPackEntity)

    @Query("SELECT * FROM installed_packs ORDER BY installed_at DESC")
    suspend fun listAll(): List<InstalledPackEntity>

    @Query("DELETE FROM installed_packs")
    suspend fun deleteAll()
}

@Dao
interface AuditEventDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(event: AuditEventEntity)

    @Query("SELECT * FROM audit_events ORDER BY occurred_at DESC, id DESC LIMIT :limit")
    suspend fun recent(limit: Int): List<AuditEventEntity>

    @Query("DELETE FROM audit_events")
    suspend fun deleteAll()
}

@Entity(
    tableName = "games",
    indices = [Index(value = ["played_at", "id"])],
)
data class GameEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "white_label") val whiteLabel: String,
    @ColumnInfo(name = "black_label") val blackLabel: String,
    @ColumnInfo(name = "engine_kind") val engineKind: String?,
    @ColumnInfo(name = "target_elo") val targetElo: Long?,
    val result: String,
    val termination: String,
    @ColumnInfo(name = "time_control") val timeControl: String,
    @ColumnInfo(name = "initial_fen") val initialFen: String,
    @ColumnInfo(name = "final_fen") val finalFen: String,
    @ColumnInfo(name = "pgn_text") val pgnText: String,
    @ColumnInfo(name = "played_at") val playedAt: Long,
    @ColumnInfo(name = "created_at") val createdAt: Long,
)

@Entity(
    tableName = "game_moves",
    foreignKeys = [
        ForeignKey(
            entity = GameEntity::class,
            parentColumns = ["id"],
            childColumns = ["game_id"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index(value = ["game_id", "ply"], unique = true)],
)
data class GameMoveEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0L,
    @ColumnInfo(name = "game_id") val gameId: String,
    val ply: Int,
    val uci: String,
    val san: String,
    @ColumnInfo(name = "eval_cp") val evalCp: Int?,
    @ColumnInfo(name = "move_tier") val moveTier: String?,
    @ColumnInfo(name = "clock_ms_left") val clockMsLeft: Long?,
)

@Entity(
    tableName = "puzzles",
    indices = [Index(value = ["rating", "id"])],
)
data class PuzzleEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "pack_id") val packId: String,
    val fen: String,
    @ColumnInfo(name = "solution_uci") val solutionUci: String,
    val rating: Int,
    val themes: String,
    @ColumnInfo(name = "source_license") val sourceLicense: String,
)

@Entity(
    tableName = "puzzle_attempts",
    foreignKeys = [
        ForeignKey(
            entity = PuzzleEntity::class,
            parentColumns = ["id"],
            childColumns = ["puzzle_id"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index(value = ["attempted_at", "id"]), Index(value = ["puzzle_id"])],
)
data class PuzzleAttemptEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "puzzle_id") val puzzleId: String,
    val solved: Int,
    @ColumnInfo(name = "elapsed_ms") val elapsedMs: Long,
    @ColumnInfo(name = "rating_before") val ratingBefore: Double,
    @ColumnInfo(name = "rating_after") val ratingAfter: Double,
    @ColumnInfo(name = "attempted_at") val attemptedAt: Long,
)

@Entity(
    tableName = "openings_progress",
    indices = [Index(value = ["due_epoch_day", "line_id"])],
)
data class OpeningProgressEntity(
    @PrimaryKey @ColumnInfo(name = "line_id") val lineId: String,
    @ColumnInfo(name = "pack_id") val packId: String,
    val repetitions: Int = 0,
    @ColumnInfo(name = "interval_days") val intervalDays: Int = 0,
    @ColumnInfo(name = "ease_factor") val easeFactor: Double = 2.5,
    @ColumnInfo(name = "due_epoch_day") val dueEpochDay: Long = 0L,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
)

@Entity(
    tableName = "stats_snapshots",
    indices = [Index(value = ["metric_group", "captured_at"])],
)
data class StatsSnapshotEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "metric_group") val metricGroup: String,
    val rating: Double,
    val rd: Double,
    val volatility: Double,
    @ColumnInfo(name = "streak_current") val streakCurrent: Int = 0,
    @ColumnInfo(name = "streak_longest") val streakLongest: Int = 0,
    @ColumnInfo(name = "captured_at") val capturedAt: Long,
)

@Entity(tableName = "settings")
data class SettingEntity(
    @PrimaryKey val key: String,
    @ColumnInfo(name = "value_json") val valueJson: String,
    @ColumnInfo(name = "updated_at") val updatedAt: Long,
)

@Entity(tableName = "installed_packs")
data class InstalledPackEntity(
    @PrimaryKey @ColumnInfo(name = "pack_id") val packId: String,
    val version: String,
    val sha256: String,
    @ColumnInfo(name = "size_bytes") val sizeBytes: Long,
    val status: String,
    @ColumnInfo(name = "installed_at") val installedAt: Long,
)

@Entity(
    tableName = "audit_events",
    indices = [Index(value = ["occurred_at", "id"])],
)
data class AuditEventEntity(
    @PrimaryKey val id: String,
    @ColumnInfo(name = "event_type") val eventType: String,
    val severity: String,
    @ColumnInfo(name = "detail_redacted") val detailRedacted: String,
    @ColumnInfo(name = "occurred_at") val occurredAt: Long,
)
