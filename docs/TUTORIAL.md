# End-to-End Vibe-Coding Setup & Implementation Tutorial — `Levi's Castle`

> **Audience:** Developers and solo builders bootstrapping a new app or bringing an existing repository under strict, AI-friendly engineering specs.
> **Estimated Time:** ~20–30 min for consolidation & Git setup · ~15–20 min for the agent read + 50-question interview · iterative milestones for implementation and manual cloud activation.
> **Prerequisites:** Git, Python `3.10+`, your coding agent (Cursor, Claude Code, Codex, Gemini CLI, etc.), and access to your raw `.md` folder or `MD files.zip`.
> **Canonical Output Bundle (`PRODUCT.zip`):** `AGENTS.md`, `README.md`, `docs/SPEC.md`, `docs/SECURITY_AND_COMPLIANCE.md`, `docs/WORKFLOW_AND_TESTING.md` *(add `docs/DESIGN.md` as file #6 if you want UI tokens in a standalone file)*.

---


> **Active Project Notice (Levi's Castle — Phase 2 Lock, 2026-12-30):** **`PRODUCT.zip` staging (`ACT-090`) is `N/A (Per Answer #4)`** — the 7 canonical specs were promoted directly from `public/assets/aistudio/` and staging copies deleted. **Step 5.1 Firebase/Firestore activation (`ACT-093`) is `N/A (Per Answer #4, #22)`** — Levi's Castle is strictly local-first with zero Firebase.

## Workflow Map

```text
[Raw .md Suite]
      │  (Step 1: deduplicate via AI Studio + Python builder)
      ▼
[PRODUCT.zip — 5 Clean .md Files]
      │  (Step 2: push via Git on a new branch — never GitHub Web folder upload)
      ▼
[Agent Phase 0: Safe Inspect & Extract to Repo Root]
      │
      ▼
[Agent Phase 1: Full Chunked Read to EOF + Proof-of-Read Table]
      │
      ▼
[Agent Phase 2: 50 High-Signal Questions ──► HARD STOP ──► Your Answers]
      │
      ▼
[Agent Phase 3: Phased Vertical-Slice Implementation + Diff Review]
      │
      ▼
[Step 5: Human-Only Manual Activation (Firebase/Firestore, Secrets, Signing)]
      │
      ▼
[Step 6: Local Validation Script + Honest Verification Ledger + Cleanup]
```

---

## Step 1 — Consolidate Raw Markdown Files Into `PRODUCT.zip`

Large multi-file doc suites (25+ `.md` files) often overlap or silently blow past coding agents' auto-loaded context limits. Consolidate them once into **5 clean, non-redundant files** before placing them into your repo.

### 1.1 Choose Your Target Bundle Size

| Option | Files Included | Best When |
| :--- | :--- | :--- |
| **5-file `PRODUCT.zip` (default)** | `AGENTS.md`, `README.md`, `docs/SPEC.md`, `docs/SECURITY_AND_COMPLIANCE.md`, `docs/WORKFLOW_AND_TESTING.md` | Maximum clarity, minimal context overhead, easy single-zip handoff |
| **6-file variant** | Same 5 files **plus** standalone `docs/DESIGN.md` | Heavy UI/frontend apps where designers or UI agents frequently edit tokens independently |
| **Full 28–29 file tree** | Every file separate under root, `.github/`, and `docs/` | Large teams needing native GitHub PR/issue template auto-discovery (`.github/`) |

> **Tip:** If you use the 5-file bundle on GitHub and still want automatic PR/issue forms later, extract `.github/PULL_REQUEST_TEMPLATE.md` and `.github/ISSUE_TEMPLATE/*.md` out of `docs/WORKFLOW_AND_TESTING.md` into `.github/`.

### 1.2 Generate the Zip Builder Script in AI Studio

1. Upload `MD files.zip` (containing all your raw `.md` files) into AI Studio.
2. Set **Temperature** low (`0.1–0.2`) and **Output Length** to maximum so nothing gets paraphrased or truncated.
3. Ask AI Studio to output a **single self-contained `build_product_zip.py`** script (Python stdlib only: `zipfile`, `io`, `hashlib`, `pathlib`) that embeds all 5 complete consolidated files, uses POSIX forward-slash paths, and preserves:
   - Distinct responsibilities: root public disclosure policy vs. internal engineering threat model (never collapse them into vague text), and coding-agent rules (`AGENTS.md`) vs. runtime LLM prompts (`docs/SPEC.md`).
   - All hard rules (`RULE-01`–`RULE-14`): zero silent errors (`catch {}` / `let _ = ...`), zero `eval()` / `new Function()`, zero fake live mocks, atomic writes, explicit timeouts, bounded retries, clean disposal, strict input/archive validation (zip-slip, zip-bomb, header consistency, XXE/HTML/SVG sanitization), layer/workspace isolation, fail-closed security, zero-CLS UI contract, multi-lens PR convergence (`Unanimous` / `Majority` / `Unique`), and the Honest Verification Ledger (`Unverified` with exact commands).
   - Your database overlay (e.g., **Cloud Firestore** replacement map + manual human activation checklist) if your app uses Firestore from scratch.
   - A **Source Coverage Ledger** inside `README.md` listing every original file from `MD files.zip` and where its unique content landed.

### 1.3 Build & Inspect `PRODUCT.zip` Locally

AI Studio outputs text/code, not a binary archive. Run its script locally outside your repo working tree (e.g., in a temp folder or Desktop):

```sh
python3 build_product_zip.py
python3 -m zipfile -l PRODUCT.zip
```

On macOS/Linux you can also record the checksum (`sha256sum PRODUCT.zip` or `shasum -a 256 PRODUCT.zip`); on PowerShell use `Get-FileHash PRODUCT.zip -Algorithm SHA256`.

Confirm the listing contains **only** the expected 5 paths (or 6 if keeping `docs/DESIGN.md`) with forward slashes (`/`) and zero `..`, leading slashes, or stray temp files.

---

## Step 2 — Add `PRODUCT.zip` (or Extracted Docs) to Your Repo Safely

**Do not use GitHub's web "Add file → Upload files" button** for nested folders, dotfiles (like `.github/`), or bulk doc merges—it flattens or rejects folder trees cleanly. Always use **Git** (or GitHub Desktop / VS Code Source Control) on a **new branch**.

### 2.1 Option A — Commit `PRODUCT.zip` First (So the Agent Extracts & Interviews You)

**Git Bash / macOS / Linux:**
```sh
cd /path/to/https://github.com/ogdrinkscoffee/Levi-s-Castle
git checkout -b chore/bootstrap-docs-and-spec
cp /path/to/PRODUCT.zip ./PRODUCT.zip
git add PRODUCT.zip
git status
git commit -m "chore(docs): stage PRODUCT.zip specification bundle"
git push -u origin chore/bootstrap-docs-and-spec
```

**Windows PowerShell:**
```powershell
$repo = "C:\path\to\https://github.com/ogdrinkscoffee/Levi-s-Castle"
$zip  = "$env:USERPROFILE\Desktop\PRODUCT.zip"

Set-Location $repo
git checkout -b chore/bootstrap-docs-and-spec
Copy-Item $zip "$repo\PRODUCT.zip"
git add PRODUCT.zip
git status
git commit -m "chore(docs): stage PRODUCT.zip specification bundle"
git push -u origin chore/bootstrap-docs-and-spec
```

### 2.2 Option B — Copy an Unpacked Folder Directly Instead

If you already unpacked a folder (e.g., `Desktop\MD Files`) and want files directly in the repo root (never nested inside an `MD Files/` wrapper folder):

```powershell
$repo = "C:\path\to\https://github.com/ogdrinkscoffee/Levi-s-Castle"
$src  = "$env:USERPROFILE\Desktop\MD Files"

Set-Location $repo
git checkout -b chore/sync-md-suite

# Back up any conflicting legacy license file before replacing
if (Test-Path "$repo\THIRD_PARTY_LICENSES.md") {
  Copy-Item "$repo\THIRD_PARTY_LICENSES.md" "$env:TEMP\THIRD_PARTY_LICENSES.md.bak"
}

# Copy contents (excluding one-off transfer prompts you don't want at repo root)
robocopy $src $repo /E /XF "MASTER_TRANSFER_PROMPT.md"
if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }

git status
```

### 2.3 What NOT to Delete in an Existing Repo

Never remove live runtime, build, or security files while swapping documentation:
- **Keep as-is:** live database/security rules (e.g., `firestore.rules`), Firebase/app config blueprints, `.gitignore`, `.gitattributes`, `.env.example`, manifests & lockfiles (`package.json`, `bun.lock`, `Cargo.toml`, `pyproject.toml`, `go.mod`), `.github/workflows/`, and source directories (`apps/`, `crates/`, `src/`, `scripts/`).
- **Consolidate cautiously:** legacy duplicate license ledgers (delete only *after* confirming every attribution line is preserved inside your new license/notices section) and stray `NOTES.md` / `TODO.md` / old prompt drafts.

---

## Step 3 — Run the 4-Phase AI Agent Setup (Extract → Read Fully → 50 Questions → Hard Stop)

### 3.1 Know Two Common Agent Quirks Before You Start

1. **Silent auto-load truncation:** Several coding agents cap auto-injected instruction files (for example, truncating combined context past ~32 KiB) or skip `AGENTS.md` if another tool-specific file (`CLAUDE.md`) exists without importing it. Always instruct the agent to **explicitly read every `.md` file from line 1 to EOF in chunks**.
2. **Thin pointer files:** If you use multiple tools, keep `CLAUDE.md`, `GEMINI.md`, and `.github/copilot-instructions.md` as tiny pointers importing/referencing `AGENTS.md` so you maintain **one** source of truth.

### 3.2 Paste This Prompt Into Your Coding Agent

```text
You are a staff software engineer executing a strict 4-phase setup and implementation from `PRODUCT.zip` on this branch.
Do NOT skip ahead, skim files, or edit app code until I answer Phase 2.

PHASE 0 — Inspect & Safely Extract `PRODUCT.zip` (No App Code Changes)
1. Inspect every entry in `PRODUCT.zip` before extracting. Reject `..`, leading `/` or `\`, drive prefixes (`C:`), NUL bytes, symlinks, hardlinks, and suspicious compression ratios (> 100:1 for files > 10 KB).
2. List any existing repo files that would be overwritten; back them up outside the repo (or to a temp folder) first.
3. Extract `PRODUCT.zip` into the repo root preserving its internal paths (`AGENTS.md`, `README.md`, `docs/*.md`) so root files sit directly on the main file page and internal links remain valid.
4. Keep `PRODUCT.zip` untouched until Phase 4 confirmation. Run `git status` and list every extracted file with byte size and line count.

PHASE 1 — Complete Read & Proof-of-Read Table (Zero Skimming)
1. Explicitly read ALL extracted `.md` files from line 1 to EOF in sequential line-range chunks. Do not rely on automatic context loading.
2. Read the existing repo layout (`package.json`, `Cargo.toml`, `firestore.rules`, CI workflows, source folders) read-only so questions reflect real code, not guesses.
3. Output a Proof-of-Read Table: path, line count, byte size (confirm EOF reached), all `#`/`##` headings, unique `[PLACEHOLDER]` tokens, hard rules (`RULE-*`), requirements (`FR-*`/`NFR-*`), threats (`TH-*`/`TB-*`), manual human-only steps, and `Unverified` items.

PHASE 2 — Ask EXACTLY 50 High-Signal Questions & HARD STOP
Ask 50 numbered, non-redundant questions grouped into:
- Q1–Q6: Placement, overwrites, legacy file cleanup, tool pointer files (`CLAUDE.md`/`GEMINI.md`/Copilot)
- Q7–Q14: Product scope, `P0`–`P2` priorities, existing features to preserve vs. refactor
- Q15–Q21: Architecture layers, IPC/FFI/native boundaries, offline mode, `AppError`, atomic writes, timeouts/retries
- Q22–Q29: Database/storage & Firestore (collections, `firestore.rules`, indexes, emulator `demo-*`, cursor pagination, manual console tasks)
- Q30–Q37: Security, privacy, archive/DLC validation, secrets, CSP/sanitization, DSR/retention, SPDX notices, disclosure contacts
- Q38–Q42: UI/UX, design tokens, skeletons/zero-CLS budgets, a11y, empty/offline/error/conflict states
- Q43–Q50: Build/lint/test commands, fault/fuzz/E2E/emulator gates, PR/CI flow, release signing, rollback, doc-sync
Include the source file/section reference and a `[Recommended Default]` for every question.
HARD STOP — wait for my answers before modifying any source file, installing packages, or deleting `PRODUCT.zip`.

PHASE 3 — Phased Implementation (Only After My Answers)
1. Resolve `[PLACEHOLDER]` tokens across the extracted `.md` files (keep secrets outside Git).
2. Write `IMPLEMENTATION_PLAN.md` mapping every requirement and checklist item to exact files, milestones, and verification commands.
3. Execute ONE vertical-slice milestone at a time; run real format/lint/typecheck/test/build commands after each milestone and inspect `git diff`.
4. Pause immediately and report any manual human-only blocker (billing, live CLI login, App Check, IAM/OIDC, signing keys) instead of faking success.

PHASE 4 — Final Honest Audit & Cleanup
1. Verify all internal `.md` links and emit a Coverage Matrix (`Implemented & Verified`, `Implemented (Unverified)`, `Blocked (Manual Action Required)`, `Deferred`).
2. Output the Honest Verification Ledger (exact command, exit code, result on current `HEAD` SHA; label every unrun check `Unverified`).
3. Ask before deleting `PRODUCT.zip` or pushing commits.
```

### 3.3 How to Answer 50 Questions in 30 Seconds

Because every question includes a `[Recommended Default]`, reply concisely instead of typing 50 paragraphs:

```text
Accept recommended defaults for all 50 questions EXCEPT:
- Q3: Keep existing `firestore.rules` as base and harden only missing checks.
- Q18: Keep hot compute/archive parsing in Rust/native; UI/state stays in TypeScript.
- Q36: License is `AGPL-3.0-or-later` — preserve all existing third-party notices.
- Q49: Execute Milestone 1 only first, verify, and pause before Milestone 2.
```

---

## Step 4 — Execute Phased Implementation Safely

Never let an agent dump an entire app rewrite into one unreviewable diff. Enforce **small, verifiable vertical slices**:

| Milestone | Typical Scope | Gate Before Moving On |
| :---: | :--- | :--- |
| **M1 — Foundation** | Placeholder resolution, `IMPLEMENTATION_PLAN.md`, `AppError` envelope, strict env validation, boundary lint | Format, lint, typecheck, unit test green |
| **M2 — Durability & Data** | Atomic file writes (`temp -> fsync -> rename`), Firestore repos/rules/indexes + `demo-*` emulator tests, cursor pagination | Fault/ENOSPC + rules unit tests pass |
| **M3 — Security & Parsing** | Hostile archive guards (zip-slip, zip-bomb, header consistency, symlink refusal), CSP, sanitization, log redaction | Negative security + fuzz smoke tests pass |
| **M4 — UI & Zero-CLS** | Design tokens, reserved-geometry skeletons, offline/empty/error/conflict states, keyboard/a11y parity | Build + `axe` + CLS check (`<= 0.00`) |
| **M5 — CI, Release & Audit** | Workflows (SHA-pinned, `permissions: read-all`), verification script, coverage matrix, Honest Verification Ledger | Full CI or explicit `Unverified` ledger |

### Non-Negotiable Review Checks After Every Milestone
- **Zero silent failures (`RULE-01`):** Reject empty `catch {}`, `.catch(() => {})`, `let _ = ...`, `_ = err`, or `except: pass`.
- **Zero dynamic execution (`RULE-02`):** Reject `eval()`, `new Function()`, raw SQL interpolation, `shell: true` with untrusted args, unsafe deserializers.
- **Zero fake live mocks (`RULE-03`):** Test doubles stay inside test directories only—never `return true` auth/license bypasses in `src/`.
- **Anti-slopsquatting before any new dependency:** Confirm exact package spelling on the official registry, active maintenance history, SPDX license compatibility, install-script risk, and CVE audit before running install.
- **Zero ignored-file security illusions:** `.claudeignore`, `.cursorignore`, and `.geminiignore` are **not** security boundaries (terminals, grep, or MCP tools can bypass them). Keep real secrets and signing keys **outside the working tree entirely**.

---

## Step 5 — Complete Manual Human-Only Activation Steps

Coding agents cannot safely authorize billing, complete browser OAuth, or hold production keys. Complete these yourself once the repo code is ready:

### 5.1 Cloud Firestore / Firebase Activation — **`N/A (Per Answer #4, #22)`**

> **Not Applicable:** Zero Firebase/Firestore in Levi's Castle (`docs/adr/0004`).


| Step | Manual Action | Done When |
| :---: | :--- | :--- |
| **1. Project & Region** | Create GCP/Firebase project; pick region, Native mode, and edition (Standard vs. Enterprise). | Project ID & region recorded in local env / CI secret store (never raw keys in Git). |
| **2. Billing** | Link Cloud Billing if using TTL auto-delete, PITR, scheduled backups/restores/clones, or beyond-free-tier quotas. | Billing active in Cloud Console. |
| **3. Auth & Domains** | Enable sign-in providers (OIDC/Passkey/Email+MFA) and add staging/prod domains to **Authorized domains**. | Test sign-in succeeds on staging without domain errors. |
| **4. App Check** | Register attestation provider(s) (reCAPTCHA Enterprise / App Attest / Play Integrity) and enforce on Firestore/APIs. | Unattested staging probe fails closed. |
| **5. CLI Auth & CI OIDC** | Run `firebase login` locally; set up Workload Identity Federation / OIDC in CI (avoid static service-account JSON keys). | CI deploy dry-run authenticates without static key files. |
| **6. Deploy Rules & Indexes** | Run `firebase deploy --only firestore:rules` and `firebase deploy --only firestore:indexes`. Wait a few minutes for rules propagation. | Rules & indexes live; cross-workspace negative test fails. |
| **7. Backup & Restore Drill** | Enable PITR/backup schedule; run an isolated restore drill into a non-prod DB and log measured RTO/RPO. | Logged in ledger (otherwise stays `Unverified`). |
| **8. Budget & Alerts** | Configure billing budgets, read/write anomaly alerts, and runtime secrets in `[SECRET_MANAGER]`. | Test alert fires; zero secrets in repo tree. |

### 5.2 General Release Manual Steps (All Apps)
- **Code Signing & Notarization:** Store Apple Developer ID, Windows Authenticode, or container signing keys inside protected CI environments/HSMs—never on agent sandboxes.
- **Public Disclosure Contacts:** Populate real `[SECURITY_EMAIL]`, `[PRIVACY_EMAIL]`, `[CONDUCT_EMAIL]`, and optional PGP fingerprint before making the repository public.
- **Legal & License Sign-Off:** Have `[LEGAL_OWNER]` review Tier-B/C licenses and privacy notices/DPAs before commercial/public launch.

---

## Step 6 — Run Automated Validation & Complete the Honest Verification Ledger

Save this standalone script as `scripts/check_docs.py` (stdlib only) to verify `PRODUCT.zip` safety, broken relative `.md` links, and unresolved `[PLACEHOLDER]` tokens after extraction:

```python
#!/usr/bin/env python3
"""Validate PRODUCT.zip safety, internal Markdown links, and remaining placeholders."""

from __future__ import annotations

import pathlib
import re
import stat
import sys
import zipfile

ROOT = pathlib.Path(".").resolve()
ZIP_PATH = ROOT / "PRODUCT.zip"
MAX_RATIO = 100.0
MIN_RATIO_CHECK_BYTES = 10_240
IGNORED_DIRS = {".git", "node_modules", "target", "dist", "build", ".venv", "__pycache__"}

LINK_RE = re.compile(r"\[[^\]]+\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
PLACEHOLDER_RE = re.compile(r"\[([A-Z][A-Z0-9_]{2,})\](?![(:])")
NON_PLACEHOLDERS = {
    "PASS", "FAIL", "FAILED", "UNVERIFIED", "VERIFIED", "WIP",
    "YES", "NO", "OPTIONAL", "REQUIRED", "DRAFT", "ACTIVE", "NOTE",
}


def check_zip(path: pathlib.Path) -> list[str]:
    issues: list[str] = []
    if not path.is_file():
        return [f"INFO: {path.name} not found (skipping archive safety check)."]
    with zipfile.ZipFile(path, "r") as zf:
        seen_folded: set[str] = set()
        for info in zf.infolist():
            name = info.filename
            if "\x00" in name or name.startswith(("/", "\\")) or re.match(r"^[A-Za-z]:", name):
                issues.append(f"ZIP_BAD_PATH: {name!r}")
                continue
            parts = name.replace("\\", "/").split("/")
            if ".." in parts:
                issues.append(f"ZIP_SLIP: {name!r}")
            mode = (info.external_attr >> 16) & 0o170000
            if stat.S_ISLNK(mode):
                issues.append(f"ZIP_SYMLINK: {name!r}")
            folded = name.replace("\\", "/").lower()
            if folded in seen_folded:
                issues.append(f"ZIP_DUPLICATE_ENTRY: {name!r}")
            seen_folded.add(folded)
            if (
                info.file_size > MIN_RATIO_CHECK_BYTES
                and info.compress_size > 0
                and (info.file_size / info.compress_size) > MAX_RATIO
            ):
                issues.append(f"ZIP_HIGH_RATIO: {name!r} ({info.file_size}/{info.compress_size})")
    return issues


def iter_non_fenced_lines(text: str):
    """Yield (lineno, line) skipping fenced code blocks (supports 3+ backticks or tildes)."""
    fence_char = ""
    fence_len = 0
    for idx, line in enumerate(text.splitlines(), start=1):
        stripped = line.lstrip()
        m = re.match(r"^(`{3,}|~{3,})", stripped)
        if not fence_char:
            if m:
                fence_char = m.group(1)[0]
                fence_len = len(m.group(1))
                continue
            yield idx, line
        else:
            if m and m.group(1)[0] == fence_char and len(m.group(1)) >= fence_len:
                if stripped[len(m.group(1)) :].strip() == "":
                    fence_char = ""
                    fence_len = 0
                continue


def check_markdown_files(root: pathlib.Path) -> tuple[list[str], list[str]]:
    broken_links: list[str] = []
    placeholders: list[str] = []
    for md_path in sorted(root.rglob("*.md")):
        if any(part in IGNORED_DIRS for part in md_path.relative_to(root).parts):
            continue
        text = md_path.read_text(encoding="utf-8", errors="replace")
        rel = md_path.relative_to(root).as_posix()

        for lineno, line in iter_non_fenced_lines(text):
            for match in LINK_RE.finditer(line):
                raw_target = match.group(1).strip("<>")
                if raw_target.startswith(("#", "http://", "https://", "mailto:", "tel:")):
                    continue
                target_path_str = raw_target.split("#", 1)[0].split("?", 1)[0]
                if not target_path_str:
                    continue
                resolved = (md_path.parent / target_path_str).resolve()
                if not resolved.exists():
                    broken_links.append(f"BROKEN_LINK: {rel}:{lineno} -> {raw_target}")

        for lineno, line in enumerate(text.splitlines(), start=1):
            for match in PLACEHOLDER_RE.finditer(line):
                token = match.group(1)
                if token in NON_PLACEHOLDERS:
                    continue
                placeholders.append(f"PLACEHOLDER: {rel}:{lineno} -> [{token}]")
    return broken_links, placeholders


def main() -> int:
    zip_issues = check_zip(ZIP_PATH)
    broken_links, placeholders = check_markdown_files(ROOT)

    for line in zip_issues:
        print(line)
    for line in broken_links:
        print(line)

    unique_tokens = sorted({p.split(" -> ")[1] for p in placeholders})
    print(f"\nSummary: {len(broken_links)} broken link(s), {len(unique_tokens)} unique placeholder token(s).")
    if unique_tokens:
        print("Remaining placeholders (resolve or document intentionally):")
        for tok in unique_tokens[:50]:
            print(f"  - {tok}")
        if len(unique_tokens) > 50:
            print(f"  ... (+{len(unique_tokens) - 50} more)")

    has_error = any(not i.startswith("INFO:") for i in zip_issues) or bool(broken_links)
    return 1 if has_error else 0


if __name__ == "__main__":
    sys.exit(main())
```

Run it from your repo root:

```sh
python3 scripts/check_docs.py
```

### Record Everything in the Honest Verification Ledger

Never write *"All checks green"* or *"Should pass CI"*. Report exact status on the current `HEAD` SHA:

| Check | Command | Status | Evidence / Reason |
| :--- | :--- | :--- | :--- |
| Doc Links & Zip Safety | `python3 scripts/check_docs.py` | `Unverified` | Run locally after extracting `PRODUCT.zip` |
| Format / Lint / Typecheck | `cargo fmt --all -- --check` · `cargo clippy --workspace --all-targets -- -D warnings` · `cargo check --workspace --all-targets` | `Unverified` | Populate real commands after Step 3 Q43–Q50 |
| Unit / Integration / Rules Tests | `cargo test -p chess-core` · `cargo test -p engine-host` · `N/A (zero Firebase/Firestore per ADR-0004)` | `Unverified` | Include `demo-*` Firestore emulator run if used |
| Build & Security Scans | `cargo build --workspace` · `cargo deny check advisories bans sources` · `cargo audit` | `Unverified` | Record exit codes & artifact sizes |
| Signing & Live Cloud Deploy | `apksigner verify --verbose <apk> (Android) / OS-specific desktop signing (Unverified)` · `firebase deploy` | `Unverified` | Requires protected CI keys / human console setup |

Once every extracted file is committed cleanly and verified, remove `PRODUCT.zip` (and add `*.zip` artifacts to `.gitignore` if you don't want binary bundles lingering in Git history):

```sh
git rm PRODUCT.zip
git commit -m "chore(docs): remove staged PRODUCT.zip after extraction"
```

---

## Step 7 — Ongoing Day-to-Day Vibe-Coding Loop

1. **Start of session:** Read `AGENTS.md` + the latest handoff/state note (inside `docs/WORKFLOW_AND_TESTING.md` or standalone `docs/HANDOFF.md`), verify `git status && git log -n 5 --oneline`, and pick **one** scoped task.
2. **UI work without bloat:** Keep one copy-paste primitive base (e.g., `shadcn/ui`) so agents edit plain source files cleanly, add motion/hero accents sparingly (`Magic UI`, `Motion Primitives`, `21st.dev`, or `Fragments UI`), and preserve exact skeleton/content dimensions (`CLS = 0.00` target).
3. **Before merging any PR (Multi-Lens Convergence):** Inspect diffs through 5 lenses (*Correctness · Security/Privacy · Architecture/Durability · Performance/CLS/UX · Testability/Honesty*):
   - **`Unanimous`** (all lenses flag) → mandatory blocker; fix & re-verify.
   - **`Majority`** (`> 50%` flag) → fix before merge unless waived with issue + sign-off.
   - **`Unique`** (single lens flags) → triage honestly; fix if real bug/risk, else record rationale or follow-up.
4. **End of session:** Update touched docs in the same PR, refresh the handoff state with the new `HEAD` SHA and exact `Unverified` rows, and inspect `git diff --stat` to ensure no stray debug files, secrets, or off-scope refactors slipped in.

---

## Step 8 — Common Pitfalls & Quick Fixes

| Symptom | Root Cause | Fix |
| :--- | :--- | :--- |
| GitHub web **Add file** won't take my folder | Browser upload doesn't preserve nested folders or dotfiles like `.github/` | Push via Git CLI / GitHub Desktop on a branch (Step 2) |
| Agent ignores half of `AGENTS.md` | Combined auto-load size cap or competing tool file (`CLAUDE.md`) | Explicitly tell agent to chunk-read to EOF; keep tool files as thin pointers to `AGENTS.md` |
| Agent asks generic questions or overwrites live rules | Didn't read existing repo files before Phase 2 | Cancel, re-run Phase 1 including `package.json`, `Cargo.toml`, `firestore.rules`, and CI workflows |
| Agent says *"I created `PRODUCT.zip`"* with no download | Chat UIs output text, not binary files | Ask for `build_product_zip.py` and run `python3 build_product_zip.py` locally |
| `check_docs.py` flags `[SOMETHING]` inside docs | Unresolved template token (or an intentional example) | Replace real tokens globally; ignore/document intentional template examples |
| Firestore tests hit wrong project or fail auth | Missing emulator config or non-`demo-` project ID | Use `demo-*` project ID with `firebase emulators:exec` locally/CI |
| `robocopy` reports exit code `1`–`7` | Normal `robocopy` status codes (files copied/skipped) | Only treat `$LASTEXITCODE -ge 8` as a failure |

---

## Step 9 — Final Completion Checklist

- [ ] `PRODUCT.zip` built locally, inspected for path safety, and pushed on a dedicated Git branch.
- [ ] All 5 (or 6) `.md` files extracted cleanly to repo root / `docs/`; existing live code, lockfiles, and rules preserved.
- [ ] Agent completed Proof-of-Read to EOF and paused at **50 questions** before editing app code.
- [ ] All `[PLACEHOLDER]` tokens resolved (secrets kept strictly outside Git).
- [ ] Implementation completed in verified vertical-slice milestones with zero `RULE-01`–`RULE-14` violations.
- [ ] Manual human-only steps (Firestore console/billing/App Check/OIDC/backups, signing keys, legal/privacy contacts) completed or logged `Unverified`.
- [ ] `python3 scripts/check_docs.py` passes with `0` zip issues and `0` broken links.
- [ ] Honest Verification Ledger attached to the PR / release notes and `PRODUCT.zip` removed once verified.

---

*Verification Status of This Tutorial File:* Structure and embedded Python/shell snippets reviewed by inspection only — **execution is `Unverified`** until you run `python3 scripts/check_docs.py` and the Git/Firebase commands in your own repository environment.