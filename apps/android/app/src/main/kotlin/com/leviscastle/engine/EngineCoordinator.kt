package com.leviscastle.engine

import com.leviscastle.data.core.ChessCoreClient
import com.leviscastle.data.core.CoreAppException
import com.leviscastle.data.core.CoreClassifiedMove
import com.leviscastle.data.core.CoreEngineKind
import com.leviscastle.data.core.CoreStrengthSelection
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class EngineMoveOutput(
    val bestMoveUci: String,
    val evalCp: Int?,
)

data class ReviewPlyProgress(
    val ply: Int,
    val uci: String,
    val san: String,
    val evalCp: Int,
    val classification: CoreClassifiedMove,
)

/**
 * Coordinates Stockfish 19 JNI (`StockfishEngineBridge`) and Maia-3 (`Maia3PackManager`).
 *
 * - Enforces mobile hash (`16..=256 MiB`) and thread (`1..=4`) caps.
 * - Fails closed when Stockfish C++ core returns `-10` or Maia-3 manifest stays locked (`RULE-03`, `RULE-09`).
 * - Schedules bounded idle teardown (`30s` mobile / `120s` high-RAM tablet) and releases deterministically on close (`RULE-06`).
 */
class EngineCoordinator(
    private val chessCore: ChessCoreClient,
    private val maia3PackManager: Maia3PackManager,
    private val config: AndroidEngineConfig = AndroidEngineConfig(),
    private val scope: CoroutineScope,
) : AutoCloseable {
    private val bridge = StockfishEngineBridge()
    private val closed = AtomicBoolean(false)
    private var idleUnloadJob: Job? = null

    @Volatile
    private var lastHashMb: Int = 64

    @Volatile
    private var lastThreads: Int = 2

    fun clampMobileHashMb(requested: Int): Int = requested.coerceIn(16, 256)
    fun clampMobileThreads(requested: Int): Int = requested.coerceIn(1, 4)

    suspend fun requestEngineMove(
        fen: String,
        engine: CoreEngineKind,
        strength: CoreStrengthSelection,
        hashMb: Int,
        threads: Int,
    ): Result<EngineMoveOutput> = withContext(Dispatchers.IO) {
        if (closed.get()) {
            return@withContext Result.failure(
                CoreAppException("ENGINE_CLOSED", "External", "Engine coordinator is closed.", false, "engine-closed"),
            )
        }
        touchIdleTimer(engine)
        lastHashMb = clampMobileHashMb(hashMb)
        lastThreads = clampMobileThreads(threads)

        when (engine) {
            CoreEngineKind.MAIA3 -> {
                val targetElo = when (strength) {
                    is CoreStrengthSelection.Elo -> strength.value.coerceIn(config.maia3EloMin, config.maia3EloMax)
                    CoreStrengthSelection.Max -> config.maia3EloMax
                }
                val sessionRes = maia3PackManager.ensureSessionAndInspectContract(targetElo)
                sessionRes.fold(
                    onSuccess = { statusNote ->
                        Result.failure(
                            CoreAppException(
                                code = "MAIA3_CONTRACT_PENDING",
                                category = "EngineContract",
                                userMessage = statusNote,
                                retryable = false,
                                traceId = "maia3-tensor-contract",
                            ),
                        )
                    },
                    onFailure = { err -> Result.failure(err) },
                )
            }
            CoreEngineKind.STOCKFISH19 -> {
                runStockfishMove(
                    fen = fen,
                    strength = strength,
                    hashMb = lastHashMb,
                    threads = lastThreads,
                )
            }
        }
    }

    private fun runStockfishMove(
        fen: String,
        strength: CoreStrengthSelection,
        hashMb: Int,
        threads: Int,
    ): Result<EngineMoveOutput> {
        val initRes = bridge.initialize()
        if (initRes.isFailure) {
            val err = initRes.exceptionOrNull()
            return Result.failure(
                CoreAppException(
                    code = "STOCKFISH_JNI_UNAVAILABLE",
                    category = "External",
                    userMessage = "Stockfish 19 native library is unavailable on this build (${err?.message ?: "not linked"}).",
                    retryable = false,
                    traceId = "sf19-init",
                ),
            )
        }

        val options = buildList {
            add("uci")
            add("setoption name Hash value $hashMb")
            add("setoption name Threads value $threads")
            when (strength) {
                is CoreStrengthSelection.Elo -> {
                    val elo = strength.value.coerceIn(250, 3190)
                    add("setoption name UCI_LimitStrength value true")
                    add("setoption name UCI_Elo value $elo")
                }
                CoreStrengthSelection.Max -> {
                    add("setoption name UCI_LimitStrength value false")
                }
            }
            add("position fen $fen")
            add("go movetime 800")
        }

        return try {
            for (cmd in options) {
                val future = bridge.sendCommandAsync(cmd)
                val code = future.get(config.stockfishCommandTimeoutMs, TimeUnit.MILLISECONDS)
                if (code == -10) {
                    return Result.failure(
                        CoreAppException(
                            code = "STOCKFISH_CPP_NOT_LINKED",
                            category = "External",
                            userMessage = "Stockfish 19 JNI bridge loaded, but GPLv3 C++ search core is awaiting M5/NDK linkage (exit -10). Use Pass & Play or offline features cleanly.",
                            retryable = false,
                            traceId = "sf19-not-linked",
                        ),
                    )
                }
                if (code != 0) {
                    return Result.failure(
                        CoreAppException(
                            code = "STOCKFISH_UCI_FAILED",
                            category = "External",
                            userMessage = "Stockfish 19 reported status code $code during UCI setup.",
                            retryable = true,
                            traceId = "sf19-cmd-fail",
                        ),
                    )
                }
            }
            // Note: once C++ UCI output callback is connected in M5/NDK, return parsed bestmove here.
            Result.failure(
                CoreAppException(
                    code = "STOCKFISH_OUTPUT_PENDING",
                    category = "External",
                    userMessage = "Stockfish 19 C++ stdout hook requires full M5 native Stockfish linkage.",
                    retryable = false,
                    traceId = "sf19-stdout",
                ),
            )
        } catch (ce: CancellationException) {
            bridge.stop()
            throw ce
        } catch (t: Throwable) {
            bridge.stop()
            Result.failure(
                CoreAppException(
                    code = "STOCKFISH_TIMEOUT_OR_ERROR",
                    category = "Timeout",
                    userMessage = "Stockfish 19 search timed out or stopped cleanly.",
                    retryable = true,
                    traceId = "sf19-exec",
                ),
            )
        }
    }

    suspend fun reviewMovesWithStockfish(
        fensAfterEachPly: List<Pair<String, String>>, // (uci, san) aligned with plies
        positionFensBeforeEachPly: List<String>,
        hashMb: Int,
        threads: Int,
        onProgress: suspend (ReviewPlyProgress) -> Unit,
    ): Result<List<ReviewPlyProgress>> = withContext(Dispatchers.IO) {
        if (fensAfterEachPly.isEmpty()) {
            return@withContext Result.failure(
                CoreAppException(
                    code = "REVIEW_EMPTY_GAME",
                    category = "Validation",
                    userMessage = "Play or import moves before running post-game review.",
                    retryable = false,
                    traceId = "review-empty",
                ),
            )
        }
        val evals = mutableListOf<ReviewPlyProgress>()
        var prevEvalCp = 0.0
        for (idx in fensAfterEachPly.indices) {
            if (!isActive) {
                throw CancellationException("Post-game review cancelled.")
            }
            val fen = positionFensBeforeEachPly.getOrNull(idx) ?: break
            val res = runStockfishMove(
                fen = fen,
                strength = CoreStrengthSelection.Max,
                hashMb = clampMobileHashMb(hashMb),
                threads = clampMobileThreads(threads),
            )
            val output = res.getOrElse { err ->
                return@withContext Result.failure(err)
            }
            val evalCp = output.evalCp ?: 0
            val (uci, san) = fensAfterEachPly[idx]
            val classified = chessCore.classifyMove(
                evalBeforeCp = prevEvalCp,
                evalAfterCp = evalCp.toDouble(),
                secondBestCp = null,
                isBook = idx < 4,
                isBestMove = output.bestMoveUci == uci,
                isPieceSacrifice = false,
            ).getOrElse { err ->
                return@withContext Result.failure(err)
            }
            prevEvalCp = evalCp.toDouble()
            val item = ReviewPlyProgress(
                ply = idx + 1,
                uci = uci,
                san = san,
                evalCp = evalCp,
                classification = classified,
            )
            evals.add(item)
            onProgress(item)
        }
        Result.success(evals)
    }

    fun cancelActiveSearch() {
        bridge.stop()
    }

    private fun touchIdleTimer(engine: CoreEngineKind) {
        idleUnloadJob?.cancel()
        val waitMs = when (engine) {
            CoreEngineKind.MAIA3 -> config.maia3IdleUnloadMs
            CoreEngineKind.STOCKFISH19 -> config.stockfishIdleUnloadMs
        }
        idleUnloadJob = scope.launch(Dispatchers.IO) {
            delay(waitMs)
            when (engine) {
                CoreEngineKind.MAIA3 -> maia3PackManager.unloadSession()
                CoreEngineKind.STOCKFISH19 -> bridge.stop()
            }
        }
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        idleUnloadJob?.cancel()
        bridge.close()
        maia3PackManager.close()
    }
}
