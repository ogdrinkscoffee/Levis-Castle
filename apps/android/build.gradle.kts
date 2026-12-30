// Root Gradle build skeleton for Levi's Castle Android (M2 — no Compose UI yet).
// Verified targets (2026-12-30): AGP 8.5.1+ (for 16 KB alignment), Kotlin 2.5.0.
// Exact patch pins for KSP/Room MUST be verified during local/CI Gradle sync.

plugins {
    id("com.android.application") version "8.7.3" apply false // TODO(Verify patch on Gradle sync)
    id("org.jetbrains.kotlin.android") version "2.5.0" apply false
    id("com.google.devtools.ksp") version "2.5.0-1.0.0" apply false // TODO(Verify patch on Gradle sync)
}
