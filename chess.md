# Universal Chess App Standard & Engineering Specification (`chess.md`)

> **Portability:** **Parts 1–10** are app-agnostic and drop directly into any future chess app (web/PWA, desktop native, mobile native, or hybrid — open-source or commercial, offline-first or cloud-synced). Copy this file, fill in `[CONFIGURE PER APP]`, and attach a project profile at the bottom (see **Active Project Profile — Appendix A** at the end for a reference instance).
> **Rule Strength:** Every **MUST / NEVER** item is a testable release gate — not stylistic preference.

---

## Active Profile Summary — Levi's Castle

| Slot | Value | Notes |
| :--- | :--- | :--- |
| **App Name** | **Levi's Castle** | Private, offline chess parlor |
| **License** | `AGPL-3.0-or-later` | Complete text in [`LICENSE`](LICENSE); `THIRD_PARTY_NOTICES.md` |
| **Source URL** | `https://github.com/ogdrinkscoffee/Levi-s-Castle` | Corresponding source & issue reporting |
| **Contact Email** | `TBD before public release` | Populate monitored security/privacy address prior to public release |
| **Target Platforms** | Web (`preview-web/`), Desktop (`apps/desktop/`), Android (`apps/android/`) | iOS deferred per `ADR-0002` |
| **Board Geometry** | Strictly 2D board geometry | Zero 3D tilt, perspective transforms, or WebGL boards; shared 3D lighting/shading on piece glyphs |
| **Piece Styles** | 6 SVG styles: `Classic`, `Royal`, `Chessnut`, `Kosal`, `Fantasy`, `Spatial` | Permissive/attribution external sets in `preview-web/public/pieces/` (`Chessnut`/Apache-2.0, `Kosal`/CC BY 4.0, `Fantasy`/`Spatial`/MIT); all share crescent-finial Kings, 4-color theme mapping & shared 3D lighting rig |
| **Theme System** | Parlor Dark, Parlor Light, Android AMOLED + custom theme editor | `design-tokens.tokens.json` (`WCAG 2.2 AA`) |
| **Engine Lineup** | Stockfish 19 + Maia-3 (`maia3-5m.fp16.onnx`) | Isolated Workers / JNI / subprocess |
| **Persistence Mode** | Offline-first local storage (`zero` accounts, `zero` cloud) | Browser `localStorage`/`IndexedDB`, SQLite (`rusqlite`), Android Room |
| **Monetization** | Free & ad-free | Zero telemetry, paywalls, or upsells |
| **Puzzle / Opening Packs** | Starter local drills + PGN/ECO import | External CC0 bulk packs remain manual import |

---

## Part 1 — Universal Scope, Red Lines & Product Principles

1. **Durability before shortcuts:** Atomic commits, verifiable imports, and crash-safe recovery outrank optimistic UI hacks.
2. **Board-first utility:** Open directly into a playable or resumable board — never bury the game under marketing chrome or empty metrics.
3. **Zero hidden state or magic:** Engine availability, AI nature, move-classification formulas, and data storage location MUST be honest and inspectable.
4. **Hard Red Lines (apply to every chess app unless waived by written ADR):**
   - **NEVER** ship fabricated bot moves, placeholder eval scores, fake puzzle/opening packs, fake SHA-256 hashes, fake font binaries, fake contact emails, or fake 40-char CI commit SHAs.
   - **NEVER** let a text-only LLM hand-author chess piece Bezier `<path>` curves from memory.
   - **NEVER** put developer jargon, engine protocol identifiers, or internal diagnostics on primary user screens.
   - **NEVER** silently swallow I/O, parse, validation, engine, or storage failures.
   - **NEVER** introduce unrequested cloud lock-in, ads, telemetry, accounts, or board geometry modes outside `[CONFIGURE PER APP]`.

---

## Part 2 — Chess Piece & Visual Asset Rules (Zero Blind SVG Generation)

