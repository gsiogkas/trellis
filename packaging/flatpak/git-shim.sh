#!/bin/sh
# Run host Git from inside the Flatpak sandbox.
exec flatpak-spawn --host git "$@"
