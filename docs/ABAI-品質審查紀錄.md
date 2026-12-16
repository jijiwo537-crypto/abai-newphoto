# ABAI 品質審查交接簿

每組修改記錄來源、可重現的風險、採用理由、代價、驗證與未驗項目。各項結論只適用於所列版本和情境。保留未採用的嘗試。後續變更一起補記。以 Git 逐行差異為準，可用 `git show <提交> -- <檔案>` 追查。回退先在隔離分支從最後一組逆序撤回並重跑驗收，不要單獨移除相依測試或資料讀取相容層。

## 第三輪進度表

|順序|區域|重點|驗證方式|
|---|---|---|---|
|1|跨頁拼圖|切換清晰度、快速復原、單格調色重算、材質生命週期|可控次序測試、WebKit|
|2|編輯內拼圖與創意拼圖|退出重開、原生層非同步與手勢、滑桿|橋接延遲、重複事件、實機|
|3|創意拼圖|佔比第一格延遲|相同照片、相同輸入、像素對照|
|4|回歸|原有行為、資源回收和程式隔離|全套測試、型別、建置與差異檢查|

## 前兩輪逐筆檔案索引與取捨

### 7037501c 草稿與匯出：原子寫入照片與設定，儲存失敗留在編輯頁，原尺寸重算可重試

交易失敗時會停留在編輯器，需等寫入完成。優先避免誤報儲存成功和丟失修改。

`App.tsx`、`components/BeautyStudio.tsx`、`components/CollageTool.tsx`、`components/ColorMatchStudio.tsx`、`components/GridLayoutTool.tsx`、`components/ImageEditor.tsx`、`tests/color-match-navigation.test.mjs`、`tests/color-match-qa.tsx`、`types.ts`、`utils/collageDraft.ts`、`utils/draftDatabase.ts`、`utils/fullResolutionSource.ts`、`utils/nativeQA.ts`、`utils/pageTransition.ts`、`utils/toolDraft.ts`

### 2ebe904a 影像：補齊半透明拼圖接縫，逐段傳送原尺寸像素，加入 WebKit 資料與畫面測試

增加傳輸次數與邊界運算以限制單次配置。保留原尺寸與取樣座標。

`tests/quality.test.mjs`、`tests/quality/WebKit.swift`、`tests/quality/drafts.ts`、`tests/quality/exit.ts`、`tests/quality/pixels.ts`、`tests/quality/run.mjs`、`tests/support/load-utility.mjs`、`utils/canvasPixels.ts`、`utils/coveredPhoto.ts`、`utils/heicExport.ts`、`utils/photoSceneColour.ts`、`utils/tiledExport.ts`

### e1bb07e1 驗證：修正畫布與圖層型別，讓幾何與手勢測試使用目前的實作

跟隨目前函式邊界，減少舊文字比對。幾何測試無法代表整套觸控行為。

`components/ExportActionLift.tsx`、`components/LayoutPhotoSurface.tsx`、`tests/backdrop-masks.test.mjs`、`tests/creative-cold-effect-path.test.mjs`、`tests/creative-controls-stretch.test.mjs`、`tests/creative-mask-photo.test.mjs`、`tests/creative-v7-audit.ts`、`tests/localization.test.mjs`、`tests/pattern-grid-controls.test.mjs`、`tests/photo-scene-colour-audit.ts`、`tests/slider-touch-targets.test.mjs`、`tests/symbol-visual.ts`、`tsconfig.json`、`utils/collageScene.ts`、`utils/creativeFeatherSurface.ts`、`utils/creativeViewportFeatherSurface.ts`、`utils/nativeSeamless.ts`、`utils/symbolGeometry.ts`

### b85c9eeb Enable React and Playwright types and correct invalid component contracts

增加開發依賴與型別檢查範圍。移除不可達分支後若日後放寬外層條件需重新審查。

`components/BeautyStudio.tsx`、`components/CollageTool.tsx`、`components/DotArtStudio.tsx`、`components/GridLayoutTool.tsx`、`components/HomePage.tsx`、`components/ImageEditor.tsx`、`components/LayoutPhotoSurface.tsx`、`package-lock.json`、`package.json`

### 43c28743 Keep existing HEIC quality settings and check actual batch edits before exit

回收前輪額外改動，維持已有畫質與提示習慣。多照檢查多一次比對。

`components/ImageEditor.tsx`、`utils/heicExport.ts`

### 37c90fbd Retry WebKit Blob-specific storage failures with lossless binary data

備援多一次寫入與位元組複製。失敗仍須明確回報。回退前確認舊版本能讀取備援資料。

