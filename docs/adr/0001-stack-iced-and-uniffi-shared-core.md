# ADR-0001: Pure-Rust Desktop UI (`iced 0.14.0`) and Shared Core (`shakmaty 0.31.0` + `uniffi 0.33.0`)

- **Status:** Accepted (Phase 2 Lock — Q16, Q17)
- **Date:** 2026-12-30
- **Owners:** Levi's Castle maintainers
- **Related specs / ACT IDs:** `chess.md`, `DESIGN.md`, `docs/SPEC.md`, `ACT-014`, `ACT-069`, `ACT-070`, `ACT-111`

## Context

Levi's Castle ships natively on **Android (API 36, Kotlin 2.5.0 + Compose 1.13 + Material 3 1.5.0)** and **PC Desktop (Windows/Linux/macOS)**. Both platforms must share identical chess rules, SAN/UCI/PGN parsing, Glicko-2 math, SM-2 lite scheduling, blunder/move-tier classification, and fail-closed SHA-256 model pack verification without duplicating logic or introducing a bundled webview/Chromium runtime.

Licensing also constrains the desktop UI toolkit: the project is `AGPL-3.0-or-later`, and `deny.toml` excludes `GPL-3.0-only` to keep licensing clean across dependencies.

## Options Considered

1. **Tauri 2.13.1 + React/WebView:** Fast web iteration, but bundles a WebView runtime, duplicates web/native styling stacks, increases binary/memory footprint, and invites non-native Chromium quirks.
2. **Slint 1.19.0:** Clean native UI, but carries commercial/`GPL-3.0-only` licensing considerations that conflict with excluding `GPL-3.0-only`.
3. **`iced 0.14.0` (`MIT`) + shared Rust crates + `uniffi 0.33.0` (`MPL-2.0`):** Pure Rust native rendering (zero webview), permissive `MIT` license cleanly compatible with `AGPL-3.0-or-later`, single workspace with `crates/chess-core` (`shakmaty 0.31.0`, `GPL-3.0-or-later`) and `crates/engine-host`.

## Decision

1. **PC Desktop UI:** Locked to **`iced 0.14.0` (`MIT`)** in `apps/desktop/` — pure Rust native rendering, zero Tauri/webview/Electron/Capacitor.
2. **Shared Domain Core:** Locked to **`crates/chess-core`** built on **`shakmaty 0.31.0`** (`GPL-3.0-or-later`), pure deterministic logic with zero UI dependencies.
3. **Android FFI Bridge:** Locked to **`uniffi 0.33.0` (`MPL-2.0`)** generating typed Kotlin bindings for `arm64-v8a` compiled with **NDK `r28+`** and **16 KB page alignment**.
4. **Engine Host Separation:** Engine process/JNI orchestration lives in **`crates/engine-host`** so `chess-core` stays fast, pure, and trivially unit-testable.

## Consequences

- **Positive:** Single rules/analysis core across PC and Android; minimal memory and cold-start footprint; clean `AGPL-3.0-or-later` + `GPL-3.0-or-later` + `MPL-2.0` + `MIT` dependency graph with zero `GPL-3.0-only`.
- **Negative / Trade-offs:** Desktop widgets, keyboard navigation, and 2D chess board rendering are written directly in Rust (`iced`) instead of reusing HTML/CSS. Cross-compiling `uniffi` for `arm64-v8a` requires Android NDK `r28+` locally or in CI (`Unverified` in this sandbox).
- **Verification / Follow-up:** `cargo test --workspace` and `cargo deny check` must run locally or in CI; `arm64-v8a` `.so` alignment must pass `readelf -l` and `zipalign -c -P 16 -v 4` in `M2`/`M5`.
