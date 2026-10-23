#!/usr/bin/env bash
# rsuri(bizhelp 원본)를 ~/dev/rsuri 에 받아 최신으로 맞춘다. 이미 있으면 pull 만.
set -euo pipefail
DIR="${RSURI_DIR:-$HOME/dev/rsuri}"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only origin main
else
  mkdir -p "$(dirname "$DIR")"
  git clone https://github.com/playskang-svg/rsuri "$DIR"
fi
echo "ready: $DIR/bizhelp"
echo "build : cd $DIR/bizhelp && node scripts/build.mjs && npm run seo"
