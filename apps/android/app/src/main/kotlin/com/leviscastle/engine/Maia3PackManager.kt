package com.leviscastle.engine

import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.net.Uri
import com.leviscastle.data.core.CoreAppException
import com.leviscastle.data.saf.SafBundleManager
import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

sealed interface Maia3PackState {
    data class LockedManifest(
        val statusCode: String,
        val reason: String,
        val expectedBytes: Long,
    ) : Maia3PackState

    data class MissingWeights(
        val expectedSha256: String,
        val expectedBytes: Long,
    ) : Maia3PackState

    data class VerifiedReady(
        val modelPath: File,
        val sha256: String,
        val sizeBytes: Long,
    ) : Maia3PackState

    data class VerificationFailed(
        val reason: String,
    ) : Maia3PackState
}

/**
 * Fail-closed Maia-3 (`5m`) pack verifier and ONNX Runtime session host (`ADR-0004`, `RULE-09`).
 *
 * - Reads canonical `manifest.json` bundled via Gradle asset sync from `assets/models/manifest.json`.
 * - Never invents hashes, never enables weights without verified manifest `enabled: true && sha256 != null`,
 *   and NEVER falls back silently to Stockfish 19 (`RULE-03`).
 */
class Maia3PackManager(
    context: Context,
    private val safManager: SafBundleManager,
    private val config: AndroidEngineConfig = AndroidEngineConfig(),
) : AutoCloseable {
    private val appContext = context.applicationContext
    private val closed = AtomicBoolean(false)

    @Volatile
    private var ortEnv: OrtEnvironment? = null

    @Volatile
    private var ortSession: OrtSession? = null

    fun modelDestinationFile(filename: String = DEFAULT_MODEL_FILENAME): File {
        val dir = File(appContext.filesDir, "models").also { it.mkdirs() }
        return File(dir, filename)
    }

    suspend fun inspectManifestAndWeights(): Maia3PackState = withContext(Dispatchers.IO) {
        val manifestObj = try {
            appContext.assets.open("manifest.json").use { stream ->
                JSONObject(stream.bufferedReader(Charsets.UTF_8).readText())
            }
        } catch (_: Exception) {
            return@withContext Maia3PackState.LockedManifest(
                statusCode = "MANIFEST_UNREADABLE",
                reason = "Model configuration could not be read; Maia-3 is unavailable right now.",
                expectedBytes = config.maia3ExpectedBytes,
            )
        }

        val models = manifestObj.optJSONArray("models")
        val maia = (0 until (models?.length() ?: 0))
            .mapNotNull { models?.optJSONObject(it) }
            .firstOrNull { it.optString("id") == MANIFEST_MODEL_ID }
            ?: return@withContext Maia3PackState.LockedManifest(
                statusCode = "MANIFEST_MISSING_ENTRY",
                reason = "Maia-3 configuration entry ($MANIFEST_MODEL_ID) is missing; Maia-3 is unavailable.",
                expectedBytes = config.maia3ExpectedBytes,
            )

        val enabled = maia.optBoolean("enabled", false)
        val sha256 = if (maia.isNull("sha256")) null else maia.optString("sha256").trim()
        val expectedBytes = maia.optLong("expectedBytes", config.maia3ExpectedBytes)
        val modelFilename = maia.optString("filename", DEFAULT_MODEL_FILENAME).ifBlank { DEFAULT_MODEL_FILENAME }
        val status = maia.optString("status", "LOCKED")

        if (!enabled || sha256.isNullOrEmpty() || !SHA256_REGEX.matches(sha256)) {
            return@withContext Maia3PackState.LockedManifest(
                statusCode = status,
                reason = "Maia-3 weights are unavailable right now.",
                expectedBytes = expectedBytes,
            )
        }

        val weightsFile = modelDestinationFile(modelFilename)
        if (!weightsFile.exists()) {
            return@withContext Maia3PackState.MissingWeights(
                expectedSha256 = sha256,
                expectedBytes = expectedBytes,
            )
        }

        if (weightsFile.length() != expectedBytes) {
            quarantineBadWeights(weightsFile)
            return@withContext Maia3PackState.VerificationFailed(
                "Installed weights size (${weightsFile.length()} B) did not match $expectedBytes B and was quarantined.",
            )
        }

        val actualSha = computeSha256(weightsFile)
        if (!actualSha.equals(sha256, ignoreCase = true)) {
            quarantineBadWeights(weightsFile)
            return@withContext Maia3PackState.VerificationFailed(
                "Installed weights failed SHA-256 verification and were quarantined.",
            )
        }

        Maia3PackState.VerifiedReady(
            modelPath = weightsFile,
            sha256 = actualSha,
            sizeBytes = weightsFile.length(),
        )
    }

    suspend fun importWeightsFromSaf(uri: Uri): Result<Maia3PackState.VerifiedReady> =
        withContext(Dispatchers.IO) {
            val state = inspectManifestAndWeights()
            val (expectedSha, expectedBytes) = when (state) {
                is Maia3PackState.LockedManifest -> return@withContext Result.failure(
                    CoreAppException(
                        code = "MODEL_MANIFEST_LOCKED",
                        category = "Integrity",
                        userMessage = state.reason,
                        retryable = false,
                        traceId = "maia3-manifest-locked",
                    ),
                )
                is Maia3PackState.MissingWeights -> state.expectedSha256 to state.expectedBytes
                is Maia3PackState.VerifiedReady -> state.sha256 to state.sizeBytes
                is Maia3PackState.VerificationFailed -> {
                    return@withContext Result.failure(
                        CoreAppException(
                            code = "MODEL_QUARANTINED",
                            category = "Integrity",
                            userMessage = state.reason,
                            retryable = false,
                            traceId = "maia3-quarantined",
                        ),
                    )
                }
            }

            safManager.atomicCopyVerifiedFromUri(
                uri = uri,
                destFile = modelDestinationFile(),
                expectedBytes = expectedBytes,
                expectedSha256LowerHex = expectedSha,
            ).map { verifiedSha ->
                Maia3PackState.VerifiedReady(
                    modelPath = modelDestinationFile(),
                    sha256 = verifiedSha,
                    sizeBytes = expectedBytes,
                )
            }
        }

    /**
     * Loads ORT session with CPU/XNNPACK defaults once verified weights are ready and executes
     * bounded policy evaluation inside `maia3InferenceTimeoutMs` (`ADR-0004`, `RULE-05`).
     */
    suspend fun ensureSessionAndInspectContract(targetElo: Int): Result<String> =
        withContext(Dispatchers.IO) {
            if (closed.get()) {
                return@withContext Result.failure(
                    CoreAppException("ENGINE_CLOSED", "Internal", "Maia-3 host is closed.", false, "maia3-closed"),
                )
            }
            when (val packState = inspectManifestAndWeights()) {
                is Maia3PackState.LockedManifest -> Result.failure(
                    CoreAppException(
                        code = "MODEL_MANIFEST_LOCKED",
                        category = "Integrity",
                        userMessage = packState.reason,
                        retryable = false,
                        traceId = "maia3-locked",
                    ),
                )
                is Maia3PackState.MissingWeights -> Result.failure(
                    CoreAppException(
                        code = "MODEL_WEIGHTS_MISSING",
                        category = "NotFound",
                        userMessage = "Maia-3 weights are not installed yet (${packState.expectedBytes} B). Import $DEFAULT_MODEL_FILENAME in Settings.",
                        retryable = false,
                        traceId = "maia3-missing",
                    ),
                )
                is Maia3PackState.VerificationFailed -> Result.failure(
                    CoreAppException(
                        code = "MODEL_VERIFICATION_FAILED",
                        category = "Integrity",
                        userMessage = packState.reason,
                        retryable = false,
                        traceId = "maia3-bad-sha",
                    ),
                )
                is Maia3PackState.VerifiedReady -> runCatching {
                    withTimeout(config.maia3InferenceTimeoutMs) {
                        val env = ortEnv ?: OrtEnvironment.getEnvironment().also { ortEnv = it }
                        if (ortSession == null) {
                            val opts = OrtSession.SessionOptions().apply {
                                setIntraOpNumThreads(config.intraOpThreads.coerceIn(1, 4))
                                if (config.useXnnpackProvider) {
                                    addConfigEntry("session.intra_op.allow_spinning", "0")
                                }
                            }
                            ortSession = opts.use { sessionOptions ->
                                env.createSession(packState.modelPath.absolutePath, sessionOptions)
                            }
                        }
                        // TODO(Blocked Manual): Confirm exact Chessformer input/output tensor names
                        // and move vocabulary mapping once official maia3_5m.onnx is verified.
                        val clamped = targetElo.coerceIn(config.maia3EloMin, config.maia3EloMax)
                        "Maia-3 ORT session ready at Elo $clamped (Chessformer tensor schema pending official weight verification)."
                    }
                }
            }
        }

    fun unloadSession() {
        val session = ortSession
        ortSession = null
        session?.close()
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        unloadSession()
        ortEnv = null
    }

    private fun quarantineBadWeights(weightsFile: File) {
        val qDir = File(appContext.filesDir, "quarantine").also { it.mkdirs() }
        val qDest = File(qDir, "${System.currentTimeMillis()}-${weightsFile.name}")
        if (!weightsFile.renameTo(qDest)) {
            weightsFile.delete()
        }
    }

    private fun computeSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buf = ByteArray(32 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    companion object {
        const val MANIFEST_MODEL_ID = "maia3_5m_fp16"
        const val DEFAULT_MODEL_FILENAME = "maia3-5m.fp16.onnx"
        private val SHA256_REGEX = Regex("^[0-9a-fA-F]{64}$")
    }
}
