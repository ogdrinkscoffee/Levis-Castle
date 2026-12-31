# AGENTS.md — Autonomous & Human Engineering Operating Contract

> **Scope:** Authoritative operational contract for AI coding agents, automated refactorers, and human contributors operating inside **Levi's Castle**.
> **Precedence:** Explicit maintainer instructions in the active task override conventions here, except for **Hard Rules (`RULE-01` through `RULE-14`)**, which require an explicit, recorded security/architecture waiver (`ADR` using `docs/WORKFLOW_AND_TESTING.md` §8) before deviation.
> **Canonical 5-File Suite:** Operating rules → `AGENTS.md` *(this file)* · Setup, scripts, support, notices & changelog → `README.md` · Product, architecture, UI, persistence & engine spec → `docs/SPEC.md` · Security disclosure, threat model, privacy & license compliance → `docs/SECURITY_AND_COMPLIANCE.md` · Contributing, templates, CoC, testing, deployment, handoff, glossary, ADR & prompt playbook → `docs/WORKFLOW_AND_TESTING.md`.
> **Thin Tool Pointer Notes (Do Not Duplicate Rules Elsewhere):** Keep tool-specific entry files (`GEMINI.md`, etc.) as thin pointers referencing **`AGENTS.md`** as the single source of truth; never maintain duplicate prose rules inside them.

---

## 1. Repository Configuration & Session Boot Protocol

Do **not** invent repository values or capabilities. Discover verified project facts from `Cargo.toml`, `package.json`, `assets/models/manifest.json`, `design-tokens.tokens.json`, and `docs/WORKFLOW_AND_TESTING.md` §6.

| Token / Attribute | Authoritative Value for Levi's Castle | Source |
| :--- | :--- | :--- |
| Product / Repo Name | **Levi's Castle** (`Levi-s-Castle`) | `README.md`, `Cargo.toml`, `package.json` |
| Repository URL | `https://github.com/ogdrinkscoffee/Levi-s-Castle` (`TBD before public release` if remote changes) | `docs/TUTORIAL.md`, repo config |
| Default Branch | `main` | Git configuration |
| License | `AGPL-3.0-or-later` (`LICENSE` at repo root; `GPL-3.0-only` banned) | `LICENSE`, `deny.toml`, `docs/adr/0002-agpl3-licensing-and-ios-deferral.md` |
| Primary Languages & Toolchains | Rust (`rust-toolchain.toml`, workspace edition 2021) · TypeScript / React 19 / Vite 6 (`preview-web/`) · Kotlin / Jetpack Compose + JNI C++ (`apps/android/`) | `Cargo.toml`, `package.json`, `apps/android/app/build.gradle.kts` |
| Package Managers | Cargo (`Cargo.lock` on native build host) · npm (`package-lock.json`) · Gradle (`gradle/wrapper/`) | Root / `apps/android/` |
| Active Targets | Browser (`preview-web/`) · Shared Rust Core (`crates/chess-core/`, `crates/engine-host/`) · Desktop (`apps/desktop/`) · Android (`apps/android/`, `arm64-v8a`, 16 KB ELF aligned; iOS deferred) | `Cargo.toml`, `docs/SPEC.md` §1.6, `docs/adr/0002-agpl3-licensing-and-ios-deferral.md` |

### 1.1 Session-Start Loading Order (Keep Context Lean)
1. Read **`AGENTS.md`** completely (this contract: `RULE-01..14`, edit zones, command contract, doc-sync triggers, Honest Verification Ledger).
2. Read the live session handoff baton (`docs/WORKFLOW_AND_TESTING.md` §6) before planning or editing to verify branch, active constraints, and next concrete work.
3. Load **only** the task-relevant sections on demand:
   - Requirements / NFR budgets, layers / state machines / FFI / zero-CLS, design tokens, SQLite/Room persistence, or engine/pack architecture → `docs/SPEC.md`
   - Public disclosure, STRIDE threat model, parser/archive/JNI hardening, privacy/DSRs, or license compliance → `docs/SECURITY_AND_COMPLIANCE.md`
   - Contributing, PR/issue templates, CoC, testing/fault/fuzz/matrix, deployment/rollback/SRE, handoff, glossary, ADR template, or prompt playbook → `docs/WORKFLOW_AND_TESTING.md`
   - Setup, env vars, scripts, support routing, attribution notices & changelog → `README.md`