| Rule | Requirement | Verification |
| :--- | :--- | :--- |
| **2.1 Verified vector source(s)** | Source one or more proven, license-verified 2D vector sets (e.g., `chessnut`, `kosal`, `fantasy`, `spatial`, or user-supplied master SVGs) with SPDX licenses compatible with the app's outbound license `[CONFIGURE PER APP]`. Document full author/copyright/source attribution in `THIRD_PARTY_NOTICES`. | License manifest + manual visual inspection of all 12 glyphs (`wP..wK`, `bP..bK`) per style. |
| **2.2 No blind Bezier drafting** | **NEVER** generate or redraw full chess piece SVG `<path>` curves with a text-only LLM. If outbound fetches are blocked, **fail closed** and request uploaded master assets. | Review diff: zero LLM-invented piece silhouette paths. |
| **2.3 Finial & motif customization** | `[CONFIGURE PER APP]` When customizing specific motifs (e.g., crescent-finial Kings or diagonal Bishop mitres replacing cross motifs), modify **only** the targeted finial/motif on a verified silhouette — preserve base proportions, stroke weights, `fill-rule` semantics, and optical centering. | Overlay check against source silhouette + side-by-side Dark/Light render. |
| **2.4 One shared piece-style registry** | Apps may ship 1 or `N` selectable piece styles, but **one** shared registry/renderer drives live board, move previews, drag ghost, promotion picker, capture trays, Board Editor brush, and Settings previews. Persist style selection safely with fallback to the default style. | Code search confirms zero duplicate inline piece SVGs across screens; unit test validates registry IDs & fallback sanitizer. |
| **2.5 Crisp scale & hierarchy** | Maintain unmistakable silhouette separation (`P < R < N < B < Q < K`) down to `24×24px` (capture trays) and crisp vector scaling at `2×–4×` DPR, with zero clipping inside each style's `viewBox`. | Screenshot review at `390×844` and `1440×900` across all styles. |
| **2.6 Dynamic theme mapping & shared lighting rig** | Replace hardcoded piece colors with semantic palette roles (`fill`, `stroke`, `highlight`) so every style adapts automatically to Dark, Light, and custom themes without vanishing into matching squares. When glyph shading/3D depth is enabled `[CONFIGURE PER APP]`, route every style through **one** shared lighting rig (unique per-instance `<defs>` IDs, directional gradients, contact shadow ellipse, crisp outlines layered above shading overlays). | Verify zero raw `#hex` colors in normalized style data + inspect Light & Dark piece contrast on both square colors. |

---

## Part 3 — Anti-Wireframe UI Craft, Layout & Human Copy Discipline

### 3.1 Surface Craft & Chromatic Restraint
- **Layered luminance over wireframe borders:** Build depth using elevation steps, subtle `1px` top inner highlights, inset wells, and grounded contact shadows. **Ban** harsh thin border rectangles wrapping every card, section, and nested sub-panel.
- **Tactile chrome strictly on controls:** Subtle 3D bevels and `1–2px` keycap press travel belong **only** on interactive controls (buttons, segmented toggles, sliders, chips, action cards) — **never** on the chessboard squares or dense move tables.
- **Restrained accents:** Prefer refined metallic or desaturated accent gradients over screaming flat primary or harsh mustard blocks. Keep semantic move-tier tints disciplined and legible on both Dark and Light surfaces.
- **High-contrast piece pads (Editor & Trays):** Place **both White and Black pieces** inside contrasting mini-pads/tiles in the Board Editor brush and capture trays so dark pieces never disappear into dark surfaces and light pieces never wash out on light surfaces.

### 3.2 Structural Screen Rules
- **Board-first Home hierarchy:** Lead above the fold with a live/resumable board (`[CONFIGURE PER APP: 2D default or optional 3D]`) or the primary match launcher. **Never** greet a new player with a wall of empty `0 / 1500 / 0 / 0` stat cards.
- **Integrated Game Review chrome:**
  - Slim Eval Bar (`10–14px` wide) pinned **flush** against the board edge with an anchored score pill (`+0.4`, `M3`, `=` — `tabular-nums`).
  - Cohesive single-row transport bar directly beneath the board: `|<` · `<` · `>` · `>|` · `Flip` · `Play from here`.
  - Collapsible PGN import/paste panel so the board and move list stay dominant.
- **Empty states over fake data:** If an optional engine pack, puzzle deck, or opening book is absent, render a calm, honest Empty/Import card with a single clear action.

### 3.3 Banned Dev Jargon vs. Plain-English Copy Table

Internal diagnostics, engine builds, hashes, and protocol logs live **strictly** inside `Settings → Diagnostics`.

