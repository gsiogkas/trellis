#!/bin/sh
# Prefer /app/bin shims (host git / gh / git-lfs) over anything else on PATH.
export PATH="/app/bin:${PATH}"
exec /app/bin/trellis-bin "$@"