4. **Workspace Hygiene Rules:** Plan before mutating across `> 2` files; verify manifests before guessing; never read, print, or commit keystores, signing keys, or credential files; keep release keys outside the working tree.
5. **Mandatory Session Boot Check (4 Items):** Before generating code or files in a fresh session, briefly confirm: (1) **Active Project** (`Levi's Castle`), (2) **Execution Environment** (browser sandbox, native Rust/Desktop host, Android SDK/NDK host, or CI), (3) **Target Deliverable**, and (4) **Verification Access** (what can run now vs. `Unverified` ledger).
6. **Two-Strike Stop-Loss:** After **2 failed attempts** on the same check or fix, STOP patching and diagnose root cause before a third attempt.

---

## 2. Hard Non-Negotiable Rules (`RULE-01` through `RULE-14`)

Violating any rule below is a merge blocker regardless of whether tests appear green.

| Rule ID | Mandate | Enforcement Basis |
| :--- | :--- | :--- |
| `RULE-01` | **Zero Silent Failures:** No empty `catch {}`, no swallowed errors (`let _ = ...`, `.catch(() => {})`, `except: pass`, `_ = err`), and no returning default values to hide I/O, parsing, or validation failures. | Lint + Review + `docs/WORKFLOW_AND_TESTING.md` §4 |
| `RULE-02` | **Zero Dynamic Code Execution:** Never introduce `eval()`, `new Function()`, dynamic `import()` of untrusted strings, `exec` with interpolated shells, unsafe deserializers (`pickle.loads`, `yaml.load`), or raw SQL string concatenation. | SAST + `docs/SECURITY_AND_COMPLIANCE.md` §B |
| `RULE-03` | **Zero Fake Mocks in Live Code:** Never ship hardcoded stub data, fake success responses, fake ONNX inference, fake puzzles/openings, or mock clients inside production modules. Test doubles live strictly under test directories (`crates/*/tests/`, `preview-web/src/core/*.test.ts`, `apps/android/app/src/test/`). | Review + Build Guard |
| `RULE-04` | **Atomic File Writes:** Any write that mutates persistent config, state, exports, cache metadata, or database/pack artifacts on native targets must write to a sibling temporary file, flush/fsync, atomically rename into place (`fs_atomic.rs`), fsync parent dir where supported, and clean up temp artifacts on error. | Code Review + Fault Tests |
| `RULE-05` | **Explicit Timeouts & Bounded Retries:** Every network fetch, UCI subprocess, IPC/FFI call, database query, and lock acquisition must carry an explicit timeout/deadline (`EngineTimeoutsConfig` / `AbortController`) and cancellation handle. Retries must be bounded, allowlisted to transient failures only, use exponential backoff with jitter, and respect abort signals. | Static Audit + `docs/SPEC.md` §2 & §8 |
| `RULE-06` | **Deterministic Disposal & Teardown:** Every acquired handle, file descriptor, timer, event listener, Web Worker, ONNX session/tensor, child process, DB connection, and object URL must be deterministically released in `finally` / `Drop` / `Closeable` / unmount cleanup paths. | Soak Tests + Review |
| `RULE-07` | **Strict Input & Archive Validation:** Treat every external input, FEN/PGN/UCI line, ONNX model file, manifest, URL, and archive as hostile. Enforce schema allowlists, bounds, canonical path containment (zip-slip defense), decompression caps (zip-bomb defense), header/magic-byte consistency, SHA-256 verification, and HTML/SVG allowlist sanitization. | `docs/SECURITY_AND_COMPLIANCE.md` §B.6 + Fuzz Tests |
| `RULE-08` | **Strict Separation of Concerns & Domain Isolation:** Respect module dependency layers (`docs/SPEC.md` §2.3). Keep `crates/chess-core/` and `preview-web/src/core/` pure (zero DOM, FS, or network imports); keep chess board strictly 2D with crescent-finial Kings (`DESIGN.md`); keep the app strictly local-first with zero cloud telemetry or tracking. | Boundary Review |
| `RULE-09` | **Fail Closed on Security & Integrity:** When SHA-256 verification, byte-count checks, license validation, schema validation, archive inspection, or config parsing fails or is ambiguous, deny activation and abort safely rather than falling back silently. | `docs/SECURITY_AND_COMPLIANCE.md` §B |
| `RULE-10` | **Zero Unrequested Scope Creep:** Keep diffs minimal and tightly scoped to the task. Never silently reformat unrelated files, upgrade unrelated dependencies, rename public APIs, delete failing tests, or loosen compiler/lint strictness. | Diff Audit |
| `RULE-11` | **No Secrets or PII in Code/Logs:** Never commit credentials, keystores, signing keys, tokens, or real user data. Apply centralized log redaction (`redact.rs`) before writing any diagnostic output. | Secret Scan + `docs/SECURITY_AND_COMPLIANCE.md` §C |
| `RULE-12` | **Doc-Sync Is Part of Done:** Behavior, API, schema, security, test, manifest, or UI contract changes are incomplete until every impacted doc listed in §8 is updated in the same change set. | PR Gate |
| `RULE-13` | **Honest Verification Ledger:** Never claim a build, test, lint, scan, signature, or runtime check passed unless you actually executed it in the current revision and observed exit code `0`. Label every unexecuted check explicitly as `Unverified` with the exact command required to run it. | PR Template + §10 |
| `RULE-14` | **Zero-CLS UI Contract:** Any UI change affecting loading, hydration, async board/eval surfaces, lists, or error surfaces must reserve layout geometry up front and obey `docs/SPEC.md` §2.9 & §3. | Visual/CLS Check |

