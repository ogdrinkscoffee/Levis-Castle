# Levi's Castle — Android Shell (`apps/android`)

- **Milestone Status:** `M4b` + Phase 6 shell features written (`Unverified` — Android SDK, Gradle, NDK `r28+`, and `adb` are absent in this sandbox).
- **Implemented Stack:**
  - **Language / UI:** Kotlin `2.5.0`, Jetpack Compose BOM `2026.12.00` (`1.13.x`), Material 3 `1.5.0`, edge-to-edge `WindowInsets.safeDrawing`, nested Predictive Back (`BackHandler`), `>= 600dp` split-pane responsive layout, Quick-Action Sheet.
  - **Themes & Ergonomics (`ui/theme/ParlorTheme.kt`, `ui/screens/TabletopClockScreen.kt`, `ui/feedback/`):**
    - Themes: **Parlor Dark**, **Parlor Light**, and **AMOLED Pure Black** (`#000000` canvas).
    - Pocket **Tabletop OTB Clock** screen (`TabletopClockScreen.kt`) with screen wake-lock handling.
    - **Home Screen Glance Widget (`DailyPuzzleWidgetProvider.kt`)** and **Quick Settings Tile (`QuickResumeTileService.kt`)** declared in `AndroidManifest.xml`.
    - **Haptics & Voice (`HapticController.kt`, `VoiceCoachHelper.kt`):** Files implemented; final UI callback wiring inside `PlayScreen`/`SettingsScreen` remains pending native build verification.
  - **SDK:** `targetSdk = 36` (Android 16), `arm64-v8a` only, **NDK `r28+`**, **16 KB ELF page alignment** (`-Wl,-z,max-page-size=16384`, `useLegacyPackaging = false`), `allowBackup = "false"` + `res/xml/data_extraction_rules.xml`.
  - **Shared Core Boundary:** `data/core/ChessCoreClient.kt` (`UniFfiChessCoreClient` backed by `uniffi = "0.33.0"` from `crates/chess-core`; fails closed with `CORE_UNIFFI_NOT_LINKED` until `libchess_core.so` is compiled).
  - **Persistence & SAF:** Room `2.7.0` (`WAL`, `foreign_keys = ON`, `synchronous = FULL`, cursor-paginated History, rolling 3-backup & corrupt-DB quarantine recovery, read-only newer schema guard, `256 MiB` bounded `AnalysisCacheManager`, `LocalOnlySyncAdapter`, typed `"ERASE ALL LOCAL DATA"` wipe, API 36 SAF import/export & redacted diagnostics).
  - **Stockfish 19 (`docs/adr/0003-android-stockfish19-jni-vs-execve.md`):** In-process JNI (`libstockfish19.so`) + `EngineCoordinator` mobile resource caps (`16–256 MiB`, `1–4` threads), failing closed (`-10`) until C++ Stockfish 19 sources are linked in `CMakeLists.txt`.
  - **Maia-3 (`5m`, `fp16`):** `onnxruntime-android 1.31.1` + `Maia3PackManager` synced to `assets/models/manifest.json` (`id: "maia3_5m_fp16"`, `maia3-5m.fp16.onnx`, `10,755,531` bytes, `AGPL-3.0`, verified SHA-256). ONNX session creation verifies exact bytes + SHA-256 fail-closed; Chessformer tensor move-selection wiring remains `TODO` until tested with the `.onnx` weights on device.
- **Mandatory Release Verification Gates (all `Unverified` — Android toolchain absent in sandbox):**
  1. `./gradlew clean assembleRelease bundleRelease testDebugUnitTest`
  2. `zipalign -c -P 16 -v 4 <apk>`
  3. `readelf -l libstockfish19.so` (`LOAD` segment `Align 0x4000` / 16 KB)
  4. `apksigner verify --verbose <apk>`
  5. `adb shell getconf PAGE_SIZE` (`16384` on API 36 emulator/device)