`utils/collageDraft.ts`、`utils/draftDatabase.ts`、`utils/toolDraft.ts`

### a36eaff3 Align 25 outdated checks with current render paths and exercise real font, video and image data

測試對齊現況。部分仍只檢查程式文字，需搭配實機和像素驗收。

`tests/base-photo-lifecycle.test.mjs`、`tests/classic-preview-synchronization.test.mjs`、`tests/creative-base-edit-path.test.mjs`、`tests/creative-base-photo.test.mjs`、`tests/creative-cold-effect-path.test.mjs`、`tests/creative-effect-geometry-cache.test.mjs`、`tests/creative-feather-preview.test.mjs`、`tests/creative-pattern-controls.test.mjs`、`tests/creative-tools.test.mjs`、`tests/editor-compose-lifecycle.test.mjs`、`tests/export-action-lift.test.mjs`、`tests/interaction-revision.test.mjs`、`tests/localization.test.mjs`、`tests/mask-texture.test.mjs`、`tests/photo-master-worker.test.mjs`、`tests/quality.test.mjs`、`tests/stable-scene-tiles.test.mjs`、`tests/texture-vector-preview.test.mjs`

### 55ba049d Exercise HEIC decode, color patches, seams and creative occupancy on device

測試入口增加少量程式碼，合成事件無法涵蓋真手勢及螢幕合成延遲。

`utils/nativeQA.ts`

## 前兩輪驗收快照（止於 55ba049d，補丁檔名沿用，最新範圍見文末）


2026 年 12 月 16 日 · iPhone 13 Pro · iOS 27.2.1 · Xcode 27.2 · Debug 開發簽署

### 進度與交付範圍

| 工作 | 進度 | 結論 |
|---|---|---|
| 回查上輪 45 個檔案 | 已完成一輪差異審查 | 收回非必要的 HEIC 設定變化，縮小批次離開提示的觸發範圍 |
| 上輪 25 項失敗 | 已解決 | 完整套件 399 通過、0 失敗、0 跳過，含本輪新增 2 項 |
| 上輪 5 個型別錯誤 | 已解決 | 補全 React、Playwright 開發依賴後，另修正 36 個新揭露的診斷。專案既有 tsconfig 範圍內零錯誤 |
| 編譯、簽署及隔離 | 已完成 | Vite 正式建置和 iOS Debug 簽署建置成功，安裝期間原版與測試版共存 |
| 實機草稿、像素、匯出 | 指定案例已通過 | 合成照片、測試版容器、相簿外的暫存檔。未測完整使用者圖庫 |
| 手勢與記憶體 | 部分通過 | 首格、幀間隔與圖層同步分開看。未達完整的 120 Hz 驗收 |
| 長時壓力、全部工具、全機型、發版 | 未驗收 | 不據此將版本列為可直接上架 |

Claude 留下效能目標與原有 QA 工具。草稿失敗回滾、原尺寸重算、接縫、分段讀回和 Safari 備援由 Codex 在閱讀程式、測試與實機追查後選定。沒有把 Claude 的維護分支合併進來，也沒有把這次改動合併或推送到原分支。

基準為 `a98606e9`，獨立分支為 `codex/abai-quality`，工作樹在 `~/.codex/worktrees/abai-quality/abai-newphoto`。最終 `55ba049d` 相較基準共涉及 64 個檔案，其中 34 個在 tests 目錄。沒有改 iOS 專案簽署設定、原生 Swift、相簿權限或後端。測試版名稱、網址協定及封裝識別碼只寫入建置副本。隨附的 `ABAI-quality.patch` 是相對基準的完整變更，已檢查可正向及反向套用。有獨立分支就不需再套補丁。

| 本機提交 | 審查要點 |
|---|---|
| `7037501c` | 五個工具等待存檔結果。主照片和設定同筆交易，失敗可留在原畫面重試。合併、人像和仿色原尺寸重算失敗不冒用原圖 |
| `2ebe904a` | 保留原圖取樣位置，補相鄰格子的露底，分段傳送像素並依實際讀回色域標記 |
| `e1bb07e1` | Vite、畫布和圖層型別，幾何測試讀取實際匯出的函式 |
| `b85c9eeb` | 安裝完整型別，修正唯讀色票、手勢事件、回呼和歷史記錄判別。移除登入及文字面板中被外層條件排除的 JSX，沒有改驗證服務或可選的編輯工具。Mac ARM64 的 Rollup 與 esbuild 選用依賴補回鎖檔 |
| `43c28743` | 將既有檔案網址轉 HEIC 維持在 0.97，畫布 PNG 備援保持 1。返回時檢查其他照片的修改，避免僅因多選就提示 |
| `37c90fbd` | 特定 WebKit Blob 寫入錯誤才改存等值位元組和 MIME。舊格式照常讀取。空間不足、其他資料庫錯誤照常回報 |
| `a36eaff3` | 修正 17 個測試檔中 25 項過時檢查，另加備援資料與錄影規格測試 |
| `55ba049d` | 增加僅供測試啟動參數使用的 HEIC 解碼與佔比滑桿探測，沒有新增使用者功能 |

