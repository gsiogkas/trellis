#!/usr/bin/env bash
# Rebuild desktop / store icons from the Trellis mark (not the Tauri default).
#
# Usage (from repo root):
#   ./scripts/refresh-icons.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SRC="${ROOT}/public/logo.svg"
MASTER="${ROOT}/branding/app-icon.png"

if [[ ! -f "$SRC" ]]; then
  echo "Missing ${SRC}" >&2
  exit 1
fi

mkdir -p "${ROOT}/branding"
if command -v rsvg-convert >/dev/null 2>&1; then
  rsvg-convert -w 1024 -h 1024 "$SRC" -o "$MASTER"
elif command -v magick >/dev/null 2>&1; then
  magick -background none "$SRC" -resize 1024x1024 "$MASTER"
else
  echo "Need rsvg-convert or ImageMagick to rasterize logo.svg" >&2
  exit 1
fi

cp "$SRC" "${ROOT}/src/assets/logo.svg"
npm run tauri -- icon "$MASTER"
cp "${ROOT}/src-tauri/icons/32x32.png" "${ROOT}/public/favicon.png"

echo "Icons refreshed from ${SRC}"
echo "Reinstall the desktop app so the shell picks them up: npm run install:local"
