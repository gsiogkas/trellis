#!/usr/bin/env bash
# Build a release Trellis binary and install (or export) a user Flatpak.
#
# Usage (from repo root):
#   ./scripts/package-flatpak.sh
#   ./scripts/package-flatpak.sh --skip-build
#   ./scripts/package-flatpak.sh --bundle   # also write artifacts/*.flatpak
#
# Requires: flatpak, flatpak-builder, and org.gnome.Platform//47 + Sdk
# (flathub). Host Git is used at runtime via flatpak-spawn shims.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

FLATPAK_DIR="${ROOT}/packaging/flatpak"
STAGING="${FLATPAK_DIR}/staging"
BUILD_DIR="${ROOT}/artifacts/flatpak-build"
REPO_DIR="${ROOT}/artifacts/flatpak-repo"
MANIFEST="${FLATPAK_DIR}/dev.gsiogkas.trellis.yml"
APP_ID="dev.gsiogkas.trellis"

SKIP_BUILD=0
EXPORT_BUNDLE=0
for arg in "$@"; do
  case "$arg" in
    --skip-build) SKIP_BUILD=1 ;;
    --bundle) EXPORT_BUNDLE=1 ;;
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

if ! command -v flatpak >/dev/null 2>&1; then
  echo "flatpak is not installed." >&2
  exit 1
fi

flatpak_builder() {
  if command -v flatpak-builder >/dev/null 2>&1; then
    command flatpak-builder "$@"
    return
  fi
  if flatpak info --user org.flatpak.Builder >/dev/null 2>&1 \
    || flatpak info org.flatpak.Builder >/dev/null 2>&1; then
    flatpak run --command=flatpak-builder org.flatpak.Builder "$@"
    return
  fi
  echo "flatpak-builder is not installed." >&2
  echo "Arch: pacman -S flatpak-builder" >&2
  echo "Or: flatpak install --user flathub org.flatpak.Builder" >&2
  exit 1
}

find_binary() {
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

RUNTIME_VER="$(sed -n 's/^runtime-version: "\(.*\)"/\1/p' "$MANIFEST" | head -1)"
RUNTIME_VER="${RUNTIME_VER:-47}"

ensure_runtime() {
  local ref="$1"
  if flatpak info "$ref" >/dev/null 2>&1; then
    return 0
  fi
  echo "==> Installing Flatpak runtime ${ref} (user)…"
  flatpak install -y --user flathub "$ref"
}

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Building release binary (no installer bundles)…"
  if [[ ! -d node_modules ]]; then
    npm install
  fi
  npm run tauri build -- --no-bundle
fi

BIN_SRC="$(find_binary || true)"
if [[ -z "${BIN_SRC}" ]]; then
  echo "Missing release binary. Run without --skip-build first." >&2
  exit 1
fi

ICON_SRC="${ROOT}/src-tauri/icons/128x128.png"
if [[ ! -f "$ICON_SRC" ]]; then
  echo "Missing icon: ${ICON_SRC}" >&2
  exit 1
fi

echo "==> Staging Flatpak inputs…"
rm -rf "$STAGING"
mkdir -p "$STAGING" "$BUILD_DIR" "${ROOT}/artifacts"
install -Dm755 "$BIN_SRC" "${STAGING}/trellis"
install -Dm644 "$ICON_SRC" "${STAGING}/trellis.png"
chmod +x "${FLATPAK_DIR}"/*.sh

ensure_runtime "org.gnome.Platform//${RUNTIME_VER}" || true
ensure_runtime "org.gnome.Sdk//${RUNTIME_VER}" || true

echo "==> flatpak-builder (user install)…"
flatpak_builder \
  --user \
  --install \
  --force-clean \
  --repo="${REPO_DIR}" \
  "${BUILD_DIR}" \
  "${MANIFEST}"

if [[ "$EXPORT_BUNDLE" -eq 1 ]]; then
  VERSION="$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)"
  BUNDLE="${ROOT}/artifacts/Trellis-${VERSION}-x86_64.flatpak"
  echo "==> Exporting ${BUNDLE}…"
  flatpak build-bundle "${REPO_DIR}" "$BUNDLE" "$APP_ID"
  echo "Bundle: ${BUNDLE}"
fi

echo
echo "Installed Flatpak app: ${APP_ID}"
echo "Run with: flatpak run ${APP_ID}"
echo "Host Git (and optional gh / git-lfs) are used via flatpak-spawn shims."
echo "Repos under \$HOME are visible (--filesystem=home)."