| Banned on Primary UI | Use Plain English Instead |
| :--- | :--- |
| `WASM: ready` / `Worker OK` (header) | *(Omit from header; show only when loading/error in match strip)* |
| `Glicko-2 (RD=350, σ=0.06)` (Home card) | `Puzzle Rating` (keep rating algorithm under `Settings → Diagnostics` / `About`) |
| `MultiPV=2` / `cp loss` / `depth 18` (button/header) | `Engine lines` / `Deep review` / `Top 2 suggestions` |
| `max 128 chars` / `UTF-8 NUL` (form label) | `Paste a valid FEN position` *(explain exact error only after invalid input)* |
| `UCI_LimitStrength=true` / `Skill Level=4` | `Strength 1400` / `Friendly` |
| `SHA-256 mismatch` / `ONNX Runtime init err` | `Engine file could not be verified. Open Settings → Pack Manager.` |
| `IndexedDB quota exceeded` / `SQLITE_FULL` | `Storage is full. Free space or export old games to continue.` |
| `AbortError` / `TimeoutError` | `Search stopped.` / `The engine took too long — try again.` |
| `409 Conflict` / `Sync queue pending` | `Changes saved on this device` / `Choose which version to keep` |
| `FEN invalid: ep square` | `That position isn't legal yet — check king count and pawns.` |

---

## Part 4 — Responsive Navigation, Input Parity, Accessibility & Zero-CLS

### 4.1 Zero Wrapped Header Chrome
- **Desktop (`>= 768px`):** Single-row labeled top header (or compact left rail + slim top bar). Zero text wrapping, zero overflowing icon soup, max 1 primary CTA.
- **Mobile (`< 768px`):** Ultra-clean single-row top bar (`<= 52px` tall, zero status text crammed beneath the title) + labeled bottom tab bar (`<= 5` tabs, `>= 48×48px/dp` tap targets, safe-area inset aware). Secondary tools live inside a clean sheet/drawer.
- **Foldables / Tablets (`>= 600dp`):** Adaptive board-dominant two-pane split; preserve board aspect ratio (`1:1`) without clipping controls or pushing move transport below the fold.

### 4.2 Accessibility & Input Parity (`WCAG 2.2 AA`)
- **Single-pointer move alternatives (`WCAG 2.5.7`):** Never require drag-and-drop. Always provide tap-source → tap-target move input, coordinate/SAN entry slot, and keyboard navigation.
- **Slider steppers:** Pair **every** Elo/strength/depth slider with discrete `−` / `+` stepper buttons for single-tap precision.
- **Focus & contrast:** Unobstructed focus rings (`WCAG 2.4.11`), `>= 4.5:1` contrast for all text/labels, and strictly separate `>= 3.0:1` (`SC 1.4.11`) non-text border/focus tokens from text foreground tokens.
- **Dynamic scaling:** Support `>= 200%` dynamic font scaling without clipped labels or overlapping buttons.
- **Colorblind-safe move tiers:** Every review annotation MUST combine **three channels**: distinct symbol/glyph + plain-text label + color tint (never color alone).
- **Screen readers:** Announce moves in clear algebraic English (e.g., `"White plays Knight to f3, check"`), clock warnings, and game outcomes via polite live regions.
- **Motion safety:** Offer `Normal | Fast | Instant` motion controls; automatically drop to `0ms` when `prefers-reduced-motion: reduce` or Low Battery Mode is active. Animate compositor-only properties (`transform`, `opacity`).

### 4.3 Zero-CLS Layout Contract (`CLS = 0.00`)
- Lock explicit aspect ratio / dimensions for: chessboard container, eval bar, clocks, move list viewport, capture trays, promotion picker, and async loading skeletons.
- Use `font-variant-numeric: tabular-nums` on **all** clocks, Elo ratings, eval scores, move numbers, accuracy percentages, and streaks.
- Hydrating saved state, loading an engine worker, or swapping a review annotation MUST produce **zero** vertical or horizontal jump across fold, rotate, and resize events.

---

## Part 5 — Merged Engine Picker, Strength Calibration & Fair AI UX

### 5.1 Unified Picker Structure (`Bot Roster | Custom Elo`)
- Present one merged dialog/sheet with two tabs: **`Bot Roster`** (named curated personalities) and **`Custom Elo`** (slider + `−`/`+` steppers + quick presets).
- **Dynamic non-dead presets:** Strength preset chips MUST reflect the **active engine's actual Elo floor and ceiling** (never show disabled/dead chips that jump outside the engine's supported range), plus an explicit uncapped **`Max`** mode.
- **Engine-only badge pill:** Display only the engine name inside the badge pill (never duplicate the Elo number immediately beside itself, e.g., never `"1400 · SF 1400"`).
- **Clean Pack Manager separation:** **Zero** `.onnx`/model upload dropzones, hash readouts, or retry buttons inside the opponent picker. If a pack is absent, show a sleek locked badge linking directly to **`Settings → Pack Manager`**.