### 實機證據

- 測試版為 `ABAI QA`，主程式 `com.abai.photo.quality`，擴充功能 `com.abai.photo.quality.edit`。簽署後逐一檢查名稱、識別碼、網址協定和權限，未設共用 App 群組或共用鑰匙圈群組。未啟動或直接讀寫正式版的資料容器。
- Safari 實測連 1 位元組的 Blob 也無法寫入 IndexedDB，同樣內容以 ArrayBuffer 可存。修正前第一筆儲存回傳 false，修正後兩種故障注入都保留照片 A 與曝光 30，連續存檔取回 B，取消、失敗留頁和重試均成功。Safari 的網頁測試不含原生選圖器，批次流程以安裝版驗證。
- 安裝版以 3 張約 1,200 萬像素的合成圖測試。手動儲存返回首頁後強制終止再開，5/5 通過，接回 3 張約 2.0 秒。自動儲存後另做一次相同終止與重開，5/5 通過，約 2.1 秒。兩次均有接續提示，停在第二張曝光 60，第一張保留 30，復原至 0。
- 4032 × 3024 P3 畫布經 App HEIC 匯出後解碼，尺寸不變。單次匯出呼叫耗時 722 ms。編碼前分界三列無透明像素，解碼後綠色取樣 (0,255,0) 和灰色 (128,128,128)。只有兩個測點，無法外推到所有內容或證明無損。
- 另以 800 × 600 廣色域合成圖走原生 HEIC10、JPEG、PNG 原色與灰階路徑，以及 HEIC10、JPEG 混合路徑。8 次都有可解碼輸出。原色綠塊分別為 (0,253,0)、(2,252,2)、(2,253,2)，灰色參照都是 (128,128,128)。沒有呼叫寫入相簿情境。
- 原生模式連跑單張濾鏡、無縫、長按捏合、跨頁曝光 4/4 通過，閃退 0 次。四項量到的網頁畫布高點依序為 69、63、68、21 MB，回首頁後為 8、8、8、13 MB。這些是網頁畫布估值，未量到完整程序峰值。跨頁曝光有效輸入 60/60、首格 17 ms、平均 16.667 ms、p90 17 ms，沒有一格達 25 ms。

### 實機對照的解讀

同一支手機、同一測試識別碼，依序安裝兩個版本，每版開始前只移除 QA 副本。舊版取自 `git archive a98606e9`，只加入相同的佔比測試程式。兩次都在原生模式跑長按捏合與跨頁曝光，之後重開跑單張 4032 × 3024 佔比滑桿。三段各 30 次合成輸入，計時從發送輸入到下一個動畫回呼，並核對釋放後的數值和比例文字。這個數字不是實際觸控到螢幕發光的時間。最初測試使用的兩個終值 44 和 46 恰好都顯示 1/2.8，會誤判沒有更新，正式對照改用 44 和 66，應顯示 1/2.8 及 1/3.6。

| 指標 | 基準 a98606e9 | 本版 55ba049d |
|---|---:|---:|
| 佔比三段首格，毫秒 | 52、18、18 | 54、4、3 |
| 佔比中位數／第 95 百分位，毫秒 | 17／18 | 17／18 |
| 佔比超過 50 ms 次數 | 1/90 | 1/90 |
| 跨頁曝光按下至首格，毫秒 | 31 | 37 |
| 跨頁曝光平均／第 90 百分位，毫秒 | 16.667／17 | 16.667／17 |
| 長按捏合測試耗時，秒 | 39 | 48 |
| 長按捏合網頁畫布估計高點，MB | 61 | 52 |
| 捏合警示區段內，推算偏差大於 2 點的幀數 | 79/242 | 94/232 |
| 捏合最大推算差距，點 | 582.3 | 893.6 |
| 最大落後版本數 | 2 | 2 |

兩版佔比初次輸入都未達 50 ms 目標。此輪新版的曝光首格和捏合數字較差，不能排除退步。另一次新版本獨立跑曝光為 17 ms，錄影擷取耗時也有波動。單次順序對照沒有控制溫度及快取，無法把差異歸因到個別改動，也不能聲稱整體更快。8.3 ms 每幀與全程圖層同步仍屬未達標。