---

## 3. Repository Navigation Map & Edit Zones

```text
Levi-s-Castle/
├── AGENTS.md                         # This file — agent & engineering contract
├── GEMINI.md                         # Thin pointer referencing AGENTS.md & canonical docs
├── README.md                         # Setup, matrix, env, scripts, support, notices, changelog
├── LICENSE                           # GNU Affero General Public License v3.0 (AGPL-3.0-or-later)
├── THIRD_PARTY_NOTICES.md            # Stockfish 19 (GPL-3.0), Maia-3 (AGPL-3.0), cburnett, crate/APK/npm notices
├── DESIGN.md                         # Parlor light/dark design system, typography & 2D piece rules
├── design-tokens.tokens.json         # W3C DTCG 2025.10 semantic/primitive tokens + move tiers
├── chess.md                          # Levi's Castle PRD & 16 locked P0 player flows
├── IMPLEMENTATION_PLAN.md            # Spec activation registry (ACT-001..ACT-112) & milestones
├── Cargo.toml / deny.toml            # Rust workspace (chess-core, engine-host, apps/desktop) + SPDX allowlist
├── package.json / vite.config.ts     # preview-web TypeScript / React / Vite build config
├── assets/
│   ├── models/manifest.json          # Fail-closed Maia-3 manifest (maia3_5m_fp16 / 10,755,531 B)
│   ├── pieces/crescent-staunton/     # 12 cburnett-derived SVG piece sets (crescent-finial Kings)
│   └── icons/                        # Master parlor castle icon SVG & adaptive icon notes
├── crates/
│   ├── chess-core/                   # Layer 0-1: pure Rust chess rules, FEN/SAN/PGN codec, clocks, review, Glicko-2, UniFFI seam
│   └── engine-host/                  # Layer 2-3: fs_atomic, redacted logs, SQLite, fail-closed packs, Stockfish 19 & Maia-3 host
├── preview-web/
│   ├── public/                       # Static engine packs (stockfish-19/, maia3/maia3-5m.fp16.onnx, licenses/GPL-3.0.txt)
│   └── src/
│       ├── core/                     # Layer 0-1: pure TS rules, FEN/PGN, clock, review, opening explorer, studies, unit tests
│       ├── adapters/                 # Layer 3: storage, Stockfish 19 worker client, Maia-3 ORT worker, pack caching
│       ├── components/               # Layer 4: ParlorBoard, GameView, ReviewView, DrillsView, StudiesView, Settings, Modals
│       └── App.tsx                   # Composition root & responsive 5-band parlor shell
├── apps/
│   ├── desktop/                      # Layer 4: native desktop Rust + iced 0.14.0 shell
│   └── android/                      # Layer 4 + JNI: Kotlin / Jetpack Compose Material 3 shell + C++ Stockfish JNI bridge
├── scripts/                          # check_docs.py, download_models.py, verify_16kb_elf.sh, verify_desktop_release.py
├── .github/                          # PR/issue templates + SHA-pending CI & release workflows
└── docs/
    ├── SPEC.md                       # Requirements, architecture, tokens, SQLite/Room storage & engine specs
    ├── SECURITY_AND_COMPLIANCE.md    # Vulnerability disclosure, STRIDE model, privacy & license compliance
    ├── WORKFLOW_AND_TESTING.md       # Contributing, templates, CoC, tests, deploy, handoff, glossary, ADR, playbook
    ├── RESPONSIVE_LAYOUT.md          # Breakpoints, DPI scaling, panes & viewport matrix
    ├── TUTORIAL.md                   # Bootstrap methodology history & validation walkthrough
    └── adr/                          # Architecture Decision Records (0000..0004)
```

