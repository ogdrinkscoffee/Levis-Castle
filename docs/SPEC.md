# Product, Architecture, Design, Persistence & Engine Specification — Levi's Castle

| Field | Value |
| :--- | :--- |
| Document Version | `1.0.0` |
| Status | `Active` (`AGPL-3.0-or-later`, strictly local-first, offline-capable) |
| Summary | Local-first, ad-free chess parlor across Browser (`preview-web/`), Shared Rust Core (`crates/`), Desktop (`apps/desktop/`), and Android (`apps/android/`) featuring **Maia-3 `5m` fp16**, **Stockfish 19**, Pass & Play clocks, multi-line Game Review, interactive variation explorer, opening explorer, study notebooks, board vision & endgame sparring drills — zero accounts and zero telemetry. |
| Active Targets | `preview-web/` (React 19 + TypeScript + Vite 6 + Stockfish 19 WASM + `onnxruntime-web`) · `crates/chess-core/` (pure L0–L1 `shakmaty 0.31.0`) · `crates/engine-host/` (L2–L3 atomic FS, SQLite WAL, fail-closed packs, UCI/ONNX hosts) · `apps/desktop/` (`iced 0.14.0` native shell) · `apps/android/` (Kotlin + Jetpack Compose Material 3 + JNI Stockfish + `onnxruntime-android`, `arm64-v8a`; iOS deferred) |
| Owners | Levi's Castle Maintainers |
| Last Reviewed | `2026-12-31` |

> **Canonical 5-File Suite:** Operating rules → [`AGENTS.md`](../AGENTS.md) · Setup, scripts, support, notices & changelog → [`README.md`](../README.md) · Product, architecture, UI, persistence & engine spec → `docs/SPEC.md` *(this file)* · Security disclosure, threat model, privacy & license compliance → [`docs/SECURITY_AND_COMPLIANCE.md`](SECURITY_AND_COMPLIANCE.md) · Contributing, templates, CoC, testing, deployment, handoff, glossary, ADR & prompt playbook → [`docs/WORKFLOW_AND_TESTING.md`](WORKFLOW_AND_TESTING.md).
>
> **Contents:** §1 Product Requirements (`PRD`) · §2 System Architecture · §3 Design System & Accessibility · §4 Backend / API (`N/A`) · §5 Local Database, Migrations & Quarantine · §6 Cloud Sync (`N/A`) · §7 Generative LLMs (`N/A`) · §8 Dual-Engine Architecture, Manifest Integrity & Review Pipeline.

---

## §1 Product Requirements (PRD)

### 1.1 Problem Statement & Target Outcome

#### Friction in Existing Chess Apps
1. **Account Walls & Telemetry:** Most modern chess apps require logins, inject ads, or stream player behavior to remote servers.
2. **Offline Unreliability:** Unstable downloads, missing integrity checks, and un-persisted sessions disrupt study and travel play.
3. **Hostile / Fragile Native Borders:** PGN/FEN parsing bugs, non-atomic saves, and opaque technical error text ruin the parlor experience.
4. **Layout Jitter & Visual Clutter:** Async engine evals, font swaps, and banners shift boards mid-move.

#### Target Outcome Statement
**Levi's Castle** gives chess players an instant, local-first, offline-complete parlor featuring human-like neural play (**Maia-3 `5m` fp16**), grandmaster strength analysis (**Stockfish 19**), tactile Pass & Play clocks, and focused training labs while guaranteeing **zero silent data loss**, **strict fail-closed integrity checks**, **zero layout shift (`CLS = 0.00`)**, and **player-clean UI copy** across all targets (`chess.md`).

### 1.2 Personas & Jobs-to-be-Done (JTBD)

