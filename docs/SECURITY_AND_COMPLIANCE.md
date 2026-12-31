# Security, Vulnerability Disclosure, Privacy & License Compliance — Levi's Castle

| Field | Value |
| :--- | :--- |
| Document Version | `1.0.0` |
| Security Owner | Levi's Castle Maintainers (`TBD before public release`) |
| Privacy Owner / DPO | Levi's Castle Maintainers (`TBD before public release`) |
| Legal Reviewer | `TBD before public release` *(formal external legal review status: `Unverified`)* |
| Applicable Frameworks | GDPR, UK GDPR, CCPA/CPRA, EU AI Act Art. 50 *(local-first, zero-account, zero-tracking baseline)* |
| Last Threat-Model Review | `2026-12-31` |

> **Canonical 5-File Suite:** Operating rules → [`AGENTS.md`](../AGENTS.md) · Setup, scripts, support, notices & changelog → [`README.md`](../README.md) · Product, architecture, UI, persistence & engine spec → [`SPEC.md`](SPEC.md) · Security disclosure, threat model, privacy & license compliance → `docs/SECURITY_AND_COMPLIANCE.md` *(this file)* · Contributing, templates, CoC, testing, deployment, handoff, glossary, ADR & prompt playbook → [`WORKFLOW_AND_TESTING.md`](WORKFLOW_AND_TESTING.md).
>
> **Contents:** §A Public Vulnerability Disclosure Policy · §B Internal Engineering Security Specification & Threat Model · §C Privacy, Data Governance & Runtime Permissions · §D Open-Source License Compliance (`AGPL-3.0-or-later`) & Intake Policy.

---

# §A Public Vulnerability Disclosure Policy

> **Audience:** External security researchers, chess players, and contributors reporting suspected vulnerabilities.
> **Internal Threat Model & Controls:** See **§B** of this document.
> **Privacy / Data Inquiries:** See **§C** (`TBD before public release`).

## A.1 Supported Versions

Security patches are delivered exclusively for active release lines of **Levi's Castle**. Verify release checksums and signatures (`./scripts/verify_16kb_elf.sh`, `apksigner verify`, `python3 scripts/verify_desktop_release.py`) before running distributed binaries.

| Version Line | Support Status | Security Fixes? | Upgrade Guidance |
| :--- | :---: | :---: | :--- |
| `0.1.x` (`main` development line) | Active | Yes (`SEV-0`–`SEV-3`) | Keep synced with latest commit |
| Pre-releases (`alpha` / `beta`) | Experimental | Best effort | Do not rely on experimental builds without local backups |

*Honesty Note:* Targets whose toolchains cannot be run locally (`apps/desktop/`, `apps/android/`, `crates/`) are tracked explicitly as `Unverified` until compiled and tested in a matching toolchain/CI environment.

## A.2 How to Report a Vulnerability (Private Channels Only)

**Please do NOT report security vulnerabilities through public GitHub issues, pull requests, discussions, or public chat.**

Use one of these private channels:

1. **GitHub Private Vulnerability Reporting *(Preferred)*:** Submit privately at `https://github.com/ogdrinkscoffee/Levi-s-Castle/security/advisories/new`.
2. **Direct Security Contact:** `TBD before public release` *(set before publishing public binaries or tags)*.

### Helpful Report Contents
- **Affected target & commit SHA** (`preview-web`, `crates/chess-core`, `crates/engine-host`, `apps/desktop`, `apps/android`).
- **Vulnerability class** (e.g., zip-slip path traversal, zip-bomb exhaustion, PGN/FEN DoS, JNI boundary memory bug, SHA-256 verification bypass).
- **Minimal reproduction steps** using synthetic fixtures only.
- **Expected vs. actual behavior** and concrete trust boundary crossed (`TB-01`..`TB-07`).

## A.3 Response & Coordinated Disclosure SLAs

