package com.leviscastle.data.core

import java.lang.reflect.InvocationTargetException
import org.json.JSONArray
import org.json.JSONObject

/**
 * Single-source domain boundary routing ALL chess rules, FEN/PGN/SAN parsing, clocks,
 * premoves, Glicko-2, DailyStreak, 9-tier move classification, SM-2 lite, and Maia-3
 * sampling contracts through `crates/chess-core` via `uniffi = "0.33.0"` (`RULE-03`, `RULE-08`).
 *
 * ZERO chess legality checks, PGN/FEN parsers, or Glicko-2/SM-2 math are duplicated in Kotlin.
 */
object CoreConstants {
    const val MAIA3_ELO_MIN = 600
    const val MAIA3_ELO_MAX = 2600
    const val STOCKFISH_ELO_MIN = 250
    const val STOCKFISH_ELO_MAX = 3190

    val MAIA3_PRESETS = listOf(600, 1000, 1300, 1600, 2000, 2300, 2600)
    val STOCKFISH_PRESETS = listOf(500, 1000, 1350, 1600, 2000, 2500, 3000)

    fun eloPresets(humanLikeMaia3: Boolean): List<Int> =
        if (humanLikeMaia3) MAIA3_PRESETS else STOCKFISH_PRESETS

    fun clampMaia3Elo(elo: Int): Int = elo.coerceIn(MAIA3_ELO_MIN, MAIA3_ELO_MAX)

    fun clampStockfishElo(elo: Int): Int = elo.coerceIn(STOCKFISH_ELO_MIN, STOCKFISH_ELO_MAX)
}

enum class CoreEngineKind(val wireId: String) {
    MAIA3("Maia3"),
    STOCKFISH19("Stockfish19"),
}

sealed interface CoreStrengthSelection {
    data class Elo(val value: Int) : CoreStrengthSelection
    data object Max : CoreStrengthSelection
}

data class CoreEngineBadge(
    val engine: CoreEngineKind,
    val label: String,
    val isNeuralHumanImitation: Boolean,
)

fun formatEngineBadge(engine: CoreEngineKind): CoreEngineBadge = when (engine) {
    CoreEngineKind.MAIA3 -> CoreEngineBadge(
        engine = CoreEngineKind.MAIA3,
        label = "Maia-3",
        isNeuralHumanImitation = true,
    )
    CoreEngineKind.STOCKFISH19 -> CoreEngineBadge(
        engine = CoreEngineKind.STOCKFISH19,
        label = "Stockfish 19",
        isNeuralHumanImitation = false,
    )
}

data class CoreBotDescriptor(
    val id: String,
    val name: String,
    val elo: Int,
    val engine: CoreEngineKind,
    val style: String,
    val skillHint: Int,
)

/** Mirrors `PARLOR_BOTS` in `crates/chess-core/src/engine_config.rs` (zero copyrighted personas). */
val PARLOR_BOTS: List<CoreBotDescriptor> = listOf(
    CoreBotDescriptor("bot_pip", "Pip", 600, CoreEngineKind.MAIA3, "Just learned the parlor rules; plays lively, forgiving chess.", 0),
    CoreBotDescriptor("bot_bramble", "Bramble", 800, CoreEngineKind.MAIA3, "Loves pushing flank pawns and trading pieces early.", 0),
    CoreBotDescriptor("bot_clara", "Clara", 1000, CoreEngineKind.MAIA3, "Develops knights before bishops and castles promptly.", 0),
    CoreBotDescriptor("bot_tomas", "Tomas", 1150, CoreEngineKind.MAIA3, "Direct attacker who hunts undefended pieces.", 0),
    CoreBotDescriptor("bot_maren", "Maren", 1300, CoreEngineKind.MAIA3, "Calm club player favoring solid pawn structures.", 0),
    CoreBotDescriptor("bot_rowan", "Rowan", 1500, CoreEngineKind.MAIA3, "Spots simple forks and enjoys open central files.", 0),
    CoreBotDescriptor("bot_nadia", "Nadia", 1700, CoreEngineKind.MAIA3, "Balances tactical counterplay with tidy endgame technique.", 0),
    CoreBotDescriptor("bot_gideon", "Gideon", 1900, CoreEngineKind.MAIA3, "Patient positional grinder who targets weak squares.", 0),
    CoreBotDescriptor("bot_sora", "Sora", 2100, CoreEngineKind.MAIA3, "Dynamic calculator comfortable with imbalanced positions.", 0),
    CoreBotDescriptor("bot_harlow", "Harlow", 2350, CoreEngineKind.MAIA3, "Sharp tactician punishing slow development immediately.", 0),
    CoreBotDescriptor("bot_verona", "Verona", 2600, CoreEngineKind.MAIA3, "Strongest human-like Maia-3 parlor opponent.", 0),
    CoreBotDescriptor("bot_archivist", "The Archivist", CoreConstants.STOCKFISH_ELO_MAX, CoreEngineKind.STOCKFISH19, "Uncapped analytical Stockfish 19 opponent for deep testing.", 20),
)

