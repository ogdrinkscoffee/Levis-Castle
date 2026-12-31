# Engineering Workflow, Testing, Deployment, Handoff, Glossary, ADR & Prompt Playbook — Levi's Castle

| Field | Value |
| :--- | :--- |
| Document Version | `1.0.0` |
| Owners | Levi's Castle Maintainers |
| CI Platform | GitHub Actions (`.github/workflows/ci.yml`, `.github/workflows/release.yml` — manual 40-char SHA pinning pending before launch) |
| Last Updated | `2026-12-31` |

> **Canonical 5-File Suite:** Operating rules → [`AGENTS.md`](../AGENTS.md) · Setup, scripts, support, notices & changelog → [`README.md`](../README.md) · Product, architecture, UI, persistence & engine spec → [`SPEC.md`](SPEC.md) · Security disclosure, threat model, privacy & license compliance → [`SECURITY_AND_COMPLIANCE.md`](SECURITY_AND_COMPLIANCE.md) · Contributing, templates, CoC, testing, deployment, handoff, glossary, ADR & prompt playbook → `docs/WORKFLOW_AND_TESTING.md` *(this file)*.
>
> **Contents:** §1 Contributing · §2 PR & Issue Templates · §3 Code of Conduct · §4 Testing & Quality Gates · §5 Deployment & 16 KB ELF Release Runbooks · §6 Session Handoff & Live State Baton · §7 Canonical Glossary · §8 ADR Template · §9 Prompt Playbook.

---

# §1 Contributing Guidelines

## 1.1 Developer Onboarding Workflow
1. Fork and clone `Levi-s-Castle`.
2. Ensure required toolchains match [`README.md`](../README.md) §3 (`Node >= 20`, `Python >= 3.11`; `Rust 1.88.0` and `Android SDK 36 / NDK r28+` for native builds).
3. Run `npm ci` for `preview-web/`.
4. Verify baseline checks (`python3 scripts/check_docs.py && npm run lint && npm run build`) before creating a feature branch.