| Milestone | Target SLA | Commitment |
| :--- | :--- | :--- |
| **Initial Acknowledgment** | `<= 2` business days (`<= 24h` for `SEV-0`/`SEV-1`) | Confirm receipt and tracking reference |
| **Initial Triage & Severity Assessment** | `<= 5` business days | Confirm reproducibility and `SEV` severity |
| **Status Updates** | Every `<= 7` days (daily for active `SEV-0`) | Remediation progress and target fix window |
| **Target Patch Window** | `SEV-0`: `24–72h` · `SEV-1`: `7–14d` · `SEV-2`: `30–60d` · `SEV-3`: `90d` | Patched commit + regression test |
| **Coordinated Public Disclosure** | Up to `90` days post-report (or earlier once patch ships) | Credit researcher unless opting anonymous |

## A.4 Safe Harbor (Authorized Good-Faith Research)

Good-faith security research conducted locally on your own builds or public repository source under this policy is welcomed and considered authorized. Avoid disruptive volumetric attacks or targeting unrelated third-party infrastructure.

## A.5 Scope & Out-of-Scope Rules

### In Scope
- `crates/chess-core/`, `crates/engine-host/`, `preview-web/`, `apps/desktop/`, `apps/android/` (including JNI C++ bridge and pack/PGN/FEN parsers).
- SHA-256 model/pack verification, SQLite WAL storage/quarantine, and CI release pipeline integrity.

### Out of Scope
- Theoretical advisories lacking reproducible security impact (e.g., missing headers on static offline local files without exploit path).
- Upstream vulnerabilities already fixed in pinned versions unless Levi's Castle bundles the vulnerable version.

### Bounty Program Status
This open-source repository does not offer a paid bug bounty program; verified valid reports receive public credit in release advisories upon request.

## A.6 Advisory Publication Format

Patched vulnerabilities are published via GitHub Security Advisories (`https://github.com/ogdrinkscoffee/Levi-s-Castle/security/advisories`) and summarized in [`README.md`](../README.md) §11 (`Changelog`).

---

# §B Internal Engineering Security Specification & Threat Model

## B.1 Security Design Principles

1. **Fail Closed by Default:** Ambiguous SHA-256 digests, mismatched byte lengths, invalid manifest JSON, or corrupt archives reject activation immediately (`RULE-09`).
2. **Offline-First Minimized Surface:** Zero account passwords, zero OAuth tokens, zero analytics SDKs, and `INTERNET` permission omitted in [`apps/android/app/src/main/AndroidManifest.xml`](../apps/android/app/src/main/AndroidManifest.xml).
3. **Zero Implicit Trust (`RULE-07`):** Treat every imported PGN, FEN, `.zip` pack, `.onnx` binary, and UCI output line as hostile untrusted input.
4. **Explicit Bounds Everywhere:** Enforce strict byte caps, ratio caps, entry limits, recursion depth caps, timeouts (`EngineTimeoutsConfig`), and query parameterization.
5. **Standard Cryptography Only:** Use OS CSPRNGs and vetted SHA-256 / BLAKE3 libraries (`blake3 >= 1.8.9`, Web `crypto.subtle.digest`, Android `MessageDigest`).
6. **Honest Security Posture:** Never mark unexecuted security scanners (`cargo audit`, `cargo deny`, `gitleaks`, `apksigner`) verified without observed exit code `0`.

## B.2 Asset Classification & Trust Boundaries

| Tier | Classification | Examples | Protection Requirement |
| :---: | :--- | :--- | :--- |
| **Tier 0** | Release Integrity Keys | Maintainer Android keystore, code-signing certs | Outside Git working tree; CI release secrets only |
| **Tier 1** | User Game & Study Data | Local SQLite DB, Android Room DB, browser study exports, local PGN/JSON files | Stays on user device (`0o600` file perms on native POSIX); zero silent telemetry egress; Android backup excluded (`data_extraction_rules.xml`) |
| **Tier 2** | Diagnostic Exports | Redacted runtime error summaries (`redact.rs`) | Paths stripped to `<HOME>`, zero raw secrets or sensitive filenames |
| **Tier 3** | Public Assets | `maia3-5m.fp16.onnx`, Stockfish 19 WASM/native, `assets/pieces/` SVGs | Verified against exact byte length + SHA-256 (`assets/models/manifest.json`) |