| Zone / Path | Access Policy | Rules |
| :--- | :--- | :--- |
| `crates/chess-core/` & `preview-web/src/core/` | Editable | Pure domain logic only. Zero DOM, FS, network, or raw UI toolkit imports (`RULE-08`). |
| `crates/engine-host/` | Editable | Local I/O, atomic FS (`fs_atomic.rs`), SQLite (`rusqlite`), fail-closed ZIP/pack loader, UCI/ONNX hosts. Enforce timeouts and sanitization. |
| `preview-web/src/adapters/` & `preview-web/src/workers/` | Editable | Web Worker / ONNX / storage adapters; keep `COOP`/`COEP` unnecessary (`numThreads = 1`) and respect Cache API integrity. |
| `preview-web/src/components/`, `apps/desktop/src/`, `apps/android/` | Editable | Presentation + layout-locked loading states. Never bypass validation or leak technical/dev banners into player views. Strictly 2D boards and crescent-finial Kings. |
| `assets/models/manifest.json` & `assets/pieces/` | Restricted | Fail-closed SHA-256 + exact byte lengths; never enable unverified weights or add cross finials. |
| `Cargo.toml`, `deny.toml`, `package-lock.json`, Gradle build files | Restricted | Modify only when task explicitly requires adding/updating a dependency; preserve `AGPL-3.0-or-later` / `GPL-3.0-only` denial in `deny.toml`. |
| `dist/`, `target/`, `apps/android/app/build/` | Read-only | Generated build outputs; never hand-edit generated files. |
| `.github/workflows/` | Restricted | Replace manual 40-char commit SHA markers before CI activation; keep `permissions: read-all` default. |
| `docs/SECURITY_AND_COMPLIANCE.md` | Sync-required | Update on any parser, IPC/JNI, crypto, manifest, dependency floor, privacy, or disclosure change. |

---

## 4. Build, Test, Lint & Verification Command Contract

Run commands strictly from the repository root (`Levi-s-Castle`). If a command requires missing SDKs, toolchains (`rustc`/`cargo`/`gradle`/Android NDK), credentials, or network access, mark it `Unverified` rather than faking or bypassing it.

| Logical Action | Concrete Command | Side Effects | Timeout Budget | When Mandatory |
| :--- | :--- | :--- | :--- | :--- |
| Docs, manifest & WCAG check | `python3 scripts/check_docs.py` | Read-only | `60s` | Every doc, manifest, token, or config edit |
| Web install (frozen) | `npm ci` | Mutates `node_modules/` | `180s` | Fresh checkout or lockfile change |
| Web typecheck / lint | `npm run lint` (`tsc --noEmit`) | Read-only | `120s` | Every `preview-web/` edit |
| Web unit tests | `npx tsx --test preview-web/src/core/chessEngine.test.ts preview-web/src/core/reviewAndTraining.test.ts preview-web/src/core/phase6Features.test.ts` | Read-only | `120s` | Every `preview-web/` edit |
| Web production build | `npm run build` (`vite build`) | Writes `dist/` | `180s` | Any `preview-web/` UI/config/build edit |
| Rust format check | `cargo fmt --all -- --check` | Read-only | `60s` | Any `.rs` edit (requires `cargo` + `rustfmt`) |
| Rust clippy lint | `cargo clippy --workspace --all-targets -- -D warnings` | Compiles check targets | `300s` | Any `.rs` edit (requires Rust toolchain) |
| Rust workspace tests | `cargo test --workspace` | Temp SQLite/FS tests | `600s` | Any `crates/` or `apps/desktop/` edit |
| Rust license & CVE audit | `cargo deny check advisories bans licenses sources && cargo audit` | Read-only / advisory DB | `180s` | Any `Cargo.toml` / `Cargo.lock` / `deny.toml` edit |
| Desktop release verification | `python3 scripts/verify_desktop_release.py` | Read-only check | `120s` | Desktop release packaging |
| Android unit tests & release APK | `cd apps/android && ./gradlew testReleaseUnitTest assembleRelease` | Writes `apps/android/app/build/` | `600s` | Any `apps/android/` change (requires JDK 17 + Android SDK/NDK r28+) |
| Android 16 KB ELF gate | `./scripts/verify_16kb_elf.sh apps/android/app/build/outputs/apk/release/app-release.apk` | Read-only | `120s` | Any native C++/Rust `.so` or Gradle packaging edit |