### 5.2 Calibration, Review Tiers & Fair AI Disclosure
- **Dual-regime calibration:**
  - *Human-style neural policy engine:* sliding move-history tensor, strict legal-move logit mask, documented sampling temperature (e.g., `0.7–1.2`, default `1.0`), Elo strictly clamped to trained range.
  - *Classical UCI engine:* below `UCI_Elo` floor, blend `Skill Level` + bounded depth/temperature deterministically; within supported range, use `UCI_LimitStrength=true` + `UCI_Elo`; `Max` disables strength limiting.
- **Transparent move classification (`[CONFIGURE PER APP: tier count & formula]`):** Prefer a calibrated, win-probability-based tier set (e.g., 9-tier curve on `MultiPV=2`: `Book` · `Brilliant` · `Great` · `Best` · `Excellent` · `Good` · `Inaccuracy` · `Mistake` · `Blunder`).
  *(Exact thresholds MUST live in one shared pure-core module with unit tests.)*
- **AI opponent disclosure:** Display a concise, plain-English disclosure in the opponent picker and active match header stating that the opponent is an automated chess engine (supporting transparency obligations such as EU AI Act Art. 50; keep full legal citation under **`Settings → Legal`**).

---

## Part 6 — Pure Chess Domain Core, Edge-Case Rules & Single Source of Truth

### 6.1 Architectural Boundary
- Keep chess rules, clocks, ratings, spaced repetition, PGN/FEN codecs, and move-tier math inside **one pure zero-UI, zero-DB, zero-network module/crate**:
  - *Native multi-platform:* single core library (e.g., Rust crate bridged via `UniFFI` or C ABI) shared by desktop and mobile.
  - *Web/PWA:* pure TypeScript package shared across main thread and Web Workers.
- **Zero duplication:** UI layers, database adapters, and engine wrappers MUST call the domain core — never reimplement legality, flag checks, Elo math, or PGN parsing.

### 6.2 Mandatory Correctness Invariants Checklist
- [ ] **Clock flag-draw rule (critical trap):** On timeout, inspect **only the non-flagging opponent's** mating material (e.g., flagging with pawns remaining against lone `K+N`, `K+B`, or same-color bishops is a **draw**). **NEVER** rely solely on board-wide `is_insufficient_material()`.
- [ ] **Full legal-move parity (`perft` verified):** Castling rights (through/out of/into check, rook capture revokes right), en passant (including discovered horizontal pin!), all 4 promotion pieces including underpromotion.
- [ ] **Draw rules:** Threefold claimable / fivefold automatic repetition, 50-move claimable / 75-move automatic rule, stalemate, dead positions.
- [ ] **Single-slot premove safety:** Max 1 queued premove; auto-clear immediately if opponent captures the premoved piece or renders the move illegal (no phantom moves or clock theft).
- [ ] **Board Editor strict validation:** Exactly 1 White King + 1 Black King, zero pawns on ranks `1` or `8`, non-side-to-move NOT in check, valid castling flags matching actual piece positions, valid en passant target square, bounded FEN length.
- [ ] **Deterministic ratings & learning:** Pure Glicko-2 (documented start rating/RD/volatility), SM-2 spaced repetition intervals, and **local calendar-day** streaks (handle DST and midnight boundaries cleanly without UTC drift).

---

## Part 7 — Engine Runtime, Hostile-Input Security & Offline-First Storage

### 7.1 Engine Runtime Matrix (By Target Platform)