| Boundary ID | Crossing | Untrusted Side | Mandatory Gate Controls |
| :--- | :--- | :--- | :--- |
| `TB-01` | File / Text Import (PGN, FEN, `.onnx`, `.zip`) | External user/web downloads | Size caps, UTF-8/syntax bounds, magic-byte check, archive containment (`archive.rs`) |
| `TB-02` | UI ↔ Engine Worker / Native Core | Renderer / Worker messages | Typed contracts, `AbortSignal`, allowlisted commands only |
| `TB-03` | Host ↔ Local Filesystem & SQLite | Disk state, AV locks, symlinks | Canonical root check, `fs_atomic.rs`, parameterized queries, newer-schema fail-closed |
| `TB-04` | Browser Fallback Fetch (`preview-web` only) | Remote Hugging Face mirror when bundled `.onnx` absent | Allowlisted `https://` URL, reject `text/html` SPA fallback, strict `10,755,531` B + SHA-256 check |
| `TB-05` | Native Subprocess / JNI Engine Host | Stockfish 19 child process & ONNX Runtime | Argument array (`shell: false`), UCI line size cap, watchdog timeout, deterministic kill/drop |
| `TB-06` | Diagnostics & User Data Export | User-initiated bug reports & JSON/PGN exports | `redact.rs` sanitization before writing any log or diagnostic payload |
| `TB-07` | CI/CD & Dependency Intake | Crates, npm packages, Gradle artifacts, GitHub Actions | Lockfile pinning, `deny.toml`, CVE floors, immutable SHA-pinned Actions before CI launch |

## B.3 STRIDE Threat Model Matrix

| Threat ID | STRIDE | Threat Scenario | Boundary | Primary Control |
| :--- | :---: | :--- | :---: | :--- |
| `TH-001` | **T** | Zip-slip path traversal writes outside staging extract dir | `TB-01`/`TB-03` | Canonical containment check, reject `..`/abs/symlinks/NTFS ADS (`archive.rs`) |
| `TH-002` | **T** | Tampered or truncated `maia3-5m.fp16.onnx` / Stockfish asset loaded | `TB-01`/`TB-04` | Exact `expectedBytes` (`10,755,531` B) + SHA-256 match required fail-closed |
| `TH-003` | **T** | SQL injection via game IDs, opening names, or PGN tags | `TB-03` | Parameterized SQL statements exclusively (`rusqlite` / Room DAO) |
| `TH-004` | **T** | Command injection when launching desktop `stockfish` subprocess | `TB-05` | Direct `Command::new` arg-array (`shell: false`), path validation, stdin UCI allowlist |
| `TH-005` | **D** | Malicious nested PGN / zip-bomb / XML/SVG payload exhausts RAM or stack | `TB-01` | Iterative parser (depth cap), streamed decompression ratio/byte/entry caps |
| `TH-006` | **D** | Stalled UCI search or ONNX inference hangs worker thread forever | `TB-02`/`TB-05` | `EngineTimeoutsConfig` deadline + `AbortSignal` + worker termination/reboot |
| `TH-007` | **I** | Local home paths (`/Users/...`) leak in exported diagnostic bundles | `TB-06` | `redact.rs` scrubs OS usernames and filesystem prefixes before export |
| `TH-008` | **I** | Vite SPA serves `200 text/html` in place of missing `.onnx` binary | `TB-04` | Reject `text/html` MIME and HTML magic prefixes before caching or ORT load |
| `TH-009` | **E** | Vulnerable crate, zip parser, or npm dependency executes unsafe code | `TB-07` | Lockfiles + patched December 2026 security floors (§B.9.1) + `cargo audit` |
| `TH-010` | **T** | Android backup leaks private game history or unverified APK `.so` fails 16 KB boot | `TB-03`/`TB-07` | `data_extraction_rules.xml` restrictions + `verify_16kb_elf.sh` alignment check |

## B.4 Authentication & Session Lifecycle — `N/A` (`ADR-0004`)