長按捏合案例會檢查其他照片及放手後的表現。額外檢查穩定性紀錄時，兩版都有移動中圖層不同步的警示。同步估計以原生顯示時刻和網頁送出時間比對，並非直接讀取螢幕顯示。兩版都有極端縮放，只有觸發警示的區段會留存，不能當成全程掉幀率。沒有改手勢同步排程、降低畫質或調低原有門檻。未進行使用者手指操作、系統螢幕錄影或 Instruments 剖析。

### Mac 上的重現與回歸

| 案例 | 基準或失敗模式 | 改後觀察 |
|---|---|---|
| 新照片的附加素材讀不到、寫入參數時模擬空間不足 | 照片 B 配上 A 的曝光 30 | 兩種故障都回報失敗，仍讀回 A 和曝光 30 |
| 讀取連線暫時失效 | 後續讀不到原稿 | 下一次重連讀回 A |
| 經典拼圖存 A 再存 B | 等第二次完成仍可能讀不到 B | 讀回 B，清除與新存檔交錯仍保留新稿 |
| 修圖離開、儲存失敗、立即重試 | 未處理失敗便離開 | 取消及失敗都留頁，重試後回首頁且仍可讀到曝光 30 |
| 16 個非整數拼接位置 | 2,580 個半透明像素 | 0 個，手機 Safari 複測也是 0 |
| 補充 210 組縮放裁切平移 | 54,306 個半透明像素 | 0 個。只檢查透明度，不能推論邊緣所有顏色都相同 |
| 24 次完整覆蓋整數邊界 | 216 次 drawImage | 24 次，桌機兩版中位時間都約 1 ms |
| 4032 × 3024 P3 不透明畫布 | 一次讀取 48,771,072 位元組 | 分 6 段，單段最大 8,386,560 位元組。Mac WebKit 和手機 Safari 與整張參考逐位元組比對差異 0 |
| 專案測試 | 390 項中 33 項失敗，上一輪尚有 25 項 | 399/399，沒有跳過 |
| TypeScript | 205 項診斷，上一輪尚有 5 項 | 0 項，沒有新增略過或排除設定 |

分段讀回減少單一 JS 像素陣列約 82.8%，不能推算 App 的整體尖峰記憶體也降了同樣比例。直接傳送不透明照片保留原設定，透明畫布走 PNG 備援，成本較高。Safari 位元組備援也會多占一份檔案大小的記憶體，只在原本無法寫入時啟用。

### 25 個測試的判斷

這批測試大多依賴程式文字。通過代表受檢查的結構或函式符合目前設計，並不代表每個畫面都由真人操作過。未刪除失敗案例，也沒有把 25 項都當成 25 個產品錯誤。

| 類別 | 數量 | 審查依據 |
|---|---:|---|
| 底圖生命週期、特效、快取、縮放與選取 | 12 | 對應目前共用 WebGL 釋放、WeakMap 子類、縮放後擴容、只在來源版本變動時分段上傳、背景圖塊與畫面框隔離。保留實體像素密度和原尺寸保存路徑 |
| 筆刷、影片及相片匯出、合成、載入遮罩 | 4 | 簡易模式限制、實際格式與動態碼率、強制重畫、顯示成功時不被載入狀態擋住 |
| 動畫、字體、多語、相機與啟動畫面 | 5 | 分開核對符號和文字預設值，實際字庫每排 3 個且名稱不重複，檢查字體載入、相機 portal 與內嵌 SVG |
| 遮罩、像素核心與圖形控制 | 4 | 檢查歷史、快取及繪製都包含擠壓參數，共用像素核心，區分霧框透明度及文字面板 |

### 未完成的驗收

- 大批 RAW、48 MP、含透明素材及影片的完整跨啟動還原，記憶體壓力下連續編輯、切背景、照片 App 實際寫入與還原、登入、相機及跨機型視覺比較仍待測試。
- 儲存含合併、人像或仿色的非 RAW 草稿時會依序完成原尺寸重算。成本是離開前可能多等一段時間。突然終止前自動暫存仍可能只留下合併預覽。重算失敗時應留頁重試。
- 既有設計只有一份工具草稿及一份經典拼圖草稿。繼續提示使用 localStorage，照片和參數使用 IndexedDB，兩者不能同一交易提交。經典拼圖初始狀態仍有 500 ms 穩定期，在剛進入就編輯時需專測。
- 部分元件與測試仍依賴大型 TSX 檔和原始碼比對。沒有以一次大拆分取代逐步驗證。既有 tsconfig 排除 supabase/functions，沒有另驗證後端、完整 Playwright 視覺套件或 App Store Release。

