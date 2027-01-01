# Release Notes — Levi's Castle v0.x-rc1

Levi's Castle `v0.x-rc1` is the first release candidate of the local-first parlor chess workbench. It combines classical tournament chess, full Maia-3 and Stockfish 19 engine support, nine chess variants with built-in heuristic sparring bots, offline tactics training, and comprehensive game review.

---

## 1. Game Modes & Engine Architecture

### Standard Chess & Dual Engines
- **Stockfish 19 Lite**: Single-threaded WebAssembly worker (`numThreads = 1`, zero `COOP`/`COEP` dependency) providing grandmaster move evaluations, multi-PV variation search, and move-by-move game accuracy analysis.
- **Maia-3 (`5m`, `fp16`)**: Human-style chess opponent model (`10,755,531` bytes, `AGPL-3.0`) executed via an isolated ONNX Runtime worker, supporting target ratings from 600 to 2600 Elo.

### Nine Chess Variants
Levi's Castle includes ten total playable modes (Standard Chess plus nine variants):
1. **Chess960 (`chess960`)**: Fischer Random Chess with 960 starting positions and rook-file castling.
2. **King of the Hill (`koth`)**: Central hill occupancy on squares d4, e4, d5, and e5 wins immediately.
3. **Three-Check (`threeCheck`)**: Delivering three checks wins the game.
4. **Atomic (`atomic`)**: Non-pawn explosions on capture destroying surrounding pieces with pawn immunity.
5. **Crazyhouse (`crazyhouse`)**: Captured pieces go to player pocket trays for drops, with demotions on pawn drops.
6. **Antichess (`antichess`)**: Mandatory captures, king promotion, and victory by losing all pieces or becoming stalemated.
7. **Fog of War (`fogOfWar`)**: Squares outside your pieces' vision are masked; capture the enemy king to win.
8. **Racing Kings (`racingKings`)**: Both sides race their kings to rank 8. Moves giving or leaving check are illegal; White arrival grants Black one reply to draw. Insufficient material draws are suppressed.
9. **Horde (`horde`)**: 36 White pawns face Black's standard army, supporting rank-1 double-steps and en-passant capture dynamics.

*Engine routing guardrail:* Standard Stockfish evaluation is disabled during variant games; AI sparring routes to the built-in heuristic variant bot across Easy, Club, and Strong tiers.

---

## 2. Parlor UI, Boards & Piece Sets

- **Compact Sit Down at the Board Setup**: Dense control layout featuring the centerpiece Elo readout, speedometer arc gauge, quick time chips (`1+0`, `3+0`, `5+0`, `10+0`, `∞`), expandable `More` time controls, and variant selection dropdown with rule hints.
- **Strictly 2D Chessboard**: 2D chessboard rendering with theme-reactive light/dark squares and crescent-finial Kings.
- **Parlor Hardware Themes**: Dark and light theme families with recessed wells, keycap action buttons, and high-contrast WCAG AA compliance.
- **Accessibility Floor**: Full support for `prefers-reduced-motion` and `forced-colors: active` media queries with zero layout clipping across desktop and mobile screens (`390x844`).
- **Six Bundled Piece Sets**:
  - `classic`: Colin M. L. Burnett derivative with crescent-moon King finials (`GPL-2.0-or-later` / `CC-BY-SA-4.0`).
  - `royal`: Original Levi's Castle vector piece set (`AGPL-3.0-or-later`).
  - `chessnut`: Alexis Luengas vector piece set (`Apache-2.0`).
  - `kosal`: Kosal Sen / Philatype vector piece set (`CC-BY-4.0`).
  - `fantasy`: Maurizio Monge vector piece set (`MIT`).
  - `spatial`: Maurizio Monge vector piece set (`MIT`).
- **In-App Licensing Surface**: Located under **Settings → About & Notices** (`Overview | GPL-3.0 | Third-party`), matching [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

---

## 3. Training, Studies & Offline Bundling

- **Tactics Training Catalog**: 1,000 rated chess puzzles sharded by rating band, sourced from the Lichess Open Puzzle Database (`CC0-1.0`) and stored locally in IndexedDB.
- **Studies & Archive**: Local study collections with chapter reordering, variation branching, PGN import and export, and variant-safe mid-game position bookmarking. Ongoing Fog of War positions redact hidden squares without corrupting PGN movetext.
- **Offline Maia-3 WASM Bundle**: Shipped locally at `preview-web/public/models/ort/ort-wasm-simd-threaded.jsep.wasm` (`29.5 MB`), allowing offline neural model execution without external CDN requests. Note: hosting providers with individual file size limits (such as Cloudflare Pages' 25 MiB cap) require Git LFS or external asset routing for this binary.

---

## 4. Release Gate Verification Status

```text
[PASS] Web RC1 Suite: 42/42 unit tests, docs check, lint, and build exit 0
[AUTOMATED] Native Gates: Handed off to GitHub Actions via .github/workflows/release-gates.yml
```

### Web RC1 (Verified)
- **Unit Tests (42/42 passing)**:
  - `preview-web/src/variants/variants.test.ts`
  - `preview-web/src/core/chessEngine.test.ts`
  - `preview-web/src/core/reviewAndTraining.test.ts`
  - `preview-web/src/core/phase6Features.test.ts`
  - `preview-web/src/core/themeTriads.test.ts`
- **Static & Documentation Checks**: `python3 scripts/check_docs.py` validated 25 Markdown files, 96+ relative links, 112 ACT milestone rows, and 24 WCAG AA contrast pairs.
- **Bundle & Lint**: `npm run lint` (`tsc --noEmit`) and `npm run build` (`vite build`) exit 0.
- **Browser QA**: Visual sign-off across Dark and Light themes at 1440x900 and 390x844 viewports.

### Native Desktop & Android Gates (Automated via CI)
Native release verification has been wired into [`.github/workflows/release-gates.yml`](.github/workflows/release-gates.yml) for GitHub Actions runner execution:
- **Rust Desktop Job**:
  - `cargo fmt --all -- --check`
  - `cargo clippy --workspace --all-targets -- -D warnings`
  - `cargo test --workspace`
  - `cargo deny check advisories bans licenses sources`
  - `python3 scripts/verify_desktop_release.py dist/desktop`
- **Android Release Job**:
  - `cd apps/android && ./gradlew testReleaseUnitTest assembleRelease`
  - `./scripts/verify_16kb_elf.sh apps/android/app/build/outputs/apk/release/app-release.apk --allow-unsigned`