> **Not Applicable:** Levi's Castle is strictly offline and single-player / local-device only (`ACT-049`). Zero user accounts, passwords, JWTs, OAuth flows, or remote auth servers exist.

## B.5 Secret & Credential Hygiene

- **Zero Secrets in Source:** Zero API keys, OAuth secrets, database URIs, or signing certificates belong in source control or client bundles.
- **Release Signing Keys:** Android release keystores and Desktop signing certificates are injected strictly in release CI/local signing steps outside Git.

## B.6 Input Validation, Deserialization & Archive Safety

### B.6.1 Canonical Validation Rules
- **FEN / SAN / PGN Codec:** Enforce hard byte limits before parsing, validate strict UTF-8, parse PGN variations iteratively (no unbounded recursion), reject impossible board states (missing kings, pawns on ranks 1/8, `> 1` king per side).
- **JSON Safety:** Reject malformed JSON and fail closed on unknown or mismatched manifest schema versions (`$schema_version != 1`).
- **Banned Deserializers:** Zero `eval()`, `new Function()`, raw SQL interpolation, or `shell: true` command spawning (`RULE-02`).

### B.6.2 Archive Safety Specification (`crates/engine-host/src/packs/archive.rs`)

Every imported `.zip` pack must pass all checks below inside a temporary staging directory before atomic activation:

| Threat / Check | Mandatory Enforcement Rule | Active Limit |
| :--- | :--- | :--- |
| **Zip-Slip / Path Traversal** | Canonicalize staging root; reject `..`, leading `/`/`\`, drive prefixes (`C:`), NUL bytes, trailing dots/spaces, NTFS ADS (`:`), and Windows reserved device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`). | Zero escapes |
| **Symlinks & Special Files** | Reject symlinks, hardlinks, FIFOs, sockets, devices; regular files and directories only. | `0` non-regular entries |
| **Case-Collision Entries** | Reject duplicate entries after Unicode normalization and case-folding. | `0` collisions |
| **Zip-Bomb Size & Ratio** | Count **actual streamed bytes written**; enforce entry cap, total uncompressed cap, compression ratio cap, and entry count cap. | Bounded per `ArchiveLimits` |
| **Header Consistency** | Enable `enforce_header_consistency(true)` on `zip` reader; reject encrypted or header-mismatched entries. | Exact match required |
| **SVG / XML / HTML Guards** | Reject unexpected HTML/XML/DTD text markup via magic-byte sniffing (`reject_text_markup_magic_bytes`). | Strict allowlist |

## B.7 CSP, IPC, Webview & Sandboxing Hardening

- **Desktop / Webview (`iced` / native):** No `eval` or arbitrary dynamic HTML injection; native engine communication uses typed Rust structs (`crates/engine-host`).
- **Browser (`preview-web`):** Runs without `COOP`/`COEP` headers using single-threaded ONNX Runtime (`numThreads = 1`, `proxy = false`) and a classic Stockfish 19 UCI Web Worker. Never inject untrusted PGN comments via `innerHTML` or `dangerouslySetInnerHTML`.
- **Android JNI Bridge (`apps/android/app/src/main/cpp/`):** Built with CMake + NDK `r28+` flexible 16 KB page alignment; strictly bounds input buffers and validates moves in Kotlin/Rust core.

## B.8 Cryptography Standards & Integrity Verification

| Purpose | Approved Standard | Prohibited |
| :--- | :--- | :--- |
| Model & Pack Verification | `SHA-256` (Web `crypto.subtle.digest`, Rust `sha2`, Kotlin `MessageDigest`) + `BLAKE3` (`blake3 >= 1.8.9`) | `MD5`, `SHA-1`, accepting files without digest check |
| CSPRNG | OS CSPRNG (`getrandom`, `crypto.getRandomValues`) | Predictable timestamps for cryptographic uses |
| Transport (`preview-web` optional model fallback) | `HTTPS` (`TLS 1.2+` / `1.3`) | Plain `http://` model downloads or disabled TLS verification |

## B.9 Supply-Chain Security & Dependency Floor Auditing