### 重跑

在獨立分支執行以下命令。WebKit 測試使用系統 WKWebView 和獨立資料庫。手機測試需另用隔離的封裝及簽署，請勿對正式識別碼執行草稿測試。

```sh
npm test
node_modules/.bin/tsc --noEmit
node tests/quality/run.mjs
npm run build
node_modules/.bin/cap copy ios
```

實機使用 `-abaiQA` 搭配 `pixelcheck`、`widesave`、`occupancy`、`draftsave` 或 `draftprep` 後重開執行 `draftcheck`。互動組使用 `pro-1-cdx02-nat:collageOwnFilter,collageSeam,collageHoldPinch,layoutPhotoSliders`，只選指定項目。各組開始前使用乾淨的測試容器。

## 第三輪 A · 跨頁拼圖

由 Codex 審查縮放和單張調色流程發現。沒有修改儲存原圖、尺寸上限、色彩公式、草稿格式或匯出參數。

- `components/LayoutPhotoSurface.tsx`、`utils/layoutPhotoJobs.ts`。原先解碼失敗仍換掉可見圖片，且在換好前先改 URL。改為每格獨立候選工作，反向縮放、清空格子、換圖和卸載取消舊工作。解碼失敗、尺寸為零、GPU 預熱失敗或超過 5 秒保留原畫面。相同網址可在下次重算來源時再試。代價為失敗時可能暫時停在舊清晰度，沒有持續重試或降級匯出。
- 同格原尺寸特效工作按身分驗證。復原到快取成品、新一段拖動和換圖使舊工作失效。清除等待狀態後才可再排同值，編輯中等結束通知。非同步失敗保留代理，最多主動再排兩次。已進入瀏覽器的解碼與閒置等待無法強制中止，拒收過期結果。
- `utils/seamlessPreview.ts`。舊淘汰邏輯漏清待上傳與底色集合，可能持續持有原圖。共用目標仍需要時保留，最後一個目標放手即取消未完成貼圖。下一段分配原尺寸陣列前再查存活，重試前先關掉 bitmap。完整貼圖維持原快取策略，取消後回到同張可能多一次上傳。沒有改 WebGL 取樣。
- `utils/previewCopies.ts`。手勢結束提交的每次不同倍率都通知，包括連續小於 0.05 的變化，代價為微調放手後多一次來源評估。離開時重設手勢，拒絕舊工作回填，釋放過期 blob，避免舊工作刪除同網址新工作。
- `tests/layout-photo-jobs.test.mjs` 控制完成順序及故障。四項通過，完整套件 403/403。`tests/quality/layout.ts` 和 `tests/quality/run.mjs` 在 macOS WKWebView 做三次小倍率變更、離開競態、12 次取消、雙目標共用與取樣，連同舊像素、草稿、離開測試通過。初版測試把 P3 讀值 (117,251,76) 當作 sRGB 純綠，轉回 sRGB 也有邊界量化差 (3,255,0)。最終用同輸出色域 Canvas 2D 當參照，逐通道差至多 1 且不透明。曾遇到非 async 函式內 await 的建置錯誤，已修正。未推論為程序記憶體峰值、所有裝置與色彩皆通過。

## 第三輪 B · 編輯內拼圖和創意拼圖共用圖層

- Codex 從延遲和切頁測試確認 `utils/nativeCollageLayer.ts` 的第一則原生更新在關閉後仍可送出，後續排隊更新也會送出。新物件又從版號 1 開始，前頁延遲通知會誤判新頁照片已畫好。改用同一 WebView 遞增的版號與目前圖層的待回報清單，關閉即作廢這批更新，延遲失敗不再收掉新畫面，第一格遇到手勢仍能開啟原生層。保持首次背景與色表先送、後續更新依序送出，沒有改原生取樣或縮放延後一格的策略。
- 同檔將三個原生監聽器一起管理，處理註冊途中離開，確認 drawn 可監聽後才啟用並要求重畫。關閉時清觀察器、空白格計時、補邊、動畫、延遲移動、重送及色表回呼。track、follow 沿用剛量過的位置。代價為啟用前可能多一次網頁繪製，先前已經進入原生的請求仍由原生完成。超過原有 64 筆歷史的回報不再當成當前畫面就緒。
- `components/CollageTool.tsx` 讓偵錯讀值函式與頁面同生共死。拆出 `components/RegionLiveRange.tsx`，佔比與融合共用，修正同次 pointerup、touchend 重複提交及多做一次整張重畫。保留點按不改值時單次收尾、鍵盤、取消與失焦。未更動滑桿值域或百分比換算。
- `tests/quality/layer.ts`、`tests/quality/range.ts` 及 `tests/quality/run.mjs`。macOS WKWebView 跑正式版 React 與實際圖層類別，注入可控制順序的模擬橋接。離屏環境的動畫回呼會暫停，改為測試主動推進。改前／後，關閉後更新 2／0、殘留監聽器 6／0、舊畫面誤判就緒 1／0、正確就緒 0／1、同次移動幾何讀取 2／1、首格手勢啟動失敗／成功、殘留重送函式有／無。四種操作各提交一次，卸載後互動鎖放開。`tests/creative-feather-preview.test.mjs`、`tests/slider-touch-targets.test.mjs` 隨元件移動，原本要求無條件提交的文字檢查改為實際事件測試。完整套件 403/403，型別診斷 0。模擬橋接無法驗證 Metal 最終上屏時間。

