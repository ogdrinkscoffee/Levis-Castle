#!/usr/bin/env python3
"""Fail-closed model pack downloader & verifier for Levi's Castle (ADR-0004).

Refuses to download or activate any model unless `assets/models/manifest.json` has:
- `enabled: true`
- valid `https://` `source_url`
- pinned 64-char lowercase `sha256`
- non-null `upstream_license`

When unlocked, rejects HTML/XML/JSON error pages before writing atomically to disk.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "assets" / "models" / "manifest.json"
DEFAULT_DEST_DIR = ROOT / "assets" / "models"
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
BAD_MAGIC_PREFIXES = (b"<!doctype", b"<html", b"<?xml", b"{")


def verify_file_sha256_and_size(path: Path, expected_sha256: str, expected_bytes: int) -> None:
    size = path.stat().st_size
    if size != expected_bytes:
        raise ValueError(f"byte-length mismatch: got {size}, expected {expected_bytes}")
    h = hashlib.sha256()
    with path.open("rb") as fh:
        prefix = fh.read(32).lstrip().lower()
        if any(prefix.startswith(bad) for bad in BAD_MAGIC_PREFIXES):
            raise ValueError("file header looks like HTML/XML/JSON error payload instead of ONNX")
        fh.seek(0)
        while chunk := fh.read(65536):
            h.update(chunk)
    digest = h.hexdigest()
    if digest != expected_sha256:
        raise ValueError(f"SHA-256 mismatch: got {digest}, expected {expected_sha256}")


def download_and_verify(entry: dict, dest_dir: Path) -> Path:
    model_id = str(entry.get("id", ""))
    filename = str(entry.get("filename", ""))
    sha256 = entry.get("sha256")
    expected_bytes = entry.get("expectedBytes")
    source_url = entry.get("source_url")
    upstream_license = entry.get("upstream_license")

    if entry.get("enabled") is not True:
        raise RuntimeError(
            f"FAIL-CLOSED: Model '{model_id}' is disabled in manifest.json "
            "(awaiting verified upstream SHA-256 and redistribution license)."
        )
    if not isinstance(sha256, str) or not SHA256_RE.fullmatch(sha256):
        raise RuntimeError(f"FAIL-CLOSED: Model '{model_id}' lacks a valid 64-char sha256 digest.")
    if not upstream_license:
        raise RuntimeError(f"FAIL-CLOSED: Model '{model_id}' lacks a recorded upstream_license.")
    if not isinstance(source_url, str) or not source_url.startswith("https://"):
        raise RuntimeError(f"FAIL-CLOSED: Model '{model_id}' lacks a pinned https:// source_url.")
    if not isinstance(expected_bytes, int) or expected_bytes <= 0:
        raise RuntimeError(f"FAIL-CLOSED: Model '{model_id}' has invalid expectedBytes.")
    if "/" in filename or "\\" in filename or ".." in filename or not filename.endswith(".onnx"):
        raise RuntimeError(f"FAIL-CLOSED: Unsafe filename in manifest: {filename!r}")

    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = (dest_dir / filename).resolve()
    if dest_path.parent != dest_dir.resolve():
        raise RuntimeError("FAIL-CLOSED: Path containment breach on destination file.")

    fd, tmp_name = tempfile.mkstemp(prefix=f".{filename}.", suffix=".part", dir=dest_dir)
    tmp_path = Path(tmp_name)
    try:
        total = 0
        with urllib.request.urlopen(source_url, timeout=30) as resp, os.fdopen(fd, "wb") as out:
            while chunk := resp.read(65536):
                total += len(chunk)
                if total > expected_bytes:
                    raise RuntimeError(
                        f"FAIL-CLOSED: Response exceeded expectedBytes ({expected_bytes})."
                    )
                out.write(chunk)
            out.flush()
            os.fsync(out.fileno())
        verify_file_sha256_and_size(tmp_path, sha256, expected_bytes)
        os.replace(tmp_path, dest_path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise

    return dest_path


def main(argv: list[str]) -> int:
    dest_dir = Path(argv[1]).resolve() if len(argv) > 1 else DEFAULT_DEST_DIR
    if not MANIFEST_PATH.is_file():
        print(f"FAIL: Missing manifest at {MANIFEST_PATH}", file=sys.stderr)
        return 1

    data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    models = data.get("models", [])
    if not models:
        print("FAIL: Manifest contains zero model entries", file=sys.stderr)
        return 1

    for entry in models:
        try:
            saved = download_and_verify(entry, dest_dir)
            print(f"OK: Verified and installed {saved}")
        except Exception as exc:
            print(str(exc), file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