### B.9.1 Verified December 2026 Security Floors

Enforce these minimum patched dependency floors when present in lockfiles (verification remains `Unverified` where `cargo audit` / `npm audit` could not run offline):

| Package / Runtime | Required Floor | Mandatory Guard |
| :--- | :--- | :--- |
| `zip` *(Rust)* | `>= 9.0.5` | Enable `enforce_header_consistency(true)` + bomb/ratio/symlink/ADS caps (`§B.6.2`) |
| `rusqlite` / `libsqlite3-sys` *(Rust)* | `rusqlite >= 0.41` / `libsqlite3-sys >= 0.39.0` | Parameterized SQL only; WAL mode + integrity `quick_check` |
| `blake3` *(Rust)* | `>= 1.8.9` | Atomic commit / content integrity verification |
| `quick-xml` *(if used)* | `>= 0.41.0` | Reject DTD/XXE |
| `DOMPurify` *(if HTML sanitization used)* | `>= 3.5.2` | Never pass raw untrusted strings to DOM sinks |

### B.9.2 Remote UI Component Registries — `N/A` (`ADR-0004`, `ACT-057`)

> **Not Applicable:** Levi's Castle does not use `components.json` or any remote UI component registry; all parlor UI primitives in `preview-web/`, `apps/desktop/`, and `apps/android/` are authored directly inside the repository.

## B.10 Logging Redaction & Safe Error Output

- Never log local OS usernames or full home directory paths in exported diagnostics (`crates/engine-host/src/redact.rs` replaces paths with `<HOME>`).
- Never render raw error codes (`Blocked (Manual)`), audit tags, internal file paths, or stack traces in player-facing screens (`preview-web/src/`, `apps/desktop/src/legal_texts.rs`, `apps/android/.../LegalNotices.kt`).

## B.11 Security CI Gates & Verification Status

| Gate | Command | Current Status | Notes |
| :--- | :--- | :---: | :--- |
| Docs, manifest & WCAG check | `python3 scripts/check_docs.py` | Runnable locally | Checks broken links, banned leaks, TOML, JSON manifest, WCAG contrast |
| Rust dependency & CVE audit | `cargo deny check advisories bans licenses sources && cargo audit` | `Unverified` | Requires native Rust toolchain + advisory DB |
| Rust unit, integration & fuzz smoke | `cargo test --workspace` | `Unverified` | Requires native `rustc`/`cargo` |
| Android 16 KB ELF alignment | `./scripts/verify_16kb_elf.sh <apk>` | `Unverified` | Requires compiled APK (`readelf`, `zipalign`) |
| Secret scanning | `gitleaks detect` | `Unverified` | Run locally or in CI prior to public release |

## B.12 Security Incident Response Playbook

1. **Contain:** Disable compromised model download mirror or pull affected release artifact/tag immediately.
2. **Fix & Regress Test:** Patch root cause with a deterministic failing-before-fix test.
3. **Notify & Advise:** Publish coordinated GitHub Security Advisory (§A.6) and update [`README.md`](../README.md) §11 (`Changelog`).

## B.13 Multi-Lens Security Review Checklist
- [ ] New trust boundaries documented in §B.2 and §B.3.
- [ ] Zero `eval()`, `new Function()`, raw SQL interpolation, or `shell: true`.
- [ ] Model/archive imports verify exact byte size + SHA-256 and pass containment guards (§B.6.2).
- [ ] Zero secrets, keystores, or raw user paths in logs or exported UI notices.
- [ ] Security checks executed or logged honestly as `Unverified`.

---

# §C Privacy, Data Governance & Runtime Permissions

> **Local-First Guarantee:** Levi's Castle is completely offline and account-free. No analytics, telemetry servers, advertising SDKs, cloud databases, or crash uploaders exist anywhere in the codebase.

## C.1 Privacy-by-Design Principles

