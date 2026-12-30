#!/bin/bash
# 真的拼圖頁面、WebKit 核心：選取框在各種倍率都要四邊一樣粗、不糊。需要先開 npx vite --port 4321
set -e
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; U="${BASE_URL:-http://127.0.0.1:4321/}"; bad=0
swiftc -O tests/webkit/frame-page.swift -o "$T/m" 2>/dev/null
R="window.__abaiCreativeProbe&&document.querySelector('[data-photo-cell]')&&+document.querySelector('[data-creative-stage] canvas').width>300"
for q in "case=multi-photo" "case=solo-around-multi" "case=mask-right-star&simple"; do echo "── $q"; "$T/m" "${U}creative-scene-parity.html?$q" "$R" tests/webkit/frame-page.js || bad=1; done
echo "── 跨頁"; "$T/m" "${U}layout-tiled-qa.html?float" "document.querySelector('[data-layout-content-wrapper] [data-photo-cell],[data-layout-content-wrapper] canvas')" tests/webkit/frame-page.js || bad=1
exit $bad
