# Mac Catalyst 編譯參數（給 run.sh、cap.sh 用；先設好 R＝專案、B＝輸出資料夾）
SDK=$(xcrun --sdk macosx --show-sdk-path)
T=arm64-apple-ios16.4-macabi
IS=$SDK/System/iOSSupport
CF="-target $T -isysroot $SDK -iframework $IS/System/Library/Frameworks -isystem $IS/usr/include -fobjc-arc -fmodules -fmodules-cache-path=$B/mc -O1 -Wno-everything"
SF="-target $T -sdk $SDK -Fsystem $IS/System/Library/Frameworks -I $IS/usr/lib/swift -module-cache-path $B/mc -swift-version 5 -suppress-warnings"
LF="-L $IS/usr/lib/swift -L $IS/usr/lib -L $SDK/usr/lib/swift"