enum class CoreMoveTier(val symbol: String, val label: String) {
    BOOK("B", "Book"),
    BRILLIANT("!!", "Brilliant"),
    GREAT("!", "Great"),
    BEST("*", "Best"),
    EXCELLENT("+", "Excellent"),
    GOOD("=", "Good"),
    INACCURACY("?!", "Inaccuracy"),
    MISTAKE("?", "Mistake"),
    BLUNDER("??", "Blunder"),
    ;

    companion object {
        fun fromWire(value: String?): CoreMoveTier = when (value?.uppercase()) {
            "BOOK" -> BOOK
            "BRILLIANT" -> BRILLIANT
            "GREAT" -> GREAT
            "BEST" -> BEST
            "EXCELLENT" -> EXCELLENT
            "GOOD" -> GOOD
            "INACCURACY" -> INACCURACY
            "MISTAKE" -> MISTAKE
            "BLUNDER" -> BLUNDER
            else -> GOOD
        }
    }
}

enum class CoreTimeControlKind(val label: String, val wireId: String, val defaultBaseMs: Long, val defaultIncMs: Long) {
    UNTIMED("Untimed", "Untimed", 0L, 0L),
    BLITZ_3_2("3 + 2", "FischerIncrement", 180_000L, 2_000L),
    BLITZ_5_0("5 + 0", "SuddenDeath", 300_000L, 0L),
    RAPID_10_0("10 + 0", "SuddenDeath", 600_000L, 0L),
    RAPID_15_10("15 + 10", "FischerIncrement", 900_000L, 10_000L),
}

data class CoreClockState(
    val whiteMs: Long,
    val blackMs: Long,
    val flaggedSide: String?, // "WHITE" | "BLACK" | null
)

sealed interface CoreGameOutcome {
    data object Ongoing : CoreGameOutcome
    data class Checkmate(val winnerWhite: Boolean) : CoreGameOutcome
    data class Draw(val reason: String) : CoreGameOutcome
}

data class CoreLegalMove(
    val uci: String,
    val san: String,
    val from: String,
    val to: String,
    val promotion: String?,
)

data class CoreBoardSnapshot(
    val fen: String,
    val pieces: Map<String, String>,
    val turnWhite: Boolean,
    val isCheck: Boolean,
    val isCheckmate: Boolean,
    val kingSquare: String?,
    val outcome: CoreGameOutcome,
    val legalMoves: List<CoreLegalMove>,
    val canClaimDraw: Boolean,
)

data class CoreMoveStepResult(
    val uci: String,
    val san: String,
    val snapshot: CoreBoardSnapshot,
)

data class CoreParsedPgn(
    val white: String,
    val black: String,
    val result: String,
    val initialFen: String,
    val finalFen: String,
    val movesUci: List<String>,
    val movesSan: List<String>,
)

data class CoreGlickoRating(
    val rating: Double,
    val rd: Double,
    val volatility: Double,
)

data class CoreSm2Card(
    val repetitions: Int,
    val intervalDays: Int,
    val easeFactor: Double,
    val dueEpochDay: Long,
)

