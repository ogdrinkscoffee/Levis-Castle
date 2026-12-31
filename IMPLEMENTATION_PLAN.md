# Levi's Castle — Spec Activation Registry & Implementation Plan (`IMPLEMENTATION_PLAN.md`)

- **Project:** Levi's Castle (`Levi-s-Castle`, `AGPL-3.0-or-later`)
- **Current Milestone:** `M5` Complete + **Batch 1 Reconciliation** (`preview-web/` complete; manifest/UI/doc/license fixes synced; native Rust/Desktop/Android compilation & Batch 2 crates pending)
- **Total Extracted Requirements:** `112` (`ACT-001` … `ACT-112`)
  - **Applicable (`N/A` excluded):** `103`
  - **Explicitly `N/A` (Per Phase 2 Answers):** `9` (`ACT-027`, `ACT-031`, `ACT-049`, `ACT-057`, `ACT-084`, `ACT-085`, `ACT-087`, `ACT-088`, `ACT-090`)
- **Status Legend (Strict Honesty — `RULE-13`, 6 Canonical Statuses Only):**
  - `Activated & Verified` — artifact created and checked programmatically inside this sandbox (`python3 scripts/check_docs.py`, JSON/TOML/XML parsing, static hygiene/WCAG scripts).
  - `Implemented (Unverified)` — source/config artifact exists, but required native compiler/runtime (`cargo`, `gradle`, `adb`, `zipalign`, GitHub Actions runners) is absent in this sandbox.
  - `Blocked (Manual)` — requires human-supplied secret/contact/binary/external upstream verification (never fabricated).
  - `Deferred (Per Answer #N)` — scheduled in a later milestone or deferred intentionally by Phase 2 decision.
  - `Missing / Inactive` — not yet built (`0` remaining after `M5`).
  - `N/A (Per Answer #N)` — explicitly pruned as out-of-scope for Levi's Castle.

## Milestone Roadmap

| Milestone | Scope | Status at Current Turn |
| :--- | :--- | :--- |
| **`M0`** | Bootstrap & Guardrails (`Cargo.toml`, `deny.toml`, `rust-toolchain.toml`, `rustfmt.toml`, member stubs, `assets/models/manifest.json`, `LICENSE` notice, `THIRD_PARTY_NOTICES.md`, `docs/adr/0000..0004`, `IMPLEMENTATION_PLAN.md`, `scripts/check_docs.py`, spec sync & pruning) | Complete |
| **`M1`** | Pure Chess Core (`crates/chess-core`: `AppError` + IDs, `shakmaty 0.31.0` rules + Zobrist + strict Board Editor FEN validator, hostile-input FEN/SAN/PGN iterative codec, clocks + insufficient-material/same-color-bishops flag + premove queue, Glicko-2 + daily streak, 9-tier review + SM-2 lite, Merged Engine Picker config + 12 original bots + pure Maia-3 contract, opt-in `uniffi` seam, deterministic unit + `fuzz_smoke` suites) | Complete (Unverified — no `rustc`/`cargo`) |
| **`M2`** | Engine Host, Local-First Storage, Fail-Closed Pack Loader & Android Bridge (`crates/engine-host`: `fs_atomic`, redacted diagnostics, unified `EngineTimeoutsConfig`, SQLite 9-table schema/WAL/migrations/backups/quarantine/export/wipe/`LocalOnlySyncAdapter`/`AnalysisCache`, fail-closed pack manager + hostile ZIP extractor, Stockfish 19 UCI runner + mocked `uci_subprocess_tests.rs` + opt-in `ort` Maia-3 host; `apps/android`: Gradle API 36/NDK r28+/16 KB skeleton, Room mirror, `LocalOnlySyncAdapter`, in-process JNI `stockfish_bridge.cpp` + `StockfishEngineBridge.kt`) | Complete (Unverified — no `cargo`/`gradle`/`ndk`) |
| **`M3`** | Parlor Design System, Strictly 2D Board & Crescent-Finial Pieces, Adaptive Icons & Native App Shells (`assets/pieces/crescent-staunton/`, `assets/icons/`, `apps/desktop` `iced 0.14.0` shell + `apps/android` Compose BOM `2026.12.00` / Material 3 `1.5.0` shell, strictly 2D board, crescent-finial Kings, tactile 3D chrome-only widgets, `WCAG 2.5.7` single-tap & coordinate moves, reduced motion / Low Battery, zero-CLS skeletons) | Complete (Unverified — no `cargo`/`gradle`/`adb`) |
| **`M4`** | Full End-to-End `P0` Feature Wiring (`M4a` Desktop + `M4b` Android: Merged Engine Picker `Bot Roster \| Custom Elo`, Live Maia-3/SF19/Pass & Play games, Review, Puzzles, Openings, Board Editor, Stats, Quick-Action Sheet / Command Palette, Pack Manager UI, SAF/PGN import/export, Erase All Local Data, Quarantine recovery, EU AI Act Art. 50 badge, `data_extraction_rules.xml`) | Complete (Unverified — no `cargo`/`gradle`) |
| **`M5`** | Packaging, CI Workflows & Release Verification Gates (`.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/*`, `.github/workflows/{ci,release}.yml` with manual 40-char SHA TODO markers, `scripts/verify_16kb_elf.sh`, `scripts/verify_desktop_release.py`, `scripts/download_models.py`, `[profile.release]` in `Cargo.toml`, `proguard-rules.pro`, `docs/SPEC.md` budgets, pre-flight/rollback docs, final Phase 4 Audit) | **Complete (`0` `Missing / Inactive` rows; native/CI execution `Unverified` locally)** |

