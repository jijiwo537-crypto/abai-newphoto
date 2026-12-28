#!/bin/bash
# 手機測項用 WebKit 空跑。需要先開 vite。用法：BASE_URL=http://127.0.0.1:4322/ [EF_ONLY=字串] [SHOTS=資料夾] [VERBOSE=1] [STILL=1] bash tests/webkit/qa-dry.sh 測項…
cd "$(dirname "$0")/../.."; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT; bad=0
[ -n "$SHOTS" ] && mkdir -p "$SHOTS"
swiftc -O tests/webkit/qa-dry.swift -o "$T/m" 2>"$T/err" || { cat "$T/err"; exit 1; }
for id in "$@"; do
  node -e '
    const s = require("fs").readFileSync("tests/native-parity/scene/qa-dry.cjs", "utf8"), a = s.indexOf("const fake = scenario => {"), b = s.indexOf("\n};\n", a);
    if (a < 0 || b < 0) throw Error("找不到假的原生接口");
    console.log("(()=>{" + s.slice(a, b + 4) + `window.__efOnly=${JSON.stringify(process.env.EF_ONLY || "") || undefined}||undefined;{const get=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return k==="abaiNativeCollage"?"0":get.call(this,k);};}fake(${JSON.stringify("pro-1-dry" + Date.now() % 1e6 + "-nat:" + process.argv[1])});})();`);
  ' "$id" > "$T/pre.js" || exit 1
  "$T/m" "${BASE_URL:-http://127.0.0.1:4322/}" "$T/pre.js" && echo "通過 $id" || { echo "沒過 $id"; bad=1; }
done
exit $bad
