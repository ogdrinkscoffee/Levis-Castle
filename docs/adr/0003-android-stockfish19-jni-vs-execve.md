# ADR-0003: Android Stockfish 19 Integration — In-Process JNI Worker vs. `execve`

- **Status:** Accepted (Phase 2 Lock — Q19, Q47)
- **Date:** 2026-12-30
- **Owners:** Levi's Castle maintainers
- **Related specs / ACT IDs:** `docs/SPEC.md`, `docs/SECURITY_AND_COMPLIANCE.md`, `docs/WORKFLOW_AND_TESTING.md`, `ACT-069`, `ACT-070`, `ACT-111`

## Context

Android 16 (API 36) enforces **16 KB ELF page alignment** for native libraries (Google Play deadline **Feb 1, 2027**, requiring **NDK `r28+`** and **AGP `8.5.1+`**). Modern Android builds set `packaging.jniLibs.useLegacyPackaging = false` (equivalent to `android:extractNativeLibs="false"`), keeping `.so` files uncompressed and page-aligned directly inside the APK.

Phase 2 required verifying before `M2` whether `useLegacyPackaging = false` permits executing `libstockfish19.so` as a child subprocess via `execve` / `ProcessBuilder`.

### Verified Platform Behavior (Web Research, 2026-12-30)

- With `useLegacyPackaging = false` / `extractNativeLibs="false"`, the Android package manager **does NOT extract** `.so` files to `applicationInfo.nativeLibraryDir`. Attempting `execve` / `ProcessBuilder` against that path fails with **`ENOENT`**.
- Copying an executable into app-writable storage (`filesDir` / `cacheDir`) and calling `execve` is **blocked by Android 10+ SELinux W^X policy** (`Permission denied` / untrusted app data execution restriction).
- Calling `useLegacyPackaging = true` blindly re-introduces APK extraction overhead, doubles on-disk footprint, and works against modern 16 KB uncompressed APK delivery.

## Options Considered

1. **`useLegacyPackaging = false` + `execve` from `nativeLibraryDir`:** Fails with `ENOENT` because the file is never extracted to disk.
2. **Copy binary to `filesDir` + `execve`:** Blocked by SELinux W^X on Android 10+.
3. **Flip to `useLegacyPackaging = true` + `execve`:** Avoids JNI glue, but bloats install size, slows installs, and risks regressions with modern 16 KB packaging expectations.
4. **In-process JNI wrapper (`libstockfish19.so`) on a dedicated cancelable worker thread (`useLegacyPackaging = false`):** Cleanly loads via `System.loadLibrary("stockfish19")` directly from the 16 KB-aligned uncompressed APK, communicates UCI commands through in-memory queues (zero `stdin`/`stdout` pipe deadlocks), supports instant cancellation (`stop`), and stays license-compatible with `AGPL-3.0-or-later` + `GPL-3.0-or-later`.

## Decision

1. **Android Stockfish 19 uses an in-process JNI wrapper (`libstockfish19.so`)** running on a **dedicated, cancelable worker thread**, with strict shutdown/join discipline and bounded memory/thread configuration (`Hash` capped for mobile RAM).
2. **`packaging.jniLibs.useLegacyPackaging = false`** remains enforced.
3. Build `libstockfish19.so` (and `chess-core` UniFFI library) for `arm64-v8a` with **NDK `r28+`**, explicitly ensuring 16 KB ELF segment alignment (`-Wl,-z,max-page-size=16384`).
4. On **PC Desktop (`apps/desktop`)**, `crates/engine-host` runs Stockfish 19 as a supervised local subprocess over stdin/stdout UCI pipes with hard timeouts, cancelable `stop`, and clean teardown on exit.
5. **Mandatory Release Verification Gates (Android):**
   - `zipalign -c -P 16 -v 4 <apk>`
   - `readelf -l libstockfish19.so` (verify `LOAD` segment `Align 0x4000` / 16 KB)
   - `apksigner verify --verbose <apk>`
   - `adb shell getconf PAGE_SIZE` (`16384` emulator/device smoke test)

## Consequences

- **Positive:** Fully compatible with API 36, `useLegacyPackaging = false`, SELinux W^X, and Google Play's 16 KB requirement; zero zombie child processes on Android; lower install size.
- **Negative / Trade-offs:** Requires a thin, audited C++/JNI shim around Stockfish 19's UCI loop (replacing `std::cin`/`std::cout` and handling clean `quit`/`stop` + single-instance state reset without crashing the host JVM if restarted). Stockfish `exit()` paths must be audited so they return error statuses instead of terminating the app process.
- **Verification / Follow-up:** Implement and test in `M2` (`crates/engine-host` + Android JNI wrapper). All Android toolchain checks remain `Unverified` until run with NDK `r28+` and a 16 KB API 36 emulator.
