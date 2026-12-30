# DESIGN.md — Levi's Castle Parlor Design System

> **Token Source of Truth:** [`design-tokens.tokens.json`](design-tokens.tokens.json) (`W3C Design Tokens 2025.10`)  
> **Companion Specs:** [`docs/SPEC.md`](docs/SPEC.md) §3 · [`docs/RESPONSIVE_LAYOUT.md`](docs/RESPONSIVE_LAYOUT.md) · [`chess.md`](chess.md)

## 1. Visual Identity & Themes
- **Default Theme (`parlor-dark`):** Warm espresso (`#120D0A` / `#1B1410` / `#271E18`), walnut board frames (`#5E3F2C`), brushed brass accents (`#D4A857` / `#E3BE73`), alabaster primary text (`#F4ECDF`), and muted stone labels (`#C4B5A2`, verified `>= 4.5:1` contrast).
- **Accessible Light Theme (`parlor-light`):** Parchment canvas (`#FAF6EF`), alabaster surfaces (`#F4ECDF`), espresso ink (`#1B1410`), darkened brass (`#7D5B1C`), muted umber (`#594A3E`, verified `>= 4.5:1` contrast).
- **Alternate Theme (`studio_charcoal`):** Deferred to `P1` (Per Phase 2 Q39).
- **Anti-Drift Rule:** Never hardcode magic hex values or arbitrary radii inside Kotlin Compose or Rust `iced` feature views. Always consume generated/mapped semantic tokens from `design-tokens.tokens.json`.

## 2. Offline Typography & `tabular-nums`
- **Display Serif:** `Fraunces` (`OFL-1.1`), fallback `Georgia, serif`.
- **UI Sans:** `Inter` (`OFL-1.1`), fallback `system-ui, sans-serif`.
- **Mono / Notation / IDs:** `JetBrains Mono` (`OFL-1.1`), fallback `ui-monospace, monospace`.
- **Zero Runtime CDN Fetches:** Fonts are bundled strictly offline. **Status (`Q37`):** Binary `.ttf`/`.woff2` font files are **`Blocked (Manual)`** until licensed Latin/numeric subsets are legitimately added under `assets/fonts/` (no fake/empty font files committed). Fallback system metrics stay wired cleanly.
- **`tabular-nums` Mandatory:** Apply tabular lining figures to every Elo rating, clock readout, Eval Bar score, accuracy %, puzzle streak, move number, and SHA-256 checksum.

## 3. Hard Board & Piece Constraints (Strictly 2D — Zero Exceptions)
- **Strictly 2D Chessboard:** Zero `2D | 3D` toggle, zero `perspective` / `preserve-3d` tilt, zero standing 3D pieces, zero WebGL/Three.js board. Every board, preview thumbnail, drag ghost, promotion picker, and capture tray is **strictly 2D**.
- **Board Craft:** Walnut (`#7A543A`) & alabaster (`#E8DCC8` dark / `#F4ECDF` light) squares, framed in oiled walnut (`#5E3F2C`) with subtle brushed-brass corner pins and a warm radial parlor lamp backdrop (static/composited).
- **Sculpted Crescent-Finial King Staunton Pieces:**
  - **Both White and Black Kings MUST use a sculpted crescent moon finial** — **zero cross finials** anywhere (board, previews, pickers, icons, badges).
  - Clear silhouette height hierarchy: **`P < R < N < B < Q < K`**.
  - Single master SVG vector directory (`assets/pieces/crescent-staunton/`, added in `M3`) compiled to Android VectorDrawables and cached Rust `iced` vector rasters with crisp dark/light outlines ensuring visibility on both light and dark squares.

## 4. Tactile 3D UI Hardware Depth (Chrome ONLY — Never on Board)
- Apply subtle lit top bevels, recessed wells (slider tracks, toggle troughs, input fields), and physical keycap press travel (`1.5px` compositor-only `transform: translateY` / Compose `graphicsLayer`) strictly to **buttons, segmented toggles (`Bot Roster | Custom Elo`), slider knobs, cards, and dialog frames**.
- Keep dense move tables, legal-move lists, and PGN logs **flat and calm** (zero heavy drop shadows or busy hover motion).
- **Never** layer `backdrop-filter: blur(...)` over live board canvas areas.

## 5. 2D Compositor-Only Choreography & Motion Control
- **Effects:** FLIP move flight/settle, castling double glide, en passant sweep, selection aura, capture burst + micro-recoil, promotion halo, check tremor, defeated King tilt, and subtle warmup shimmer hairlines.
- **Compositor-Only:** Animate strictly `transform` and `opacity` (or `graphicsLayer` equivalents on Compose). Target `P95 <= 16.67ms` (60 Hz) / `<= 8.33ms` (120 Hz), `CLS = 0.00`.
- **User & OS Controls:** Setting `Normal | Fast | Instant`, automatically overriding to **`0ms` static state** whenever OS `prefers-reduced-motion`, **Low Battery Mode**, or `Reduce Transparency` is active.

## 6. Merged Engine Picker Contract
- Single segmented switch: **`Bot Roster | Custom Elo`**.
- Unified slider range **`250–3190 + Max`** (`Max` = uncapped Stockfish 19), with **`+`/`−` single-tap stepper buttons** (`WCAG 2.5.7`).
- **`Human-like (Maia-3)`** toggle swaps dynamic non-dead strength presets:
  - ON: **`600 · 1000 · 1300 · 1600 · 2000 · 2300 · 2600`**
  - OFF: **`500 · 1000 · 1350 · 1600 · 2000 · 2500 · 3000`**
- **Engine-only badge pill** (e.g., `Maia-3` or `Stockfish 19`) — never duplicate the numeric Elo right beside itself.
- **Zero `.onnx` upload/retry clutter inside the picker**; pack download/verify/import lives strictly in **Settings → Pack Manager**.

## 7. Multi-Surface Adaptive Icons (`crescent-finial King / Castle`)
- **Android:** `108x108dp` adaptive (`foreground` + `background` + `monochrome`), critical silhouette strictly inside `66x66dp` safe zone (`48–66dp`).
- **Windows:** Multi-resolution `.ico` (`16/24/32/48/64/128/256`).
- **macOS:** `.icns` iconset.
- **Linux:** SVG + PNG (`128/256/512`).
- Master vector asset authored in `M3` under `assets/icons/`.

## 8. Accessibility (`WCAG 2.2 AA` + `2.5.7`) & Responsive Floor
- Contrast: `>= 4.5:1` body & muted labels (all text pairs verified `>= 5.76:1`), `>= 3:1` non-text UI borders & focus rings (`border-control` is strictly SC 1.4.11 UI border chrome — `4.19:1` dark / `4.38:1` light — never foreground text; `2px` unobstructed focus rings per `2.4.11`).
- Touch targets: `>= 48x48dp` on Android (`>= 44x44` on compact touch controls).
- **`WCAG 2.5.7` single-tap alternatives:** Tap source → tap target, optional coordinate quick-tap legal destination list, stepper buttons beside Elo slider, keyboard-complete play (`Ctrl+K` / `Cmd+K` Command Palette).
- TalkBack / screen-reader SAN announcements (e.g., *"Knight to f3, check"*).
- Android API 36 edge-to-edge, predictive back, un-lockable orientation, `smallestWidth >= 600dp` split pane (board left, controls/review right), `>= 200%` dynamic font scaling without collisions.
- Zero-CLS layout-synced skeletons (`|loadingRect - readyRect| <= 1px`).
