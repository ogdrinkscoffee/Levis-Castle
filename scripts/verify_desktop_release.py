#!/usr/bin/env python3
"""Verify Levi's Castle desktop release directory against size, symbol-strip, and hash gates.

Fail-closed (`RULE-04`, `RULE-09`, `ACT-082`):
- Rejects any `.pdb`, `.dbg`, or `.dwp` debug symbols inside the shipping bundle.
- Enforces the documented desktop binary budget (<= 45 MiB binary / <= 65 MiB bundle).
- Atomically writes `SHA256SUMS.txt` in sorted deterministic order.
"""

from __future__ import annotations

import hashlib
import os
import sys
import tempfile
from pathlib import Path

MAX_BINARY_BYTES = 45 * 1024 * 1024
MAX_BUNDLE_BYTES = 65 * 1024 * 1024
FORBIDDEN_SUFFIXES = (".pdb", ".dbg", ".dwp")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while chunk := fh.read(65536):
            h.update(chunk)
    return h.hexdigest()


def atomic_write_text(dest: Path, content: str) -> None:
    fd, tmp_name = tempfile.mkstemp(prefix=".sha256sums.", dir=dest.parent)
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(content)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, dest)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("Usage: python3 scripts/verify_desktop_release.py <dist-dir>", file=sys.stderr)
        return 2

    dist_dir = Path(argv[1]).resolve()
    if not dist_dir.is_dir():
        print(f"FAIL: Distribution directory does not exist: {dist_dir}", file=sys.stderr)
        return 1

    files = sorted(
        p for p in dist_dir.rglob("*") if p.is_file() and p.name != "SHA256SUMS.txt"
    )
    if not files:
        print(f"FAIL: Distribution directory is empty: {dist_dir}", file=sys.stderr)
        return 1

    total_bytes = 0
    found_main_bin = False
    checksum_lines: list[str] = []

    for path in files:
        rel = path.relative_to(dist_dir).as_posix()
        if path.suffix.lower() in FORBIDDEN_SUFFIXES:
            print(f"FAIL: Debug symbol file leaked into release bundle: {rel}", file=sys.stderr)
            return 1
        size = path.stat().st_size
        total_bytes += size
        if path.name in ("levis-castle-desktop", "levis-castle-desktop.exe"):
            found_main_bin = True
            if size > MAX_BINARY_BYTES:
                print(
                    f"FAIL: Main binary {rel} is {size} bytes (> {MAX_BINARY_BYTES} bytes budget)",
                    file=sys.stderr,
                )
                return 1
        checksum_lines.append(f"{sha256_file(path)}  {rel}")

    if not found_main_bin:
        print("FAIL: Missing main desktop executable in distribution directory", file=sys.stderr)
        return 1

    if total_bytes > MAX_BUNDLE_BYTES:
        print(
            f"FAIL: Total desktop bundle is {total_bytes} bytes (> {MAX_BUNDLE_BYTES} bytes budget)",
            file=sys.stderr,
        )
        return 1

    atomic_write_text(dist_dir / "SHA256SUMS.txt", "\n".join(checksum_lines) + "\n")
    print(
        f"PASS: Verified {len(files)} artifact(s), total {total_bytes} bytes "
        f"(<= {MAX_BUNDLE_BYTES} B), zero debug symbols, wrote SHA256SUMS.txt."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
