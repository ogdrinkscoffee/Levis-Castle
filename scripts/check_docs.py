#!/usr/bin/env python3
"""Levi's Castle M0 doc, manifest, TOML, leak, ACT registry, and WCAG AA contrast validator.

Stdlib-only (Python 3.11+ required for tomllib). Exits 0 on pass, 1 on any error.
"""

from __future__ import annotations

import json
import re
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

SKIP_DIRS = {".git", "node_modules", "target", "dist", ".aistudio", ".gradle", "_archive"}

# Forbidden cross-project / non-goal leaks in active docs/configs.
# Lines explicitly documenting N/A, "zero Firebase", "never", or "not applicable" are allowed
# only for firebase.json / firestore.rules; project firewall names are banned everywhere.
BANNED_ALWAYS = ("FileSnacker", "Pylorn", "Ironclax", "## Appendix A")
BANNED_UNLESS_NEGATED = ("firestore.rules", "firebase.json")
NEGATION_HINTS = ("n/a", "zero ", "no ", "never", "without", "removed", "banned", "reject", "absent", "not ")

TOML_FILES = [
    "Cargo.toml",
    "rust-toolchain.toml",
    "rustfmt.toml",
    "deny.toml",
    "crates/chess-core/Cargo.toml",
    "crates/engine-host/Cargo.toml",
    "apps/desktop/Cargo.toml",
]

JSON_FILES = [
    "design-tokens.tokens.json",
    "assets/models/manifest.json",
]

LINK_RE = re.compile(r"(?<!!)\[[^\]]+\]\(([^)#]+)(?:#[^)]*)?\)")
ACT_RE = re.compile(r"\bACT-(\d{3})\b")


def iter_md_files() -> list[Path]:
    out: list[Path] = []
    for p in ROOT.rglob("*.md"):
        if any(part in SKIP_DIRS for part in p.parts):
            continue
        out.append(p)
    return sorted(out)


def check_links(md_files: list[Path], errors: list[str]) -> int:
    checked = 0
    for md in md_files:
        text = md.read_text(encoding="utf-8")
        in_fence = False
        for lineno, line in enumerate(text.splitlines(), 1):
            stripped = line.lstrip()
            if stripped.startswith("```") or stripped.startswith("~~~"):
                in_fence = not in_fence
                continue
            if in_fence:
                continue
            for m in LINK_RE.finditer(line):
                target = m.group(1).strip()
                if not target or target.startswith(("http://", "https://", "mailto:", "#")):
                    continue
                if target.startswith("[") or "<" in target or ">" in target:
                    continue
                # Ignore code-style placeholders like path/to/...
                if "path/to" in target or "example" in target.lower():
                    continue
                resolved = (md.parent / target).resolve()
                checked += 1
                if not resolved.exists():
                    errors.append(
                        f"BROKEN LINK: {md.relative_to(ROOT)}:{lineno} -> {target}"
                    )
    return checked


def check_leaks(md_files: list[Path], errors: list[str]) -> None:
    targets = list(md_files) + [ROOT / f for f in TOML_FILES + JSON_FILES if (ROOT / f).exists()]
    for path in targets:
        # Allow check_docs.py itself to remain outside targets; never flag it.
        text = path.read_text(encoding="utf-8")
        for lineno, line in enumerate(text.splitlines(), 1):
            for bad in BANNED_ALWAYS:
                if bad in line:
                    errors.append(
                        f"FORBIDDEN LEAK ({bad}): {path.relative_to(ROOT)}:{lineno}"
                    )
            lower = line.lower()
            for bad in BANNED_UNLESS_NEGATED:
                if bad in lower:
                    # Also allow documentation inside docs/TUTORIAL.md mentioning template history
                    # only when line carries a negation/N/A marker or references historical template prose.
                    is_negated = any(h in lower for h in NEGATION_HINTS)
                    is_tutorial_history = path.relative_to(ROOT).as_posix() == "docs/TUTORIAL.md"
                    is_act_table = "act-087" in lower or "adr-0004" in lower
                    if not (is_negated or is_tutorial_history or is_act_table):
                        errors.append(
                            f"FIREBASE LEAK ({bad}): {path.relative_to(ROOT)}:{lineno}: {line.strip()[:90]}"
                        )


