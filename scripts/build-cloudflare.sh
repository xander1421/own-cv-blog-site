#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
game="${KAYBER_DIST:-$HOME/Projects/keybr-rs/dist}"
brick="${BRICK_DIST:-$HOME/Projects/brick-9999/dist}"
test -s "$game/pkg/keybr_app_bg.wasm" || { echo 'Build Kayber with make web and set KAYBER_DIST to its dist directory.' >&2; exit 1; }
if [ -s "$brick/pkg/brick_web_bg.wasm" ]; then
  mkdir -p public/brick
  cp -R "$brick"/{brick-mp.js,pkg} public/brick/
fi
PUBLIC_CF_BUILD=1 npm run build
cp cloudflare/_headers cloudflare/_redirects dist/
mkdir -p dist/kayber
cp -R "$game"/{index.html,ads.js,account.js,support.js,rooms.js,keybr-rs.svg,privacy,pkg} dist/kayber/
