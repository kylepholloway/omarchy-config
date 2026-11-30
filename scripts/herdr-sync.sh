#!/usr/bin/env bash
# Sync Herdr desktop customizations between this repo and the live Herdr home.
# Works on Omarchy, macOS and Linux servers (Herdr's home is ~/.config/herdr-app
# everywhere unless HERDR_APP_HOME says otherwise). See docs/herdr-app.md.
#
#   scripts/herdr-sync.sh pull   repo -> live (after git pull on another computer)
#   scripts/herdr-sync.sh push   live -> repo (after editing the live files; then commit)
#
# Copies, never symlinks: Herdr refuses mod imports that resolve outside its folder.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$REPO/config/herdr-app"
LIVE="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
MODS=(my-spaces Home my-tabs my-toast)
FILES=(layouts/brands.json keys.json settings.json)
EXCLUDES=(--exclude gpui-kit.d.ts --exclude jsconfig.json --exclude __pycache__ --exclude .DS_Store)

case "${1:-}" in
  pull)
    mkdir -p "$LIVE/mods" "$LIVE/layouts"
    for m in "${MODS[@]}"; do
      # Replace any old symlinks (from an earlier install.sh) with real files.
      find "$LIVE/mods/$m" -type l -delete 2>/dev/null || true
      rsync -a "${EXCLUDES[@]}" "$SRC/mods/$m/" "$LIVE/mods/$m/"
    done
    for f in "${FILES[@]}"; do
      [[ -L $LIVE/$f ]] && rm -f "$LIVE/$f"
      cp -p "$SRC/$f" "$LIVE/$f"
    done
    if command -v herdr-app >/dev/null; then
      for m in "${MODS[@]}"; do herdr-app check "$LIVE/mods/$m" 2>&1 | tail -1; done
    fi
    echo "Pulled into $LIVE. If Herdr is open: herdr-app do layout.switch --name brands"
    ;;
  push)
    for m in "${MODS[@]}"; do
      rsync -a --delete "${EXCLUDES[@]}" "$LIVE/mods/$m/" "$SRC/mods/$m/"
    done
    for f in "${FILES[@]}"; do cp -p "$LIVE/$f" "$SRC/$f"; done
    git -C "$REPO" status --short -- config/herdr-app
    ;;
  *)
    echo "usage: $0 pull|push" >&2
    exit 2
    ;;
esac