| Persona ID | Archetype | Environment & Constraints | Core Job-to-be-Done | Success Signal |
| :--- | :--- | :--- | :--- | :--- |
| `PER-01` | Casual & Club Player | Browser, laptop, or phone offline on flights/commutes | Start a human-feeling game vs. Maia-3 or Pass & Play immediately without logins or waits | Game ready in `< 1s` (`preview-web`); zero lost moves on close |
| `PER-02` | Improver / Student | Desktop or Web session reviewing finished games | Analyze mistakes with Stockfish 19 multi-line eval, explore side variations, run board-vision & endgame drills | Accurate 9-tier move classifications + interactive variation exploration |
| `PER-03` | Tournament Organizer / Coach | Tablet/phone over the board | Run tactile Tabletop Clock, export clean annotated PGNs, keep study chapters locally | Zero unwanted interruptions; portable PGN round-trip |
| `PER-04` | Contributor / Maintainer | Local Rust / Node / Android SDK workspace | Build modular chess/engine primitives cleanly across `crates/` and platform shells | Clean `L0–L4` separation, passing unit/fuzz/manifest tests |

### 1.3 Core Terms & Canonical Definitions

| Term | Canonical Definition |
| :--- | :--- |
| **Local Workspace** | Device-local storage boundary (`localStorage` + Cache API on Web; SQLite WAL dir on Desktop/Rust; Room DB on Android). |
| **Signed / Pinned Model Pack** | External engine weight or binary (e.g., `maia3-5m.fp16.onnx`) verified against exact byte size and SHA-256 in [`assets/models/manifest.json`](../assets/models/manifest.json). |
| **Degraded Mode** | Clean player-safe state entered when an optional engine or pack is unavailable — legal play, clocks, and PGN tools keep running. |
| **Atomic Commit** | Persistence guarantee that state/file writes complete via sibling temp + flush + rename (`fs_atomic.rs`) or ACID transaction without partial corruption. |
| **Honest Verification (`Unverified`)** | Status applied to any build, scan, or target not executed cleanly in the current environment (`RULE-13`). |

### 1.4 Scope & Explicit Non-Goals

| ID | Non-Goal (v1.0) | Rationale | Alternative / Future Path |
| :--- | :--- | :--- | :--- |
| `NG-01` | Online multiplayer matchmaking servers | Requires hosted backend, anti-cheat servers, accounts, and ongoing ops cost | Focus on local AI, Pass & Play, review, and training (`ADR-0004`) |
| `NG-02` | Cloud accounts, login screens, or telemetry | Violates zero-account local-first privacy pledge | Pure local SQLite/Room/browser storage (`FR-009`/`FR-012` local export/wipe) |
| `NG-03` | 3D chess boards or cross-finial Kings | Explicit design lock in `DESIGN.md` and `chess.md` | Strictly 2D boards + crescent-finial Kings across all targets |
| `NG-04` | iOS App Store distribution | GPLv3/AGPLv3 §6/§7 tension with App Store DRM (`ADR-0002`) | Deferred pending separate legal review |

### 1.5 Functional Requirements Summary (`P0`–`P1`)

Complete 16 locked `P0` user flows live in [`chess.md`](../chess.md):

