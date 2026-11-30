#!/usr/bin/env bash
# Build a macOS .app / .dmg via tauri build.
#   bash scripts/macos/build-dmg.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
command -v cargo >/dev/null || { echo "install Rust (rustup)"; exit 1; }
command -v npm >/dev/null || { echo "install Node.js"; exit 1; }
npm install
npm run tauri -- build
echo "Artifacts under src-tauri/target/release/bundle/"
