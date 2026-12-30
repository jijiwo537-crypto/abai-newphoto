#!/bin/bash
# 靜止的物件貼小圖＝直接畫：面板上每一種圖形＋各種文字，用 WebKit（跟 iPhone 同一個核心）比。需要先開 npx vite --port 4321
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; U="${BASE_URL:-http://127.0.0.1:4321/}"
swiftc -O tests/webkit/page-run.swift -o "$T/m" 2>/dev/null || exit 1
N=1; for ((i=0;i<N;i++)); do
  "$T/m" "${U}creative-scene-parity.html?case=every-object&page=$i" "window.__abaiCreativeProbe&&+document.querySelector('[data-creative-stage] canvas').width>300" "await new Promise(r=>setTimeout(r,1500));$(cat tests/webkit/still-objects.js)" 60 > "$T/$i.json" || { echo "✗ 第 $i 頁沒跑完"; exit 1; }
  [ $i = 0 ] && N=$(python3 -c "import json;print(json.load(open('$T/0.json'))['pages'])")
done
python3 - "$T" "$N" <<'PY'
import json,sys
R=[json.load(open(f'{sys.argv[1]}/{i}.json')) for i in range(int(sys.argv[2]))]; O=[o for r in R for o in r['objs']]; B=sorted([o for o in O if o[2]>8 and o[3]>12],key=lambda o:-o[3])
print('✓' if not B else '✗',f"WebKit 小圖＝直接畫：{len(O)} 種，看得出不同（超過 8 階、4 個像素）的 {len(B)} 種；全部最多差 {max(o[2] for o in O)} 階、在 2 階以內的 {sum(o[2]<=2 for o in O)} 種",'、'.join(f'{o[0]}({o[1]}{"｜"+o[4] if o[4] else ""}) 差{o[2]}/{o[3]}點' for o in B[:30]))
print('  重畫一格：貼小圖',max(r['tile'] for r in R),'毫秒、全部直接畫',max(r['live'] for r in R),'毫秒（最慢的一頁）',R[0]['size'])
slow=[r for r in R if r['tile']>8]; print('✓' if not slow else '✗','貼小圖每格都在 8 毫秒內'); sys.exit(1 if B or slow else 0)
PY