| ID | Pri | Requirement Summary | Verification / Target |
| :--- | :---: | :--- | :--- |
| `FR-001` | `P0` | Full legal chess rules (castling, en passant, promotion, 50-move, 3-fold, insufficient material incl. same-color bishops, premove, undo, flip) | `crates/chess-core`, `preview-web/src/core/` |
| `FR-002` | `P0` | Play vs. **Maia-3 (`5m` fp16)** (`600–2600`) and **Stockfish 19** (`250–3190 + Max`) via Merged Engine Picker (`Bot Roster \| Custom Elo`) | `preview-web`, `apps/desktop`, `apps/android` |
| `FR-003` | `P0` | Pass & Play mode with independent two-player time controls & pause/resume | All active targets |
| `FR-004` | `P1` | Keyboard move entry, algebraic coordinate moves (`WCAG 2.5.7` single-tap alternative), command shortcuts | All active targets |
| `FR-005` | `P0` | Atomic local persistence & SQLite WAL migrations with pre-migration backups (`RULE-04`) | `crates/engine-host`, Room, Web storage |
| `FR-006` | `P0` | Forward-only schema migrations failing closed if `onDiskVersion > appSupportedVersion` | `crates/engine-host/src/storage/` |
| `FR-007` | `P1` | Corrupt local DB quarantine (`<quarantineDir>/<ts>-<name>`) without silent wipe | `crates/engine-host` |
| `FR-008` | `P0` | Hostile-input PGN/FEN parsing + ZIP pack validation (zip-slip, zip-bomb, header consistency, SHA-256) | `codec.rs`, `archive.rs`, `Maia3PackManager.kt` |
| `FR-009` | `P0` | Open portable export (`.pgn` / `.json`) & board PNG image export | All UI shells |
| `FR-012` | `P1` | Explicit **Erase All Local Data** action with typed/step confirmation wiping local stores & caches | Settings views |
| `FR-014` | `P1` | Post-game Stockfish 19 analysis (Multi-PV, 9-tier move classifications, eval chart, variation explorer, plain-language coach) | `preview-web` complete; native review wired |
| `FR-015` | `P1` | Training & study suite: Puzzles (Glicko-2), Opening Explorer (WDL bars + SM-2 lite), Study chapters, Board Vision & Endgame Sparring | `preview-web` complete; core rating/review in `crates/` |

### 1.6 Non-Functional Requirements (Quantified Budgets)

| ID | Metric | Target Budget | Measurement / Gate |
| :--- | :--- | :--- | :--- |
| `NFR-P01` | Cold startup to interactive shell (`preview-web` desktop) | `<= 1500` ms (`p95`) | Chromium performance trace (`localhost:3000`) |
| `NFR-P03` | Local board drag/tap latency | `<= 16.7` ms frame budget (`60 Hz`) | React/UI main thread stays free of ONNX/UCI work |
| `NFR-P05` | Cumulative Layout Shift (`CLS`) | `0.00` target (hard ceiling `<= 0.01`) | Dimension-locked board & sidebar slots (§2.9) |
| `NFR-P06` | Long engine analysis visual feedback | `<= 200` ms ack + working Cancel/Abort | `AbortController` + worker cancellation |
| `NFR-R01` | Web initial JS bundle (compressed) | `< 500` KB gzipped (`ort-vendor` & engine assets lazy) | `npm run build` (`vite build`) |
| `NFR-R02` | Maia-3 `5m` fp16 model footprint | Exactly `10,755,531` bytes (~10.26 MiB) | `assets/models/manifest.json` SHA-256 check |
| `NFR-R06` | Archive decompression bounds | Explicit `ArchiveLimits` on entry bytes, total bytes, entry count & compression ratio | `crates/engine-host/src/packs/archive.rs` |
| `NFR-A02` | Silent data loss / corrupt commit rate | `0` tolerance (`fs_atomic.rs`) | Atomic rename unit & fault tests (`cargo test` pending) |
| `NFR-X01` | Accessibility standard | `WCAG 2.2 AA` + `WCAG 2.5.7` single-pointer moves + `prefers-reduced-motion` | `scripts/check_docs.py` contrast check (`PASS`) |

---

## §2 System Architecture

### 2.1 Architectural Principles
1. **Unidirectional Dependencies (`RULE-08`):** `preview-web/src/components` and `apps/*` UI layers call domain helpers and adapters — pure chess logic (`crates/chess-core/`, `preview-web/src/core/`) never imports UI, DOM, FS, or network libraries.
2. **Off-Thread Heavy Compute:** Stockfish UCI search and Maia-3 ONNX inference never execute on the UI thread (`Web Worker` on Web, background threads / coroutines on Desktop & Android).
3. **Fail-Closed Verification (`RULE-09`):** Engine packs and models refuse activation unless byte size and SHA-256 match `assets/models/manifest.json`.
4. **Zero-CLS UI Layout (`RULE-14`):** Board, eval bar, clocks, move list, and coach panels reserve fixed dimensions across loading, engine init, and analysis updates.

