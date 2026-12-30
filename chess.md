# Levi's Castle — Clean-Room Product Requirements Document (`chess.md`)

> **Repository:** `https://github.com/ogdrinkscoffee/Levi-s-Castle`  
> **License:** `AGPL-3.0-or-later`  
> **Status:** Active clean-room specification (Phase 3 — Milestone `M0` locked; `M1–M5` pending)  
> **Companion Specs:** [`AGENTS.md`](AGENTS.md) · [`DESIGN.md`](DESIGN.md) · [`docs/SPEC.md`](docs/SPEC.md) · [`docs/SECURITY_AND_COMPLIANCE.md`](docs/SECURITY_AND_COMPLIANCE.md) · [`docs/WORKFLOW_AND_TESTING.md`](docs/WORKFLOW_AND_TESTING.md) · [`docs/RESPONSIVE_LAYOUT.md`](docs/RESPONSIVE_LAYOUT.md)

## 1. Mission & Positioning
**Levi's Castle** is a free, open-source (`AGPL-3.0-or-later`), local-first, ad-free chess parlor delivering human-like **Maia-3 (`5m`, `600–2600` Elo)** and **Stockfish 19 (`250–3190 + Max`)** natively on **Android (Kotlin 2.5 + Jetpack Compose 1.13 + Material 3 1.5, API 36)** and **PC Desktop (Rust + `iced 0.14.0` MIT)**.

It cleanly supersedes the legacy "Levi's Rook" web prototype with **zero Firebase**, **zero subscriptions**, **zero paywalled analysis**, **zero ads**, **zero 3D chessboards/pieces**, and **crescent-moon finial Kings** (zero cross finials on either White or Black King).

## 2. Locked Technology Decisions (Phase 2)
- **Shared Core (`crates/chess-core`):** Pure zero-UI Rust crate using `shakmaty = "0.31.0"` (`GPL-3.0-or-later`), bridged to Android Kotlin via `uniffi = "0.33.0"` (`MPL-2.0`) — see [`docs/adr/0001-stack-iced-and-uniffi-shared-core.md`](docs/adr/0001-stack-iced-and-uniffi-shared-core.md).
- **Engine Host (`crates/engine-host` + Android native):**
  - **Maia-3 (`5m`, `22,550,022 B`, `600–2600` Elo):** `ort = "=2.0.0-rc.15"` (PC CPU) / `onnxruntime-android:1.31.1` (Android CPU + XNNPACK). **Fail-closed (`Blocked (Manual)`)** until official upstream SHA-256 hash and weight distribution license are verified and pinned.
  - **Stockfish 19 (`SFNNv16`):** PC isolated UCI subprocess (`shell: false`, stripped env, `30s` idle teardown); Android **in-process JNI wrapper (`libstockfish19.so`) on a dedicated cancelable worker thread** (`useLegacyPackaging = false`, NDK `r28+`, 16 KB page-aligned) — see [`docs/adr/0003-android-stockfish19-jni-vs-execve.md`](docs/adr/0003-android-stockfish19-jni-vs-execve.md).
- **PC Desktop UI:** `iced 0.14.0` (`MIT`), pure Rust native rendering (`wgpu` / `tiny-skia`), zero webview/Tauri.
- **Android UI:** Kotlin `2.5.0` + Jetpack Compose (`BOM 2026.12.00`, `1.13.x`) + Material 3 `1.5.0` Expressive, API 36, edge-to-edge, predictive back, `smallestWidth >= 600dp` split-pane foldable/tablet layout.
- **Persistence:** Local-first SQLite (`rusqlite >= 0.41.1` / `libsqlite3-sys >= 0.39.0` on PC; `Room` on Android), WAL mode, `foreign_keys = ON`, `synchronous = FULL`, atomic writes (`RULE-04`), forward-only migrations with pre-migration backup (`FR-006`). Unimplemented `SyncRepository` seam (`LocalOnlySyncAdapter`) ready for future PocketBase/Supabase (`P1/P2`).

## 3. Explicit Non-Goals (Hard Red Lines)
- **Zero Firebase** (no Auth, Firestore, Hosting, `signInWithPopup`, `firestore.rules`, or `COOP`/`COEP` workarounds).
- **Zero 3D chessboard or 3D chess pieces** (no `2D | 3D` toggle, no `perspective`/`preserve-3d` tilt, no standing 3D pieces, no WebGL/Three.js board). Every board, preview, drag ghost, promotion picker, and capture tray is **strictly 2D**.
- **Zero cross finials on Kings** — both White and Black Kings MUST use a sculpted **crescent moon finial**.
- **Zero** ads, paywalls, forced login, PCI DSS payments, LLM/RAG chat/vector DB, telemetry selling, or React/Vite/Capacitor code.
- **Zero** fake Maia-3 replies, fake SHA-256 placeholders, unverified starter puzzles/openings, or fabricated build claims (`RULE-03`, `RULE-13`).