| Platform | Execution Strategy | Mandatory Safety & Teardown Rules |
| :--- | :--- | :--- |
| **Web / Browser / Preview** | Isolated Web Worker running single-threaded lite WASM (avoids mandatory `COOP`/`COEP` headers that break iframes & embeds). | Serialized command queue; cancelable `stop` + explicit timeout per search; `worker.terminate()` on dispose; persistent workspace in `IndexedDB` (or backend API `[CONFIGURE PER APP]`; never raw `localStorage` for full game histories). |
| **Desktop Native** | Isolated child process speaking UCI over pipes. | `shell: false` argument arrays; minimal stripped environment; **`stderr` redirected to `Stdio::null()`** (prevents unread-pipe deadlocks!); bounded stdout line/byte caps; explicit timeouts; idle unload timer; deterministic `Drop` / kill-and-wait teardown. |
| **Mobile (Android / iOS)** | Android (API 36+): prefer **in-process JNI worker thread** with uncompressed, page-aligned `.so` libraries over `ProcessBuilder`/`execve` (avoids SELinux `W^X` denials). iOS `[CONFIGURE PER APP]`: verify license compatibility and static/framework linking constraints. | **Android 16 KB `.so` ELF alignment** (`NDK r28+`, `useLegacyPackaging = false`, verify via `zipalign -c -P 16 -v 4`, `readelf -l`, `getconf PAGE_SIZE = 16384`); remove hard `exit()` calls in native C++ code; **reset global/TT state between games**; cancelable worker loop. |

**Mobile Platform Hygiene:** Set `allowBackup="false"` + explicit `data_extraction_rules.xml` on Android when local-only; use Storage Access Framework (SAF) / system document pickers instead of broad storage permissions; gate network permissions strictly on whether online play, sync, or optional downloads are enabled `[CONFIGURE PER APP]`.

### 7.2 Hostile-Input Validation & Pack Integrity
- **PGN / FEN / text inputs:** Strict UTF-8 validation; reject NUL (`\0`) bytes; hard caps on file bytes, move count per game, and nested RAV depth (e.g., max depth `16`); bounded header/comment lengths.
- **Archive & import safety:** Stage inside isolated temp directory; reject zip-slip (`../`, absolute paths), symlinks, encrypted entries, excessive entry counts, and zip-bomb decompression ratios; validate magic bytes / MIME consistency; delete staging dir on every exit path.
- **Downloadable model/engine packs:**
  - Explicit state machine: `NOT_INSTALLED | DOWNLOADING | VERIFYING | EXTRACTING | READY | DEGRADED | ERROR`.
  - Free-space precheck before download (`compressed + installed + safety buffer`).
  - HTTP `Range` resume with bounded retries and abort handles.
  - Reject HTML/XML/JSON magic bytes masquerading as weights/archives.
  - Verify **exact byte size + pinned lowercase SHA-256 + upstream weight distribution license** before enabling (`fail closed` on mismatch).
  - Never commit partially verified files — atomic move into place only after verification passes.

### 7.3 Atomic Local-First Persistence Checklist
- [ ] Atomic file writes: sibling temp file → flush/`fsync` → atomic rename (bounded retry on transient OS locks) → cleanup temp on error.
- [ ] SQLite hardening (when used): `WAL` mode, `foreign_keys = ON`, `synchronous = FULL`, parameterized queries only.
- [ ] Forward-only versioned schema migrations with rolling pre-migration backups.
- [ ] **Read-only guard** when on-disk schema version is newer than the running binary (refuse downgrade writes).
- [ ] Corrupt-DB quarantine & user-guided recovery (never silently wipe user games on parse error).
- [ ] Cursor-paginated game history (`limit` + hard ceiling) for constant-memory scrolling.
- [ ] Checksummed portable export/import bundle (`games.pgn` + `data.json` + SHA-256 `manifest.json`).
- [ ] Redacted diagnostic export (strip paths, tokens, personal info).
- [ ] Double-confirmed destructive reset (typed confirmation phrase, e.g., `"ERASE ALL LOCAL DATA"`).
- [ ] Clean `SyncRepository` port seam `[CONFIGURE PER APP: local-only adapter vs. cloud/multiplayer sync]` so persistence stays decoupled from UI and domain code.

---

## Part 8 — Zero Fabrication, Honesty & License Compatibility

### 8.1 Zero-Fabrication Rules
- **No fake gameplay data:** If a neural engine pack is absent, disable that bot mode cleanly with a Pack Manager link — never substitute random/stockfish moves pretending to be neural output.
- **No fake starter packs:** Ship verified `CC0` / public-domain puzzle and opening packs, or show an honest Empty/Import state.
- **No fake integrity metadata:** Zero invented SHA-256 hashes, zero placeholder font binaries, zero invented disclosure emails, zero guessed 40-char CI action commit SHAs.
- **Honest verification ledger:** Every test, build, device check, and alignment gate is `Unverified` until executed on the current revision with observed exit code `0`.