### 2.2 System Topology

```text
+-------------------------------------------------------------------+
| L4 Presentation UI                                                |
|  preview-web/src/components/  |  apps/desktop/src/  |  apps/android|
+---------------------------------+---------------------------------+
                                  | Typed Facade / Worker / JNI / UniFFI
                                  v
+-------------------------------------------------------------------+
| L0–L2 Domain Core                                                 |
|  crates/chess-core/ (shakmaty, codec, clocks, ratings, review)    |
|  preview-web/src/core/ (chess.js, variations, coach, studies)     |
+---------------------------------+---------------------------------+
                                  | Ports / DI
                                  v
+-------------------------------------------------------------------+
| L3 Host, Persistence & Engines                                    |
|  crates/engine-host/ (fs_atomic, sqlite, archive, sf19, maia3)    |
|  preview-web/src/{adapters,workers}/ (ORT Maia-3, SF19 WASM, Cache)|
|  apps/android/.../{engine,data,cpp}/ (Room, JNI SF19, ONNX Pack)  |
+-------------------------------------------------------------------+
```

### 2.3 Module Boundaries (`L0–L4`)

| Layer | Web Path | Native / Rust Path | Responsibilities & Allowed Imports |
| :--- | :--- | :--- | :--- |
| **L0–L1 Domain Core** | `preview-web/src/core/` | `crates/chess-core/` | Pure chess rules, PGN/FEN codecs, clocks, Glicko-2, review math, move coach, opening/variation logic. Pure deps (`shakmaty`, `chess.js`) only. |
| **L2–L3 Host & Adapters** | `preview-web/src/adapters/`, `preview-web/src/workers/` | `crates/engine-host/`, `apps/android/.../{data,engine}/` | Atomic files, SQLite/Room persistence, Cache API, fail-closed model/pack SHA-256 verification, Stockfish UCI & ONNX Runtime sessions. |
| **L4 Presentation UI** | `preview-web/src/components/`, `preview-web/src/App.tsx` | `apps/desktop/src/`, `apps/android/.../ui/` | Parlor 2D board, clocks, eval bar, modals, study/drill screens, clean About/Notices dialogs. Zero direct raw SQL or engine internals. |

### 2.4 Application Lifecycle State Machine

```text
   [BOOTING] ──(manifest + local storage ok)──> [HYDRATING] ──> [READY]
       │                                              │
       ▼ (corrupt DB / newer schema)                  ▼ (optional engine unavailable)
  [SAFE_ERROR / QUARANTINE]                      [DEGRADED LOCAL PLAY]
  (export PGN / restore backup / reset)          (2P + cached engine keep working)
```

### 2.5 Native Boundary & UniFFI Contract (`§2.8`)
- `crates/chess-core/src/ffi.rs` exposes typed UniFFI scaffolding connecting pure Rust chess/rating/review logic to Android Kotlin (`ChessCoreClient.kt`), paired with `apps/android/app/src/main/cpp/stockfish_bridge.cpp` for native Stockfish 19 execution (`arm64-v8a`, 16 KB ELF aligned).
- **Pre-Compiled Verification Status:** Native `cargo` and Android NDK builds remain **`Unverified`** in the web sandbox until executed with `rustc`/`cargo` and Android NDK `r28+` (`docs/WORKFLOW_AND_TESTING.md` §6).

### 2.6 Zero-CLS & Layout-Synced Loading Contract (`§2.9`)
- **Explicit Aspect Ratios:** Board wrapper holds `aspect-ratio: 1 / 1` inside bounded viewport grid tracks so initial hydration and resize events yield `CLS = 0.00`.
- **Tabular Numerals:** Clocks, accuracy scores, move numbers, win/draw/loss percentages, and Elo badges apply `font-variant-numeric: tabular-nums`.
- **Reserved Slots:** Eval bar, status indicator, and coach explanation box allocate fixed container space before engine output arrives.

---

## §3 Design System, Parlor Identity & Accessibility