### 4.1 Command Execution Rules
1. Never wrap failing commands in `|| true`, `2>/dev/null`, or exit-code masking scripts.
2. Capture and inspect the real exit code and final error/summary output.
3. Never run destructive commands (`rm -rf` outside verified temp dirs, `git reset --hard`, `git push --force`) without explicit human approval.
4. Keep commands reproducible across shells; cite exact flags used when recording results in the Verification Ledger.

### 4.2 Agent Tool & Command Safety Matrix

Configure matching deny/ask rules inside your agent runner's settings file — **prose alone is not a security barrier**.

| Category | Examples | Recommended Agent Policy |
| :--- | :--- | :---: |
| **Safe Read-Only Inspection** | `git status`, `git diff`, `git log`, file reads inside repo (excl. keystores/signing keys), `python3 scripts/check_docs.py`, `npm run lint` | **Auto-Allow** |
| **Bounded Local Verification** | `npx tsx --test ...`, `npm run build`, `cargo test --workspace`, `cargo check` (ephemeral temp dirs only) | **Auto-Allow** |
| **State-Mutating / External / Installs** | `npm install`, `cargo update`, `git commit`, `git push`, creating PRs/issues, outbound model downloads | **Ask First** (human confirms exact command) |
| **Destructive / Privileged / Secret-Touching** | `rm -rf` outside verified temp dir, `git push --force`, `git reset --hard`, reading signing keys/keystores, bypassing hooks (`--no-verify`), disabling TLS verify (`-k`) | **DENY** |

---

## 5. Multi-Language Forbidden Patterns vs. Required Patterns

### 5.1 Swallowed Exceptions & I/O Errors (`RULE-01`)

**TypeScript / JavaScript:**
```ts
// FORBIDDEN: hides corrupt state, permission errors, and bugs
try {
  const raw = localStorage.getItem("levis-castle-state");
  return JSON.parse(raw ?? "{}");
} catch {}
return {};

// REQUIRED: explicit classification, redacted logging, fail-closed propagation or safe recovery notice
try {
  const raw = localStorage.getItem("levis-castle-state");
  return raw ? parsePersistedState(JSON.parse(raw)) : defaultState();
} catch (err: unknown) {
  throw new AppError({
    code: "STORAGE_CORRUPT",
    category: "storage",
    message: "Saved chess data could not be read cleanly.",
    retryable: false,
    traceId,
    cause: err,
  });
}
```

**Rust:**
```rust
// FORBIDDEN: silently discards write failure and risks partial/missing state
let _ = std::fs::write(&path, &bytes);

// REQUIRED: propagate structured error with operation context via fs_atomic
crate::fs_atomic::write_bytes_atomic(&path, &bytes)
    .map_err(|source| HostError::with_source(HostErrorCode::AtomicWriteFailed, "workspace_state", source))?;
```

**Kotlin:**
```kotlin
// FORBIDDEN: silently returns empty state on SHA-256 / IO exception
runCatching { sha256(file) }.getOrNull()

// REQUIRED: explicit typed error returned across engine/pack boundary
try {
    verifyPackDigestOrThrow(file, expectedSha256, expectedBytes)
} catch (err: IOException) {
    return PackResult.Failure(code = "PACK_IO_FAILED", retryable = true, cause = err)
}
```

### 5.2 Dynamic Code Execution, Shell & SQL Safety (`RULE-02`, `RULE-07`)
```ts
// FORBIDDEN: arbitrary code execution + shell injection + SQL injection
const fn = new Function("ctx", userInput);
exec(`stockfish ${userPath}`);
db.query(`SELECT * FROM games WHERE id = '${id}'`);

// REQUIRED: declarative parser/allowlist, arg-array exec with shell:false, parameterized SQL
const parsed = parseSafeMoveInput(userInput);
await execFileAsync(STOCKFISH_BIN, ["--", validatedPath], {
  shell: false,
  timeout: 10_000,
  signal: abortController.signal,
});
// In crates/engine-host SQLite queries: bound params?1, ?2 exclusively
```

### 5.3 Fake Mocks in Live Production Paths (`RULE-03`)
```ts
// FORBIDDEN: fake ONNX or verification bypass shipped in live engine path
export async function verifyModelChecksum(): Promise<boolean> {
  return true; // silent bypass
}

// REQUIRED: real fail-closed digest + byte-length verification; test doubles stay in test files only
export async function verifyModelChecksum(bytes: Uint8Array, expectedSha256: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/i.test(expectedSha256)) return false;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(digest) === expectedSha256.toLowerCase();
}
```