### 8.2 Mandatory License Compatibility Matrix (Check Before Shipping)

| Component Category | Required Check |
| :--- | :--- |
| **App License** | Confirm outbound license matches `[CONFIGURE PER APP]` `/LICENSE` (e.g., `AGPL-3.0-or-later`, `MIT`, `Apache-2.0`, or proprietary) and allows intended distribution. |
| **Chess Rules Library** | Verify copyleft vs. permissive terms (e.g., `GPL-3.0-or-later` / `AGPL-3.0-or-later` vs. `MIT`/`BSD`/`Apache-2.0`). |
| **Chess Engine(s)** | Decide **process isolation (UCI subprocess)** vs. **linking (JNI/WASM/static)**; confirm corresponding source delivery obligation for GPL/AGPL engines. |
| **Model Weights** | Verify **weight license** separately from inference-code license (research-only or NC weights cannot ship commercially or redistribute without permission). |
| **Piece SVGs & Icons (Multi-Style)** | Record **every** bundled piece style's name, author, version, upstream URL, adaptations made (e.g., finial/motif swaps, theme normalization), and compatible SPDX license in `THIRD_PARTY_NOTICES` and in-app notices. |
| **Fonts** | Bundle only verified genuine font binaries with OFL/permissive licenses (zero fake/renamed files). |
| **Puzzle & Opening Datasets** | Confirm `CC0` / public domain / explicit license grant and attribute source. |
| **App-Store DRM Compatibility** | Check copyleft anti-tivoization/DRM clauses (e.g., `AGPL-3.0` §6/§7 vs. iOS App Store distribution) **before** committing to mobile store targets. |

---

## Part 9 — Legacy Extraction & Dual-Environment Dev Protocol

### 9.1 Preview Harness vs. Native Release Toolchain

| Dimension | Web Preview Harness (e.g., `preview-web/`) | Native Release Toolchain (`crates/`, `apps/`) |
| :--- | :--- | :--- |
| **Purpose** | Rapid interactive UX, visual craft, layout, and WASM engine smoke tests inside a browser/sandbox. | Shipping production binaries (desktop native, mobile native, signed installers). |
| **Build Output** | Browser bundle + lite WASM worker + `IndexedDB`. | Compiled native binaries, `.apk`/`.aab`, `.msi`/`.dmg`/`.AppImage`. |
| **Ledger Rule** | **NEVER** claim a passing preview build proves Rust, Kotlin, JNI, or 16 KB `.so` verification passed. | Native gates stay `Unverified` until run on the real native toolchain/device. |
| **Feature-Sync Rule** | Log every UX, copy, contrast, or layout fix proven in preview as a concrete follow-up item for native targets. | Port proven preview refinements cleanly without copying preview-only shims into native code. |

### 9.2 Safe Legacy Zip Transplant Checklist
1. Extract into an isolated staging directory with zip-slip/zip-bomb checks enabled — never directly over the live repo.
2. Produce a **read-only Extract vs. Discard Table** before moving any file.
3. Apply a strict **denylist** (remove legacy cloud backends, auth rules, secrets, `COOP`/`COEP` headers, deprecated 3D board code, dead engine glue, unrequested analytics).
4. Rewire kept UI components strictly to the active domain core, engine interface, and persistence adapter.
5. Delete the staging directory completely when finished.
6. Run `grep` hygiene verification confirming zero leaked legacy names, URLs, secret keys, or banned APIs remain.

---

## Part 10 — Mandatory Release & Visual Verification Gates

### 10.1 Static & Automated Unit Gates
- [ ] Pure chess rules + `perft` test suite (castling, EP, underpromotion, repetitions, 50-/75-move, stalemate).
- [ ] **Flag-draw suite:** Explicitly test losing-on-time with pawns remaining vs. lone `K+N`, `K+B`, and same-color bishops.
- [ ] Hostile-input fuzz smoke tests (truncated/huge PGNs, deep RAVs, malformed FENs, NUL bytes, zip-slip/zip-bomb archives, HTML disguised as `.onnx`).
- [ ] Mocked UCI subprocess tests (malformed lines, hangs/timeouts, cancel/abort, stderr spam deadlock immunity, clean teardown).
- [ ] Storage fault tests (atomic write rollback, migration + pre-migration backup, newer-schema read-only guard, corrupt-DB quarantine).
- [ ] Doc/link/license/secret/contrast scans exiting `0`.

