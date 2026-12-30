package com.leviscastle.data.sync

/** Local-only synchronization status (v1.0 performs zero network sync). */
enum class SyncStatus {
    LOCAL_ONLY,
}

/** Future sync seam kept intentionally unimplemented per ADR-0004. */
interface SyncRepository {
    fun status(): SyncStatus
    fun pendingChanges(): Int
}

/** Default local-only adapter performing zero network calls and zero fake sync. */
class LocalOnlySyncAdapter : SyncRepository {
    override fun status(): SyncStatus = SyncStatus.LOCAL_ONLY
    override fun pendingChanges(): Int = 0
}
