#!/bin/bash
# 毛玻璃類遮罩「只搬一塊」＝「整張搬」：WebKit（跟 iPhone 同一個核心）。需要先開 npx vite --port 4321
set -e
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; U="${BASE_URL:-http://127.0.0.1:4321/}"
swiftc -O tests/webkit/page-run.swift -o "$T/m" 2>/dev/null
"$T/m" "${U}creative-scene-parity.html?case=gingham" "window.__abaiCreativeProbe" "$(cat tests/webkit/mask-region.js)" 60 | python3 -c "
import sys,json
o=json.loads(sys.stdin.read()); ok=not o['bad'] and o['used']>o['cases']*.6 and not o['cpu']
print('✓' if ok else '✗',f\"遮罩只搬一塊：{o['cases']} 種擺法（{o['used']} 種真的只搬一塊）跟整張算的差最多 {o['worst'][0]} 階；每格 {o['ms']['整張']} → {o['ms']['只搬一塊']} 毫秒\",o['err'])
for b in o['bad'][:12]: print('   ',b)
sys.exit(0 if ok else 1)"
