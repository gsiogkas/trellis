#!/usr/bin/env bash
# Build a Linux AppImage via the Tauri bundler and copy it to artifacts/.
#
# Usage (from repo root):
#   ./scripts/package-appimage.sh
#   npm run package:appimage
#
# Needs the usual Tauri Linux build deps (webkit2gtk-4.1, etc.) plus AppImage
# tooling Tauri downloads or expects (patchelf, appimagetool / linuxdeploy).
# On Arch / CachyOS: webkit2gtk-4.1 librsvg patchelf (and base-devel).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SKIP_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --skip-build) SKIP_BUILD=1 ;;
    -h|--help)
      sed -n '2,14p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

ARTIFACTS="${ROOT}/artifacts"
mkdir -p "$ARTIFACTS"

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Building Trellis AppImage…"
  if [[ ! -d node_modules ]]; then
    npm install
  fi
  # Local packaging does not require updater signing keys.
  npm run tauri build -- \
    --bundles appimage \
    --config '{"bundle":{"createUpdaterArtifacts":false}}'
fi

mapfile -t IMAGES < <(
  find \
    "${ROOT}/src-tauri/target/release/bundle/appimage" \
    "${ROOT}/target/release/bundle/appimage" \
    -name 'Trellis_*.AppImage' -type f 2>/dev/null | sort -u
)

if [[ ${#IMAGES[@]} -eq 0 ]]; then
  echo "No AppImage found under src-tauri/target/release/bundle/appimage/" >&2
  echo "Run without --skip-build, and ensure AppImage deps are installed." >&2
  exit 1
fi

# Prefer the newest mtime if several match.
BEST=""
BEST_MTIME=0
for path in "${IMAGES[@]}"; do
  mtime=$(stat -c %Y "$path" 2>/dev/null || stat -f %m "$path" 2>/dev/null || echo 0)
  if [[ "$mtime" -ge "$BEST_MTIME" ]]; then
    BEST=$path
    BEST_MTIME=$mtime
  fi
done

NAME="$(basename "$BEST")"
DEST="${ARTIFACTS}/${NAME}"
cp -f "$BEST" "$DEST"
chmod +x "$DEST"

echo
echo "AppImage ready:"
echo "  ${BEST}"
echo "  ${DEST}"
echo
echo "Run with:"
echo "  ${DEST}"
