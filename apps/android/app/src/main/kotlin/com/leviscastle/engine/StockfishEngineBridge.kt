package com.leviscastle.engine

import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * In-process Stockfish 19 JNI bridge executing on a dedicated cancelable worker thread.
 *
 * Strictly complies with ADR-0003:
 * - Uses `System.loadLibrary("stockfish19")` with `useLegacyPackaging = false`.
 * - Never calls `ProcessBuilder` / `Runtime.exec` against `nativeLibraryDir`.
 * - Fails closed when Stockfish 19 C++ core is not yet linked (`nativeSendCommand` returns `-10`).
 */
class StockfishEngineBridge : AutoCloseable {
    private val worker = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "stockfish19-jni-worker").apply { isDaemon = true }
    }
    private val initialized = AtomicBoolean(false)
    private val closed = AtomicBoolean(false)

    private external fun nativeInit(): Boolean
    private external fun nativeSendCommand(command: String): Int
    private external fun nativeStop()
    private external fun nativeRelease()

    /** Initializes the native bridge library once. Returns false if unavailable. */
    fun initialize(): Result<Unit> = runCatching {
        check(!closed.get()) { "StockfishEngineBridge is already closed." }
        if (initialized.compareAndSet(false, true)) {
            System.loadLibrary("stockfish19")
            val ok = nativeInit()
            if (!ok) {
                initialized.set(false)
                error("Native Stockfish bridge initialization returned false.")
            }
        }
    }

    /** Submits a validated single-line UCI command on the dedicated worker thread. */
    fun sendCommandAsync(command: String): Future<Int> {
        require(command.isNotEmpty() && command.length <= 2048) {
            "UCI command length must be between 1 and 2048 characters."
        }
        require(!command.contains('\n') && !command.contains('\u0000')) {
            "UCI command cannot contain newlines or NUL bytes."
        }
        check(initialized.get() && !closed.get()) {
            "StockfishEngineBridge must be initialized and open before sending commands."
        }
        return worker.submit<Int> { nativeSendCommand(command) }
    }

    /** Cooperatively interrupts any running engine search. */
    fun stop() {
        if (initialized.get() && !closed.get()) {
            nativeStop()
        }
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) {
            return
        }
        stop()
        worker.shutdown()
        if (!worker.awaitTermination(2, TimeUnit.SECONDS)) {
            worker.shutdownNow()
        }
        if (initialized.getAndSet(false)) {
            nativeRelease()
        }
    }
}