### 10.2 Real Runtime & Visual Verification Gates
- [ ] **Mandatory inspected screenshots** at **mobile (`390×844`)** AND **desktop (`1440×900`)** across:
  1. Home
  2. Play (active game + Opponent Picker)
  3. Board Editor
  4. Game Review
  5. Settings / Legal / Pack Manager
  — in **both Dark and Light themes**!
- [ ] **Piece-style parity gate:** Verify **every** registered piece style renders all 12 glyphs (`wP..wK`, `bP..bK`) with intact silhouettes, zero clipped `viewBox` edges, consistent motif/finial rules, and clear visibility on both light and dark squares across Dark and Light themes.
- [ ] **Visual pass criteria:** Zero console errors, zero wrapped header rows, clearly visible Black **and** White pieces in Board Editor brush & capture trays, flush Eval Bar pinned to board edge, unobstructed focus rings, crisp `tabular-nums`, `CLS = 0.00`.
- [ ] **Native release gates (mark `Unverified` until executed on target hardware):** Release compile/signing, Android 16 KB `.so` checks (`zipalign -c -P 16 -v 4`, `readelf -l`, `apksigner verify`, `adb shell getconf PAGE_SIZE = 16384`), and 60/120 Hz frame-time profiling (`P95 <= 16.67ms` / `<= 8.33ms`).

---

## Active Project Profile — Appendix A: Levi's Castle

> This profile binds the universal standard above (**Parts 1–10**) to **Levi's Castle** without polluting the reusable specification.
> **Companion Specs:** [`AGENTS.md`](AGENTS.md) · [`DESIGN.md`](DESIGN.md) · [`docs/SPEC.md`](docs/SPEC.md) · [`docs/SECURITY_AND_COMPLIANCE.md`](docs/SECURITY_AND_COMPLIANCE.md) · [`docs/WORKFLOW_AND_TESTING.md`](docs/WORKFLOW_AND_TESTING.md) · [`docs/RESPONSIVE_LAYOUT.md`](docs/RESPONSIVE_LAYOUT.md)
> **ADRs:** [`ADR-0001`](docs/adr/0001-stack-iced-and-uniffi-shared-core.md) · [`ADR-0002`](docs/adr/0002-agpl3-licensing-and-ios-deferral.md) · [`ADR-0003`](docs/adr/0003-android-stockfish19-jni-vs-execve.md) · [`ADR-0004`](docs/adr/0004-local-first-zero-firebase-and-fail-closed-packs.md)