### 5.4 Non-Atomic Writes (`RULE-04`, `RULE-06`)
- Persistent native files in `crates/engine-host/src/fs_atomic.rs` write to a sibling `.tmp` file with restrictive flags (`O_EXCL` / `0o600`), flush (`sync_all()`), close, atomically `rename` (with bounded 3x retry for transient Windows indexer locks), and clean up temporary artifacts on any failure.

### 5.5 Missing Timeouts, Unbounded Retries & Leaked Handles (`RULE-05`, `RULE-06`)
- Every engine request (`stockfish` UCI, ONNX inference, remote model fetch) passes an explicit timeout (`EngineTimeoutsConfig` / `AbortController`) and disposes timers, `Worker` instances, `ort.Tensor` buffers (`try ... finally { tensor.dispose(); }`), and blob URLs cleanly across success, error, and cancellation exits.

### 5.6 Unsafe Path & Archive Handling (`RULE-07`, `RULE-08`)
- Resolve `rootReal` once; reject absolute paths, drive prefixes, `..` segments, NUL bytes, trailing dots/spaces, NTFS ADS (`:`), Windows reserved basenames (`CON`, `PRN`, `AUX`, `NUL`, `COM1–9`, `LPT1–9`), symlinks, hardlinks, FIFOs, and duplicate case-folded entries; enforce central-directory header consistency plus streamed byte/ratio/entry caps (`crates/engine-host/src/packs/archive.rs`).

---

## 6. Change Scoping, Execution Loops & Anti-Slopsquatting Protocol

### 6.1 Eight-Step Execution Sequence
1. **Discover:** Read target files, callers, tests, and relevant spec sections. Reuse existing helpers.
2. **Plan:** Define minimal file touch list, invariants, failure modes, edge cases, and verification commands. Confirm layer direction (`docs/SPEC.md` §2.3).
3. **Implement:** Write focused, cohesive changes obeying `RULE-01..14`.
4. **Add/Update Tests:** Failing-before-fix regression test for bugs (`test_reg_<issue_id>_...`); deterministic branch/error tests for new logic (`docs/WORKFLOW_AND_TESTING.md` §4).
5. **Sync Documentation:** Update every doc triggered in §8 in the same change set.
6. **Verify Honestly:** Execute applicable commands from §4.
7. **Self-Review (Multi-Lens):** Run §9 convergence triage before handoff.
8. **Report:** Emit concise diff summary, assumptions, executed output summary, and the `Unverified` Ledger (§10).

*Explicitly Forbidden:* Deleting/skipping (`.skip`/`#[ignore]`) or weakening failing tests; global `# eslint-disable`/`@ts-ignore`/`@ts-expect-error`/`#[allow(...)]`; touching unrelated files or release signing configs; committing debug logs, dead code, temp scripts, or unowned `TODO`s.

### 6.2 Anti-"Slopsquatting" & Dependency Intake (7 Steps)
Before installing any new package:
1. Check stdlib & existing deps first (if `<= 40` clean lines suffice, skip the package).
2. Confirm exact registry existence (`npm`, `crates.io`, Maven Central / Google Maven), scoped namespace, homepage, and matching upstream repo URL.
3. Check provenance & health (real release history, active maintainers, signed releases where available).
4. Pin exact version & commit lockfile (never `*` or `latest`).
5. Inspect install-script risk (`postinstall`, `preinstall`, `build.rs`).
6. Run license check (`deny.toml` / `cargo deny check licenses`, `docs/SECURITY_AND_COMPLIANCE.md` §D) and vulnerability audit (`cargo audit` / `npm audit`).
7. Record the intake rationale in the PR description (`docs/WORKFLOW_AND_TESTING.md` §1.9 & §2.1).

### 6.3 Copy-Paste Operational Checklists
- **Bug-Fix Execution Loop:** (1) Reproduce deterministically (`test_reg_<issue_id>_...`). (2) Identify root cause and check sibling paths across Web/Rust/Desktop/Android. (3) Minimal scoped fix obeying `RULE-01..14`. (4) Confirm `Fail -> Pass` + affected suite. (5) §8 doc-sync + §9 multi-lens review. (6) Report exact checks + `Unverified` Ledger + update `docs/WORKFLOW_AND_TESTING.md` §6.
- **Feature Vertical-Slice Loop:** (1) Confirm `FR-*`/`NFR-*`/`TH-*`/`ADR` alignment. (2) Build inward-out (`L0–L1` core types -> `L2–L3` engine/storage adapter + atomic/timeout/validation -> `L4` zero-CLS parlor UI). (3) Unit, integration/fault, contract, and browser/UI checks. (4) Static + test + build checks + Honest Verification Ledger. (5) Sync docs (§8) + `README.md` §11 (`Unreleased`) + `docs/WORKFLOW_AND_TESTING.md` §6.
- **End-of-Session Handoff Loop:** (1) Inspect `git status` and `git diff --stat`. (2) Confirm zero secrets, PII, or unflagged stubs. (3) Verify every test claim matches commands actually run on final state. (4) Update `docs/WORKFLOW_AND_TESTING.md` §6 with current snapshot, constraints, blockers, `Unverified` checks, and the single next concrete task.