> **Authoritative Token Files:** [`DESIGN.md`](../DESIGN.md) and [`design-tokens.tokens.json`](../design-tokens.tokens.json) (`W3C DTCG 2025.10` format, automatically validated by `python3 scripts/check_docs.py`).

### 3.1 Parlor Design Principles
1. **Strictly 2D Board & Crescent-Finial Kings:** Never render pseudo-3D perspective chess boards or Christian-cross finials on Kings; all Staunton SVGs (`assets/pieces/crescent-staunton/`) use crescent finials.
2. **Tactile Chrome Only:** Subtle bevel/surface depth is permitted on buttons, clocks, and cards (disabled cleanly under Low Battery Mode / `prefers-reduced-motion`).
3. **Player-Only Copy (`RULE-08`):** Zero developer badges, preview labels, raw manifest error codes, or storage jargon appear on player screens.
4. **WCAG 2.2 AA & Colorblind Safety:** Every semantic theme (`parlor-dark`, `parlor-light`, and Android `AMOLED` pure-black mode) preserves `>= 4.5:1` text contrast and pairs move classification tints with distinct icons and labels (`Best`, `Brilliant`, `Excellent`, `Good`, `Inaccuracy`, `Mistake`, `Blunder`).

### 3.2 Responsive Tracks (`xs`..`2xl`)
Complete breakpoint rules, pane priority rules, DPI scaling, and target viewport matrices live in [`docs/RESPONSIVE_LAYOUT.md`](RESPONSIVE_LAYOUT.md).

### 3.3–3.9 Verification & Accessibility Floor
- **Zero-CLS Skeleton Parity:** Desktop (`apps/desktop/src/states.rs`), Android (`UiStates.kt`), and Web skeletons share exact container bounds.
- **Single-Tap Move Alternatives (`WCAG 2.5.7`):** Players can complete moves by dragging **or** by sequential two-tap square selection **or** keyboard arrow/SAN navigation.
- **Motion & Power:** Toggle switches cleanly between full motion and instant `0ms` state updates when Low Battery Mode or `prefers-reduced-motion: reduce` is enabled.

### 3.10–3.11 Remote Web UI Component Registries — `N/A` (`ACT-084`)

> **Not Applicable:** Levi's Castle does not use `components.json` or remote third-party web UI registries. All React, `iced`, and Compose components are bespoke source files in-repo.

---

## §4 Backend REST API — `N/A` (`ADR-0004`, `ACT-085`)

> **Not Applicable:** Levi's Castle has no hosted HTTP/REST server or multi-tenant cloud API. All gameplay, analysis, pack verification, and study persistence execute locally on the player's device.

---

## §5 Local Database, Migrations & Quarantine

### 5.1 Storage Technologies Across Targets

| Target | Storage Engine | Durability Configuration | Scope |
| :--- | :--- | :--- | :--- |
| **`crates/engine-host/` & Desktop** | SQLite (`rusqlite >= 0.41`, bundled SQLite `>= 3.54.0`) + `fs_atomic.rs` | `journal_mode = WAL`, `foreign_keys = ON`, `synchronous = FULL`, `busy_timeout = 5000ms` | Local games, moves, puzzles, openings, packs, settings |
| **`apps/android/`** | Android Room DB + Storage Access Framework (SAF) | Transactional migrations + SAF PGN/JSON document export | Offline Android local data (`data_extraction_rules.xml` blocks cloud extraction) |
| **`preview-web/`** | Browser `localStorage` + Cache API (`levis-castle-*`) | Versioned JSON schema parsing + fail-closed model cache checks | Browser game history, openings, study chapters, cached `.onnx` / `.wasm` |