| Slot | Levi's Castle Locked Decision |
| :--- | :--- |
| **App & Repository** | **Levi's Castle** (`https://github.com/ogdrinkscoffee/Levi-s-Castle`) — free, open-source, ad-free, local-first chess parlor |
| **License & Store Scope** | `AGPL-3.0-or-later` (iOS App Store deferred per `ADR-0002`); visible `Source` link & EU AI Act Art. 50 disclosure |
| **Visual System** | **Parlor Dark & Parlor Light** W3C `2025.10` tokens (`design-tokens.tokens.json`, `WCAG 2.2 AA`) + live Theme Editor; **strictly 2D board geometry** (zero 3D board tilt/WebGL); **crescent-finial Kings & diagonal Bishop mitres** on both White & Black (zero cross finials/motifs) |
| **Piece Styles (Web)** | **6 styles** in one shared registry (`preview-web/src/components/ChessPiece.tsx` + `externalPieceSets.ts`): **`Classic`** (built-in Staunton/cburnett-derived), **`Royal`** (built-in parlor profile), **`Chessnut`** (Alexis Luengas, `Apache-2.0`, `2b8eaf1`), **`Kosal`** (Kosal Sen / Philatype, `CC BY 4.0`, `fea676a`), **`Fantasy`**, and **`Spatial`** (Maurizio Monge, `MIT`). Unmodified upstream SVGs + original license files live in `preview-web/public/pieces/<set>/`. All styles share semantic 4-color theme mapping, `useId()`-scoped `<defs>`, and the unified 3D lighting rig. |
| **Shared Core** | Pure Rust `crates/chess-core` using `shakmaty = "0.31.0"` (`GPL-3.0-or-later`), bridged to Android Kotlin via `uniffi = "0.33.0"` (`MPL-2.0`) |
| **Engines** | **Maia-3 (`5m fp16`, `10,755,531 B`, `600–2600` Elo, `AGPL-3.0`):** `onnxruntime-web` (`preview-web/` bundled), `ort = "=2.0.0-rc.15"` (Desktop), `onnxruntime-android:1.31.1` (Android) · **Stockfish 19 (`250–3190 + Max`):** Web Worker (`stockfish@19.0.2`), Desktop UCI subprocess, Android JNI (`libstockfish19.so`, 16 KB aligned) |
| **Target Platforms** | **Web App:** `preview-web/` (Vite + React + TS + Stockfish 19 Lite + Maia-3 fp16) · **PC Desktop:** Rust + `iced 0.14.0` (`MIT`) · **Android (API 36):** Kotlin `2.5.0` + Jetpack Compose (`BOM 2026.12.00`) + Material 3 `1.5.0` |
| **Persistence & Non-Goals** | **Strictly Local-First** (`ADR-0004` — zero cloud backend, zero accounts, zero `COOP`/`COEP`); browser storage (`preview-web`), SQLite (`rusqlite >= 0.41` on PC), `Room` on Android, `LocalOnlySyncAdapter` seam |
| **Bot Roster** | 12 original parlor bots (`600–2800` Elo: 8 Maia-3 `600–2600` + 4 SF19 specialists `1000–2800`), zero copyrighted names |
| **Performance & 16 KB Gate** | `P95 <= 16.67ms` (60 Hz) / `<= 8.33ms` (120 Hz); `CLS = 0.00`; Android `arm64-v8a`, `NDK r28+`, `AGP 8.5.1+`, Feb 1, 2027 16 KB `.so` deadline |

### Locked `P0` MVP Flows (`ACT-064` Traceability)

| ID | Flow Summary |
| :--- | :--- |
| `P0-01` | Merged Engine Picker (`Bot Roster \| Custom Elo`, `250–3190 + Max`, dynamic presets, engine-only pill, zero upload clutter) |
| `P0-02` | Play vs. Maia-3 (`5m`, `600–2600` Elo, Chessformer history tensor, fail-closed without verified SHA-256) |
| `P0-03` | Play vs. Stockfish 19 (`250–3190 + Max`, `< 1320` Skill/depth blend, `1320–3190` `UCI_Elo`, uncapped `Max`) |
| `P0-04` | 12 original Bot Roster personalities (8 Maia-3 + 4 SF19 specialists, opening bias & temperature tuning) |
| `P0-05` | Local Pass & Play (2P clock presets + Custom, opponent-material flag-draw rule, single queued premove) |
| `P0-06` | Color Picker (`White \| Black \| Random`) & atomic Resume Active Game card on Home |
| `P0-07` | Strictly 2D Board Controls, 7 Shaded Piece Styles & Choreography (`WCAG 2.5.7` tap alternatives, steppers, Zen, `Normal \| Fast \| Instant`) |
| `P0-08` | Unlimited Stockfish 19 Game Review (9-tier logistic win-prob curve, `MultiPV=2`, flush Eval Bar) |
| `P0-09` | PGN Import & Export (headers, comments, NAGs, RAV depth `<= 16`, `<= 5 MB`, `<= 1000` moves, strict UTF-8) |
| `P0-10` | Rated Puzzles & Daily Streak (pure Rust Glicko-2 `1500 / RD=350 / 0.06`, local-day streak, CC0 pack or honest empty state) |
| `P0-11` | Opening / Training View (compact ECO trie + PGN repertoire import + SM-2 lite spaced repetition) |
| `P0-12` | Board Editor (strict legal FEN validation, high-contrast piece brush pads, Play/Analyze handoff) |
| `P0-13` | Local Stats Dashboard (ratings, totals, accuracy trends, streaks, cursor-paginated history `limit=50`, max `200`) |
| `P0-14` | Keyboard Command Palette (`Ctrl+K` / `Cmd+K` full reach across every `P0` flow) |
| `P0-15` | SHA-256 Model/Engine Pack Manager (`Settings → Pack Manager` only, state machine, free-space check, `Range` resume) |
| `P0-16` | Legal, Notices, EU AI Act Art. 50 & Wipe Local Data (`Source`, `AGPL-3.0-or-later`, portable export + typed wipe) |