---

## 7. Error-Handling & Redaction Mandate

| Field | Required | Audience | Example / Rule |
| :--- | :---: | :--- | :--- |
| `code` | Yes | Machine + Caller | Stable `SCREAMING_SNAKE_CASE` enum (e.g., `ARCHIVE_ZIP_SLIP`, `PACK_DIGEST_MISMATCH`) |
| `message` | Yes | User-safe | Actionable, plain chess/user copy; zero SQL, raw paths, stack traces, or internal dev jargon |
| `retryable` | Yes | Client / Worker | Explicit boolean; drives bounded retry policy |
| `category` | Yes | Diagnostics | `validation` \| `not_found` \| `conflict` \| `timeout` \| `storage` \| `engine` \| `internal` |
| `traceId` | Yes | Logs + Diagnostics | Propagated correlation ID across UI -> Worker / FFI -> Engine Host |
| `cause` | Internal only | Logs (redacted) | Underlying error preserved for root-cause debugging; stripped at untrusted UI boundaries |
| `context` | Optional | Logs (redacted) | Allowlisted non-sensitive identifiers (`packId`, `schemaVersion`, `attempt`) |

```text
Error occurred at boundary
├── Touches crypto, SHA-256 verification, license rules, archive safety, FEN/PGN parsing, or input validation?
│   └── YES ──► FAIL CLOSED (deny / abort / rollback; surface safe message)
├── Touches persistent state mutation (write, delete, migration, export)?
│   └── YES ──► FAIL CLOSED (abort transaction / discard temp file; preserve last known good state)
├── Touches non-critical enhancement (sound cue, animation, live eval preview)?
│   └── YES ──► FAIL DEGRADED (skip non-critical side effect, preserve core board play)
└── Ambiguous classification?
    └── DEFAULT ──► FAIL CLOSED and surface explicit recoverable error state
```

---

## 8. Doc-Sync Triggers Matrix (5-File Suite)

| Change Type | Mandatory Documents to Update |
| :--- | :--- |
| Features, requirements, NFR budgets, architecture, state machines, FFI/JNI, caching, parlor design tokens, skeletons, SQLite/Room storage, or engine/pack specs | `docs/SPEC.md` (+ `README.md` if user-visible or setup changed; + ADR in `docs/adr/` if structural) |
| Disclosure channels, STRIDE model, parser/archive/JNI hardening, secrets, dep floors, privacy/DSRs, runtime permissions, or SPDX license posture | `docs/SECURITY_AND_COMPLIANCE.md` (+ `README.md` §10 / `THIRD_PARTY_NOTICES.md` for attributions, §11 for security notes) |
| Contributing rules, PR/issue templates, CoC, test layers, CI gates, platform matrix, release/16 KB ELF/signing runbooks, session handoff, glossary, ADR template, or prompt playbook | `docs/WORKFLOW_AND_TESTING.md` |
| Repo scripts, prerequisites, setup, env vars, build matrix, support channels, attribution notices, or releases | `README.md` (+ `AGENTS.md` if command contract/edit zones change) |
| Hard rules, edit zones, tool safety matrix, or doc-sync triggers | `AGENTS.md` |

---

## 9. Multi-Lens Review Convergence & Definition of Done

