#!/bin/bash
# 把 Capacitor、Cordova 編成 Mac 測試程式要的樣子（只做一次）。用法：bash cap.sh <輸出資料夾>
set -e
B=$1; [ -n "$B" ] && mkdir -p "$B" || { echo "要給輸出資料夾"; exit 2; }
R=$(cd "$(dirname "$0")/../../.." && pwd); . "$R/tests/native-parity/layer/env.sh"
cd $B; rm -rf fw obj; mkdir -p fw obj
# Cordova
F=$B/fw/Cordova.framework; mkdir -p $F/Headers $F/Modules
C=$R/node_modules/@capacitor/ios/CapacitorCordova/CapacitorCordova
find $C -name "*.h" -exec cp {} $F/Headers/ \;
cp $C/CapacitorCordova.modulemap $F/Modules/module.modulemap
for m in $(find $C -name "*.m"); do clang $CF -F $B/fw -I $F/Headers -c $m -o $B/obj/cdv_$(basename $m .m).o; done
echo "Cordova 好了 $(ls obj | wc -l)"
# Capacitor
F=$B/fw/Capacitor.framework; mkdir -p $F/Headers $F/Modules/Capacitor.swiftmodule
C=$R/node_modules/@capacitor/ios/Capacitor/Capacitor
find $C -name "*.h" -exec cp {} $F/Headers/ \;
cp $C/Capacitor.modulemap $F/Modules/module.modulemap
swiftc $SF -parse-as-library -module-name Capacitor -import-underlying-module -F $B/fw -emit-module -emit-module-path $F/Modules/Capacitor.swiftmodule/arm64-apple-ios-macabi.swiftmodule -emit-objc-header -emit-objc-header-path $F/Headers/Capacitor-Swift.h -wmo -Onone -c $(find $C -name "*.swift") -o $B/obj/cap_swift.o
echo "Capacitor Swift 好了"
# .m 先複製到沒有標頭檔的資料夾再編：不然 "X.h" 讀到原始碼旁邊那份、<Capacitor/X.h> 讀到 framework 那份，同一個東西定義兩次
mkdir -p $B/src; find $C -name "*.m" -exec cp {} $B/src/ \;
for m in $B/src/*.m; do clang $CF -F $B/fw -I $F/Headers -c "$m" -o "$B/obj/cap_$(basename "$m" .m | tr '+' '_').o"; done
echo "Capacitor 好了"
