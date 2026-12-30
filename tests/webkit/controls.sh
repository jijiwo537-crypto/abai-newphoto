#!/bin/bash
# 原生畫的工具列、滑桿 vs WebKit 逐像素比。需要先開 npx vite --port 4321
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
swiftc -parse-as-library -O tests/webkit/controls.swift ios/App/App/ABAIControlArt.swift ios/App/App/ABAISVGPath.swift -o "$T/m" || exit 1
"$T/m" "${BASE_URL:-http://127.0.0.1:4321/}creative-scene-parity.html?case=every-object"
