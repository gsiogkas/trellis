#!/usr/bin/env bash
# Build a Linux AppImage and copy it to artifacts/.
#
# Prefers the Tauri bundler; if that fails (common with hardlinked Cargo
# artifacts or missing FUSE), falls back to appimagetool + a local AppDir.
#
# Usage (from repo root):
#   ./scripts/package-appimage.sh
#   npm run package:appimage
#
# Needs WebKitGTK 4.1 / librsvg / patchelf for the Tauri path. Fallback needs
# network once to fetch appimagetool (cached under artifacts/).
# On Arch / CachyOS: webkit2gtk-4.1 librsvg patchelf (and base-devel).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SKIP_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --skip-build) SKIP_BUILD=1 ;;
    -h|--help)
      sed -n '2,16p' "$0"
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
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-${ROOT}/target}"
export APPIMAGE_EXTRACT_AND_RUN="${APPIMAGE_EXTRACT_AND_RUN:-1}"

VERSION="$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)"
ARCH="$(uname -m)"
case "$ARCH" in
  x86_64|amd64) DEB_ARCH=amd64; APPIMAGE_ARCH=x86_64 ;;
  aarch64|arm64) DEB_ARCH=arm64; APPIMAGE_ARCH=aarch64 ;;
  *) DEB_ARCH=$ARCH; APPIMAGE_ARCH=$ARCH ;;
esac

find_binary() {
  local candidates=(
    "${CARGO_TARGET_DIR}/release/trellis"
    "${ROOT}/target/release/trellis"
    "${ROOT}/src-tauri/target/release/trellis"
  )
  local path best="" best_mtime=0 mtime
  for path in "${candidates[@]}"; do
    if [[ -x "$path" ]]; then
      mtime=$(stat -c %Y "$path" 2>/dev/null || echo 0)
      if [[ "$mtime" -ge "$best_mtime" ]]; then
        best=$path
        best_mtime=$mtime
      fi
    fi
  done
  [[ -n "$best" ]] || return 1
  echo "$best"
}

break_hardlink() {
  local path="$1"
  [[ -f "$path" ]] || return 0
  local links
  links=$(stat -c %h "$path" 2>/dev/null || echo 1)
  if [[ "$links" -gt 1 ]]; then
    local tmp="${path}.own.$$"
    cp -f "$path" "$tmp"
    mv -f "$tmp" "$path"
    chmod u+w "$path" || true
  fi
}

find_appimage() {
  find \
    "${ROOT}/src-tauri/target/release/bundle/appimage" \
    "${CARGO_TARGET_DIR}/release/bundle/appimage" \
    "${ROOT}/target/release/bundle/appimage" \
    "${ARTIFACTS}" \
    -name 'Trellis_*.AppImage' -type f 2>/dev/null | sort -u
}

ensure_appimagetool() {
  local tool="${ARTIFACTS}/appimagetool"
  if [[ -x "$tool" ]]; then
    echo "$tool"
    return 0
  fi
  local url="https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${APPIMAGE_ARCH}.AppImage"
  echo "==> Fetching appimagetool…" >&2
  curl -fsSL -o "$tool" "$url"
  chmod +x "$tool"
  echo "$tool"
}

fallback_appimage() {
  local bin="$1"
  local tool appdir out
  tool="$(ensure_appimagetool)"
  appdir="${ARTIFACTS}/appdir"
  out="${ARTIFACTS}/Trellis_${VERSION}_${DEB_ARCH}.AppImage"
  echo "==> Building AppImage via appimagetool fallback…"
  rm -rf "$appdir"
  mkdir -p \
    "${appdir}/usr/bin" \
    "${appdir}/usr/share/applications" \
    "${appdir}/usr/share/icons/hicolor/128x128/apps"
  install -Dm755 "$bin" "${appdir}/usr/bin/trellis"
  install -Dm644 "${ROOT}/src-tauri/icons/128x128.png" "${appdir}/trellis.png"
  install -Dm644 "${ROOT}/src-tauri/icons/128x128.png" \
    "${appdir}/usr/share/icons/hicolor/128x128/apps/trellis.png"
  cat > "${appdir}/trellis.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Trellis
GenericName=Git client
Comment=Fast cross-platform Git client
Exec=trellis
Icon=trellis
Terminal=false
Categories=Development;RevisionControl;
StartupWMClass=dev.gsiogkas.trellis
EOF
  printf '%s\n' '#!/bin/sh' 'HERE="$(dirname "$(readlink -f "$0")")"' 'exec "$HERE/usr/bin/trellis" "$@"' \
    > "${appdir}/AppRun"
  chmod +x "${appdir}/AppRun"
  ARCH="$APPIMAGE_ARCH" "$tool" --no-appstream "$appdir" "$out"
  chmod +x "$out"
  echo "$out"
}

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Building release binary…"
  if [[ ! -d node_modules ]]; then
    npm install
  fi
  npm run tauri build -- --no-bundle
fi

BIN="$(find_binary || true)"
if [[ -z "${BIN}" ]]; then
  echo "Missing release binary under ${CARGO_TARGET_DIR}/release/trellis" >&2
  exit 1
fi
break_hardlink "$BIN"

echo "==> Trying Tauri AppImage bundler…"
if npm run tauri build -- \
  --bundles appimage \
  --config '{"bundle":{"createUpdaterArtifacts":false}}'; then
  :
else
  echo "==> Tauri AppImage bundler failed; using appimagetool fallback."
  fallback_appimage "$BIN" >/dev/null
fi

mapfile -t IMAGES < <(find_appimage)
if [[ ${#IMAGES[@]} -eq 0 ]]; then
  fallback_appimage "$BIN" >/dev/null
  mapfile -t IMAGES < <(find_appimage)
fi

if [[ ${#IMAGES[@]} -eq 0 ]]; then
  echo "No AppImage produced." >&2
  exit 1
fi

BEST=""
BEST_MTIME=0
for path in "${IMAGES[@]}"; do
  mtime=$(stat -c %Y "$path" 2>/dev/null || echo 0)
  if [[ "$mtime" -ge "$BEST_MTIME" ]]; then
    BEST=$path
    BEST_MTIME=$mtime
  fi
done

NAME="$(basename "$BEST")"
DEST="${ARTIFACTS}/${NAME}"
if [[ "$(readlink -f "$BEST")" != "$(readlink -f "$DEST")" ]]; then
  cp -f "$BEST" "$DEST"
fi
chmod +x "$DEST"

# Also copy .deb when present (handy sibling artifact).
DEB_SRC="${CARGO_TARGET_DIR}/release/bundle/deb/Trellis_${VERSION}_${DEB_ARCH}.deb"
if [[ -f "$DEB_SRC" ]]; then
  cp -f "$DEB_SRC" "${ARTIFACTS}/"
fi

echo
echo "AppImage ready:"
echo "  ${DEST}"
echo
echo "Run with:"
echo "  ${DEST}"
