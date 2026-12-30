package com.leviscastle.engine

/**
 * Android engine execution defaults aligned with `crates/engine-host/src/timeouts.rs`.
 *
 * Uses `onnxruntime-android:1.31.1` CPU/XNNPACK provider by default.
 */
data class AndroidEngineConfig(
    val stockfishCommandTimeoutMs: Long = 15_000L,
    val stockfishStopGraceMs: Long = 2_000L,
    val stockfishIdleUnloadMs: Long = 30_000L,
    val maia3IdleUnloadMs: Long = 30_000L,
    val maia3InferenceTimeoutMs: Long = 10_000L,
    val useXnnpackProvider: Boolean = true,
    val intraOpThreads: Int = 2,
    val maia3EloMin: Int = 600,
    val maia3EloMax: Int = 2600,
    val maia3ExpectedBytes: Long = 22_550_022L,
) {
    companion object {
        /** Balanced tablet/high-RAM profile matching desktop `120s` idle unload. */
        fun highRamTablet(): AndroidEngineConfig = AndroidEngineConfig(
            stockfishIdleUnloadMs = 120_000L,
            maia3IdleUnloadMs = 120_000L,
        )
    }
}
