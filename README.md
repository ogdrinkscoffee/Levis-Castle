# Levi's Castle

> Local-first, offline, ad-free chess parlor across Web (`preview-web/`), Desktop (`apps/desktop/`), Android (`apps/android/`), and a shared Rust core (`crates/`). Zero accounts, zero tracking, zero network lock-in.

![License](https://img.shields.io/badge/license-AGPL--3.0--or--later-blue)
![Platforms](https://img.shields.io/badge/platforms-Web%20%7C%20Windows%20%7C%20Linux%20%7C%20Android%20(arm64)-informational)

> **Canonical 5-File Suite:** Operating rules → [`AGENTS.md`](AGENTS.md) · Setup, scripts, support, notices & changelog → `README.md` *(this file)* · Product, architecture, UI, persistence & engine spec → [`docs/SPEC.md`](docs/SPEC.md) · Security disclosure, threat model, privacy & license compliance → [`docs/SECURITY_AND_COMPLIANCE.md`](docs/SECURITY_AND_COMPLIANCE.md) · Contributing, templates, CoC, testing, deployment, handoff, glossary, ADR & prompt playbook → [`docs/WORKFLOW_AND_TESTING.md`](docs/WORKFLOW_AND_TESTING.md).

---

## 1. Overview & Key Capabilities

**Levi's Castle** is a local-first, offline chess parlor offering dual AI opponents (**Maia-3 `5m` fp16** human-like play via ONNX Runtime and **Stockfish 19** UCI), Pass & Play clocks, Grandmaster multi-line post-game review, interactive variation explorer, local opening explorer, study notebooks, board vision & endgame sparring drills, and board editor analysis.

| Target | Stack | Offline Support | License |
| :--- | :--- | :--- | :--- |
| **`preview-web/`** | React 19, TypeScript, Vite 6, `chess.js`, `onnxruntime-web`, Stockfish 19 WASM | Full local persistence + Cache API engine assets | `AGPL-3.0-or-later` |
| **`crates/`** | Rust workspace (`chess-core` + `engine-host`), `shakmaty 0.31.0`, SQLite WAL (`rusqlite`) | Strictly offline local persistence & engine host | `AGPL-3.0-or-later` |
| **`apps/desktop/`** | Rust native UI (`iced 0.14.0`) + shared `crates/` core *(native compile `Unverified`)* | Strictly offline local persistence | `AGPL-3.0-or-later` |
| **`apps/android/`** | Kotlin + Jetpack Compose Material 3 + C++ Stockfish JNI + `onnxruntime-android` (`Unverified`) | Strictly offline (`INTERNET` permission omitted) | `AGPL-3.0-or-later` |

- **Durable Local Persistence:** Native engine host uses atomic file writes (`temp -> fsync -> rename`), SQLite WAL migrations with rolling backups, and non-destructive corrupt-file quarantine.
- **Fail-Closed Pack & Model Integrity:** Offline engine assets (`maia3-5m.fp16.onnx` `10,755,531` B; Stockfish 19 WASM JS + `.wasm`) verify exact byte counts and SHA-256 digests (`assets/models/manifest.json`) before initializing.
- **Predictable Performance & Zero-CLS:** Dimension-locked skeletons (`CLS = 0.00` target), strictly 2D chess boards with crescent-finial Kings (`DESIGN.md`), WCAG 2.2 AA contrast in Parlor Dark, Parlor Light, and AMOLED themes, and a Low Battery Mode + reduced-motion toggle.
- **Honest Verification:** Unexecuted builds, scans, signatures, or native targets are tracked explicitly as `Unverified` alongside their exact verification commands.

---

## 2. Architecture Snapshot

```text
+----------------------------------------------------------------------+
| L4 Presentation Shells                                               |
|   preview-web/ (React + Vite)  |  apps/desktop/ (iced)               |
|   apps/android/ (Jetpack Compose Material 3 + Widgets / Tiles)       |
+----------------------------------+-----------------------------------+
                                   | Typed Facades / UniFFI / Workers
                                   v
+----------------------------------------------------------------------+
| L0–L2 Domain Core                                                    |
|   crates/chess-core/ (shakmaty 0.31.0, FEN/PGN codec, review, clock) |
|   preview-web/src/core/ (chess.js rules, variation tree, studies)    |
+----------------------------------+-----------------------------------+
                                   | Dependency Inversion
                                   v
+----------------------------------------------------------------------+
| L3 Host, Persistence & Engine Adapters                               |
|   crates/engine-host/ (atomic FS, SQLite WAL, fail-closed packs, UCI)|
|   preview-web/src/{adapters,workers}/ (Cache API, ORT Maia-3, SF19)  |
|   apps/android/.../engine & cpp/ (JNI Stockfish, ONNX, Room DB)      |
+----------------------------------------------------------------------+
```

Full topology, state machines, storage schemas, and engine isolation specs live in [`docs/SPEC.md`](docs/SPEC.md).

---

## 3. Prerequisites & Supported Matrix

### 3.1 Runtime & Toolchain Requirements

| Dependency | Required Version | Verification Command | Notes |
| :--- | :--- | :--- | :--- |
| Node.js + npm | Node `>= 20` / npm `>= 10` | `node --version && npm --version` | Required for `preview-web/` and TypeScript unit tests |
| Python | `>= 3.11` | `python3 --version` | Required for `scripts/check_docs.py` (`tomllib` stdlib) and release helpers |
| Git | `>= 2.40` | `git --version` | Required for repository management |
| Rust toolchain *(native crates/desktop)* | `1.88.0` (`rust-toolchain.toml`) | `rustc --version && cargo --version` | Required for `crates/` and `apps/desktop/` (`Unverified` in web sandbox) |
| Cargo security tools *(optional/CI)* | `cargo-deny`, `cargo-audit` | `cargo deny --version && cargo audit --version` | License allowlist (`deny.toml`) and CVE floor verification |
| Android SDK + NDK + JDK *(Android build)* | JDK `17+`, SDK `36`, NDK `r28+` | `java -version` | Required for `apps/android/` (`arm64-v8a` 16 KB ELF aligned; `Unverified` in web sandbox) |

### 3.2 Supported Target Platforms

| Platform / Target | Minimum Floor | Status | Verification Policy |
| :--- | :--- | :---: | :--- |
| Web (`preview-web/`, Chromium / Firefox / Safari) | ES2022 + WebAssembly + Web Workers | `Verified (Build + Unit Tests)` | `npm run lint && npm run build` + `tsx --test`; Chromium preview on `localhost:3000` |
| Desktop (`apps/desktop/`, Windows x64 / Linux x64) | Windows 10+ / Linux `x86_64`, Rust `1.88.0` | `Implemented (Unverified)` | Requires local Rust + `iced 0.14.0` build host |
| Android (`apps/android/`, `arm64-v8a`) | Android 8.0+ (API 26+), compileSdk 36, 16 KB page alignment | `Implemented (Unverified)` | Requires local JDK + Android SDK/NDK r28+ + `scripts/verify_16kb_elf.sh` |
| iOS | Deferred (`docs/adr/0002-agpl3-licensing-and-ios-deferral.md`) | `Deferred` | Pending separate AGPLv3 App Store compatibility review |

> **Compatibility Honesty Note:** Targets not executed on the latest revision inside this environment are explicitly marked `Unverified` in [`docs/WORKFLOW_AND_TESTING.md`](docs/WORKFLOW_AND_TESTING.md) §4.7 and §6.

---

## 4. Quick Start & Setup

### 4.1 Browser App (`preview-web/`)

```sh
# 1. Install locked npm dependencies
npm ci

# 2. Validate Markdown docs, manifest hashes, TOML files, and WCAG AA contrast
python3 scripts/check_docs.py

# 3. Typecheck, run core unit tests, and build production bundle
npm run lint
npx tsx --test preview-web/src/core/chessEngine.test.ts preview-web/src/core/reviewAndTraining.test.ts preview-web/src/core/phase6Features.test.ts
npm run build

# 4. Run local preview server on http://localhost:3000
npm run preview
```

### 4.2 Native Rust Core & Desktop (`crates/`, `apps/desktop/`) *(Local Native Host)*

```sh
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo deny check advisories bans licenses sources && cargo audit
cargo build --release -p levis-castle-desktop
python3 scripts/verify_desktop_release.py
```

### 4.3 Android App (`apps/android/`) *(Local Android SDK/NDK Host)*

```sh
# Download / verify local model binaries if absent
python3 scripts/download_models.py --verify-only

# Build and verify 16 KB ELF alignment
cd apps/android && ./gradlew testReleaseUnitTest assembleRelease
cd ../.. && ./scripts/verify_16kb_elf.sh apps/android/app/build/outputs/apk/release/app-release.apk
```

---

## 5. Build & Packaging Matrix

| Target | Command | Output Artifact | Target Budget | Notes |
| :--- | :--- | :--- | :--- | :--- |
| Web dev server (`preview-web`) | `npm run dev` | Local Vite dev on `:3000` | N/A | Relative asset paths via `import.meta.env.BASE_URL` |
| Web production bundle | `npm run build` | `dist/` | `< 500 KB` gzipped initial JS+CSS (`dist/assets/index-*.js`) | Fails on Vite/TypeScript errors (`ort-vendor` lazy loaded) |
| Windows desktop release | `cargo build --release -p levis-castle-desktop` | `target/release/levis-castle-desktop.exe` | Checked by `verify_desktop_release.py` | Zero `.pdb` files in shipped bundle; `Unverified` here |
| Android release APK | `./gradlew assembleRelease` | `apps/android/app/build/outputs/apk/release/app-release.apk` | `arm64-v8a` only, `extractNativeLibs=false` | Mandatory `scripts/verify_16kb_elf.sh` 16 KB page alignment check |

Release signing, notarization, staged rollout, and rollback procedures live in [`docs/WORKFLOW_AND_TESTING.md`](docs/WORKFLOW_AND_TESTING.md) §5.

---

## 6. Runtime Configuration & Environment Variables

Levi's Castle does **not** require remote API keys, analytics keys, or cloud credentials. Optional environment overrides govern asset paths cleanly:

| Variable | Required? | Secret? | Default | Validation / Allowed Values | Purpose |
| :--- | :---: | :---: | :--- | :--- | :--- |
| `BASE_URL` (Vite `import.meta.env.BASE_URL`) | No | No | `./` | Valid base URL prefix | Ensures static Stockfish 19 and Maia-3 files load on nested hosting paths |
| `VITE_MAIA3_MODEL_URL` *(optional)* | No | No | Bundled `maia3/maia3-5m.fp16.onnx` | Same-origin path or allowlisted Hugging Face fallback | Optional override URL for verified Maia-3 weights (must still match `assets/models/manifest.json` SHA-256) |
| `ANDROID_SDK_ROOT` / `ANDROID_NDK_HOME` | Native Android build only | No | Local SDK paths | Canonical local directories (`NDK r28+`) | Used solely by Gradle/CMake during native Android builds |

> **Security Rule:** Client-exposed `VITE_*` variables are bundled into browser JavaScript. Never place private credentials or signing secrets in environment variables read by client builds.

---

## 7. Scripts Reference

| Script / Command | Category | Side Effects | When to Run |
| :--- | :--- | :--- | :--- |
| `python3 scripts/check_docs.py` | Docs / Compliance | Read-only | Every Markdown, manifest, TOML, or design-token edit |
| `npm run lint` | Quality | Read-only (`tsc --noEmit`) | Every `preview-web/` code edit |
| `npm run build` | Build | Writes `dist/` | Before PR or preview verification |
| `npx tsx --test preview-web/src/core/*.test.ts` | Test | Read-only | Every `preview-web/` core logic edit |
| `cargo test --workspace` | Test | Ephemeral temp SQLite/FS | Every Rust crate or desktop change (native host) |
| `cargo deny check advisories bans licenses sources` | Compliance | Read-only | Dependency or `deny.toml` updates (native host) |
| `python3 scripts/download_models.py` | Assets | Writes/verifies `assets/models/` | Setting up local native tests when binary weights need verification |
| `node scripts/build-puzzles.mjs` | Assets | Writes `preview-web/public/puzzles/` | Regenerating 1,000–10,000+ CC0 Lichess rating-band puzzle shards from `--input lichess_db_puzzle.csv`, `--stdin` (`zstd -dc`), or `--json puzzles.json` (e.g., `statico/chess-puzzles`) |
| `python3 scripts/verify_desktop_release.py` | Release | Read-only check | Verifying desktop release output directory (native host) |
| `./scripts/verify_16kb_elf.sh <apk>` | Release / Compliance | Read-only (`readelf`, `zipalign`) | Verifying Android `arm64-v8a` APK 16 KB ELF alignment (native host) |

> **Puzzle dataset quick recipes (CC0 1.0):**
> - **From Lichess dump:** `zstd -dc lichess_db_puzzle.csv.zst | node scripts/build-puzzles.mjs --stdin --limit 5000 --min-plays 500 --min-popularity 80`
> - **Fast pre-converted JSON alternative:** download `public/puzzles.json` from [`statico/chess-puzzles`](https://github.com/statico/chess-puzzles) and run `node scripts/build-puzzles.mjs --json puzzles.json --limit 1000`. Giant raw dumps (`lichess_db_puzzle.csv*`) are `.gitignore`-d to keep deploys fast.

---

## 8. Repository Structure & Troubleshooting

```text
Levi-s-Castle/
├── AGENTS.md                         # Engineering operating contract (RULE-01..14)
├── README.md                         # This file — setup, scripts, support, notices, changelog
├── LICENSE                           # GNU AGPL v3.0+ (AGPL-3.0-or-later)
├── THIRD_PARTY_NOTICES.md            # Complete third-party attribution & verbatim license texts
├── assets/models/manifest.json       # Pin manifest for maia3-5m.fp16.onnx (10,755,531 B)
├── crates/{chess-core,engine-host}/  # Shared Rust chess core, SQLite WAL, packs & engine hosts
├── preview-web/                      # Browser chess parlor app (React 19 + Vite + WASM/ONNX)
├── apps/desktop/                     # Desktop Rust + iced 0.14.0 shell
├── apps/android/                     # Android Kotlin + Jetpack Compose + Stockfish JNI + ONNX
├── scripts/                          # Doc, manifest, release & 16 KB ELF verification scripts
└── docs/                             # SPEC.md, SECURITY_AND_COMPLIANCE.md, WORKFLOW_AND_TESTING.md, adr/
```

| Symptom | Likely Cause | Diagnostic Check | Resolution |
| :--- | :--- | :--- | :--- |
| `check_docs.py` fails on broken link or leak | Renamed/moved file, bad relative path, or banned string | `python3 scripts/check_docs.py` | Fix relative path or stale reference and re-run `check_docs.py` |
| Web build cannot find Maia-3 weights locally | `preview-web/public/maia3/maia3-5m.fp16.onnx` missing or corrupt | Inspect SHA-256 & byte count (`10,755,531` B) | Restore verified binary (`scripts/download_models.py`) or allow verified HF fallback |
| `cargo deny` rejects `GPL-3.0-only` crate | Dependency license conflicts with `AGPL-3.0-or-later` policy | `cargo deny check licenses` | Replace crate with `MIT`/`Apache-2.0`/`GPL-3.0-or-later` alternative (`docs/adr/0002-agpl3-licensing-and-ios-deferral.md`) |
| Android APK fails Play 16 KB check | Native `.so` built without `-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON` or legacy packaging | `./scripts/verify_16kb_elf.sh <apk>` | Rebuild with NDK `r28+` and `useLegacyPackaging = false` |

---

## 9. Support & Help Routing

| What You Need | Correct Channel | Do NOT Use |
| :--- | :--- | :--- |
| **Security vulnerability or exploit** | Private disclosure via [`docs/SECURITY_AND_COMPLIANCE.md`](docs/SECURITY_AND_COMPLIANCE.md) §A (GitHub Private Advisory or `TBD before public release`) | Public issues, PRs, or public comments |
| **Privacy / DSR questions** | [`docs/SECURITY_AND_COMPLIANCE.md`](docs/SECURITY_AND_COMPLIANCE.md) §C (`TBD before public release`) | Public issue tracker |
| **Code of Conduct report** | [`docs/WORKFLOW_AND_TESTING.md`](docs/WORKFLOW_AND_TESTING.md) §3 (`TBD before public release`) | Public threads |
| **Reproducible software bug or layout glitch** | [Bug Report Template](.github/ISSUE_TEMPLATE/bug_report.md) | Untracked DMs |
| **Feature proposal** | [Feature Request Template](.github/ISSUE_TEMPLATE/feature_request.md) | Bug report template |

> **Pre-Release Contact Note:** Direct security, privacy, Code of Conduct, and maintainer contact email addresses are marked `TBD before public release` across project governance docs and will be populated prior to publishing the first public release tag.

---

## 10. License, Third-Party Notices & Attribution Ledger

**Levi's Castle is free and open-source software licensed under `AGPL-3.0-or-later`.** The complete verbatim license text is included in [`LICENSE`](LICENSE), and complete third-party attributions, SHA-256 digests, and upstream corresponding source links live in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

### 10.1 Attribution Summary

| Component / Package | Version / Pin | License | Scope | Upstream / Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Stockfish 19** (`stockfish-19-lite-single` JS/WASM & C++ native) | `19.0.2` / `sf_19` | `GPL-3.0-or-later` | Web UCI Worker (`preview-web`) & Android JNI (`apps/android`) | `https://github.com/official-stockfish/Stockfish` · `https://github.com/nmrugg/stockfish.js` |
| **Maia-3 `5m` fp16 Weights** (`maia3-5m.fp16.onnx`) | `10,755,531` B (`5m-fp16`) | `AGPL-3.0` | Optional bundled & offline-cached ONNX weights | SHA-256 pinned in `assets/models/manifest.json` (`bqrio/maia3-onnx` / `CSSLab/maia-chess`) |
| **ONNX Runtime** (`onnxruntime-web` / `ort` / `onnxruntime-android`) | `1.31.1` / `2.0.0-rc.10` line | `MIT` | Isolated ONNX Worker (`preview-web`) & native session host | `https://github.com/microsoft/onnxruntime` · `https://github.com/pykeio/ort` |
| **`shakmaty`** (Rust chess engine core) | `0.31.0` | `GPL-3.0-or-later` | Pure L0–L1 legal moves, FEN/SAN/Zobrist (`crates/chess-core`) | `https://github.com/niklasf/shakmaty` |
| **`chess.js`** (Browser chess core) | `1.4.0` | `BSD-2-Clause` | Browser move validation (`preview-web`) | `https://github.com/jhlywa/chess.js` |
| **Chess Piece Sets** (`classic`, `royal`, `chessnut`, `kosal`, `fantasy`, `spatial`) | 6 bundled styles | `GPL-2.0-or-later` / `CC-BY-SA-4.0`, `AGPL-3.0-or-later`, `Apache-2.0`, `CC-BY-4.0`, `MIT` | 2D crescent-finial SVGs (`assets/pieces/crescent-staunton/`, `preview-web/public/pieces/`) | Cross finials replaced with crescent finials; full license files bundled per set |
| **Lichess Puzzle Database** (1,000 bundled rated puzzles) | 5 shards (`preview-web/public/puzzles/`) | `CC0-1.0` | Offline IndexedDB puzzle catalog | Public Domain Dedication (`https://database.lichess.org/#puzzles`) |
| **Web Runtime** (`react`, `react-dom`, `lucide-react`, `tailwindcss`) | Pinned in `package.json` | `MIT` / `ISC` | `preview-web/` UI shell & styling | Preserved notices in `THIRD_PARTY_NOTICES.md` |
| **Rust / Desktop / Android Stacks** (`iced`, `rusqlite`, `uniffi`, AndroidX / Compose) | Pinned in `Cargo.toml` & `libs.versions.toml` | `MIT` / `Apache-2.0` / `BSD` | `crates/`, `apps/desktop/`, `apps/android/` | Verified compatible with `AGPL-3.0-or-later` via `deny.toml` (`GPL-3.0-only` denied) |

### 10.2 Required Verbatim License Texts & In-App Surface
- **`AGPL-3.0-or-later` (Levi's Castle & Maia-3):** Verbatim text in [`LICENSE`](LICENSE).
- **`GPL-3.0-or-later` (Stockfish 19 & `shakmaty`):** Verbatim GPL-3.0 text in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) and served cleanly for `preview-web/` at `preview-web/public/licenses/GPL-3.0.txt`.
- **In-App Licensing Surface:** **Settings → About & Notices** (`Overview | GPL-3.0 | Third-party`).

---

## 11. Changelog (`Keep a Changelog 1.1.0` & `SemVer 2.0.0`)

### [Unreleased]
- **Added:** **Dual-Engine Browser Architecture (`preview-web/`)** — Stockfish 19 Lite classic UCI Web Worker + `maia3-5m.fp16.onnx` (`10,755,531` B, `AGPL-3.0`) single-threaded ONNX Runtime Worker (`numThreads=1`, zero `COOP`/`COEP`) with silent post-paint preload and verified Hugging Face fallback.
- **Added:** **Interactive Web Study & Training Suite (`preview-web/`)** — Multi-PV Grandmaster Game Review, Interactive Variation Explorer, Plain-Language Move Coach, Personal Opening Explorer with WDL bars, Local Study Chapters & Bookmarks, Board Vision & Square-Finder Drills, Endgame Sparring Drills, and Over-the-Board Clocks.
- **Added:** **Shared Rust Core & Native Shells (`crates/`, `apps/desktop/`, `apps/android/`)** — Pure `shakmaty` core (`chess-core`), SQLite WAL host + fail-closed ZIP/pack loader (`engine-host`), native `iced 0.14.0` desktop UI shell, and Android Compose Material 3 shell with AMOLED theme, Tabletop Clock, Glance puzzle widget, Quick Settings tile, haptic profiles, and Stockfish JNI bridge.
- **Changed:** Reconciled legal files (`/LICENSE` verbatim `AGPL-3.0-or-later`, rewritten `THIRD_PARTY_NOTICES.md`), pinned `assets/models/manifest.json` (`maia3_5m_fp16` / `10,755,531` B), removed developer/preview copy across player UI views, and removed retired legacy phase scaffolds.
- **Verification Notes:** `python3 scripts/check_docs.py`, `npm run lint`, `npx tsx --test` Web core unit tests, and `npm run build` pass on `preview-web/`. Native Rust (`cargo test`), Desktop (`iced 0.14.0`), Android (`./gradlew assembleRelease` / 16 KB ELF), and upstream CVE/license scans remain **`Unverified`** locally until run on native toolchains.
