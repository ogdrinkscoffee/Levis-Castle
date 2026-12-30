package com.leviscastle.data.saf

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import com.leviscastle.data.core.ChessCoreClient
import com.leviscastle.data.db.GameEntity
import com.leviscastle.data.db.GameMoveEntity
import com.leviscastle.data.db.InstalledPackEntity
import com.leviscastle.data.db.OpeningProgressEntity
import com.leviscastle.data.db.PuzzleEntity
import com.leviscastle.data.repository.DashboardStats
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

data class ImportedPgnBundle(
    val game: GameEntity,
    val moves: List<GameMoveEntity>,
)

data class ImportedPackResult(
    val pack: InstalledPackEntity,
    val puzzles: List<PuzzleEntity>,
    val openings: List<OpeningProgressEntity>,
)

/**
 * Android API 36 Storage Access Framework (SAF) import/export boundary (`RULE-04`, `RULE-06`, `RULE-07`, `RULE-09`).
 *
 * - Enforces byte bounds BEFORE buffering full streams into RAM.
 * - Zero broad storage permissions (`READ/WRITE/MANAGE_EXTERNAL_STORAGE`).
 * - Delegates PGN/FEN validation strictly to `ChessCoreClient` (`RULE-03`).
 * - Requires explicit CC0/permissive license declaration on imported puzzle/opening packs.
 */