data class CoreClassifiedMove(
    val tier: CoreMoveTier,
    val winProbBefore: Double,
    val winProbAfter: Double,
    val winProbLoss: Double,
)

class CoreAppException(
    val code: String,
    val category: String,
    val userMessage: String,
    val retryable: Boolean,
    val traceId: String,
) : Exception(userMessage)

interface ChessCoreClient {
    fun isNativeCoreAvailable(): Boolean
    fun createSession(initialFen: String? = null): Result<Long>
    fun snapshotSession(sessionHandle: Long): Result<CoreBoardSnapshot>
    fun applyMove(sessionHandle: Long, input: String): Result<CoreMoveStepResult>
    fun undoMove(sessionHandle: Long): Result<CoreBoardSnapshot>
    fun claimDraw(sessionHandle: Long): Result<CoreGameOutcome>
    fun releaseSession(sessionHandle: Long)

    fun validateBoardEditorFen(fen: String): Result<CoreBoardSnapshot>
    fun parsePgnStrict(pgnText: String): Result<CoreParsedPgn>
    fun exportPgn(
        initialFen: String,
        movesUci: List<String>,
        whiteLabel: String,
        blackLabel: String,
        result: String,
    ): Result<String>
    fun evaluateFlagDraw(fen: String, flaggingWhite: Boolean): Result<CoreGameOutcome>
    fun stepClock(
        whiteMs: Long,
        blackMs: Long,
        activeWhite: Boolean,
        elapsedMs: Long,
        kind: CoreTimeControlKind,
        incrementMs: Long,
    ): Result<CoreClockState>
    fun updateGlicko2(
        rating: Double,
        rd: Double,
        volatility: Double,
        opponentRating: Double,
        score: Double,
    ): Result<CoreGlickoRating>
    fun sm2Next(
        repetitions: Int,
        intervalDays: Int,
        easeFactor: Double,
        dueEpochDay: Long,
        quality: Int,
        todayEpochDay: Long,
    ): Result<CoreSm2Card>
    fun classifyMove(
        evalBeforeCp: Double,
        evalAfterCp: Double,
        secondBestCp: Double?,
        isBook: Boolean,
        isBestMove: Boolean,
        isPieceSacrifice: Boolean,
    ): Result<CoreClassifiedMove>
}

/**
 * UniFFI `0.33.0` implementation backed exclusively by `libchess_core.so` (`crates/chess-core`).
 *
 * Fails closed (`CORE_UNIFFI_NOT_LINKED`) whenever generated Kotlin UniFFI bindings or
 * `libchess_core.so` are absent in the build. Zero fake move legality or math fallbacks (`RULE-03`).
 */
class UniFfiChessCoreClient : ChessCoreClient {
    private val nativeReady: Boolean
    private val bindingsClass: Class<*>?

    init {
        var loaded = false
        var resolvedClass: Class<*>? = null
        try {
            System.loadLibrary("chess_core")
            // TODO(Verify generated UniFFI bindings on cargo+gradle build):
            // Generated UniFFI 0.33.0 entrypoint class name from `crates/chess-core/src/ffi.rs`.
            resolvedClass = Class.forName("uniffi.chess_core.Chess_coreKt")
            loaded = true
        } catch (_: UnsatisfiedLinkError) {
            loaded = false
        } catch (_: ClassNotFoundException) {
            loaded = false
        } catch (_: LinkageError) {
            loaded = false
        }
        nativeReady = loaded
        bindingsClass = resolvedClass
    }

    override fun isNativeCoreAvailable(): Boolean = nativeReady

    private fun failNotLinked(action: String): CoreAppException = CoreAppException(
        code = "CORE_UNIFFI_NOT_LINKED",
        category = "External",
        userMessage = "Rust chess core ($action) is unavailable until libchess_core.so and UniFFI bindings are built via cargo+gradle.",
        retryable = false,
        traceId = "uniffi-not-linked",
    )