## 第三輪 C · 位置比對、跨頁單張回收與驗收可信度

### 位置比對

Codex 從反覆縮放後的位置表查到，等待原生圖層時每次都要掃過歷史並反覆把字串轉成數值。`utils/collagePositions.ts` 依照片及畫布寬分組，`utils/nativeCollageLayer.ts` 改用同一份索引。延用舊鍵值、先後次序、淘汰規則、半點量化、容許一點差異、格子可以裁小但照片位置必須吻合。不增加可挖空範圍。代價是每筆另存座標數列及索引，新增位置時解析一次。

`tests/collage-positions.test.mjs` 測邊界、不同來源與淘汰。`node tests/quality/positions.mjs` 可獨立重跑。對照 10,000 次，命中 4,287 次，差異 0。Mac Node 同程序預先建好 550 個位置，30 次不命中為一組，70 組中位 3.188 → 0.105 ms，p95 3.341 → 0.193 ms。這是針對查詢負擔較重的合成情境，沒有計入建表時間，不代表 iPhone 整幀或一般照片編輯加速相同比例。

### 跨頁浮動照片

`components/GridLayoutTool.tsx`。與前面版面格子是兩條路徑。選取中的浮動照片原本每次更新都會開始等待閒置，等到手指放開再檢查是否仍選取。現在選取中不排隊，取消選取再排，並且同一張只保留一個等待。未卸載的選取照片仍保有即時畫布；延後回收換取拖動流暢。卸載取消回呼並回收面板先建、照片尚未用到的特效輸入。避免預熱改寫已有特效的快取。若轉 2D 失敗，繼續用原本 GPU 成品，不誤標為已回收。這些改動減少無用工作，不能據此保證首次編譯耗時。

### 實機發現與放棄的嘗試

- `a40eeb25` 的 iPhone 第一輪，原工具報 7 項 6 過、0 閃退。跨頁曝光 60/60，有效畫面首格 50 ms、選中照片提交 23 ms、可呈現 51 ms，超過 50 ms 門檻。原始啟動曾切到背景，記錄過主執行緒卡 3 秒後恢復，再以前景繼續；不把那次當成冷啟動合格。另有捏合時差警示。
- 快速連按雖然被原工具判定通過，細讀紀錄第 2 張沒有點到濾鏡與調節。這一項僅能證明當次沒有閃退。`utils/nativeQA.ts` 在 rapid 方案核對真正選中那張且非全選，重試時更換同格內的點位，四張的濾鏡與調節操作、八張特效卡都要達到才能通過。仍須另用像素對照確認調色結果。
- 依 Claude 的交接追查創意佔比。臨時在排版頁閒置後把同一張 4032 × 3024 原圖畫到 48 × 48 離屏廣色域畫布，不參與顯示。確認有執行，三段首格 50、4、3 ms，中位 17、p95 20 ms。未加實驗的同輪版本 48、3、3 ms，中位 17、p95 19 ms。沒有證據支持預熱，已從 CollageTool 與 nativeQA 移除實驗和探針，沒有用低解析度副本替代原圖。各一次，不能判定是穩定退步或進步。

## 第三輪 D · 真元件與更嚴格的測試

