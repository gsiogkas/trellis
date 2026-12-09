#!/usr/bin/env bash
# Build a release Trellis binary and install it for the current user on Linux
# (Arch / CachyOS / any distro with a normal ~/.local layout).
#
# Usage (from repo root):
#   ./scripts/install-local-linux.sh
#   ./scripts/install-local-linux.sh --skip-build   # reinstall last build only
#   ./scripts/install-local-linux.sh --prefix /usr  # needs write access / sudo
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PREFIX="${HOME}/.local"
SKIP_BUILD=0
for arg in "$@"; do
  case "$arg" in
    --skip-build) SKIP_BUILD=1 ;;
    --prefix=*) PREFIX="${arg#*=}" ;;
    --prefix) echo "Use --prefix=/path"; exit 2 ;;
    -h|--help)
      sed -n '2,12p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

ICON_ID="dev.gsiogkas.trellis"
DESKTOP_NAME="${ICON_ID}.desktop"
# Prefer several sizes so menus / docks do not fall back to a stale or generic mark.
ICON_SIZES=(32 64 128 256 512)

find_binary() {
  # Prefer the newest executable among known Cargo output dirs.
  local candidates=(
    "${ROOT}/target/release/trellis"
    "${ROOT}/src-tauri/target/release/trellis"
  )
  if [[ -n "${CARGO_TARGET_DIR:-}" ]]; then
    candidates+=("${CARGO_TARGET_DIR}/release/trellis")
  fi
  local path best="" best_mtime=0 mtime
  for path in "${candidates[@]}"; do
    if [[ -x "$path" ]]; then
      mtime=$(stat -c %Y "$path" 2>/dev/null || stat -f %m "$path" 2>/dev/null || echo 0)
      if [[ "$mtime" -ge "$best_mtime" ]]; then
        best=$path
        best_mtime=$mtime
      fi
    fi
  done
  if [[ -n "$best" ]]; then
    echo "$best"
    return 0
  fi
  return 1
}

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Building release binary (no installer bundles)…"
  if [[ ! -d node_modules ]]; then
    npm install
  fi
  # Skip AppImage/deb/rpm so rebuilds stay faster for local use.
  npm run tauri build -- --no-bundle
fi

BIN_SRC="$(find_binary || true)"
if [[ -z "${BIN_SRC}" ]]; then
  echo "Missing release binary. Expected one of:" >&2
  echo "  ${ROOT}/target/release/trellis" >&2
  echo "  ${ROOT}/src-tauri/target/release/trellis" >&2
  echo "Run without --skip-build first." >&2
  exit 1
fi

BIN_DIR="${PREFIX}/bin"
APP_DIR="${PREFIX}/share/applications"
ICON_BASE="${PREFIX}/share/icons/hicolor"
mkdir -p "$BIN_DIR" "$APP_DIR"

echo "==> Installing to ${PREFIX}…"
echo "    binary: ${BIN_SRC}"
install -Dm755 "$BIN_SRC" "${BIN_DIR}/trellis"

install_icon() {
  local size="$1" src="$2"
  local dir="${ICON_BASE}/${size}x${size}/apps"
  mkdir -p "$dir"
  # App-id name (preferred) plus short name for older menu caches.
  install -Dm644 "$src" "${dir}/${ICON_ID}.png"
  install -Dm644 "$src" "${dir}/trellis.png"
}

for size in "${ICON_SIZES[@]}"; do
  case "$size" in
    32) src="${ROOT}/src-tauri/icons/32x32.png" ;;
    64) src="${ROOT}/src-tauri/icons/64x64.png" ;;
    128) src="${ROOT}/src-tauri/icons/128x128.png" ;;
    256) src="${ROOT}/src-tauri/icons/128x128@2x.png" ;;
    512) src="${ROOT}/src-tauri/icons/icon.png" ;;
    *) continue ;;
  esac
  if [[ -f "$src" ]]; then
    install_icon "$size" "$src"
  fi
done

VERSION="$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)"
# Absolute Exec so desktop menus find the app even when ~/.local/bin is not in the
# session PATH used by the launcher.
cat > "${APP_DIR}/${DESKTOP_NAME}" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Trellis
GenericName=Git client
Comment=Fast cross-platform Git client
Exec=${BIN_DIR}/trellis %F
TryExec=${BIN_DIR}/trellis
Icon=${ICON_ID}
Terminal=false
Categories=Development;RevisionControl;
StartupNotify=true
StartupWMClass=dev.gsiogkas.trellis
MimeType=inode/directory;
Keywords=git;vcs;
X-Trellis-Version=${VERSION}
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${PREFIX}/share/applications" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${ICON_BASE}" >/dev/null 2>&1 || true
fi
# Drop any stale short-name-only cache entry that might still point at an old mark.
rm -f "${PREFIX}/share/icons/hicolor/128x128/apps/trellis.png.bak" 2>/dev/null || true

echo
echo "Installed Trellis ${VERSION} → ${BIN_DIR}/trellis"
echo "Desktop entry → ${APP_DIR}/${DESKTOP_NAME}"
if [[ ":$PATH:" != *":${BIN_DIR}:"* ]]; then
  echo "Add ${BIN_DIR} to PATH (e.g. export PATH=\"\$HOME/.local/bin:\$PATH\")."
fi
echo "Launch from the app menu (search “Trellis”) or run: trellis"
echo "If the menu entry is missing, log out/in once or run: update-desktop-database ~/.local/share/applications"
echo "After code changes, re-run: npm run install:local"