Review non-trivial diffs independently through **5 lenses**:
1. **Correctness & Edge Cases:** Chess rule corner cases (50-move, 3-fold repetition, insufficient material / same-color bishops, en passant, castling rights, Chess960), empty/Unicode/huge PGN inputs, cancellation, clock skew.
2. **Security & Privacy:** Trust boundaries (`TB-01..07`), SHA-256 + byte-length verification, archive/FEN/PGN/SVG safety, zero secrets/PII, redacted logs, zero unauthorized network calls (`AndroidManifest.xml` omits `INTERNET` for offline APK).
3. **Architecture & Maintainability:** `L0–L4` direction, zero circular imports, atomic writes (`RULE-04`), timeouts/retries (`RULE-05`), disposal (`RULE-06`), zero fake mocks (`RULE-03`), doc-sync (`§8`).
4. **Performance, Resilience & UX:** Main-thread blocking (`<= 16.7ms`), bounded caches, memory budgets, offline continuity, zero-CLS (`<= 0.01`), keyboard chess + WCAG 2.2 AA contrast.
5. **Testability & Honesty:** Regression tests, failure/timeout/corrupt-pack paths, zero `.skip`/`#[ignore]`, accurate `Unverified` Ledger.

| Convergence Tier | Definition | Required Action |
| :--- | :--- | :--- |
| **`Unanimous`** | Independently identified by all active lenses. | **Mandatory blocker.** Must be fixed and re-verified before merge. Zero waivers for security/data-loss defects. |
| **`Majority`** | Independently identified by `> 50%` of active lenses. | **Fix-before-merge by default.** Deferral requires linked tracking issue, written rationale, and maintainer sign-off. |
| **`Unique`** | Identified by a single lens. | **Evaluate objectively.** Fix if reproducible defect, spec breach, or measurable risk; otherwise record rationale or file follow-up. |

**Definition of Done:** `0` open `Unanimous` defects; `Majority` resolved or waived; `Unique` triaged; zero `RULE-01..14` violations; `python3 scripts/check_docs.py` exits `0`; checks verified or explicitly `Unverified`; §8 doc-sync complete.

---

## 10. Verification Workflow & Mandatory `Unverified` Reporting Format

1. Docs & static contrast/manifest checks: `python3 scripts/check_docs.py`.
2. Web checks: `npm run lint` -> unit tests (`npx tsx --test ...`) -> `npm run build`.
3. Native Rust / Desktop / Android checks (when toolchains exist): `cargo fmt` -> `cargo clippy` -> `cargo test --workspace` -> `cargo deny check` -> `./gradlew testReleaseUnitTest assembleRelease` -> `./scripts/verify_16kb_elf.sh`.
4. Record every executed and unexecuted check honestly in this table:

```markdown
### Verification Ledger

| Check | Exact Command / Procedure | Status | Evidence / Reason & Prerequisite |
| :--- | :--- | :--- | :--- |
| Docs, manifest & WCAG | `python3 scripts/check_docs.py` | `Verified (Pass)` / `Failed` | Exit code & summary line |
| Web Typecheck & Build | `npm run lint && npm run build` | `Verified (Pass)` / `Failed` / `Unverified` | Exit code & bundle sizes |
| Web Unit Tests | `npx tsx --test preview-web/src/core/*.test.ts` | `Verified (Pass)` / `Failed` / `Unverified` | `X passed, 0 failed` |
| Rust Format / Clippy / Test | `cargo fmt --all -- --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace` | `Unverified` | Requires `rustc`/`cargo` toolchain |
| License & Dep Audit | `cargo deny check advisories bans licenses sources && cargo audit` | `Unverified` | Requires Rust toolchain & advisory DB |
| Android APK & 16 KB ELF | `cd apps/android && ./gradlew assembleRelease && ../../scripts/verify_16kb_elf.sh ...` | `Unverified` | Requires JDK 17 + Android SDK/NDK r28+ |
| Signing / Release Verify | `apksigner verify --verbose ...` / `python3 scripts/verify_desktop_release.py` | `Unverified` | Release keys unavailable outside protected CI |
```

**Forbidden Verification Language:** Never write *"Everything works"*, *"All checks look good"*, *"Should pass CI"*, *"No regressions introduced"*, or *"Verified end-to-end"* without executed command output from the current revision. Never extrapolate Web passes into Rust, Desktop, Android, or signing passes.

---

## 11. Ambiguity & Escalation Protocol

Stop and ask **before** proceeding when: (1) two specs conflict, (2) a task requires destructive migration, breaking public FFI/schema change, license boundary change, or security waiver, (3) signing keys/contacts are absent and guessing causes irreversible side effects, or (4) verification uncovers a pre-existing `SEV-0`/`SEV-1` security defect outside task scope. When ambiguity is low-risk and reversible, take the safest fail-closed default, state the assumption explicitly, and keep the diff easy to revert.

---

*Active targets: `crates/chess-core`, `crates/engine-host`, `preview-web`, `apps/desktop`, and `apps/android` (`AGPL-3.0-or-later`, strictly local-first, zero cloud accounts or tracking).*