- `tests/quality/surface.ts` 與 `tests/quality/run.mjs`。在 WKWebView 掛載正式的 LayoutPhotoSurface，先呈現 1600 × 1200 綠色照片的小副本，放大時強制第一個原圖候選解碼失敗。實讀可見畫布，確認仍有綠圖，同網址再試可取得完成的 GPU 材質且顯示正常。只替換該測試頁的解碼錯誤與離屏動畫排程。未測真相簿損毀或手機作業系統回收 GPU。
- `utils/nativeQA.ts`。嚴格複查 729443a5 時，色表邏輯檢查通過，但單張濾鏡強度 50 的逐格子項報停住約 100 ms，主項仍顯示通過。原來呼叫 filmJudge 後丟掉布林值。現在有逐格資料就納入判斷，沒有時明列只檢查色表。閾值沿用原訂大於 100 ms，細節顯示四捨五入至整數。此改動只影響 QA 結論，沒有改 App 的色表製作與輸入節奏。
- App 程式以 729443a5 為準，D 只更動驗收。沒有加入對外功能。六組 macOS WebKit 測試、405 項專案測試、TypeScript、Vite 和獨立 iOS Debug 簽署建置通過。iOS 建置仍有現有的 API 棄用等警告。沒有調整 Swift、簽署設定、相簿權限、方案或後端。

## 第三輪 E · iPhone 13 Pro 結果與交接

2026-12-16，iOS 27.2.1，獨立 Debug。A 至 D 對應 36f51b0e、a40eeb25、729443a5、40ee066d。統計另附 ABAI-拼圖實機數據.json。以下不涵蓋後續 Mac 上的修改。

- a40 初測 6/7。跨頁曝光 60/60 次呈現，首格 51 ms 超過 50 ms。快速切換有一張未操作到卻通過。移至背景再啟動時曾觸發 3 秒主執行緒監測，之後恢復。
- 729443a5 自動測試 6/7，測試器記錄零崩潰。跨頁曝光三次各 60 筆，首格輸入 40、33、29 ms，呈現 43、34、32 ms，p90 均 17 ms。編輯拼圖三倍下單張調整、接縫、長按後捏合與跨頁縮放抖動檢查通過。創意佔比共 90 筆，三段首格 54、12、18 ms，中位 17、p95 19 ms。首格還有風險。偵測到 11 次捏合不同步推估，最大差 2 版。仍缺實際螢幕逐格證據。
- 40ee066d 針對兩項複驗，均未通過，測試器記錄零崩潰。快速柔光切換與特效操作在 C、D 分別未能確認第 3、第 4 張，四張只完成三張。點選可能經歷取消選取、全選再選單張，先不改使用者手勢。單張 F1/F7/F8 與強度 50、0 色表檢查均只改一張，無缺失，強度兩段 Metal 呈現最長間隔各約 150 ms，超過 100 ms 門檻。錄製截圖每次約 22 ms。在建置副本暫停逐格截圖只看時間，兩段各約 133.34 ms，仍含其他診斷開銷，不能當作一般操作的絕對卡頓值。未交付該診斷版。
- 依授權在移除 Abai Cut 前重新取兩份備份，比舊備份多一處 JSON 差異，用新資料還原。已移除 QA，重裝 Abai Cut，回讀 27 份文件共 30,138,937 bytes，檔名與 SHA-256 逐份相符，偏好設定逐位元相同。未還原系統快取、視窗狀態，未開啟原版驗證 UI。正式 ABAI 的 12 項安裝資訊相符，未讀寫其私人資料庫。三個原 App 均在。備份留在本機，不附於交接。
- 核對 Claude 的 abai-newphoto「相機功能優化」近期可見對話。Claude 複查至 36f51b0e，提到離頁等待、兩層捏合、原圖第一次繪製與畫面閃動，建議研究記憶體草稿與螢幕尺寸副本。未採用只存 RAM 即離開、降畫質或合併分支。以下為 Codex 自行審查與選擇，非 Claude 指派或驗收。未取得所有歷史對話。

## 第四輪 · 連續畫布、輸出、離頁