    private inline fun <T> invokeBinding(
        action: String,
        methodName: String,
        paramTypes: Array<Class<*>>,
        args: Array<Any?>,
        decode: (Any?) -> T,
    ): Result<T> {
        val cls = bindingsClass
        if (!nativeReady || cls == null) {
            return Result.failure(failNotLinked(action))
        }
        return try {
            // TODO(Verify generated UniFFI bindings on cargo+gradle build)
            val method = cls.getMethod(methodName, *paramTypes)
            val raw = method.invoke(null, *args)
            Result.success(decode(raw))
        } catch (ex: InvocationTargetException) {
            val cause = ex.cause
            Result.failure(
                CoreAppException(
                    code = "CORE_FFI_ERROR",
                    category = "RuleViolation",
                    userMessage = cause?.message?.take(180) ?: "Chess core rejected the operation.",
                    retryable = false,
                    traceId = "uniffi-invoke",
                ),
            )
        } catch (ex: ReflectiveOperationException) {
            Result.failure(failNotLinked("$action (${ex.javaClass.simpleName})"))
        }
    }

    override fun createSession(initialFen: String?): Result<Long> = invokeBinding(
        action = "createSession",
        methodName = "createSession",
        paramTypes = arrayOf(String::class.java),
        args = arrayOf(initialFen),
        decode = { (it as Number).toLong() },
    )

    override fun snapshotSession(sessionHandle: Long): Result<CoreBoardSnapshot> = invokeBinding(
        action = "snapshotSession",
        methodName = "snapshotSession",
        paramTypes = arrayOf(Long::class.javaPrimitiveType ?: Long::class.java),
        args = arrayOf(sessionHandle),
        decode = { decodeSnapshotJson(it.toString()) },
    )

    override fun applyMove(sessionHandle: Long, input: String): Result<CoreMoveStepResult> = invokeBinding(
        action = "applyMove",
        methodName = "applyMove",
        paramTypes = arrayOf(Long::class.javaPrimitiveType ?: Long::class.java, String::class.java),
        args = arrayOf(sessionHandle, input),
        decode = { raw ->
            val obj = JSONObject(raw.toString())
            CoreMoveStepResult(
                uci = obj.getString("uci"),
                san = obj.getString("san"),
                snapshot = decodeSnapshotJson(obj.getJSONObject("snapshot").toString()),
            )
        },
    )

    override fun undoMove(sessionHandle: Long): Result<CoreBoardSnapshot> = invokeBinding(
        action = "undoMove",
        methodName = "undoMove",
        paramTypes = arrayOf(Long::class.javaPrimitiveType ?: Long::class.java),
        args = arrayOf(sessionHandle),
        decode = { decodeSnapshotJson(it.toString()) },
    )

    override fun claimDraw(sessionHandle: Long): Result<CoreGameOutcome> = invokeBinding(
        action = "claimDraw",
        methodName = "claimDraw",
        paramTypes = arrayOf(Long::class.javaPrimitiveType ?: Long::class.java),
        args = arrayOf(sessionHandle),
        decode = { decodeOutcomeJson(JSONObject(it.toString())) },
    )

    override fun releaseSession(sessionHandle: Long) {
        val cls = bindingsClass ?: return
        if (!nativeReady) return
        try {
            // TODO(Verify generated UniFFI bindings on cargo+gradle build)
            val method = cls.getMethod("releaseSession", Long::class.javaPrimitiveType ?: Long::class.java)
            method.invoke(null, sessionHandle)
        } catch (_: ReflectiveOperationException) {
            // Logged in native layer when present; session teardown cannot throw.
        }
    }

    override fun validateBoardEditorFen(fen: String): Result<CoreBoardSnapshot> = invokeBinding(
        action = "validateBoardEditorFen",
        methodName = "validateBoardEditorFen",
        paramTypes = arrayOf(String::class.java),
        args = arrayOf(fen),
        decode = { decodeSnapshotJson(it.toString()) },
    )