def check_act_registry(errors: list[str]) -> int:
    plan_path = ROOT / "IMPLEMENTATION_PLAN.md"
    if not plan_path.exists():
        errors.append("MISSING: IMPLEMENTATION_PLAN.md")
        return 0
    text = plan_path.read_text(encoding="utf-8")
    # Inspect table rows only so summary header text doesn't mask a missing row
    row_ids: set[int] = set()
    dupes: list[str] = []
    seen: set[int] = set()
    for line in text.splitlines():
        m = re.match(r"^\|\s*`ACT-(\d{3})`\s*\|", line)
        if m:
            num = int(m.group(1))
            if num in seen:
                dupes.append(f"ACT-{num:03d}")
            seen.add(num)
            row_ids.add(num)
    expected = set(range(1, 113))
    missing = sorted(expected - row_ids)
    extra = sorted(row_ids - expected)
    if missing:
        errors.append(f"ACT MISSING: {', '.join(f'ACT-{n:03d}' for n in missing)}")
    if extra:
        errors.append(f"ACT UNEXPECTED: {', '.join(f'ACT-{n:03d}' for n in extra)}")
    if dupes:
        errors.append(f"ACT DUPLICATE: {', '.join(dupes)}")
    return len(row_ids)


def check_json_and_manifest(errors: list[str]) -> dict:
    tokens_data: dict = {}
    for rel in JSON_FILES:
        p = ROOT / rel
        if not p.exists():
            errors.append(f"MISSING JSON: {rel}")
            continue
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            errors.append(f"INVALID JSON ({rel}): {exc}")
            continue
        if rel == "design-tokens.tokens.json":
            tokens_data = data
        if rel == "assets/models/manifest.json":
            for m in data.get("models", []):
                if m.get("id") in ("maia3_5m_fp16", "maia3_5m"):
                    if m.get("enabled") is True and not m.get("sha256"):
                        errors.append(f"MANIFEST FAIL-OPEN: {m.get('id')} enabled without sha256")
                    if m.get("sha256") is not None:
                        sha = str(m["sha256"])
                        if not re.fullmatch(r"[0-9a-f]{64}", sha):
                            errors.append(f"MANIFEST BAD SHA256 FORMAT: {sha!r}")
                    if m.get("expectedBytes") != 10755531:
                        errors.append(
                            f"MANIFEST UNEXPECTED BYTES: {m.get('expectedBytes')}"
                        )
    return tokens_data


def check_toml(errors: list[str]) -> None:
    for rel in TOML_FILES:
        p = ROOT / rel
        if not p.exists():
            errors.append(f"MISSING TOML: {rel}")
            continue
        try:
            data = tomllib.loads(p.read_text(encoding="utf-8"))
        except tomllib.TOMLDecodeError as exc:
            errors.append(f"INVALID TOML ({rel}): {exc}")
            continue
        if rel == "deny.toml":
            allowed = data.get("licenses", {}).get("allow", [])
            if "GPL-3.0-only" in allowed:
                errors.append("DENY.TOML VIOLATION: GPL-3.0-only must be excluded (Q35/ADR-0002)")
            if "AGPL-3.0-or-later" not in allowed:
                errors.append("DENY.TOML VIOLATION: AGPL-3.0-or-later missing from allow list")
        if rel == "Cargo.toml":
            members = data.get("workspace", {}).get("members", [])
            for member in members:
                if not (ROOT / member / "Cargo.toml").exists():
                    errors.append(f"CARGO MEMBER MISSING: {member}/Cargo.toml")


def resolve_token(raw: str, primitives: dict) -> str:
    if raw.startswith("{color.primitive.") and raw.endswith("}"):
        key = raw[len("{color.primitive.") : -1]
        return primitives[key]["$value"]
    return raw


def hex_to_lum(hx: str) -> float:
    hx = hx.lstrip("#")
    vals = []
    for i in (0, 2, 4):
        c = int(hx[i : i + 2], 16) / 255.0
        vals.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * vals[0] + 0.7152 * vals[1] + 0.0722 * vals[2]


def contrast_ratio(c1: str, c2: str) -> float:
    l1, l2 = sorted((hex_to_lum(c1), hex_to_lum(c2)), reverse=True)
    return (l1 + 0.05) / (l2 + 0.05)


