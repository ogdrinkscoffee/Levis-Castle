#!/usr/bin/env bash
# Mandatory Android 16 KB ELF Page-Size & Signing Verification Gate (ADR-0003 / ACT-109).
# Fails closed on any alignment, ABI, size budget, or signature violation.

set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/verify_16kb_elf.sh <path/to/app.apk> [--allow-unsigned] [--max-mb 65]

Checks:
  1. APK exists and stays <= max-mb base footprint (default 65 MiB; no bundled Maia-3 mega-packs).
  2. zipalign -c -P 16 -v 4 passes on the APK.
  3. Only arm64-v8a native .so libraries are present under lib/.
  4. readelf -l confirms every LOAD segment in every lib/arm64-v8a/*.so has Align >= 0x4000 (16384 B).
  5. apksigner verify --verbose passes (unless --allow-unsigned is passed for unsigned CI debug APKs).
EOF
}

if [[ $# -lt 1 ]]; then
  usage >&2
  exit 2
fi

if [[ "$1" == "-h" || "$1" == "--help" ]]; then
  usage
  exit 0
fi

APK_PATH="$1"
shift

ALLOW_UNSIGNED=0
MAX_MB=65

while [[ $# -gt 0 ]]; do
  case "$1" in
    --allow-unsigned)
      ALLOW_UNSIGNED=1
      shift
      ;;
    --max-mb)
      [[ $# -ge 2 ]] || { echo "ERROR: --max-mb requires a value" >&2; exit 2; }
      MAX_MB="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ ! -f "$APK_PATH" ]]; then
  echo "FAIL: APK not found: $APK_PATH" >&2
  exit 1
fi

for cmd in zipalign unzip readelf apksigner; do
  if [[ "$cmd" == "apksigner" && "$ALLOW_UNSIGNED" -eq 1 ]]; then
    continue
  fi
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "FAIL: Required verification tool missing from PATH: $cmd" >&2
    exit 1
  fi
done

APK_BYTES=$(wc -c < "$APK_PATH")
MAX_BYTES=$((MAX_MB * 1024 * 1024))
if [[ "$APK_BYTES" -gt "$MAX_BYTES" ]]; then
  echo "FAIL: APK exceeds base budget ($APK_BYTES bytes > $MAX_BYTES bytes / ${MAX_MB} MiB)" >&2
  exit 1
fi
echo "OK: APK footprint ${APK_BYTES} bytes (<= ${MAX_MB} MiB base budget)"

echo "Checking zipalign -c -P 16 -v 4 ..."
zipalign -c -P 16 -v 4 "$APK_PATH"

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

unzip -q "$APK_PATH" "lib/*" -d "$TMP_DIR" || true

if [[ ! -d "$TMP_DIR/lib" ]]; then
  echo "FAIL: No native lib/ directory found inside APK (expected lib/arm64-v8a/*.so)" >&2
  exit 1
fi

for abi_dir in "$TMP_DIR/lib"/*; do
  abi="$(basename "$abi_dir")"
  if [[ "$abi" != "arm64-v8a" ]]; then
    echo "FAIL: Unexpected ABI directory in APK: lib/$abi (strictly arm64-v8a only)" >&2
    exit 1
  fi
done

shopt -s nullglob
SO_FILES=("$TMP_DIR"/lib/arm64-v8a/*.so)
shopt -u nullglob

if [[ ${#SO_FILES[@]} -eq 0 ]]; then
  echo "FAIL: No .so libraries found under lib/arm64-v8a/" >&2
  exit 1
fi

for so in "${SO_FILES[@]}"; do
  so_name="$(basename "$so")"
  aligns="$(readelf -lW "$so" | awk '$1 == "LOAD" { print $NF }')"
  if [[ -z "$aligns" ]]; then
    echo "FAIL: No PT_LOAD segments found in $so_name" >&2
    exit 1
  fi
  for a in $aligns; do
    dec_align=$((a))
    if [[ "$dec_align" -lt 16384 ]]; then
      echo "FAIL: $so_name has PT_LOAD Align=$a (< 16384 / 0x4000)" >&2
      exit 1
    fi
  done
  echo "OK: $so_name LOAD segments aligned >= 16 KB"
done

if [[ "$ALLOW_UNSIGNED" -eq 0 ]]; then
  echo "Verifying APK signature with apksigner ..."
  apksigner verify --verbose "$APK_PATH"
else
  echo "NOTE: Signature check skipped (--allow-unsigned debug CI mode)."
fi

echo "PASS: 16 KB ELF & packaging verification complete for $APK_PATH"
echo "Device emulator check: adb shell getconf PAGE_SIZE  # expected output: 16384"