    override fun parsePgnStrict(pgnText: String): Result<CoreParsedPgn> = invokeBinding(
        action = "parsePgnStrict",
        methodName = "parsePgnStrict",
        paramTypes = arrayOf(String::class.java),
        args = arrayOf(pgnText),
        decode = { raw ->
            val obj = JSONObject(raw.toString())
            val uciArr = obj.getJSONArray("moves_uci")
            val sanArr = obj.getJSONArray("moves_san")
            CoreParsedPgn(
                white = obj.optString("white", "White"),
                black = obj.optString("black", "Black"),
                result = obj.optString("result", "*"),
                initialFen = obj.optString("initial_fen", ""),
                finalFen = obj.optString("final_fen", ""),
                movesUci = List(uciArr.length()) { uciArr.getString(it) },
                movesSan = List(sanArr.length()) { sanArr.getString(it) },
            )
        },
    )

    override fun exportPgn(
        initialFen: String,
        movesUci: List<String>,
        whiteLabel: String,
        blackLabel: String,
        result: String,
    ): Result<String> = invokeBinding(
        action = "exportPgn",
        methodName = "exportPgn",
        paramTypes = arrayOf(
            String::class.java,
            String::class.java,
            String::class.java,
            String::class.java,
            String::class.java,
        ),
        args = arrayOf(initialFen, JSONArray(movesUci).toString(), whiteLabel, blackLabel, result),
        decode = { it.toString() },
    )

    override fun evaluateFlagDraw(fen: String, flaggingWhite: Boolean): Result<CoreGameOutcome> = invokeBinding(
        action = "evaluateFlagDraw",
        methodName = "evaluateFlagDraw",
        paramTypes = arrayOf(String::class.java, Boolean::class.javaPrimitiveType ?: Boolean::class.java),
        args = arrayOf(fen, flaggingWhite),
        decode = { decodeOutcomeJson(JSONObject(it.toString())) },
    )

    override fun stepClock(
        whiteMs: Long,
        blackMs: Long,
        activeWhite: Boolean,
        elapsedMs: Long,
        kind: CoreTimeControlKind,
        incrementMs: Long,
    ): Result<CoreClockState> = invokeBinding(
        action = "stepClock",
        methodName = "stepClock",
        paramTypes = arrayOf(
            Long::class.javaPrimitiveType ?: Long::class.java,
            Long::class.javaPrimitiveType ?: Long::class.java,
            Boolean::class.javaPrimitiveType ?: Boolean::class.java,
            Long::class.javaPrimitiveType ?: Long::class.java,
            String::class.java,
            Long::class.javaPrimitiveType ?: Long::class.java,
        ),
        args = arrayOf(whiteMs, blackMs, activeWhite, elapsedMs, kind.wireId, incrementMs),
        decode = { raw ->
            val obj = JSONObject(raw.toString())
            CoreClockState(
                whiteMs = obj.getLong("white_ms"),
                blackMs = obj.getLong("black_ms"),
                flaggedSide = if (obj.isNull("flagged_side")) null else obj.getString("flagged_side"),
            )
        },
    )

    override fun updateGlicko2(
        rating: Double,
        rd: Double,
        volatility: Double,
        opponentRating: Double,
        score: Double,
    ): Result<CoreGlickoRating> = invokeBinding(
        action = "updateGlicko2",
        methodName = "updateGlicko2",
        paramTypes = arrayOf(
            Double::class.javaPrimitiveType ?: Double::class.java,
            Double::class.javaPrimitiveType ?: Double::class.java,
            Double::class.javaPrimitiveType ?: Double::class.java,
            Double::class.javaPrimitiveType ?: Double::class.java,
            Double::class.javaPrimitiveType ?: Double::class.java,
        ),
        args = arrayOf(rating, rd, volatility, opponentRating, score),
        decode = { raw ->
            val obj = JSONObject(raw.toString())
            CoreGlickoRating(
                rating = obj.getDouble("rating"),
                rd = obj.getDouble("rd"),
                volatility = obj.getDouble("volatility"),
            )
        },
    )