## 4. The 16 `P0` MVP Flows (Locked Traceability)
1. **`P0-01` — Merged Engine Picker (`Bot Roster | Custom Elo`):** Unified `250–3190 + Max` slider (`Max` = uncapped SF19), `Human-like (Maia-3)` toggle, dynamic strength presets (`600 · 1000 · 1300 · 1600 · 2000 · 2300 · 2600` when Maia-3 ON; `500 · 1000 · 1350 · 1600 · 2000 · 2500 · 3000` when OFF), engine-only badge pill (never duplicate Elo right beside itself). No `.onnx` upload/retry clutter inside the picker.
2. **`P0-02` — Play vs. Maia-3 (`5m`, `600–2600` Elo):** Sliding Chessformer move-history tensor, strict legal-move logit mask, `temperature = 1.0` default (`0.7–1.2` per bot), Elo clamped `[600, 2600]`. Disabled fail-closed if `maia3_5m.onnx` pack is absent or fails SHA-256.
3. **`P0-03` — Play vs. Stockfish 19 (`250–3190 + Max`):** `< 1320` blends `Skill Level` + bounded depth/softmax; `1320–3190` uses `UCI_LimitStrength=true` + `UCI_Elo`; `Max` = uncapped SF19 (`movetime 1500ms` play / depth `16–22` review).
4. **`P0-04` — Bot Roster Personalities:** 12 original parlor bots (`600–2800` Elo: 8 Maia-3 `600–2600` + 4 SF19 specialists `1000–2800`) with opening-family bias and temperature tuning. Zero copyrighted names.
5. **`P0-05` — Local Pass & Play (2P Clock):** Untimed, Bullet (`1+0`, `2+1`), Blitz (`3+0`, `3+2`, `5+0`), Rapid (`10+0`, `15+10`), Classical (`30+0`), Custom; strict insufficient-material draw on flag; optional single queued premove.
6. **`P0-06` — Color Picker & Resume Active Game:** `White | Black | Random` + atomic auto-save & instant Resume card on Home.
7. **`P0-07` — Strictly 2D Board Controls & Choreography:** Click-to-move, drag-and-drop, **`WCAG 2.5.7` single-tap move alternatives** (+ coordinate quick-tap list & slider steppers), board flip, undo/takeback, 2D promotion picker, clocks (`tabular-nums`), Zen mode, move-history scrubbing, and compositor-only 2D choreography (`Normal | Fast | Instant` + `prefers-reduced-motion`/Low Battery Mode `0ms`).
8. **`P0-08` — Unlimited Stockfish 19 Game Review:** 9-tier classification (`Brilliant`, `Great`, `Best`, `Excellent`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Blunder`) via logistic win-probability curve on MultiPV=2 cp/mate scores + Eval Bar.
9. **`P0-09` — PGN Import & Export:** Headers, comments `{}`, NAG glyphs, nested RAVs (max depth `16`, max `5 MB`/file, max `1000` moves/game, strict UTF-8/NUL rejection), Seven-Tag Roster export.
10. **`P0-10` — Rated Puzzles & Daily Streak:** Pure Rust **Glicko-2** (start `1500`, `RD=350`, `vol=0.06`), local calendar-day streak with atomic persistence. Ships with strict parser/engine + verified classic subset OR explicit `Blocked (Manual)` empty state awaiting real CC0 Lichess pack (`RULE-03`).
11. **`P0-11` — Opening / Training View:** Compact ECO trie + PGN repertoire import with **SM-2 lite** spaced-repetition intervals. Real CC0 opening pack required (`RULE-03`).
12. **`P0-12` — Board Editor (FEN Setup):** Strict legal position validation (exactly 1 White + 1 Black King, no pawns on ranks 1/8, non-active side not in check, valid castling/EP rights, max `128` chars) before Play or Analyze.
13. **`P0-13` — Local Stats Dashboard:** Ratings, game totals, accuracy trends, streaks, cursor-paginated history (`limit=50`, max `200`).
14. **`P0-14` — Keyboard Command Palette (`Ctrl+K` / `Cmd+K`):** Full keyboard-only reach across every `P0` flow.
15. **`P0-15` — SHA-256 Model/Engine Pack Manager:** Explicit state machine (`NOT_INSTALLED | DOWNLOADING | VERIFYING | EXTRACTING | READY | DEGRADED | ERROR`), free-space precheck (`compressed + installed + 128 MB`), HTTP `Range` resume, rejects HTML/XML/JSON magic bytes, atomic commit, idle session teardown (`120s` Maia-3 / `30s` SF19). Offline manual import lives in Settings Pack Manager ONLY.
16. **`P0-16` — Legal, Notices, EU AI Act Art. 50 & Wipe Local Data:** Visible **`Source`** link (`https://github.com/ogdrinkscoffee/Levi-s-Castle`), `AGPL-3.0-or-later` License, Third-Party Notices, Privacy Policy, Terms of Service, **EU AI Act Art. 50** AI-opponent disclosure (picker/match header & About), and typed-confirmation `"Wipe all local data"` + full export (`games.pgn` + `data.json` + SHA-256 `manifest.json`).

## 5. Budgets & Release Gates
- **Frame budget:** `P95 <= 16.67ms` (60 Hz) / `<= 8.33ms` (120 Hz); `CLS = 0.00`; zero main-thread engine blocking.
- **Accessibility:** `WCAG 2.2 AA`, `>= 4.5:1` contrast, `2.4.11` unobstructed focus, `2.5.7` single-tap alternatives, `>= 48x48dp` Android touch targets (`>= 44x44` compact), `>= 200%` dynamic font scaling.
- **Android 16 KB `.so` gate (Feb 1, 2027 deadline):** `arm64-v8a` split, NDK `r28+`, AGP `8.5.1+`, `useLegacyPackaging = false`, verified via `zipalign -c -P 16 -v 4`, `readelf -l`, `apksigner verify`, and `adb shell getconf PAGE_SIZE = 16384`.