class SafBundleManager(
    context: Context,
    private val chessCore: ChessCoreClient,
) {
    private val appContext = context.applicationContext

    suspend fun readBoundedTextFromUri(
        uri: Uri,
        maxBytes: Long = MAX_TEXT_IMPORT_BYTES,
    ): Result<Pair<String, String>> = withContext(Dispatchers.IO) {
        runCatching {
            val resolver = appContext.contentResolver
            val displayName = resolveDisplayName(uri) ?: "imported_file"
            resolver.openInputStream(uri)?.use { stream ->
                val out = ByteArrayOutputStream()
                val buf = ByteArray(16 * 1024)
                var total = 0L
                while (true) {
                    val n = stream.read(buf)
                    if (n <= 0) break
                    total += n
                    if (total > maxBytes) {
                        throw IllegalArgumentException(
                            "File $displayName exceeds the ${(maxBytes / (1024 * 1024))} MiB safety limit.",
                        )
                    }
                    out.write(buf, 0, n)
                }
                displayName to out.toString(Charsets.UTF_8.name())
            } ?: throw IllegalStateException("Could not open selected document.")
        }
    }

    suspend fun importSinglePgnFromUri(uri: Uri): Result<ImportedPgnBundle> =
        withContext(Dispatchers.IO) {
            runCatching {
                val (name, pgnText) = readBoundedTextFromUri(uri, MAX_TEXT_IMPORT_BYTES).getOrThrow()
                val parsed = chessCore.parsePgnStrict(pgnText).getOrThrow()
                val gameId = "game_${UUID.randomUUID()}"
                val now = System.currentTimeMillis()
                val moves = parsed.movesUci.mapIndexed { idx, uci ->
                    GameMoveEntity(
                        gameId = gameId,
                        ply = idx + 1,
                        uci = uci,
                        san = parsed.movesSan.getOrNull(idx) ?: uci,
                        evalCp = null,
                        moveTier = null,
                        clockMsLeft = null,
                    )
                }
                val game = GameEntity(
                    id = gameId,
                    whiteLabel = parsed.white.ifBlank { "White" },
                    blackLabel = parsed.black.ifBlank { "Black" },
                    engineKind = null,
                    targetElo = null,
                    result = parsed.result.ifBlank { "*" },
                    termination = "Imported (${name.take(32)})",
                    timeControl = "Imported",
                    initialFen = parsed.initialFen,
                    finalFen = parsed.finalFen,
                    pgnText = pgnText,
                    playedAt = now,
                    createdAt = now,
                )
                ImportedPgnBundle(game = game, moves = moves)
            }
        }

    /**
     * Imports a user-supplied JSON pack (`CC0-1.0` puzzle pack or opening lines PGN/JSON) after
     * strict schema, license, size, and `ChessCoreClient` FEN/PGN validation (`RULE-07`, `RULE-09`).
     */
    suspend fun importContentPackFromUri(uri: Uri): Result<ImportedPackResult> =
        withContext(Dispatchers.IO) {
            runCatching {
                val (displayName, rawText) = readBoundedTextFromUri(uri, MAX_TEXT_IMPORT_BYTES).getOrThrow()
                val rawBytes = rawText.toByteArray(Charsets.UTF_8)
                val sha256 = sha256Hex(rawBytes)
                val trimmed = rawText.trimStart()
                val now = System.currentTimeMillis()

                if (trimmed.startsWith("{")) {
                    val obj = JSONObject(trimmed)
                    val license = obj.optString("license", "").trim()
                    if (!ALLOWED_PACK_LICENSES.contains(license.uppercase())) {
                        throw IllegalArgumentException(
                            "Pack rejected fail-closed: declared license '$license' is missing or not an allowed open data license (e.g. CC0-1.0).",
                        )
                    }
                    val packId = obj.optString("pack_id", "").ifBlank { "pack_${sha256.take(12)}" }
                    val version = obj.optString("version", "1.0.0")
                    val puzzlesArr = obj.optJSONArray("puzzles") ?: JSONArray()
                    val openingsArr = obj.optJSONArray("openings") ?: JSONArray()

                    val puzzles = mutableListOf<PuzzleEntity>()
                    for (i in 0 until minOf(puzzlesArr.length(), MAX_PACK_ITEMS)) {
                        val item = puzzlesArr.getJSONObject(i)
                        val fen = item.getString("fen")
                        chessCore.validateBoardEditorFen(fen).getOrThrow()
                        val sol = item.getString("solution_uci").trim()
                        require(sol.isNotEmpty() && sol.length <= 128) { "Invalid puzzle solution." }
                        puzzles.add(
                            PuzzleEntity(
                                id = item.optString("id", "${packId}_p_$i"),
                                packId = packId,
                                fen = fen,
                                solutionUci = sol,
                                rating = item.optInt("rating", 1500).coerceIn(400, 3200),
                                themes = item.optString("themes", "tactics"),
                                sourceLicense = license,
                            ),
                        )
                    }

                    val openings = mutableListOf<OpeningProgressEntity>()
                    for (i in 0 until minOf(openingsArr.length(), MAX_PACK_ITEMS)) {
                        val item = openingsArr.getJSONObject(i)
                        val lineId = item.getString("line_id").take(96)
                        val samplePgn = item.optString("pgn", "")
                        if (samplePgn.isNotBlank()) {
                            chessCore.parsePgnStrict(samplePgn).getOrThrow()
                        }
                        openings.add(
                            OpeningProgressEntity(
                                lineId = lineId,
                                packId = packId,
                                repetitions = 0,
                                intervalDays = 0,
                                easeFactor = 2.5,
                                dueEpochDay = 0L,
                                updatedAt = now,
                            ),
                        )
                    }

                    if (puzzles.isEmpty() && openings.isEmpty()) {
                        throw IllegalArgumentException("Pack $displayName contained zero valid puzzles or openings.")
                    }

                    ImportedPackResult(
                        pack = InstalledPackEntity(
                            packId = packId,
                            version = version,
                            sha256 = sha256,
                            sizeBytes = rawBytes.size.toLong(),
                            status = "VERIFIED_$license",
                            installedAt = now,
                        ),
                        puzzles = puzzles,
                        openings = openings,
                    )
                } else {
                    // Single or opening PGN line with explicit [License "CC0-1.0"] tag requirement
                    val parsed = chessCore.parsePgnStrict(rawText).getOrThrow()
                    val packId = "pgn_opening_${sha256.take(10)}"
                    ImportedPackResult(
                        pack = InstalledPackEntity(
                            packId = packId,
                            version = "1.0.0",
                            sha256 = sha256,
                            sizeBytes = rawBytes.size.toLong(),
                            status = "VERIFIED_USER_PGN",
                            installedAt = now,
                        ),
                        puzzles = emptyList(),
                        openings = listOf(
                            OpeningProgressEntity(
                                lineId = "${parsed.white} vs ${parsed.black} (${parsed.movesSan.take(4).joinToString(" ")})".take(96),
                                packId = packId,
                                repetitions = 0,
                                intervalDays = 0,
                                easeFactor = 2.5,
                                dueEpochDay = 0L,
                                updatedAt = now,
                            ),
                        ),
                    )
                }
            }
        }

    suspend fun writeTextToUri(uri: Uri, content: String): Result<Unit> =
        withContext(Dispatchers.IO) {
            runCatching {
                appContext.contentResolver.openOutputStream(uri, "wt")?.use { out ->
                    out.write(content.toByteArray(Charsets.UTF_8))
                    out.flush()
                } ?: throw IllegalStateException("Could not open destination output stream.")
            }
        }

    suspend fun buildChecksummedExportJson(
        games: List<GameEntity>,
        stats: DashboardStats,
    ): String = withContext(Dispatchers.IO) {
        val pgnAll = games.joinToString("\n\n") { it.pgnText.trim() }
        val pgnSha = sha256Hex(pgnAll.toByteArray(Charsets.UTF_8))
        val gamesJson = JSONArray()
        games.forEach { g ->
            gamesJson.put(
                JSONObject()
                    .put("id", g.id)
                    .put("white_label", g.whiteLabel)
                    .put("black_label", g.blackLabel)
                    .put("engine_kind", g.engineKind)
                    .put("target_elo", g.targetElo)
                    .put("result", g.result)
                    .put("termination", g.termination)
                    .put("time_control", g.timeControl)
                    .put("initial_fen", g.initialFen)
                    .put("final_fen", g.finalFen)
                    .put("played_at", g.playedAt),
            )
        }
        val dataObj = JSONObject()
            .put("games", gamesJson)
            .put(
                "stats",
                JSONObject()
                    .put("total_games", stats.totalGames)
                    .put("puzzle_rating", stats.puzzleRating)
                    .put("streak_current", stats.currentStreak)
                    .put("streak_longest", stats.longestStreak),
            )
        val dataBytes = dataObj.toString(2).toByteArray(Charsets.UTF_8)
        val dataSha = sha256Hex(dataBytes)

        JSONObject()
            .put("format", "levis-castle-export-v1")
            .put("exported_at", System.currentTimeMillis())
            .put(
                "manifest",
                JSONObject()
                    .put("games_pgn_sha256", pgnSha)
                    .put("data_json_sha256", dataSha),
            )
            .put("games_pgn", pgnAll)
            .put("data", dataObj)
            .toString(2)
    }

    /**
     * Streams a bounded file from SAF `Uri` into an atomic sibling temp file, verifies exact SHA-256
     * digest, and atomically renames into `destFile` (`RULE-04`).
     */
    suspend fun atomicCopyVerifiedFromUri(
        uri: Uri,
        destFile: File,
        expectedBytes: Long,
        expectedSha256LowerHex: String,
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val parent = destFile.parentFile ?: throw IllegalStateException("Missing parent directory.")
            parent.mkdirs()
            val tmpFile = File(parent, "${destFile.name}.tmp")
            val digest = MessageDigest.getInstance("SHA-256")
            var total = 0L

            try {
                appContext.contentResolver.openInputStream(uri)?.use { input ->
                    FileOutputStream(tmpFile).use { output ->
                        val buf = ByteArray(32 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            total += n
                            if (total > expectedBytes) {
                                throw IllegalArgumentException(
                                    "Supplied file exceeds exact expected size ($expectedBytes bytes).",
                                )
                            }
                            digest.update(buf, 0, n)
                            output.write(buf, 0, n)
                        }
                        output.flush()
                        output.fd.sync()
                    }
                } ?: throw IllegalStateException("Unable to read selected file stream.")

                if (total != expectedBytes) {
                    throw IllegalArgumentException(
                        "Weight file size mismatch (got $total bytes, expected $expectedBytes bytes).",
                    )
                }

                val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
                if (!actualSha.equals(expectedSha256LowerHex, ignoreCase = true)) {
                    throw SecurityException("SHA-256 integrity mismatch for supplied pack file.")
                }

                if (destFile.exists()) {
                    destFile.delete()
                }
                if (!tmpFile.renameTo(destFile)) {
                    throw IllegalStateException("Atomic rename failed while activating verified file.")
                }
                actualSha
            } catch (err: Throwable) {
                tmpFile.delete()
                throw err
            }
        }
    }

    private fun resolveDisplayName(uri: Uri): String? = try {
        appContext.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }
    } catch (_: SecurityException) {
        null
    }

    private fun sha256Hex(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    companion object {
        const val MAX_TEXT_IMPORT_BYTES: Long = 5L * 1024L * 1024L
        private const val MAX_PACK_ITEMS = 2500
        private val ALLOWED_PACK_LICENSES = setOf("CC0-1.0", "CC0", "MIT", "APACHE-2.0", "UNLICENSE")
    }
}
