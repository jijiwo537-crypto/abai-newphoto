#!/bin/bash
# 選中的物件自己一個圖層：三層疊起來＝整張；放大、縮小、旋轉後的樣子＝重新畫的樣子。每一種圖形都比，用 WebKit（跟 iPhone 同一個核心）。需要先開 npx vite --port 4321
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; U="${BASE_URL:-http://127.0.0.1:4321/}"
swiftc -O tests/webkit/page-run.swift -o "$T/m" 2>/dev/null || exit 1
N=1; for ((i=0;i<N;i++)); do
  "$T/m" "${U}creative-scene-parity.html?case=every-object&page=$i" "window.__abaiCreativeProbe&&+document.querySelector('[data-creative-stage] canvas').width>300" "await new Promise(r=>setTimeout(r,1500));$(cat tests/webkit/object-lift.js)" 120 > "$T/$i.json" || { echo "✗ 第 $i 頁沒跑完"; head -c 600 "$T/$i.json"; exit 1; }
  [ $i = 0 ] && N=$(python3 -c "import json;print(json.load(open('$T/0.json'))['pages'])") && N=${PAGES:-$N}
done
python3 - "$T" "$N" <<'PY'
import json,sys
R=[json.load(open(f'{sys.argv[1]}/{i}.json')) for i in range(int(sys.argv[2]))]; O=[o for r in R for o in r['rows']]; good=[o for o in O if not o['why']]; bad=0
print('大小',R[0]['size'],'共',len(O),'個；不能自己一層：','、'.join(sorted({f"{o['id']}（{o['why']}）" for o in O if o['why']})) or '沒有')
if any('出錯' in o['why'] or '不出來' in o['why'] or '留不下' in o['why'] for o in O): bad=1; print('✗ 有物件畫不出來')
# 重新取樣的邊緣會有零星幾點；超過物件面積 1% 才是形狀、粗細、位置變了
for key,name,part in (('flat','三層疊起來＝整張',0),('up','放大 1.6 倍＝重新畫',.01*2.56),('turn','縮到 0.6 倍轉 25 度＝重新畫',.01*.36)):
    B=sorted([o for o in good if o[key][0]>24 and o[key][1]>max(6,o['area']*part)],key=lambda o:-o[key][1]); bad|=bool(B)
    print('✓' if not B else '✗',f"{name}：{len(good)} 種，看得出不同的 {len(B)} 種；最多差 {max(o[key][0] for o in good)} 階",'、'.join(f"{o['id']} 差{o[key][0]}階/{o[key][1]}點@{o[key][2]}" for o in B[:40]))
print('  畫物件那一層最久',max(o['ms'] for o in good),'毫秒'); sys.exit(bad)
PY
