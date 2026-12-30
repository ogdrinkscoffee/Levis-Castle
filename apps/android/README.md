# Levi's Castle — Android Shell (`apps/android`)

- **Milestone Status:** `M4b — Android Full End-to-End P0 Feature Wiring` complete (`Implemented (Unverified)` — Android SDK/Gradle/NDK/ADB absent in sandbox).
- **Implemented Stack:**
  - **Language / UI:** Kotlin `2.5.0`, Jetpack Compose BOM `2026.12.00` (`1.13.x`), Material 3 `1.5.0`, edge-to-edge `WindowInsets.safeDrawing`, nested Predictive Back (`BackHandler`), `>= 600dp` split-pane responsive layout, `Ctrl+K`/`Cmd+K` Quick-Action Sheet
  - **SDK:** `targetSdk = 36` (Android 16), `arm64-v8a` only, **NDK `r28+`**, **16 KB ELF page alignment** (`-Wl,-z,max-page-size=16384`, `useLegacyPackaging = false`), `allowBackup = "false"` + `res/xml/data_extraction_rules.xml`
  - **Shared Core Boundary:** `data/core/ChessCoreClient.kt` (`UniFfiChessCoreClient` backed by `uniffi = "0.33.0"` from `crates/chess-core`; zero duplicated chess rules, FEN/PGN codecs, clocks, Glicko-2, or SM-2 math in Kotlin)
  - **Persistence & SAF:** Room `2.7.0` (`WAL`, `foreign_keys = ON`, `synchronous = FULL`, cursor-paginated History, rolling 3-backup & corrupt-DB quarantine recovery, read-only newer schema guard, `256 MiB` bounded `AnalysisCacheManager`, `LocalOnlySyncAdapter`, double-confirmed `"ERASE ALL LOCAL DATA"` wipe, API 36 SAF import/export & redacted diagnostics)
  - **Stockfish 19 (`docs/adr/0003-android-stockfish19-jni-vs-execve.md`):** In-process JNI (`libstockfish19.so`) + `EngineCoordinator` mobile resource caps (`16–256 MiB`, `1–4` threads), failing closed (`-10`) until C++ core linkage
  - **Maia-3 (`5m`):** `onnxruntime-android 1.31.1` + `Maia3PackManager` reading canonical `manifest.json` (synced from `assets/models/manifest.json` via Gradle `sourceSets`), remaining locked fail-closed until upstream SHA-256 & license are verified
- **Mandatory Release Verification Gates (all currently `Unverified` — Android toolchain absent in sandbox):**
  1. `./gradlew clean assembleRelease bundleRelease`
  2. `zipalign -c -P 16 -v 4 <apk>`
  3. `readelf -l libstockfish19.so` (`LOAD` segment `Align 0x4000` / 16 KB)
  4. `apksigner verify --verbose <apk>`
  5. `adb shell getconf PAGE_SIZE` (`16384` on API 36 emulator/device)