- 3e1e90f9 的 GridLayoutTool。三頁 300 寬作品在另一個工作區還原，原先讀回時又從預設空畫布轉換座標，兩張圖都錯過接縫。現在每個比例和方向記住邏輯寬，初次還原、復原、重做不再額外縮放。視窗變化讓貼齊中的畫面改顯示倍率，保留手動倍率。仍接受舊版一像素頁距轉換。沒有可靠頁寬的舊稿不能反推舊畫布，極端尺寸受縮放上下限影響。
- IgPreview 取消加寬一像素及負邊距，量測小數寬，尺寸和頁數變化同步校正，取消手勢回原頁，忽略第二指。保留模擬貼文 UI，未改社交顯示設計。移除遮縫補償後，快速滑動期間仍需肉眼檢查次像素黑縫。
- layoutExportImages 每輪分開持有解碼與預讀，30 秒逾時。已指定的圖壞掉就中止，避免產出缺圖作品，允許原本留白。代價是需要修復來源再試，並行作業可能短暫多佔記憶體。取消或失敗回收網址、原圖和即時畫布。背景工作不改前景進度，選單預熱只交給同一版作品。檢查預覽圖解碼，影片首格與錄影合成錯誤不再默默跳過或永遠等待。影片與實際記憶體峰值仍待測。
- tests/quality/pages.ts 使用正式元件和開發用輸出探針。三張方形合成頁，兩張照片分別跨越兩條接縫，換視窗後再出圖。1800 與依來源推算的 2400 寬靜態 PNG，按 300×300 邏輯格中心取樣共 270000 點，最大通道差 0。用瀏覽器另縮圖曾有最多 13 階差，因此隔離二次取樣，不能等同所有顯示器觀看完全一致。故障浮圖、一般格、無縫格均阻止出圖，空格正常、取消正常。carousel.ts 測 390 與 347.5 寬、取消、副指、縮減頁數，關閉過場驗證端點。未驗證所有模板、影片、原生分塊、HEIC 與 HDR。
- fbc26049 的 toolDraft。採用 Claude 提出的等待問題，未採用只留 RAM。已提交的同工具 blob 主圖加選用版本，交易內核對版本和主鍵再寫參數，失配重寫或拒絕。清理不用的資產從逐項交易改成單筆。增加少量版本資料與查詢，只加速符合條件的重複儲存。drafts.ts 攔截 fetch、put，同圖離頁 0 次抓取與主圖寫入，刪主圖後抓取 1 次並補寫。仍待量測真人離頁耗時。
- Mac WebKit 九組通過。專案 405 項通過，型別零錯誤。最後補取消訊號與錄影軌道釋放後再跑 WebKit、Vite 和獨立簽署建置。

## 試用版與資料隔離

依使用者追加授權使用影跡的開發名額。Mac 的 work/r4/echo 備份 Documents、Library/Application Support 和偏好，共 12,563 份 55,767,313 bytes。第一次傳輸指令逾時，背景複製仍繼續，待完成後核對手機前後兩次清單與本機相對路徑和檔案大小相符，另製作本機 SHA-256 清單。未備份快取、系統狀態或鑰匙圈，未實測完整還原。影跡 2.03 (104) 同版原始碼副本已建置並驗簽，非手機原二進位檔。未附任何使用者備份。正式 ABAI、Abai Cut 均非本次操作目標。移除影跡後首次安裝獨立 com.abai.photo.quality 遇到裝置斷線，需以後續實際查詢結果為準。

## 第五輪 · 重新連線後驗證

- 已安裝並啟動 ABAI QA，手機清單確認正式 ABAI、Abai Cut 同時存在。未使用影跡的 bundle ID，影跡仍由 Mac 保存備份。
- 4c3b873e 實機 Debug 第一次 4/5，無測試器記錄的閃退。跨頁縮放、長按後捏合、單張濾鏡、跨頁選中後拖曝光通過。曝光 60/60、首格 21 ms，可呈現 24 ms，p90 17 ms，無 ≥25 ms 格。強度 50 和 0 的最長上屏換色間隔各 67 ms，擷取中位約 9 ms。比前輪 150 ms 低，但擷取本身也變快，未更動原生濾鏡算法，不能歸功於修正。捏合測試不代表排除所有瞬間不同步。
- 檢查原生強度每次計算兩份 33³ 色表的成本。只在 Mac 暫存 Swift 測試把無濾鏡底色放入既有快取，強度零直接取底色，合成測試表 70 組與現行逐 byte 相同。單輪最佳化編譯原中位 3.03、p95 3.70 ms，實驗 2.99、4.41 ms。尾端未改善，捨棄，不改 Swift。
- 手動存檔後強制重新啟動 QA 版，草稿 5/5，2.1 秒接回 3 張，曝光 60、30 各自正確，復原回 0。這是接回時間，未量存檔等待時間。
- 快速連按初測無閃退但只確認第 3 張完成，判為失敗。只改 utils/nativeQA.ts 的測試，改由已知的拼圖匯入入口，若可用選第一個四格模板，依實際位置避開按鈕與輸入框，記下每次選取狀態。仍需全部四張、濾鏡與調節、柔光及八張特效卡。未改產品手勢。405 個測試通過、型別 0、Vite 和 iOS Debug 簽署建置成功。
- a0a7ef3b 重測快速連按 53 秒，通過。第 1 張一次選到，之後每張第一次解除前一張、第二次選到目標。每張均套濾鏡、調節，完成柔光與原始交替 20 下、前八項特效兩輪，最後效果有套上，WebView 透明切換 0 次，閃退 0 次。僅證明該測試路徑通過，未證明其他模板都沒問題，也沒有把前輪失敗從紀錄刪掉。試用版保留供使用者操作。