def check_wcag_contrast(tokens: dict, errors: list[str]) -> list[str]:
    if not tokens:
        return []
    colors = tokens.get("color", {})
    prims = colors.get("primitive", {})
    summary: list[str] = []
    pairs = [
        ("fg-primary", "bg-canvas", 4.5),
        ("fg-primary", "bg-surface", 4.5),
        ("fg-primary", "bg-surface-raised", 4.5),
        ("fg-secondary", "bg-canvas", 4.5),
        ("fg-secondary", "bg-surface", 4.5),
        ("fg-on-accent", "accent-primary", 4.5),
        ("accent-primary", "bg-canvas", 3.0),
        ("border-control", "bg-surface", 3.0),
        ("status-info-fg", "bg-surface", 4.5),
        ("status-success-fg", "bg-surface", 4.5),
        ("status-warn-fg", "bg-surface", 4.5),
        ("status-danger-fg", "bg-surface", 4.5),
    ]
    for theme in ("parlor-dark", "parlor-light"):
        t = colors.get(theme, {})
        for fg_k, bg_k, minimum in pairs:
            fg = resolve_token(t[fg_k]["$value"], prims)
            bg = resolve_token(t[bg_k]["$value"], prims)
            ratio = contrast_ratio(fg, bg)
            status = "PASS" if ratio >= minimum else "FAIL"
            line = f"  [{status}] {theme}: {fg_k}({fg}) on {bg_k}({bg}) = {ratio:.2f}:1 (min {minimum:.1f}:1)"
            summary.append(line)
            if status == "FAIL":
                errors.append(f"WCAG AA CONTRAST FAIL:{line}")
    return summary


def check_m5_release_artifacts(errors: list[str]) -> int:
    required_paths = [
        ".github/PULL_REQUEST_TEMPLATE.md",
        ".github/ISSUE_TEMPLATE/bug_report.md",
        ".github/ISSUE_TEMPLATE/feature_request.md",
        ".github/ISSUE_TEMPLATE/config.yml",
        ".github/workflows/ci.yml",
        ".github/workflows/release.yml",
        "scripts/verify_16kb_elf.sh",
        "scripts/verify_desktop_release.py",
        "scripts/download_models.py",
        "apps/android/app/proguard-rules.pro",
        "crates/chess-core/tests/fuzz_smoke.rs",
        "crates/engine-host/tests/uci_subprocess_tests.rs",
    ]
    checked = 0
    for rel in required_paths:
        p = ROOT / rel
        checked += 1
        if not p.is_file():
            errors.append(f"M5 ARTIFACT MISSING: {rel}")

    for wf in (
        ".github/workflows/ci.yml",
        ".github/workflows/release.yml",
        ".github/workflows/release-gates.yml",
    ):
        p = ROOT / wf
        if p.is_file():
            text = p.read_text(encoding="utf-8")
            if "continue-on-error: true" in text:
                errors.append(f"WORKFLOW VIOLATION: continue-on-error: true in {wf}")
            if "|| true" in text:
                errors.append(f"WORKFLOW VIOLATION: '|| true' exit masking in {wf}")
            if "permissions: read-all" not in text:
                errors.append(f"WORKFLOW VIOLATION: missing top-level permissions: read-all in {wf}")

    cargo_data = tomllib.loads((ROOT / "Cargo.toml").read_text(encoding="utf-8"))
    if "release" not in cargo_data.get("profile", {}):
        errors.append("CARGO PROFILE MISSING: [profile.release] absent in Cargo.toml")

    manifest_path = ROOT / "apps/android/app/src/main/AndroidManifest.xml"
    if manifest_path.is_file():
        m_text = manifest_path.read_text(encoding="utf-8")
        if "android.permission.INTERNET" in m_text:
            errors.append("ANDROID PERMISSION VIOLATION: INTERNET declared in offline v1 manifest")

    return checked


def main() -> int:
    errors: list[str] = []
    md_files = iter_md_files()
    links_checked = check_links(md_files, errors)
    check_leaks(md_files, errors)
    act_count = check_act_registry(errors)
    tokens = check_json_and_manifest(errors)
    check_toml(errors)
    contrast_lines = check_wcag_contrast(tokens, errors)
    m5_checked = check_m5_release_artifacts(errors)

    print(f"Scanned {len(md_files)} Markdown files, {links_checked} relative links.")
    print(f"Verified {act_count}/112 ACT-* rows in IMPLEMENTATION_PLAN.md.")
    print(f"Validated {len(TOML_FILES)} TOML files, {len(JSON_FILES)} JSON files, and {m5_checked} M5 release files.")
    print("WCAG 2.2 AA Contrast Checks:")
    for line in contrast_lines:
        print(line)

    if errors:
        print("\nERRORS FOUND:")
        for e in errors:
            print(f"  - {e}")
        return 1

    print("\nALL CHECKS PASSED (exit 0).")
    return 0


if __name__ == "__main__":
    sys.exit(main())

