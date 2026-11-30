#!/usr/bin/env bash
# Build synthetic small/medium/large fixtures and time Trellis vs raw git.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
ARGS=("${@:-}")
if [[ ${#ARGS[@]} -eq 0 ]]; then
  ARGS=(--all --markdown)
fi
exec cargo run -p trellis-core --release --example bench_suite -- "${ARGS[@]}"
