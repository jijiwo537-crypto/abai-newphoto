#!/bin/bash
# 修圖頁：原生要照「網頁畫布真正畫在哪裡」放，換手才不會動（不用開伺服器）
set -e
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
node tests/webkit/canvas-snap.gen.mjs "$T/t.html"
swiftc -O tests/webkit/canvas-snap.swift -o "$T/m" 2>/dev/null
"$T/m" "$T/t.html"