### 5.2 Forward-Only Migrations & Quarantine Recovery
- **Pre-Migration Backup (`FR-006`):** Before migrating SQLite schema versions natively, write a verified snapshot (`<db>.bak-v<old>`) via `fs_atomic.rs`.
- **Newer-Schema Fail-Closed Guard:** If an on-disk store reports `schemaVersion > appSupportedVersion`, halt writes and enter safe recovery rather than corrupting newer user data.
- **Quarantine Recovery (`FR-007`):** Corrupt local pack or DB files are moved cleanly to a timestamped quarantine directory for inspection/reset rather than silently deleted.

---

## §6 Cloud Sync / Firestore Overlay — `N/A` (`ADR-0004`, `ACT-087`)

> **Not Applicable (`ADR-0004`, `ACT-087`):** Levi's Castle is strictly local-first and offline with zero cloud accounts, zero telemetry, and zero remote sync databases (`SyncRepository` stays local-only via `LocalOnlySyncAdapter`).

---

## §7 Generative LLM Prompts — `N/A` (`ACT-088`)

> **Not Applicable:** Levi's Castle uses **zero** generative LLMs or external AI APIs. Post-game natural-language move explanations (`preview-web/src/core/moveCoach.ts`) are generated 100% deterministically on-device from static chess motif/centipawn-loss rules paired with **Stockfish 19** / **Maia-3**.

---

## §8 Dual-Engine Architecture, Manifest Integrity & Review Pipeline

### 8.1 Engine Matrix

| Engine Tier | Implementation | License | Runtime Isolation | Role |
| :--- | :--- | :---: | :--- | :--- |
| **Maia-3 (`5m` fp16)** | `preview-web/public/maia3/maia3-5m.fp16.onnx` (`10,755,531` B) via `onnxruntime-web` (`numThreads=1`, lazy `ort-vendor`) · `apps/android` `onnxruntime-android` · `crates/engine-host` `ort` | `AGPL-3.0` | Dedicated Web Worker / native background thread | Human-like chess play across calibrated Elo levels (`600–2600`) |
| **Stockfish 19** | `preview-web/public/engines/stockfish-19/stockfish-19-lite-single.{js,wasm}` · `crates/engine-host` UCI subprocess · `apps/android` C++ JNI `stockfish_bridge.cpp` | `GPL-3.0-or-later` | Classic UCI Web Worker (zero `COOP`/`COEP`) / JNI / UCI child process | Grandmaster play (`250–3190 + Max`), Multi-PV Top 3 live eval & Game Review |

### 8.2 Fail-Closed Model Manifest (`assets/models/manifest.json`)
Every engine loader across Web (`parlorData.ts`), Desktop (`app_state.rs`), and Android (`Maia3PackManager.kt`, `AndroidEngineConfig.kt`) reconciles against [`assets/models/manifest.json`](../assets/models/manifest.json):
- **Model ID:** `maia3_5m_fp16`
- **Filename:** `maia3-5m.fp16.onnx`
- **Exact Byte Length:** `10,755,531` bytes
- **SHA-256 Digest:** `ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa`
- **Fallback URL (`preview-web` only):** `https://huggingface.co/bqrio/maia3-onnx/resolve/main/maia3-5m.fp16.onnx` (verified fail-closed for `text/html` rejection, byte count, and SHA-256 before caching or loading into ONNX Runtime).
- **Preload Behavior (`preview-web`):** Silent single shared background preload triggered via `requestIdleCallback` (with `setTimeout` fallback) after first paint so board interaction never stalls.

### 8.3 Game Review, Variation Explorer & Training Suite
- **9-Tier Move Classification:** `Best`, `Brilliant`, `Great`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Miss`, `Blunder` calibrated by centipawn loss and sacrifice/mate detection.
- **Interactive Variation Explorer & Coach:** Explore hypothetical sidelines directly inside Game Review with live eval bars and deterministic motif explanations.
- **Opening Explorer & Study Notebooks:** Local personal WDL statistics bar per opening move + multi-chapter PGN study bookmarks (`preview-web/src/core/`).
- **Training Drills:** Rated Puzzles (Glicko-2), Opening Spaced Repetition (SM-2 lite), Board Vision square-finder drills, and Endgame Sparring scenarios.
