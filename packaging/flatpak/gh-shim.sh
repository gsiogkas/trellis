#!/bin/sh
# Run host GitHub CLI from inside the Flatpak sandbox (optional; fails if missing).
exec flatpak-spawn --host gh "$@"
