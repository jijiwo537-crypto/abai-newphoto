#!/bin/bash
# 只在 Mac 上跑：把 App 的原生拼圖層編成 Mac 測試程式（Mac Catalyst、不簽名、不裝手機），畫瀏覽器測試存出來的作品來比。
# 用法：bash tests/native-parity/layer/run.sh <輸出資料夾> <作品資料夾> [作品…]
# 作品資料夾先用 NATIVE=<資料夾> node tests/native-parity/scene/solo.cjs 產生。
set -e
[ $# -ge 2 ] || { echo "用法：run.sh <輸出資料夾> <作品資料夾> [作品…]"; exit 2; }
B=$1; CASES=$2; shift 2
R=$(cd "$(dirname "$0")/../../.." && pwd); A=$R/ios/App/App
. $R/tests/native-parity/layer/env.sh
[ -d $B/fw/Capacitor.framework ] || bash $R/tests/native-parity/layer/cap.sh $B
mkdir -p $B/app
# 測試用的複本：只改兩處（view 給測試碰得到、每一格上屏前先讓測試拿一份），原始檔不動
python3 - "$A/NativeCollageLayerPlugin.swift" "$B/app/NativeCollageLayerPlugin.swift" <<'PY'
import sys
s = open(sys.argv[1], encoding='utf8').read()
for a, b in [("    private var view: ABAICollageLayerView?\n", "    var view: ABAICollageLayerView?\n"),
             ("            if !viaTxn { buffer.present(drawable) }\n", "            MacHook.frame?(drawable.texture, buffer)\n            if !viaTxn { buffer.present(drawable) }\n")]:
    assert s.count(a) == 1, a
    s = s.replace(a, b)
open(sys.argv[2], 'w', encoding='utf8').write(s)
PY
FILES="ABAIImageCore ABAIOptics ABAIFx ABAIFxEngine ABAIFxShaders ABAIPipeline ABAIDevelop ABAIColorCore ABAIMaskSelection ABAIDateStamp ABAICameraFx NativePreviewPlugin $EXTRA"
swiftc $SF ${OPT:--Onone} -module-name ABAILayerQA -F $B/fw $LF $(for f in $FILES; do echo $A/$f.swift; done) $B/app/NativeCollageLayerPlugin.swift $R/tests/native-parity/layer/main.swift $B/obj/*.o -o $B/app/layer
# 低保真的色階圖：App 裡在 public/native，測試程式從執行檔旁邊找
mkdir -p $B/app/public/native && cp $R/public/native/lowfi-lut.png $B/app/public/native/
echo "建好了 $(du -h $B/app/layer | cut -f1)"
[ $# -gt 0 ] || set -- $(cd $CASES && ls *.json | sed 's/\.json$//')
$B/app/layer $CASES "$@"