    override fun sm2Next(
        repetitions: Int,
        intervalDays: Int,
        easeFactor: Double,
        dueEpochDay: Long,
        quality: Int,
        todayEpochDay: Long,
    ): Result<CoreSm2Card> = invokeBinding(
        action = "sm2Next",
        methodName = "sm2Next",
        paramTypes = arrayOf(
            Int::class.javaPrimitiveType ?: Int::class.java,
            Int::class.javaPrimitiveType ?: Int::class.java,
            Double::class.javaPrimitiveType ?: Double::class.java,
            Long::class.javaPrimitiveType ?: Long::class.java,
            Int::class.javaPrimitiveType ?: Int::class.java,
            Long::class.javaPrimitiveType ?: Long::class.java,
        ),
        args = arrayOf(repetitions, intervalDays, easeFactor, dueEpochDay, quality, todayEpochDay),
        decode = { raw ->
            val obj = JSONObject(raw.toString())
            CoreSm2Card(
                repetitions = obj.getInt("repetitions"),
                intervalDays = obj.getInt("interval_days"),
                easeFactor = obj.getDouble("ease_factor"),
                dueEpochDay = obj.getLong("due_epoch_day"),
            )
        },
    )

    override fun classifyMove(
        evalBeforeCp: Double,
        evalAfterCp: Double,
        secondBestCp: Double?,
        isBook: Boolean,
        isBestMove: Boolean,
        isPieceSacrifice: Boolean,
    ): Result<CoreClassifiedMove> = invokeBinding(
        action = "classifyMove",
        methodName = "classifyMove",
        paramTypes = arrayOf(
            Double::class.javaPrimitiveType ?: Double::class.java,
            Double::class.javaPrimitiveType ?: Double::class.java,
            Double::class.javaObjectType,
            Boolean::class.javaPrimitiveType ?: Boolean::class.java,
            Boolean::class.javaPrimitiveType ?: Boolean::class.java,
            Boolean::class.javaPrimitiveType ?: Boolean::class.java,
        ),
        args = arrayOf(evalBeforeCp, evalAfterCp, secondBestCp, isBook, isBestMove, isPieceSacrifice),
        decode = { raw ->
            val obj = JSONObject(raw.toString())
            CoreClassifiedMove(
                tier = CoreMoveTier.fromWire(obj.optString("tier")),
                winProbBefore = obj.optDouble("win_prob_before", 0.5),
                winProbAfter = obj.optDouble("win_prob_after", 0.5),
                winProbLoss = obj.optDouble("win_prob_loss", 0.0),
            )
        },
    )

    private fun decodeOutcomeJson(obj: JSONObject): CoreGameOutcome = when (obj.optString("kind")) {
        "Checkmate" -> CoreGameOutcome.Checkmate(winnerWhite = obj.optBoolean("winner_white", true))
        "Draw" -> CoreGameOutcome.Draw(reason = obj.optString("reason", "Draw"))
        else -> CoreGameOutcome.Ongoing
    }

    private fun decodeSnapshotJson(json: String): CoreBoardSnapshot {
        val obj = JSONObject(json)
        val piecesObj = obj.getJSONObject("pieces")
        val piecesMap = buildMap {
            val keys = piecesObj.keys()
            while (keys.hasNext()) {
                val sq = keys.next()
                put(sq, piecesObj.getString(sq))
            }
        }
        val movesArr = obj.getJSONArray("legal_moves")
        val legalList = List(movesArr.length()) { idx ->
            val m = movesArr.getJSONObject(idx)
            CoreLegalMove(
                uci = m.getString("uci"),
                san = m.getString("san"),
                from = m.getString("from"),
                to = m.getString("to"),
                promotion = if (m.isNull("promotion")) null else m.getString("promotion"),
            )
        }
        return CoreBoardSnapshot(
            fen = obj.getString("fen"),
            pieces = piecesMap,
            turnWhite = obj.getBoolean("turn_white"),
            isCheck = obj.optBoolean("is_check", false),
            isCheckmate = obj.optBoolean("is_checkmate", false),
            kingSquare = if (obj.isNull("king_square")) null else obj.getString("king_square"),
            outcome = decodeOutcomeJson(obj.getJSONObject("outcome")),
            legalMoves = legalList,
            canClaimDraw = obj.optBoolean("can_claim_draw", false),
        )
    }
}