## 1.2 Branch Naming & Commit Convention
- **Branches:** `feat/<topic>`, `fix/<issue-or-bug>`, `docs/<topic>`, `chore/<topic>` from `main`.
- **Conventional Commits:** `<type>(<scope>): <imperative summary>` (`feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `security`), keeping commits atomic and strictly scoped (`RULE-10`).

## 1.3 PR Sizing, Review SLAs & Coding Standards
- **Scoped Diffs:** Keep PRs single-purpose; separate formatting cleanups from logic or security fixes.
- **Hard Rules (`AGENTS.md` §2):** Obey `RULE-01..14` across Rust, TypeScript, Kotlin, and C++ (no silent `catch {}`, no `eval`, no fake production mocks, atomic native persistence, strict input/archive bounds, strictly 2D chess boards with crescent-finial Kings).
- **Dep Intake:** Verify new crates, npm deps, and Gradle deps via `AGENTS.md` §6.2 and confirm compatibility with `AGPL-3.0-or-later` (`deny.toml` excludes `GPL-3.0-only`).

---

# §2 Pull Request & Issue Templates

GitHub auto-discovery templates live directly on disk:
- **PR Checklist:** [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md)
- **Bug Report Form:** [`.github/ISSUE_TEMPLATE/bug_report.md`](../.github/ISSUE_TEMPLATE/bug_report.md)
- **Feature Request Form:** [`.github/ISSUE_TEMPLATE/feature_request.md`](../.github/ISSUE_TEMPLATE/feature_request.md)

Every PR must complete the Honest Verification Ledger (`RULE-13`) noting exact commands executed and marking unrun toolchains explicitly as `Unverified`.

---

# §3 Code of Conduct (`Contributor Covenant v2.1` Profile)

- **Standard:** Contributors agree to uphold respectful, harassment-free participation across issues, PRs, code reviews, and release discussions.
- **Private Incident Reporting:** Report Code of Conduct concerns privately to **`TBD before public release`** *(to be populated before public repository opening)*.
- **Zero Retaliation:** Good-faith reporters are protected from retaliation; maintainers apply proportionate responses ranging from private warning to temporary or permanent ban on severe abuse.

---

# §4 Testing, Verification & Quality Gate Specification

## 4.1 Testing Philosophy & Core Invariants
1. **Pure Core First:** Rules, FEN/SAN/PGN codecs, clocks, Glicko-2 ratings, review classification, opening stats, variation trees, and coaches live in pure unit-testable modules (`crates/chess-core/`, `preview-web/src/core/`).
2. **Hostile Input & Fault Resilience:** Archive extractors (`archive.rs`), atomic writers (`fs_atomic.rs`), and model loaders (`parlorData.ts`, `Maia3PackManager.kt`, `app_state.rs`) have deterministic failure paths tested without network access.
3. **Zero Fake Assertions (`RULE-13`):** Never report an unrun test binary as passing; track native targets `Unverified` whenever `cargo` or Android SDK/NDK is absent.

## 4.2 Test Suite Inventory

| Target | Test Scope | Concrete Command | Status in Web Sandbox |
| :--- | :--- | :--- | :--- |
| **Docs, Manifest & Contrast** | Links, banned leaks, TOML syntax, `ACT-001..112`, `manifest.json`, WCAG 2.2 AA contrast | `python3 scripts/check_docs.py` | Runnable (`Verified`) |
| **Web Typecheck & Unit Suite** | Legal moves, clocks, review tiers, coach, variation explorer, studies, opening WDL, drills | `npm run lint && npx tsx --test preview-web/src/core/chessEngine.test.ts preview-web/src/core/reviewAndTraining.test.ts preview-web/src/core/phase6Features.test.ts` | Runnable (`Verified`) |
| **Web Production Build** | Vite TypeScript compilation + chunk hygiene | `npm run build` | Runnable (`Verified`) |
| **Rust Core & Engine Host** | `chess_core_tests.rs`, `fuzz_smoke.rs`, `engine_host_tests.rs`, `uci_subprocess_tests.rs` | `cargo test --workspace` | `Unverified` (`rustc`/`cargo` absent) |
| **Rust Quality & Policy** | Formatting, Clippy `-D warnings`, `deny.toml` SPDX & CVE audit | `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo deny check advisories bans licenses sources` | `Unverified` (`cargo` absent) |
| **Android Unit Tests & APK** | ViewModel, PackManager, Repository, Room, and 16 KB ELF alignment | `cd apps/android && ./gradlew testReleaseUnitTest assembleRelease` | `Unverified` (JDK/Android SDK absent) |

## 4.3 Visual, Accessibility & Zero-CLS Gates
- **WCAG 2.2 AA Contrast:** Automated via `python3 scripts/check_docs.py` against `design-tokens.tokens.json`.
- **Single-Tap & Keyboard Accessibility (`WCAG 2.5.7`):** Verify sequential tap-to-move, keyboard arrow square selection, Escape modal focus restoration, and zero `0px` horizontal overflow across `320px`, `390px`, `768px`, and `1440px` viewports (`docs/RESPONSIVE_LAYOUT.md`).
- **Low Battery Mode & Reduced Motion:** Confirm animations pause (`0ms`) cleanly and zero `backdrop-filter: blur(...)` sits over `<canvas>` or interactive board stages.

---

# §5 Deployment, Release Engineering & 16 KB ELF Runbooks

## 5.1 Pre-Flight Release Checklist
- [ ] `python3 scripts/check_docs.py` passes cleanly (exit `0`).
- [ ] `npm run lint`, Web unit tests, and `npm run build` pass cleanly (`preview-web/`).
- [ ] `cargo fmt`, `cargo clippy -- -D warnings`, `cargo test --workspace`, and `cargo deny check` pass cleanly on a native Rust host (`Unverified` until run).
- [ ] GitHub Actions workflows (`.github/workflows/ci.yml`, `release.yml`) have all manual 40-char immutable action SHAs pinned.
- [ ] Public contact emails (`TBD before public release` markers) populated prior to public distribution.
- [ ] Verbatim `LICENSE` (`AGPL-3.0-or-later`) and `THIRD_PARTY_NOTICES.md` verified present in release bundles.

## 5.2 Platform Build & Verification Runbooks

### Windows / Linux Desktop (`apps/desktop/` — `iced 0.14.0`)
```sh
cargo build --release -p levis-castle-desktop
python3 scripts/verify_desktop_release.py
```
Verify zero `.pdb` debug leakage in Windows release folders and confirm `verify_desktop_release.py` size/hygiene assertions pass.

### Android Mobile (`apps/android/` — `arm64-v8a`, 16 KB ELF Aligned)
```sh
python3 scripts/download_models.py --verify-only
cd apps/android && ./gradlew testReleaseUnitTest assembleRelease
cd ../.. && ./scripts/verify_16kb_elf.sh apps/android/app/build/outputs/apk/release/app-release.apk
apksigner verify --verbose apps/android/app/build/outputs/apk/release/app-release.apk
```
Confirm only `arm64-v8a` native libraries ship, `useLegacyPackaging = false` (`extractNativeLibs="false"`), zero `INTERNET` permission is declared, and every `.so` reports 16 KB `LOAD` alignment.

---

# §6 Session Handoff & Live State Baton

> **Lifecycle Rule:** Keep this section factual, concise, and current. Update it whenever completing a substantive pass.

## 6.1 Session Snapshot

| Field | Current Value |
| :--- | :--- |
| Last Updated (UTC) | `2026-12-31T14:20Z` |
| Active Target Scope | Cross-target bug fixes, manifest synchronization, legal files & doc reconciliation (Batch 1) |
| Repository Branch | `main` |
| License | `AGPL-3.0-or-later` (`/LICENSE` fetched verbatim from `https://www.gnu.org/licenses/agpl-3.0.txt`) |
| Blocking / Deferred Status | Native Rust (`rustc`/`cargo`/`iced 0.14.0`), `crates/engine-host` Maia-3 tensor wiring & archive constant alignment, Android Gradle/NDK `r28+` builds, and release CI SHA pinning remain pending Batch 2 / local native toolchains |
| Next Concrete Action (Batch 2) | Reconcile remaining legacy Maia-3 byte/id constants inside `crates/engine-host/src/{packs/archive.rs,engines/maia3.rs}`, `crates/engine-host/tests/engine_host_tests.rs`, `engines/stockfish.rs`, and compile-verify `crates/` + `apps/desktop/` + `apps/android/` on a native Rust/NDK host |

## 6.2 Executive State (30-Second Brief)
- **Web App (`preview-web/`):** Complete feature parity with offline **Maia-3 `5m` fp16** (`preview-web/public/maia3/maia3-5m.fp16.onnx`, `10,755,531` B, SHA-256 `ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa`, single-threaded ORT Worker `numThreads=1`, silent idle preload + HF fallback), **Stockfish 19 Lite** classic UCI Worker, 2P Clocks, Multi-PV Review, Interactive Variation Explorer, Plain-Language Move Coach, Opening Explorer WDL bars, Local Studies, Board Vision drills, and Endgame Sparring.
- **Manifest & Active UI Alignment (Batch 1):**
  - `assets/models/manifest.json` pins `maia3_5m_fp16` (`maia3-5m.fp16.onnx`, `10,755,531` B, `AGPL-3.0`, `enabled: true`).
  - `apps/desktop/src/app_state.rs`, `apps/android/.../Maia3PackManager.kt`, `AndroidEngineConfig.kt`, `AppUiState.kt`, `LevisCastleViewModel.kt`, and `preview-web/src/core/parlorData.ts` synced cleanly to `maia3_5m_fp16` / `10_755_531`.
  - `apps/desktop/src/legal_texts.rs` and `apps/android/.../LegalNotices.kt` cleaned of developer/audit wording and reconciled with `THIRD_PARTY_NOTICES.md` and `/LICENSE`.
  - Retired `_archive/` legacy scaffolds removed; canonical `.md` suite purged of stale project names, cloud-backend boilerplate, and unresolved template tokens.

## 6.3 Active Decisions & Do-Not-Undo Constraints

| Constraint / Decision | Why It Exists (Do Not Revert) | Reference |
| :--- | :--- | :--- |
| Strictly 2D boards & crescent-finial Kings | Visual & parlor identity lock across Web, Desktop, and Android | [`DESIGN.md`](../DESIGN.md) |
| Zero `COOP`/`COEP` dependency in `preview-web` | Keeps ONNX Runtime (`numThreads=1`, `proxy=false`) and Stockfish 19 classic worker compatible in embedded preview hosts | [`docs/SPEC.md`](SPEC.md) §8.1 |
| Strictly local-first & offline (`zero` accounts / zero `INTERNET` in Android) | Player privacy guarantee (`ADR-0004`) | [`docs/adr/0004-local-first-zero-firebase-and-fail-closed-packs.md`](adr/0004-local-first-zero-firebase-and-fail-closed-packs.md) |
| `AGPL-3.0-or-later` (`GPL-3.0-only` denied; iOS deferred) | Combines cleanly with Stockfish 19 (`GPL-3.0-or-later`), `shakmaty` (`GPL-3.0-or-later`), and Maia-3 (`AGPL-3.0`) | [`docs/adr/0002-agpl3-licensing-and-ios-deferral.md`](adr/0002-agpl3-licensing-and-ios-deferral.md) |
| Fail-closed SHA-256 + byte-count checks (`RULE-09`) | Never load or cache truncated, tampered, or `text/html` fallback payloads into ORT or UCI | [`assets/models/manifest.json`](../assets/models/manifest.json) |

## 6.4 Remaining Batch 2 Items & Blockers

| Item / Area | Current State | Required Action |
| :--- | :--- | :--- |
| `crates/engine-host/src/{packs/archive.rs,engines/maia3.rs,engines/stockfish.rs}` & `tests/engine_host_tests.rs` | Untouched in Batch 1; still contains legacy `MAIA3_EXPECTED_BYTES` / `maia3_5m` constants | Update `crates/engine-host` constants & Maia-3 tensor inference in Batch 2 on native Rust host |
| Native compilation (`crates/`, `apps/desktop/` `iced 0.14.0`, `apps/android/` Gradle/NDK) | `Unverified` in sandbox (toolchains absent) | Compile and run `cargo test --workspace`, `cargo deny check`, `./gradlew assembleRelease`, and `./scripts/verify_16kb_elf.sh` locally |
| GitHub Actions 40-char commit SHAs | Placeholder TODOs remain in `.github/workflows/{ci,release}.yml` | Resolve pinned official action SHAs before enabling public CI |
| Pre-release contact emails & binary `.ttf` fonts | Emails marked `TBD before public release`; binary font files awaiting release assets | Populate contacts and add licensed `.ttf`/`.woff2` fonts + desktop icons before tagging `v0.1.0` |

---

# §7 Canonical Glossary & Naming Registry

| Canonical Term | Code / Identifier | Exact Definition |
| :--- | :--- | :--- |
| **Maia-3 `5m` fp16** | `maia3_5m_fp16` / `maia3-5m.fp16.onnx` | Human-style neural chess engine weights (`AGPL-3.0`, `10,755,531` B) pinned in `assets/models/manifest.json`. |
| **Stockfish 19** | `stockfish_19` / `sf19` | Traditional grandmaster UCI chess engine (`GPL-3.0-or-later`) for high-Elo play and Multi-PV evaluation. |
| **Parlor Board** | `ChessBoard2D` / `ParlorBoard` | Strictly 2D orthographic board rendering crescent-finial Staunton SVG pieces (`zero` 3D tilt, `zero` cross finials). |
| **Move Tier** | `MoveClassification` | 9-tier post-game move badge (`Best`, `Brilliant`, `Great`, `Good`, `Book`, `Inaccuracy`, `Mistake`, `Miss`, `Blunder`). |
| **Fail-Closed Gate** | `ManifestVerification` | Policy refusing engine activation whenever byte length, SHA-256 digest, or header signature mismatches. |
| **Unverified** | `Unverified` | Mandatory label for any command, binary build, scan, or target not executed in the current revision (`RULE-13`). |

---

# §8 Architecture Decision Record (ADR) Template

Accepted ADRs live in `docs/adr/NNNN-kebab-title.md` ([`0000-template.md`](adr/0000-template.md)):

```markdown
# ADR-0000: Short Imperative Decision Title

- **Status:** Proposed | Accepted | Superseded by ADR-XXXX
- **Date:** YYYY-MM-DD
- **Owners:** Maintainers
- **Related Specs / ACT IDs:** ...

## Context
Why this architectural choice or rule waiver is required now.

## Options Considered
1. Option A — pros / cons
2. Option B — pros / cons

## Decision
What was chosen, hard invariants introduced, and reversibility plan.

## Consequences
Positive trade-offs, negative trade-offs, and exact verification commands.
```

---

# §9 Engineering Prompt Playbook

Use these grounded prompts when picking up Levi's Castle work cleanly:

## 9.1 Vertical-Slice Task Prompt
```text
Read AGENTS.md, docs/WORKFLOW_AND_TESTING.md §6, and only the target files required for this change in Levi's Castle.
1. Preserve RULE-01..14, strictly 2D boards with crescent-finial Kings, fail-closed model/archive verification, and zero-CLS layout geometry.
2. Implement changes inward-out (pure core first with deterministic tests, then host/adapters, then UI).
3. Run python3 scripts/check_docs.py plus all available build/lint/test commands; report unexecuted native checks honestly as Unverified.
```

## 9.2 Native Batch 2 Bring-Up Prompt (Rust / Desktop / Android Host)
```text
On a host with Rust 1.88.0, Android SDK 36, and NDK r28+:
1. Sync crates/engine-host/src/packs/archive.rs and crates/engine-host/tests/engine_host_tests.rs to maia3_5m_fp16 (10,755,531 B) and complete engines/maia3.rs tensor inference against preview-web/public/maia3/maia3-5m.fp16.onnx.
2. Run cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace && cargo deny check advisories bans licenses sources.
3. Run cd apps/android && ./gradlew testReleaseUnitTest assembleRelease && ../../scripts/verify_16kb_elf.sh app/build/outputs/apk/release/app-release.apk.
4. Update docs/WORKFLOW_AND_TESTING.md §6 with exact observed exit codes and output.
```
