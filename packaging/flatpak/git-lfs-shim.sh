#!/bin/sh
# Run host git-lfs from inside the Flatpak sandbox (optional; fails if missing).
exec flatpak-spawn --host git-lfs "$@"