1. **Zero Telemetry & Zero Tracking:** Zero analytics events, behavioral tracking, third-party ad networks, or remote logging endpoints.
2. **On-Device Storage Only:** Games, clocks, opening repertoire statistics, study notebooks, and settings stay strictly inside browser storage (`preview-web/`), local SQLite (`crates/engine-host` / Desktop), or local Android Room (`apps/android/`).
3. **User Control & Erasure (`FR-009` / `FR-012`):** Players can export local games/studies as `.pgn` / `.json` and erase all local app data with explicit confirmation in Settings.

## C.2 Local Data Inventory Register

| Data Category | Concrete Examples | Storage Location | Telemetry / Cloud Upload? | User Export & Delete? |
| :--- | :--- | :--- | :---: | :---: |
| Saved Games & History | Moves, PGN headers, engine evaluations, timestamps | Browser `localStorage` / SQLite WAL / Android Room | **No** (`0` network egress) | Yes (Export PGN / Erase All Local Data) |
| Training & Study Progress | Puzzle rating (Glicko-2), opening spaced repetition (SM-2 lite), custom study chapters | Browser `localStorage` / SQLite WAL / Android Room | **No** | Yes |
| App Preferences | Theme (`Dark` / `Light` / `AMOLED`), piece style, board orientation, Low Battery / Reduced Motion, haptic profile | Browser `localStorage` / SQLite WAL / Android Room | **No** | Yes |
| Cached Offline AI Assets | `maia3-5m.fp16.onnx` (`10,755,531` B), Stockfish 19 WASM | Browser Cache API / local app data pack folder | **No** *(optional read-only download of verified public weights in web preview if unbundled)* | Yes (Clear cache / Delete pack) |

## C.3 Privacy Contact & Inquiries

- Privacy questions and deletion assistance contact: **`TBD before public release`** *(note: because zero remote servers store player data, clearing app storage or using in-app **Erase All Local Data** deletes 100% of stored user data immediately).*

## C.4 Runtime Permissions Justification Matrix (`C.11`)

| Permission / Capability | Target | Why It Is Needed | Required or Optional? |
| :--- | :--- | :--- | :--- |
| **Browser Storage / Cache API** | `preview-web` | Persist games, studies, preferences, and cached Maia-3 / Stockfish engine assets offline | Required for persistence |
| **Local App Data Directory** | `apps/desktop`, `crates/engine-host` | Store local SQLite database, rolling backups, quarantine copies, and PGN exports | Required (core) |
| **Storage Access Framework (Document Picker)** | `apps/android` | User-initiated PGN / JSON import & export without broad storage permissions | Optional (on user action) |
| **Vibration (`VIBRATE`)** | `apps/android` | Tactile move/capture/check haptic profiles (respects user toggle & Low Battery) | Optional |
| **Wake Lock (`WAKE_LOCK` / Keep Screen On)** | `apps/android` | Keeps screen awake during over-the-board Tabletop Clock sessions | Optional (active during clock tool only) |
| **`INTERNET` Permission** | `apps/android` | **Omitted completely** — verified offline Android APK (`scripts/check_docs.py`) | **None (not declared)** |

---

# §D Third-Party License Compliance & Intake Policy (`AGPL-3.0-or-later`)

> **Verbatim Texts & Attribution Inventory:** Full license text lives at [`LICENSE`](../LICENSE) (`AGPL-3.0-or-later`). Full component copyright notices, corresponding source URLs, and verbatim GPL-3.0 text live in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) and [`README.md`](../README.md) §10.

## D.1 SPDX License Policy Matrix (`deny.toml`)

Per [`docs/adr/0002-agpl3-licensing-and-ios-deferral.md`](adr/0002-agpl3-licensing-and-ios-deferral.md), Levi's Castle is licensed under **`AGPL-3.0-or-later`**:

| Tier | Policy | Allowed / Blocked SPDX Identifiers | Engineering Action |
| :---: | :--- | :--- | :--- |
| **Permissive & AGPLv3-Compatible Copyleft (`Allowlisted`)** | Permitted with notice preservation | `AGPL-3.0-or-later`, `GPL-3.0-or-later`, `MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`, `MPL-2.0`, `OFL-1.1`, `CC0-1.0`, `Unicode-3.0` | Preserve notices in `THIRD_PARTY_NOTICES.md` |
| **Incompatible / Proprietary / Ambiguous (`Denied`)** | **Rejected by `deny.toml`** | `GPL-3.0-only`, `SSPL-1.0`, `BUSL-1.1`, `CC-BY-NC-*`, `UNKNOWN` / `NOASSERTION` | CI / `cargo deny check licenses` blocks merge |