## Complete Activation Registry (`ACT-001` … `ACT-112`)

### 1. `AGENTS.md` (`ACT-001` … `ACT-027` — 27 items; 1 `N/A`)

| ID | Requirement / Section | Milestone | Target File(s) | Verification | Status |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `ACT-001` | Placeholder convention & active project notice (`§1`) | M0 | `AGENTS.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-002` | Session boot & full-read protocol (`§1.1`) | M0 | `AGENTS.md`, `GEMINI.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-003` | Live web research before architecture locks (`§1.2`) | M0 | `docs/adr/0001..0004` | Manual review | Activated & Verified |
| `ACT-004` | Workflow modes `MODE A / B / C` (`§1.2`) | M0 | `AGENTS.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-005` | `RULE-01` No silent omission / spec activation | M0 | `IMPLEMENTATION_PLAN.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-006` | `RULE-02` Zero secrets / no hardcoded keys | M0 | `.gitignore`, `assets/models/manifest.json` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-007` | `RULE-03` Zero fabricated data, hashes, puzzles, or openings | M0 | `assets/models/manifest.json`, `docs/adr/0004` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-008` | `RULE-04` Fail-closed validation & integrity checks | M0 | `assets/models/manifest.json`, `deny.toml` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-009` | `RULE-05` Atomic local persistence (temp -> sync -> rename + 3x retry) | M2 | `crates/engine-host/src/fs_atomic.rs` | `cargo test -p engine-host` | Implemented (Unverified) |
| `ACT-010` | `RULE-06` Bounded inputs & hostile PGN/FEN/archive safety | M1 | `crates/chess-core/src/codec.rs`, `crates/engine-host/src/packs/archive.rs` | `cargo test --workspace` | Implemented (Unverified) |
| `ACT-011` | `RULE-07` Explicit cancellation & timeout discipline (`EngineTimeoutsConfig`) | M2 | `crates/engine-host/src/timeouts.rs`, `engines/stockfish.rs` | `cargo test -p engine-host` | Implemented (Unverified) |
| `ACT-012` | `RULE-08` Accessibility floor (WCAG 2.2 AA + 2.5.7 single-tap) | M3 | `apps/desktop/src/`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/` | UI / a11y audit | Implemented (Unverified) |
| `ACT-013` | `RULE-09` Zero-CLS layout-matched skeletons | M3 | `apps/desktop/src/states.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/components/UiStates.kt` | UI audit | Implemented (Unverified) |
| `ACT-014` | `RULE-10` Single shared core & clean module boundaries | M0 | `Cargo.toml`, `crates/chess-core/` | `python3 scripts/check_docs.py` + `cargo check` | Implemented (Unverified) |
| `ACT-015` | `RULE-11` License compliance (`AGPL-3.0-or-later`, no `GPL-3.0-only`) | M0 | `deny.toml`, `LICENSE`, `docs/adr/0002` | `python3 scripts/check_docs.py` + `cargo deny` | Implemented (Unverified) |
| `ACT-016` | `RULE-12` Minimal diff scoping & no speculative features | M0 | `AGENTS.md`, `Cargo.toml` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-017` | `RULE-13` Honest verification (`Unverified` ledger, zero fake runs) | M0 | `IMPLEMENTATION_PLAN.md`, `docs/WORKFLOW_AND_TESTING.md` | Manual + report audit | Activated & Verified |
| `ACT-018` | `RULE-14` Mandatory percentage footer on every report | M0 | `IMPLEMENTATION_PLAN.md`, turn report | Python math check | Activated & Verified |
| `ACT-019` | Repository navigation map & edit zones (`§3`) | M0 | `AGENTS.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-020` | Build/test/lint command contract (`§4`) | M0 | `AGENTS.md`, `Cargo.toml`, `rust-toolchain.toml` | `python3 scripts/check_docs.py` | Implemented (Unverified) |
| `ACT-021` | Multi-language forbidden vs. required patterns (`§5`) | M1 | `Cargo.toml` lints, `crates/` | `cargo clippy` | Implemented (Unverified) |
| `ACT-022` | Change scoping & anti-slopsquatting protocol (`§6`) | M0 | `AGENTS.md`, `THIRD_PARTY_NOTICES.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-023` | Error handling & observability (`AppError` local typed errors; RFC 9457 N/A) (`§7`) | M1 | `crates/chess-core/src/error.rs` | `cargo test -p chess-core` | Implemented (Unverified) |
| `ACT-024` | Doc-sync triggers matrix (`§8`) | M0 | `AGENTS.md`, `scripts/check_docs.py` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-025` | Multi-lens review convergence & DoD (`§9`) | M0 | `AGENTS.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-026` | Verification workflow & escalation protocol (`§10`–`§11`) | M0 | `AGENTS.md`, `IMPLEMENTATION_PLAN.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-027` | Appendix A Multi-Project Firewall (removed per Phase 2 Lock) | — | Removed from `AGENTS.md` | `python3 scripts/check_docs.py` (leak check) | N/A (Per Answer #4) |

### 2. `README.md` (`ACT-028` … `ACT-036` — 9 items; 1 `N/A`)

| ID | Requirement / Section | Milestone | Target File(s) | Verification | Status |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `ACT-028` | Source coverage ledger & project overview (`§1`) | M0 | `README.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-029` | Architecture snapshot (`§2`) | M0 | `README.md`, `docs/adr/0001` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-030` | Prerequisites & supported platform matrix (`§3`) | M0 | `README.md`, `apps/android/README.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-031` | Remote Web UI component registries (`N/A`) | — | `README.md` | Marked N/A (bespoke in-repo UI) | N/A (Per Answer #4, #16) |
| `ACT-032` | Quick Start & setup commands (`§4`) | M0 | `README.md` | `python3 scripts/check_docs.py` | Implemented (Unverified) |
| `ACT-033` | Build & packaging matrix (`§5`) | M5 | `README.md`, `.github/workflows/release.yml`, `scripts/verify_desktop_release.py`, `scripts/verify_16kb_elf.sh` | Local / CI release build | Implemented (Unverified) |
| `ACT-034` | Environment variables & scripts reference (`§6`–`§7`) | M0 | `README.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-035` | Repository structure, troubleshooting & support (`§8`–`§9`) | M0 | `README.md` | Contact emails marked `TBD before public release` | Blocked (Manual) |
| `ACT-036` | License, third-party notices & changelog (`§10`–`§11`) | M0 | `LICENSE`, `THIRD_PARTY_NOTICES.md`, `README.md` | Verbatim FSF AGPLv3 `/LICENSE` checked in | Activated & Verified |

### 3. `docs/RESPONSIVE_LAYOUT.md` (`ACT-037` … `ACT-045` — 9 items; 0 `N/A`)

| ID | Requirement / Section | Milestone | Target File(s) | Verification | Status |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `ACT-037` | Zero feature deletion & state preservation across resizes (`§1`) | M3 | `apps/desktop/src/layout.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/MainActivity.kt` | Resize matrix test | Implemented (Unverified) |
| `ACT-038` | Zero accidental overflow, clipping, or fake overflow masking (`§1`) | M3 | `apps/desktop/src/layout.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/MainActivity.kt` | Resize matrix test | Implemented (Unverified) |
| `ACT-039` | Centralized breakpoints & DPI scaling matrix (`§2`) | M0 | `DESIGN.md`, `design-tokens.tokens.json`, `docs/RESPONSIVE_LAYOUT.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-040` | Phone portrait & landscape single-pane layout (`xs`/`sm`) | M3 | `apps/android/app/src/main/kotlin/com/leviscastle/ui/MainActivity.kt` | Emulator screenshot matrix | Implemented (Unverified) |
| `ACT-041` | Tablet portrait & split-screen layout (`md`) | M3 | `apps/android/app/src/main/kotlin/com/leviscastle/ui/MainActivity.kt`, `apps/desktop/src/layout.rs` | Emulator / window resize | Implemented (Unverified) |
| `ACT-042` | Compact/standard laptop & 1080p @ 125%/150% DPI (`lg`/`xl`) | M3 | `apps/desktop/src/layout.rs`, `apps/desktop/src/main.rs` | Desktop DPI test | Implemented (Unverified) |
| `ACT-043` | Full HD & ultrawide capped rail, extra width to board (`2xl`/`wide`) | M3 | `apps/desktop/src/layout.rs`, `apps/desktop/src/main.rs` | Desktop resize test | Implemented (Unverified) |
| `ACT-044` | Zero-CLS skeleton parity across responsive tracks (`§1.6`) | M3 | `apps/desktop/src/states.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/components/UiStates.kt` | UI inspection | Implemented (Unverified) |
| `ACT-045` | Responsive Unverified Ledger (`§8`) | M0 | `docs/RESPONSIVE_LAYOUT.md` | `python3 scripts/check_docs.py` | Activated & Verified |

### 4. `docs/SECURITY_AND_COMPLIANCE.md` (`ACT-046` … `ACT-063` — 18 items; 2 `N/A`)

| ID | Requirement / Section | Milestone | Target File(s) | Verification | Status |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `ACT-046` | External vulnerability disclosure policy & SLAs (`§A`) | M0 | `docs/SECURITY_AND_COMPLIANCE.md` | Disclosure email marked `TBD before public release` | Blocked (Manual) |
| `ACT-047` | Asset classification & local trust boundaries (`§B.1`–`§B.2`) | M0 | `docs/SECURITY_AND_COMPLIANCE.md`, `docs/adr/0004` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-048` | STRIDE threat model incl. hostile PGN/FEN/ONNX (`§B.3`) | M1 | `docs/SECURITY_AND_COMPLIANCE.md`, `crates/chess-core/src/codec.rs` | `cargo test -p chess-core` | Implemented (Unverified) |
| `ACT-049` | AuthN / Sessions (`§B.4`) | — | `docs/SECURITY_AND_COMPLIANCE.md` | Marked N/A (account-free offline) | N/A (Per Answer #4, #20) |
| `ACT-050` | Secret & credential hygiene (`§B.5`) | M0 | `.gitignore`, `docs/SECURITY_AND_COMPLIANCE.md` | `gitleaks` (local/CI) | Implemented (Unverified) |
| `ACT-051` | Bounded input validation, PGN/FEN/ZIP safety (`§B.6`) | M1/M2 | `crates/chess-core/src/codec.rs`, `crates/engine-host/src/packs/archive.rs` | `cargo test --workspace` | Implemented (Unverified) |
| `ACT-052` | Subprocess/JNI sandboxing & Android 16 KB `.so` (`§B.7`) | M2 | `crates/engine-host/src/engines/stockfish.rs`, `apps/android/app/src/main/cpp/` | `readelf -l`, `zipalign` | Implemented (Unverified) |
| `ACT-053` | Cryptography & fail-closed SHA-256 verification (`§B.8`) | M0 | `assets/models/manifest.json`, `docs/adr/0004` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-054` | Supply-chain & dependency floors (`rusqlite`/`zip`/`blake3`) (`§B.9`) | M0 | `Cargo.toml`, `deny.toml` | `cargo audit` / `cargo deny` | Implemented (Unverified) |
| `ACT-055` | `AGPL-3.0-or-later` SPDX license matrix (no `GPL-3.0-only`) (`§D.1`) | M0 | `deny.toml`, `docs/adr/0002` | `python3 scripts/check_docs.py` + `cargo deny` | Implemented (Unverified) |
| `ACT-056` | Native/engine/weight isolation & notice ledger (`§D.2`–`§D.4`) | M0 | `THIRD_PARTY_NOTICES.md`, `assets/models/manifest.json` | `maia3-5m.fp16.onnx` (`AGPL-3.0`) & SF19 notices synced | Activated & Verified |
| `ACT-057` | Third-party remote web UI registry hardening (`§B.9.2`) | — | `docs/SECURITY_AND_COMPLIANCE.md` | Marked N/A (bespoke UI) | N/A (Per Answer #4, #16) |
| `ACT-058` | Logging redaction & safe user-facing errors (`§B.10`) | M1 | `crates/chess-core/src/error.rs` | `cargo test -p chess-core` | Implemented (Unverified) |
| `ACT-059` | Security CI gates (advisories, bans, gitleaks, SBOM) (`§B.11`) | M5 | `.github/workflows/ci.yml`, `.github/workflows/release.yml`, `scripts/` | YAML/script verified; live CI + 40-char SHAs pending | Implemented (Unverified) |
| `ACT-060` | Incident response & multi-lens security review (`§B.12`–`§B.13`) | M0 | `docs/SECURITY_AND_COMPLIANCE.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-061` | Privacy-by-design, zero tracking & data inventory (`§C.1`–`§C.4`) | M0 | `docs/SECURITY_AND_COMPLIANCE.md`, `apps/android/.../res/xml/data_extraction_rules.xml` | Privacy email marked `TBD before public release` | Blocked (Manual) |
| `ACT-062` | DSR local export (PGN/JSON) & Erase All Local Data (`§C.6`) | M4 | `crates/engine-host/`, `apps/desktop/src/{app_state,components,views}.rs`, `apps/android/.../{LevisCastleRepository,SafBundleManager,ParlorModals}.kt` | Unit + E2E test | Implemented (Unverified) |
| `ACT-063` | EU AI Act Art. 50 badge & minimal Android permissions (`§C.7`–`§C.11`) | M4 | `apps/desktop/src/{legal_texts,components,views}.rs`, `apps/android/.../{LegalNotices,MergedEnginePicker,PlayScreen}.kt`, `AndroidManifest.xml` | UI + manifest audit | Implemented (Unverified) |

### 5. `docs/SPEC.md` (`ACT-064` … `ACT-089` — 26 items; 4 `N/A`)

| ID | Requirement / Section | Milestone | Target File(s) | Verification | Status |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `ACT-064` | Product vision, personas & 16 P0 user flows (`§1` + `chess.md`) | M0 | `chess.md`, `docs/SPEC.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-065` | Live play vs. Maia-3 (`5m`) & Stockfish 19 (`250–3190 + Max`) | M4 | `apps/desktop/src/{engine_worker,app_state,views}.rs`, `apps/android/.../{EngineCoordinator,Maia3PackManager,PlayScreen}.kt`, `crates/engine-host/` | E2E + core tests | Implemented (Unverified) |
| `ACT-066` | Merged Engine Picker (`Bot Roster \| Custom Elo`, dynamic presets) | M4 | `apps/desktop/src/{app_state,components}.rs`, `apps/android/.../MergedEnginePicker.kt` | UI + state tests | Implemented (Unverified) |
| `ACT-067` | Pass & Play (2P clock), Resume active game, promotion, takeback | M4 | `crates/chess-core/`, `apps/desktop/src/{app_state,board,components,views}.rs`, `apps/android/.../{ChessBoard2D,LevisCastleViewModel,HomeScreen,PlayScreen}.kt` | Unit + UI tests | Implemented (Unverified) |
| `ACT-068` | Post-game Stockfish 19 review, blunder check, move tiers | M4 | `crates/engine-host/src/engines/stockfish.rs`, `apps/desktop/src/{engine_worker,views}.rs`, `apps/android/.../{EngineCoordinator,ReviewScreen}.kt` | Unit + integration | Implemented (Unverified) |
| `ACT-069` | System architecture (`chess-core`, `engine-host`, `desktop`, `android`) (`§2`) | M0 | `Cargo.toml`, `docs/adr/0001`, `docs/adr/0003` | `python3 scripts/check_docs.py` | Implemented (Unverified) |
| `ACT-070` | `uniffi 0.33.0` FFI seam & Android JNI worker contract (`§2.8`) | M2 | `crates/chess-core/src/ffi.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/data/core/ChessCoreClient.kt`, `apps/android/app/src/main/cpp/` | NDK `r28+` build | Implemented (Unverified) |
| `ACT-071` | Puzzle trainer (Glicko-2) math engine (`Q12`; pack loader in M2) | M1 | `crates/chess-core/src/ratings.rs`, `apps/android/.../TrainersAndEditorScreens.kt` | `cargo test -p chess-core` | Implemented (Unverified) |
| `ACT-072` | Opening repertoire trainer (SM-2 lite) interval engine (`Q13`; pack loader in M2) | M1 | `crates/chess-core/src/review.rs`, `apps/android/.../TrainersAndEditorScreens.kt` | `cargo test -p chess-core` | Implemented (Unverified) |
| `ACT-073` | Verified CC0 Lichess puzzle & opening packs (`Q12`/`Q13`) | M4 | `assets/` | External CC0 pack verification | Blocked (Manual) |
| `ACT-074` | Local data wipe (`FR-012`) & PGN import/export (AuthN N/A) | M4 | `crates/chess-core/`, `apps/desktop/src/{app_state,components,views}.rs`, `apps/android/.../{SafBundleManager,LevisCastleRepository,HistoryStatsSettingsScreens}.kt` | Unit + UI tests | Implemented (Unverified) |
| `ACT-075` | Parlor design tokens (`parlor-dark`, `parlor-light`, `move-tiers`) (`§3`) | M0 | `DESIGN.md`, `design-tokens.tokens.json` | JSON + WCAG AA contrast script | Activated & Verified |
| `ACT-076` | Typography binaries (`Fraunces`, `Inter`, `JetBrains Mono`) (`Q37`) | M3 | `assets/fonts/` | Real `.ttf`/`.woff2` files needed | Blocked (Manual) |
| `ACT-077` | Strictly 2D board + sculpted crescent-finial Kings (zero crosses) | M3 | `assets/pieces/crescent-staunton/`, `apps/desktop/src/board.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/components/ChessBoard2D.kt` | SVG/XML parity check (passed); runtime visual audit pending | Implemented (Unverified) |
| `ACT-078` | Tactile 3D chrome-only elevation & motion choreography (reduced motion) | M3 | `apps/desktop/src/chrome.rs`, `apps/desktop/src/motion.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/` | UI / motion audit | Implemented (Unverified) |
| `ACT-079` | `WCAG 2.5.7` single-tap move alternatives + keyboard chess nav | M3 | `apps/desktop/src/main.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/components/ChessBoard2D.kt` | A11y test pass | Implemented (Unverified) |
| `ACT-080` | Colorblind-safe move-tier badges (symbol + label + tint) | M3 | `apps/desktop/src/theme.rs`, `apps/desktop/src/main.rs`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/` | Contrast + visual check | Implemented (Unverified) |
| `ACT-081` | Adaptive launcher icons & brand parlor mark (`.ico`/`.icns` manual) | M3 | `assets/icons/`, `apps/android/app/src/main/res/` | Safe-zone XML check (passed); launcher render pending | Implemented (Unverified) |
| `ACT-082` | Performance budgets (cold start, frame ms, RAM, binary size) | M5 | `docs/SPEC.md`, `Cargo.toml`, `apps/android/app/proguard-rules.pro`, `scripts/verify_desktop_release.py`, `scripts/verify_16kb_elf.sh` | Size gate automated; runtime benchmark local | Implemented (Unverified) |
| `ACT-083` | Local SQLite (`rusqlite >= 0.41`) & Room migrations (`§5`) | M2 | `crates/engine-host/src/storage/`, `apps/android/.../data/db/` | Migration + round-trip tests | Implemented (Unverified) |
| `ACT-084` | Remote Web UI component registries (`§3.10`–`§3.11`) | — | `docs/SPEC.md` | Marked N/A (bespoke UI) | N/A (Per Answer #4, #16) |
| `ACT-085` | Hosted REST backend (`§4`) | — | `docs/SPEC.md` | Marked N/A | N/A (Per Answer #4, #20) |
| `ACT-086` | Packaging, binary size & fail-closed offline asset strategy (`Packaging`) | M0 | `assets/models/manifest.json`, `docs/adr/0003`, `docs/adr/0004` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-087` | Remote cloud sync database overlay (`§6`) | — | `docs/SPEC.md` | Marked N/A (offline local-first per ADR-0004) | N/A (Per Answer #4, #22) |
| `ACT-088` | Runtime LLM / RAG / prompt governance (`§7`) | — | `docs/SPEC.md` | Marked N/A | N/A (Per Answer #4, #34) |
| `ACT-089` | Future `SyncRepository` unimplemented seam (`LocalOnlySyncAdapter`) | M2 | `crates/engine-host/src/storage/mod.rs`, `apps/android/.../data/sync/` | `cargo check` | Implemented (Unverified) |

### 6. `docs/TUTORIAL.md` (`ACT-090` … `ACT-094` — 5 items; 1 `N/A`)

| ID | Requirement / Section | Milestone | Target File(s) | Verification | Status |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `ACT-090` | `PRODUCT.zip` staging & safe extraction (`Step 1`–`Step 2`) | — | `docs/TUTORIAL.md` | Marked N/A (promoted directly) | N/A (Per Answer #4) |
| `ACT-091` | 4-phase setup discipline (inspect -> read -> 50Q -> stop) (`Step 3`) | M0 | `docs/TUTORIAL.md` | Completed in session | Activated & Verified |
| `ACT-092` | Phased vertical-slice implementation (`Step 4`) | M0 | `IMPLEMENTATION_PLAN.md` | M0 stop respected | Activated & Verified |
| `ACT-093` | Human-only manual activation checklist (signing keys & contacts active) (`Step 5`) | M0 | `docs/TUTORIAL.md`, `IMPLEMENTATION_PLAN.md` | Manual blocker list | Blocked (Manual) |
| `ACT-094` | Automated doc validation script (`scripts/check_docs.py`) (`Step 6`–`Step 9`) | M0 | `scripts/check_docs.py` | `python3 scripts/check_docs.py` | Activated & Verified |

### 7. `docs/WORKFLOW_AND_TESTING.md` (`ACT-095` … `ACT-112` — 18 items; 0 `N/A`)

| ID | Requirement / Section | Milestone | Target File(s) | Verification | Status |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `ACT-095` | Contributing guide, branching & Conventional Commits (`§1`) | M0 | `docs/WORKFLOW_AND_TESTING.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-096` | PR sizing, review SLAs & coding/AI hygiene (`§1`) | M0 | `docs/WORKFLOW_AND_TESTING.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-097` | Dependency intake, deprecation & release handoff (`§1`) | M0 | `docs/WORKFLOW_AND_TESTING.md`, `deny.toml` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-098` | PR & bug/feature issue templates (`§2`) | M5 | `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-099` | Code of Conduct & reporting channels (`§3`) | M0 | `docs/WORKFLOW_AND_TESTING.md` | Contact email marked `TBD before public release` | Blocked (Manual) |
| `ACT-100` | Test pyramid & unit/fuzz-smoke coverage (`§4.1`–`§4.3`) | M1/M5 | `crates/chess-core/tests/{chess_core_tests,fuzz_smoke}.rs` | `cargo test -p chess-core` | Implemented (Unverified) |
| `ACT-101` | Determinism, fixture hygiene & concurrency/fault/UCI subprocess tests (`§4.4`–`§4.5`) | M2/M5 | `crates/engine-host/tests/{engine_host_tests,uci_subprocess_tests}.rs` | `cargo test -p engine-host` | Implemented (Unverified) |
| `ACT-102` | Visual, a11y, perf & CLS tests (`§4.6`) | M3 | `apps/desktop/src/`, `apps/android/app/src/main/kotlin/com/leviscastle/ui/` | Static/XML audit (passed); runtime UI/a11y/CLS audit pending | Implemented (Unverified) |
| `ACT-103` | Cross-platform matrix & pipeline stages (`§4.7`–`§4.8`) | M5 | `.github/workflows/ci.yml` | YAML validated; 40-char SHAs & live CI pending | Implemented (Unverified) |
| `ACT-104` | Flaky-test quarantine, traceability & QA DoD (`§4.9`–`§4.11`) | M0 | `docs/WORKFLOW_AND_TESTING.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-105` | Environment topology & CI/CD build-once-promote-many (`§5.1`–`§5.2`) | M5 | `.github/workflows/{ci,release}.yml` | YAML validated; `release-signing` env & SHAs pending | Implemented (Unverified) |
| `ACT-106` | Versioning, signing, notarization & SBOM (`§5.3`–`§5.4`) | M5 | `.github/workflows/release.yml`, `scripts/{verify_desktop_release.py,verify_16kb_elf.sh}`, `Cargo.toml`, `proguard-rules.pro` | `apksigner` / `cyclonedx` / certs local+CI | Implemented (Unverified) |
| `ACT-107` | Rollout, pre-flight, rollback & SLO runbooks (`§5.5`–`§5.9`, `§5.11`) | M5 | `docs/WORKFLOW_AND_TESTING.md`, `scripts/download_models.py` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-108` | Release Honest Verification Ledger template (`§5.10`) | M0 | `docs/WORKFLOW_AND_TESTING.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-109` | Android API 36 JNI + 16 KB ELF verification addendum (`§5.11`) | M2 | `apps/android/app/build.gradle.kts`, `cpp/CMakeLists.txt`, `docs/adr/0003` | `zipalign`, `readelf -l`, `adb` | Implemented (Unverified) |
| `ACT-110` | Session Handoff & Live State Baton (`§6`) | M0 | `docs/WORKFLOW_AND_TESTING.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-111` | Canonical Glossary + ADR directory (`§7`–`§8`) | M0 | `docs/adr/0000..0004`, `docs/WORKFLOW_AND_TESTING.md` | `python3 scripts/check_docs.py` | Activated & Verified |
| `ACT-112` | Prompt playbook (`§9.0`–`§9.10` active; `§9.11`–`§9.12` N/A per #4/#16) | M0 | `docs/WORKFLOW_AND_TESTING.md` | `python3 scripts/check_docs.py` | Activated & Verified |

## Resolved in Batch 1 & Open Pre-Release / Batch 2 Items

### Resolved in Batch 1
1. **Verbatim FSF `/LICENSE` (`AGPL-3.0-or-later`):** Fetched verbatim from `https://www.gnu.org/licenses/agpl-3.0.txt` (`34,523` bytes, 661 lines) and linked in `THIRD_PARTY_NOTICES.md`, `README.md`, and in-app notices.
2. **Maia-3 `5m` fp16 Manifest & Target Sync (`maia3_5m_fp16`):** Reconciled `apps/desktop/src/app_state.rs`, `apps/android/.../Maia3PackManager.kt`, `AndroidEngineConfig.kt`, `AppUiState.kt`, `LevisCastleViewModel.kt`, and `preview-web/src/core/parlorData.ts` to `10,755,531` B (`AGPL-3.0`, SHA-256 `ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa`).
3. **Player-Clean Legal Notices & Canonical Docs:** Cleaned developer/audit leakage (`legal_texts.rs`, `LegalNotices.kt`), retired `_archive/legacy-scaffolds/`, and purged placeholder/legacy drift across active `.md` docs.
4. **Web Features (`preview-web/`):** Interactive Variation Explorer, Plain-Language Move Coach, Opening Explorer WDL bars, Local Study Chapters & Bookmarks, Board Vision Drills, and Endgame Sparring verified via `npm run build` + `npx tsx --test`.

### Open Manual Blockers & Batch 2 Native Work (Do Not Fabricate)
1. **Batch 2 Rust & Native Compilation:** Align remaining legacy `MAIA3_EXPECTED_BYTES` / `maia3_5m` constants in `crates/engine-host/src/packs/archive.rs` and `crates/engine-host/tests/engine_host_tests.rs`, complete `engines/maia3.rs` tensor inference & `engines/stockfish.rs` UCI checks, and compile-verify `crates/`, `apps/desktop/` (`iced 0.14.0`), and `apps/android/` (`arm64-v8a` 16 KB ELF) on a native Rust/Android NDK host (`Unverified` here).
2. **Binary Fonts (`Q37`) & Desktop Raster Icons:** Real `Fraunces`, `Inter`, and `JetBrains Mono` `.ttf`/`.woff2` binaries plus desktop `.ico`/`.icns`/PNG icons generated from `assets/icons/levis-castle-master.svg`.
3. **Disclosure & Contact Emails:** Populate `TBD before public release` fields (security, privacy, Code of Conduct, and maintainer contact) prior to publishing tags or releases.
4. **Verified CC0 Chess Data (`Q12`/`Q13`):** External verified CC0 Lichess puzzle & opening pack exports (with pinned SHA-256 hashes) for native pack loaders.
5. **GitHub Actions 40-char Commit SHAs (`Q48`):** Pin official immutable SHAs inside `.github/workflows/{ci,release}.yml` prior to CI activation.
