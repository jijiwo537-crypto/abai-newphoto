#!/bin/bash
# 只在 Mac 上跑：把 App 的原生修圖預覽編成 Mac 測試程式（Mac Catalyst、不簽名、不裝手機），比「網頁畫」跟「原生畫」在螢幕上一不一樣清楚。
# 用法：bash tests/native-parity/preview/run.sh <輸出資料夾>
set -e
[ $# -ge 1 ] || { echo "用法：run.sh <輸出資料夾>"; exit 2; }
B=$1; R=$(cd "$(dirname "$0")/../../.." && pwd); A=$R/ios/App/App
. $R/tests/native-parity/layer/env.sh
[ -d $B/fw/Capacitor.framework ] || bash $R/tests/native-parity/layer/cap.sh $B
mkdir -p $B/app
# 測試用的複本：只改四處（測試給一個網頁畫面與 3 倍螢幕、碰得到 view、每一格上屏前先讓測試拿一份），原始檔不動
python3 - "$A/NativePreviewPlugin.swift" "$B/app/NativePreviewPlugin.swift" <<'PY'
import sys
s = open(sys.argv[1], encoding='utf8').read()
assert s.count("self.bridge?.webView") >= 2 and "UIScreen.main.scale" in s; s = s.replace("UIScreen.main.scale", "MacHook.scale"); s = s.replace("self.bridge?.webView", "(MacHook.web ?? self.bridge?.webView)")
for a, b in [("    private var view: ABAIMetalView?\n", "    var view: ABAIMetalView?\n"),
             ("        buffer.present(drawable)\n        buffer.commit()\n", "        MacHook.frame?(drawable.texture, buffer)\n        buffer.present(drawable)\n        buffer.commit()\n")]:
    assert s.count(a) == 1, a
    s = s.replace(a, b)
open(sys.argv[2], 'w', encoding='utf8').write(s)
PY
# 網頁那邊的頁面：結構跟修圖頁一樣，位置用 App 真正的 screenRectOf 算
node - "$R" "$B/app/page.html" <<'JS'
const [,, R, out] = process.argv, fs = require('fs'), ts = require(R + '/node_modules/typescript');
const src = fs.readFileSync(R + '/utils/nativeEditPreview.ts', 'utf8'), a = src.indexOf('export function screenRectOf'), b = src.indexOf('\n}', a) + 2;
if (a < 0) throw new Error('找不到 screenRectOf');
const fn = ts.transpileModule(src.slice(a, b).replace('export ', ''), { compilerOptions: { target: 'ES2022' } }).outputText;
fs.writeFileSync(out, `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:#000;height:100%}#a{position:absolute;left:0;top:56px;width:390px;height:542px;overflow:hidden}#h{width:100%;height:100%;transform-origin:0 0;display:flex;align-items:center;justify-content:center}canvas{display:block}</style><div id=a><div id=h></div></div><script>${fn}
let cv=null;async function setup(f,w,h,k,tx,ty){const host=document.getElementById('h');
 if(f){const im=new Image();await new Promise((r,j)=>{im.onload=r;im.onerror=()=>j(new Error('讀不到照片 '+f));im.src=f});
  /* ImageEditor 的工作圖：長邊 1800、寬高無條件捨去、高品質 */
  let pw=im.naturalWidth,ph=im.naturalHeight;if(pw>1800||ph>1800){const r=Math.min(1800/pw,1800/ph);pw=(pw*r)|0;ph=(ph*r)|0}
  const c=document.createElement('canvas');c.width=pw;c.height=ph;const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(im,0,0,pw,ph);
  if(cv)cv.width=cv.height=0;host.replaceChildren(c);cv=c}
 cv.style.width=w+'px';cv.style.height=h+'px';host.style.transform='translate('+tx+'px,'+ty+'px) scale('+k+')';
 const r=cv.getBoundingClientRect(),b=host.getBoundingClientRect(),m=new DOMMatrix(getComputedStyle(host).transform),q=screenRectOf(r,{left:b.left,top:b.top,k:m.a,tx:m.e,ty:m.f},cv.getContext('2d').getContextAttributes().willReadFrequently===false?1/devicePixelRatio:1);
 return [q.left,q.top,q.width,q.height,r.left,r.top,r.width,r.height]}</script>`);
JS
FILES="ABAIImageCore ABAIOptics ABAIFx ABAIFxEngine ABAIFxShaders ABAIPipeline ABAIDevelop ABAIColorCore ABAIMaskSelection ABAIDateStamp ABAICameraFx"
swiftc $SF -Onone -module-name ABAIPreviewQA -F $B/fw $LF $(for f in $FILES; do echo $A/$f.swift; done) $B/app/NativePreviewPlugin.swift $R/tests/native-parity/preview/main.swift $B/obj/*.o -o $B/app/preview
shift; $B/app/preview $B/app "$@"
