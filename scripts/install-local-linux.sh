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

BIN_SRC="${ROOT}/src-tauri/target/release/trellis"
ICON_SRC="${ROOT}/src-tauri/icons/128x128.png"
DESKTOP_NAME="dev.cvrlab.trellis.desktop"

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Building release binary (no installer bundles)…"
  if [[ ! -d node_modules ]]; then
    npm install
  fi
  # Skip AppImage/deb/rpm so rebuilds stay faster for local use.
  npm run tauri build -- --no-bundle
fi

if [[ ! -x "$BIN_SRC" ]]; then
  echo "Missing binary: $BIN_SRC" >&2
  echo "Run without --skip-build first." >&2
  exit 1
fi

BIN_DIR="${PREFIX}/bin"
APP_DIR="${PREFIX}/share/applications"
ICON_DIR="${PREFIX}/share/icons/hicolor/128x128/apps"
mkdir -p "$BIN_DIR" "$APP_DIR" "$ICON_DIR"

echo "==> Installing to ${PREFIX}…"
install -Dm755 "$BIN_SRC" "${BIN_DIR}/trellis"

if [[ -f "$ICON_SRC" ]]; then
  install -Dm644 "$ICON_SRC" "${ICON_DIR}/trellis.png"
fi

VERSION="$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)"
cat > "${APP_DIR}/${DESKTOP_NAME}" <<EOF
[Desktop Entry]
Type=Application
Name=Trellis
GenericName=Git client
Comment=Fast cross-platform Git client
Exec=trellis
Icon=trellis
Terminal=false
Categories=Development;RevisionControl;
StartupWMClass=trellis
Keywords=git;vcs;
X-Trellis-Version=${VERSION}
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "${PREFIX}/share/applications" >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${PREFIX}/share/icons/hicolor" >/dev/null 2>&1 || true
fi

echo
echo "Installed Trellis ${VERSION} → ${BIN_DIR}/trellis"
if [[ ":$PATH:" != *":${BIN_DIR}:"* ]]; then
  echo "Add ${BIN_DIR} to PATH (e.g. export PATH=\"\$HOME/.local/bin:\$PATH\")."
fi
echo "Launch with: trellis"
echo "After code changes, re-run: npm run install:local"
