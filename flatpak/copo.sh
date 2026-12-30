#!/bin/sh
# Lanceur Flatpak de COPO (zypak : bac à sable de Chromium dans celui de Flatpak)
export CHROME_DESKTOP=io.github.gbulleryahen_hash.Copo.desktop
export TMPDIR="$XDG_RUNTIME_DIR/app/$FLATPAK_ID"
exec zypak-wrapper /app/electron/electron /app/copo "$@"