*Why `GPL-3.0-only` is denied:* `GPL-3.0-only` lacks the `-or-later` clause needed for seamless combination under `AGPL-3.0-or-later`, whereas `shakmaty` (`GPL-3.0-or-later`) and **Stockfish 19** (`GPL-3.0-or-later`) are explicitly compatible.

## D.2 Engine, Weight & Asset Compliance Notes

- **Levi's Castle Application & Shared Core:** Licensed under **`AGPL-3.0-or-later`** ([`LICENSE`](../LICENSE)).
- **Maia-3 `5m` fp16 (`maia3-5m.fp16.onnx`):** Upstream weights (`bqrio/maia3-onnx` / `CSSLab/maia-chess`) are **`AGPL-3.0`**, matching Levi's Castle's own `AGPL-3.0-or-later` license! Exact byte size (`10,755,531` B) and SHA-256 (`ca22fc3031975932e693f9758149302efc177749165443ed52de828add8864fa`) are pinned fail-closed in [`assets/models/manifest.json`](../assets/models/manifest.json).
- **Stockfish 19 (`stockfish-19-lite-single` JS/WASM & C++ native):** **`GPL-3.0-or-later`**. Runs isolated in a classic UCI Web Worker in `preview-web/` and over C++ JNI / UCI subprocess on native targets, with corresponding source offers documented in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) and served at `preview-web/public/licenses/GPL-3.0.txt`.
- **ONNX Runtime (`onnxruntime-web`, `ort`, `onnxruntime-android`):** **`MIT`**.
- **Staunton Chess Pieces (`assets/pieces/crescent-staunton/`):** Derived from Colin M. L. Burnett's `cburnett` SVG pieces (`GPL-2.0-or-later` / `CC-BY-SA-3.0` via Wikipedia), adapted with crescent finials in place of crosses.

## D.3 Dependency Intake Checklist
Before adding any new crate, npm dependency, or Gradle artifact:
1. Verify exact upstream package spelling and repository URL (`AGENTS.md` §6.2 anti-slopsquatting).
2. Read the exact upstream `LICENSE` file at the pinned version tag.
3. Confirm SPDX compatibility in [`deny.toml`](../deny.toml) (zero `GPL-3.0-only`, zero `NC` / proprietary viral clauses).
4. Record attribution and corresponding source links in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) and [`README.md`](../README.md) §10.

## D.4 License Verification Status Ledger

| Check | Exact Command / Artifact | Status | Notes |
| :--- | :--- | :---: | :--- |
| Root License File | `/LICENSE` (`AGPL-3.0-or-later`, `34,523` B, verbatim FSF text) | `Verified (Present)` | Fetched verbatim from `gnu.org/licenses/agpl-3.0.txt` |
| Third-Party Notices & In-App Parity | `THIRD_PARTY_NOTICES.md`, `apps/desktop/src/legal_texts.rs`, `apps/android/.../LegalNotices.kt`, `preview-web/src/components/AboutModal.tsx` | `Verified (Synced)` | Document Stockfish 19, Maia-3 `5m` fp16, `cburnett` pieces, ONNX Runtime, and dependencies |
| `deny.toml` Policy Gate | `python3 scripts/check_docs.py` | `Verified (Pass)` | Confirms `AGPL-3.0-or-later` allowed and `GPL-3.0-only` excluded |
| Automated Crate License & CVE Audit | `cargo deny check advisories bans licenses sources && cargo audit` | `Unverified` | Requires native Rust toolchain & advisory DB |
| SBOM Generation (`CycloneDX` / `SPDX`) | Release workflow SBOM step | `Unverified` | Run on tagged release CI |
