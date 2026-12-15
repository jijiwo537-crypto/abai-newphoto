# 頂尖總審核：交接給下一位 AI（GPT）

> 先讀 `CLAUDE.md`（固定規則）和 `交接-給下一位Claude.md`（整個專案的歷史、工具、指令），再讀這份。
> 這份是「做什麼、怎麼做、怎樣才算過」。一律用繁體中文跟使用者溝通，使用者不是工程師。

## 0. 先講清楚的一件事：「100% 沒有毛病」怎麼達成
沒有任何審核能在數學上保證 100%。能做到的是：**每一個使用者看得到的地方都有一條「自動、實機、有數字門檻」的檢查，全部通過，而且沒有任何一項是「看起來還好就放過」**。
所以這次審核的規則是：
1. 每一項都要寫出「怎麼量、門檻多少、在哪台機器量」。沒有門檻的不算審過。
2. 量不到的東西（例如主觀美感）要列出來給使用者親眼確認，不能自己宣布通過。
3. 標成「△ 參考」的檢查不准拿來放過問題。這次的閃黑就是被「△ 參考」放過的（見第 1 節）。

## 1. 審核前必須先修好的已知問題：創意拼圖快速縮回會閃黑一格
- **證據**：re116 真螢幕錄影 `/tmp/rec116/rec-pinch-381-14886ms.png`（Mac 上）。整張拼圖只在中間畫一小塊，四周全黑，持續約 37ms，下一格恢復。
- **原因**：`ios/App/App/NativeCollageLayerPlugin.swift` 的 `applyCompositor(from:to:)`。新的一格還沒畫好時，會先用 `layer.setAffineTransform` 把上一張畫面縮放到新位置。放大時那張畫面只有螢幕大小，縮小（`s < 1`）後四周沒有內容，就露出黑底。
- **測試已補上**：`QAPlugin.swift` 的 `recStop` 新增「閃黑」判定：某格全黑比例比前一格多 15 點以上，且下一格又少 5 點以上。結果併入 `spikes`，`black: true`。`nativeQA.ts` 會顯示「第 N 格 閃黑（全黑 a%→c%→b%）」。在 re116 的錄影上只抓到第 381 格，正常縮放（每格最多 +10 點）不會誤判。
- **建議修法（一線 App 的做法：低解析整張底圖墊在高解析畫面下面）**：
  1. 在原生 collage view 底下加一個 `CALayer`（底圖層），內容是整張拼圖的低解析版本（長邊約 1024px）。用現成的 Core Image 管線，在內容改變時（照片、調節、圖案改了）重算一次，放在背景執行緒做。
  2. 每次 update 都在同一個 `CATransaction` 裡，把底圖層的 frame 設成 `sceneRect`（整張拼圖目前在螢幕上的位置），遮罩用同一個 `viewClip`。
  3. 這樣 compositor 縮小舊畫面時，四周露出的是正確位置、稍微柔一點的底圖，不是黑色；下一格高解析畫好就蓋上。
  4. 記憶體：1024px 底圖約 4MB，13 Pro 沒問題。要在 `nativeQA.ts` 加記憶體上限檢查。
  - 不建議的做法：遇到縮小就停用 compositor。那會變成「原生晚一格、跟網頁層對不齊」，我們之前修過，也是看得出來的。
- **驗收**：`ABAI_ONLY=creativePinchFilm,tuneCollageZoom,tuneCollageZoomFx`，真螢幕錄影「單格異常 0 格（含閃黑）」，其他項目照舊全過。

## 2. 審核範圍與門檻（每一項都要實機量）
跟使用者一步一步討論：一次一個面向，問完再做下一個。使用者已確認最低機型是 iPhone 13 Pro。

| 面向 | 檢查什麼 | 門檻 |
|---|---|---|
| A. 畫面看不出差異 | 所有工具在拖滑桿、捏合、平移、切換時，用真螢幕錄影逐格看：閃一下、閃黑、跳一格、反向跳、位移、抖動、模糊變清楚 | 單格異常 0；按著 vs 放手平均差 ≤0.05、區塊最大 ≤1 |
| B. 預覽＝成品 | 預覽和存出來的檔案逐像素比 | 平均差 ≤1/255，無色偏，無 HDR 亮部（SDR、BT.709） |
| C. 流暢 | 每個互動的每格時間 | p90 ≤17ms、最慢 ≤34ms、第一格 ≤50ms、主執行緒不卡 >50ms |
| D. 不閃退 | 最大張數、最大尺寸、連續操作、背景回來、記憶體 | 13 Pro 上記憶體有餘裕、無被系統回收、無閃退紀錄 |
| E. 資料安全 | 草稿、復原紀錄、存相簿、中途被殺掉 | 不會遺失、不會存錯 |
| F. 速度 | 開啟、導入、存檔、批量 | 和一線 App（Lightroom、VSCO、Photos）同級，要列出實測秒數 |
| G. 多語言與介面 | 每種語言每個畫面 | 無截字、無重疊、無未翻譯 |
| H. 專業做法 | 每條影像管線（解碼、色彩、縮放、輸出）是否用一線 App 的做法 | 不是的要改，或給出站得住的理由 |

每一面向的流程：
1. 列出這個面向底下所有會被使用者看到的畫面和動作。
2. 對照 `utils/nativeQA.ts`，看哪些已有測試、哪些沒有或只是「△ 參考」。
3. 補測試，判定要嚴格。改了判定才把 `QA_RULES_VERSION` 加一。
4. 實機跑，修到全過。
5. 用表格回報給使用者，並問下一步。

## 3. 怎麼跑（重點，細節見交接文件）
- 使用者的 Mac：專案在 `/Users/abai/Developer/abai-newphoto`。
- 推送：先 `git fetch origin main && git merge origin/main`，再推到 `main` 和 `claude/dazzling-sagan-krckvx`。
- 實機測試：`ABAI_SHA=<sha> ABAI_NAT=1 ABAI_ONLY=<測試id,...> bash ~/Desktop/ABAI專業測試.command 1`，等輸出出現「報告已複製」。
- 拉回錄影：`xcrun devicectl device copy from --device 00008110-000119E23C82801E --domain-type appDataContainer --domain-identifier com.abai.photo --source Documents/qa-film --destination /tmp/recNN`。
- 型別檢查：`npx tsc --noEmit -p .` 要維持 207 個（既有的）。
- iOS 編譯：在 `ios/App` 裡跑 `xcodebuild ... CODE_SIGNING_ALLOWED=NO`，要顯示 `BUILD SUCCEEDED`。
- 回報格式：✅/⏳ 表格、`實機測試：…`、正式 app 和最新測試網站的連結（`?v=<sha>`），問題放最後一段。
