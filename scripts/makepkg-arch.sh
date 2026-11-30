#!/usr/bin/env bash
# Build and install an Arch package (pacman) from this tree.
# Requires: base-devel, webkit2gtk-4.1, node, rust.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PKGDIR="${ROOT}/packaging/arch"
cd "$PKGDIR"

# Refresh pkgver line from workspace Cargo.toml so bumping the repo is enough.
VER="$(sed -n 's/^version = "\(.*\)"/\1/p' "${ROOT}/Cargo.toml" | head -1)"
sed -i "s/^pkgver=.*/pkgver=${VER}/" PKGBUILD

echo "==> makepkg -si for trellis ${VER}"
makepkg -si --noconfirm "$@"
