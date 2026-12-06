# 交接：給下一位 Claude（2026-12-06 整理版）

> 你接手的是 iPhone App「ABAI」（照片編輯＋拼圖，Capacitor）。使用者要的是**頂尖的專業 App**。
> 讀的順序：`CLAUDE.md`（固定規則）→ **本檔整份** → `git log --oneline -20`。
> 本檔是唯一的計畫與進度來源。`tests/native-parity/PLAN.md` 只是摘要；舊的 `交接說明.md`、`docs/交接-穩定性與自動驗證.md` 是歷史紀錄，衝突時以本檔為準。
> **每完成一項就更新第二節的進度表。** 這份檔案只寫「還有用的事」，做完、過時的就刪掉，不要再堆流水帳。

---

## 一、使用者：規則與說話方式

### 1. 說話
- **只用繁體中文。** 進度、表格、問題、工作中的短說明全部都一樣。程式碼、檔名、commit、技術名詞可以照原文。送出前逐句檢查有沒有英文句子。上一位在這點犯錯，使用者非常生氣。
- 使用者不是工程師。要白話、簡短、先講結論。
- 回報格式：
  - 先講結論，再分「變好的地方／取捨／需要你做的事」。
  - 進度表要附百分比。
  - 最後兩行固定：
    ```
    正式 app：https://jijiwo537-crypto.github.io/abai-newphoto/?v=<sha>
    最新測試網站：https://jijiwo537-crypto.github.io/abai-newphoto/order.html?v=<sha>
    ```
- 每次都要明講「請現在跑」或「先不用跑」實機測試。要他跑的時候，請他貼回「測試紀錄（這次）」和「穩定性紀錄（這次）」。

### 2. 決策
- 好處大、缺點小的事，自己決定、直接做，做完說取捨。
- 只有會改變他看得到的行為、或兩條路各有明顯代價時才問他。

### 3. 品質
- 頂尖 App，不准用「沒必要」「很難」「現在夠用」當理由不做。要說不做，必須有實測數據。
- 原生一定比較好的就直接改原生，不用等「有問題才改」或「測完才決定」。量測是用來驗收、找瓶頸的。
- **畫面不能有肉眼看得出的差異或突然變化**，包括手勢中和放手後。用自動截圖比對來證明。
- **一律一般亮度（SDR），不准 HDR 超亮。** 預覽、存好頁面、成品都一樣。
  - 原生不寫增益圖、不開 EDR。
  - 網頁 `styles.css` 加 `dynamic-range-limit: standard`。
  - 影片標 BT.709，HDR 來源在原生轉成 SDR。
  - 這些由 CI 的 `tests/regression/sdr-guard.mjs` 守門。
- 不能增加閃退風險（最低機型 iPhone 13 Pro）。大畫布、大照片一律要有保底，做不到就退回舊路，絕不存出壞圖。

### 4. 效率
- 等 CI 或實機時不要停下來：開背景指令等，自己繼續做下一件事。
- 實機驗證集中成一次，能等到最後一起驗的就不要每次請他跑。
- 同一個問題最多兩輪實機還沒解決，就記下來先做下一項。

---

## 二、總計畫與進度（12/6 使用者：「同意 全部都做！」）

### 為什麼是這個方向
拼圖的照片預覽一直畫在 WebView 裡（WebGL／Canvas2D），這帶來三個限制：
- 只有 8 位元。
- iOS 給 WebGL 的記憶體上限低，容易被系統關掉。
- 捏合、拖動時要靠「先模糊、放手再清楚」的替身，所以使用者一直看到畫面突然變。

Lightroom、VSCO 這類 App 都用 Metal 直接畫照片。修圖和相機早就是這樣做的：`NativePreviewPlugin` 把 MTKView 放在透明的 WebView 底下。拼圖也要比照。

先前「不全面改原生」的理由，是 App 內的 JavaScriptCore 沒有 JIT，跑網頁繪圖程式慢約 100 倍。原生照片層不經過 JSC，只畫照片本身，所以這個理由擋不到它。介面、貼圖、文字照樣留在網頁，疊在上面。

### 主線 P1～P6（照順序做）
| # | 項目 | 狀態 | 進度 |
|---|---|---|---|
| P1 | 實機專業測試：每個手勢自動比「按著時」和「放手後」的截圖 | ✅ 第一版。`QAPlugin.screenGrab/screenDiff` 截整個視窗（含原生層），`nativeQA.ts` 的 `heldGrab/heldDiff` 接在每個拖滑桿和捏合。門檻：區塊最大 ≤8、平均 ≤1.5。差異圖 PNG 存在手機 `Documents/qa-held`。**待做：實機第一次跑看數字；加「平移」手勢** | 80% |
| P2 | iOS 模擬器 CI 跑同一套比對 | ✅ 推送時 `ios.yml` 跑 `pro-1-heldci:tuneEditCollageZoom,nativeCollageLayer`。`heldci` 模式只判按著 vs 放手，不判流暢度（模擬器太慢）。5 個放大項目共 20 次比對全過 | 90% |
| P3 | 簡易拼圖（編輯裡的拼圖）原生照片層 | 第一～三段完成，模擬器全過（12/6 `bf6d76f`）：一般 0.20、捏合 0.08、放大 3 倍 0.58、＋單張濾鏡調節 0.60、＋整體濾鏡 0.47（平均差，門檻 1.5）。預設仍關閉，等實機。下一段：單張特效（見第五節 9） | 55% |
| P4 | 創意拼圖原生照片層 | 第一段程式完成（12/6），等模擬器 CI：單張底圖走 `drawBase` 的 `__abaiPhotoCellSink`（帶 clip，原生只畫裁切範圍）；開關條件 `creativeOk`（排除背景遮罩物件、影片底、AROUND、無縫）；圖案洞裡的照片畫在別張畫布、照舊網頁畫。測試 `nativeCollageLayer` 加了創意拼圖一般／放大 3 倍 | 20% |
| P5 | 每個功能只留一條正式路線（網頁版只當原生失敗時的後備；存檔也用同一個原生合成，預覽＝成品） | 未開始 | 0% |
| P6 | 16 位元預覽（預覽和存檔同精度） | 未開始；原生層已用 16 位元浮點，P3／P4 完成就自然達成 | 0% |

### 其他類別
| 類別 | 現況 | 下一步 | 進度 |
|---|---|---|---|
| A. 放大／手勢中畫面一致 | 放大拖滑桿、捏合（特效／只有濾鏡）、放大拖單張＋空間特效都已修。模擬器按著 vs 放手全過 | 實機驗收。真正根治靠 P3 | 85% |
| C. 測試基礎 | P1、P2、聰明略過改版、SDR 守門都完成 | 見 P1 的待做 | 80% |
| D. 穩定性（閃退） | 捏合閃退已修 | 「三張 RAW 導入／柔光」和「創意拼圖連按柔光」時好時壞。已加「最後動作」紀錄，等實機紀錄再對症 | 80% |
| E. 流暢度 | 拼圖滑桿、修圖 F7／F8 達標 | 放大拖單張＋柔光一格 87ms（P3 根治）。幾個邊緣值項目要實機分段資料（見第五節） | 75% |
| F. 貼圖／介面 | 「外框」改名「空心」；六個空心對話框（`pathUnion.ts` 合成外輪廓）；相機相簿多選樣式、大圖可兩指放大 | 實機看 | 95% |
| G. 影片原生 | 原生解碼、原聲、原生合成（純影片、影片＋靜態疊圖、4K、HLG 轉 SDR）都已上線 | 大部分預設作品有「呼吸」動畫，走不到原生合成（見第五節） | 80% |
| H. 相機 | 已原生；有 ProRAW 就由 RAW 沖成品（不銳化，亮度降噪 35%） | 只剩畫面上的按鈕是網頁 | 90% |
| I. 上架前總驗收 | 專業測試全綠、真實 RAW／影片素材、長時間壓力測試、熱降頻 | 最後做 | 0% |

### P3 現況與下一步（最重要）
**已完成的部分**

`ios/App/App/NativeCollageLayerPlugin.swift`
- `ABAICollageLayerView` 是一個 MTKView，放在 WebView 底下。
- 用 Core Image 從原圖解到螢幕解析度（以 512 為一級，記憶體警告時清掉）。
- 色彩：線性 P3、`RGBAh`，不開 EDR。
- 繪製順序：先畫 backs（網頁讓出透明的那幾層原本的底色），再一格一格畫照片。格子邊緣對齊像素格。
- 對網頁提供四個方法：`show`、`update({cells, generation, backs})`、`hide`、`available`。全部格子畫好後送出 `drawn` 事件。

`utils/nativeCollageLayer.ts`
- `creativePhotoLayout.ts` 的 `paintPhotoRegion` 經由 `globalThis.__abaiPhotoCellSink`（不能用 import，因為這個檔會被打包進原生核心），呼叫 `takePhotoCell` 記下每一格的位置。
- 原生送出第一次 `drawn` 之後，網頁才用 `destination-out` 把格子挖成透明，所以不會閃黑。
- 每個 rAF 檢查主畫布位置，有變就重送給原生。

`components/CollageTool.tsx` 的 `renderToCanvas`
- `layerOk` 只在以下條件全部成立時才走原生層：
  - 簡易拼圖。
  - 沒有任何調整（濾鏡、調節、特效都沒有）。
  - 不是無縫、不是 AROUND 排版。
  - 沒有遮罩、圖案、物件。
- 開關是 `localStorage abaiNativeCollage=1`。

測試項目 `nativeCollageLayer`（`nativeQA.ts`）
- 放大 3 倍時，網頁 vs 原生：平均差 0.58 ✅
- 原生層捏合，按著 vs 放手：0.04 ✅
- 一般大小，網頁 vs 原生：0.00 ✅（12/6 `22992dc` 模擬器全過；之前外圍全黑，修了底色收集與半透明疊加後通過）

**比對原則（12/6 使用者同意）**：網頁是「外觀」的參考，不是畫質上限。
- 要跟網頁一樣：濾鏡、特效、調節的「樣子」（顏色、風格）；還有網頁和原生會同時出現或互相切換的地方，例如退回網頁的後備、過渡期，不一樣就會看到畫面突然變。
- 不用跟網頁一樣、原生可以更好：清晰度、縮放取樣、漸層精度（16 位元）、放大後的細節。這些改成驗「原生預覽＝原生成品」、「按著＝放手」。
- P5 做完、網頁只剩後備之後，主要的比對改成「原生預覽 vs 原生存檔」。

**接下來的順序**（每一步都要用 P1／P2 驗收，預設關閉，實機驗收過才打開）
1. ✅ `nativeCollageLayer` 模擬器全綠。實機驗收後可考慮預設打開（只限沒調整的作品）。
2. ✅（模擬器通過，待實機）單張照片的色表（濾鏡、調節）。
3. ⏸ **暫停**（`CollageTool` 的 `NATIVE_LAYER_GLOBAL = false`）整體色表。12/6 拿掉「含照片的預存圖塊」之後，原生結果第一次真的露出來：網頁 vs 原生平均差 40。紀錄顯示網頁整體層有掛（colour、k=3），原生也收到合成色表（cubeGlobal 30、cubeNull 0），所以錯在合成色表（`nativeCollageLayer.ts` 的 `lookup`／`cubeFor`）或原生套表跟網頁 zoom 時的 colour overlay 不一致。之前「通過 0.47」是被預存圖塊蓋住的假通過。查法：看 CI 產物 `qa-held` 的兩張截圖（這個環境下載不到 blob.core.windows.net）。原設計：簡易拼圖的整體設定本來就只套在照片上（邊框、底色不變），所以照片色表＝自己的色表接整體色表（`cubeFor` 的 `lookup` 合成）。網頁的整體濾鏡快速路線（`showGlobalOverlay`）在原生層開著時讓開。整體濾鏡還沒下載好時先走網頁。拖整體滑桿時每格要重烤 33³ 色表＋合成，實機若太慢，拖動中改 17³。
4. 單張空間特效、整體空間特效：原生有 `ABAIFx`，跟網頁 `glEffects` 逐 pass 一樣，實機比對 54/54。
   - 風險：整體空間特效要在整張作品上算（放大 3 倍時約 1600 萬像素），A15 上要實測每格時間。
   - 不夠快的話：特效在固定解析度算，照片本身用原圖，在 Metal 上做導向上採樣（同 `guidedWindowGpu.ts` 的公式）。
5. 圓角／遮罩形狀、無縫、旋轉 → 創意拼圖（P4）。
6. 存檔改用同一個原生合成（P5）。
- 大檔案（`CollageTool.tsx`、`GridLayoutTool.tsx` 各上萬行）不單獨拆，搬到原生時順便拆。

---

## 三、架構重點

- **前端**：React＋TypeScript（`components/`、`utils/`）跑在 WKWebView 裡。**原生**：Swift（`ios/App/App/`）。
- **原生負責**：照片處理（Metal／Core Image，`ABAIPipeline`、`ABAIFxEngine`、`ABAIImageCore`）、大圖與 P3 存檔、影片、相機、相簿、記憶體控制，以及現在的拼圖照片層。
- **不要做**：用 App 內的 JavaScriptCore 跑繪圖（沒有 JIT，慢約 100 倍）。舊的原生拼圖畫面（`ABAICollage*.swift`、`collage-renderer.html`）已暫停，保留不刪。
- **網頁 ↔ 原生傳檔**：
  - `utils/nativeImage.ts` 的 `writeNativeFileFast`、`pixelsToNativeFile`。
  - `.abpx` 原始像素格式：RGBA8，最後 16 位元組是檔尾 "ABPX"、寬、高；第 12 位元組＝1 代表 Display P3。
  - 原生讀檔給網頁用 `fileSrc(path)`。
- **共用核心** `public/native/abai-core.js`：由 `scripts/build-native-core.mjs` 打包。
  - 改了 `utils/collage*.ts`、`creativePhotoLayout.ts`、`shapePaths.ts`、`gridShapePaint.ts`、`pathUnion.ts` 這類被打包的檔，**一定要**執行 `node scripts/build-native-core.mjs`，並提交 `abai-core.js`、`qa-scenes.js`。不然 CI 的 golden 檢查會紅。
  - 共用核心不能混進 React，也不能 import 只在 App 用的模組。
- **主要工具**：
  - 修圖、批量：`ImageEditor`
  - 創意拼圖、簡易拼圖：`CollageTool`；場景在 `collageScene.ts`、`creativePhotoLayout.ts`
  - 版面：`GridLayoutTool`
  - 仿色、美顏、藝術、點陣、相機
- **存檔**：
  - 圖片分塊存檔：`tiledExport.ts` 一塊一塊畫（每塊 ≤4000²），原生 `assembleTiles` 拼接編碼。長邊 ≤8192、≤4000 萬像素，失敗自動退回整張。
  - 影片：`frameExactVideo.ts` → `VideoWriterPlugin.swift`。原生逐格讀、原聲 AAC、原生合成（五張參考圖公式，`videoSplit.ts`），失敗照舊。
- **放大後的整體特效**：`utils/guidedWindowGpu.ts` 在 GPU 上做導向上採樣。O＝畫面，D＝拼好的那張，P＝特效結果。拖單張時 D 必須是這一格新拼的 `src`，不能用舊的 `comp.canvas`。

---

## 四、Git、CI、測試

### Git
- 工作分支照系統提示給的（目前是 `claude/sleepy-mccarthy-2mabxh`）。**每次都推到 `main` 和工作分支。**
- 推送前一律先 `git fetch origin main && git merge --no-edit origin/main`。不准 force-push。
- commit 訊息用中文，不寫模型名稱，結尾照系統提示加 `Co-Authored-By`／`Claude-Session` 兩行。
- **不准改**使用者桌面的 `~/Desktop/ABAI專業測試.command`，也不准覆蓋使用者本機的 main。
- 沒被要求不要開 PR。草稿 PR #348～#352（Codex 的點陣、仿色、美顏、藝術、相機）暫停，不要動。

### CI（`gh api` 查，`gh pr` 那類不能用）
- `regression.yml`（核心回歸）：
  - 先跑 `sdr-guard.mjs`。
  - 再跑 `tests/regression/core.mjs` 和分塊比對。
- `native-parity.yml`：Mac 上的 swift 比對＋golden。
- `ios.yml`：
  - 編譯，再用模擬器跑 P2 比對，把 `Documents/qa-held` 放進 shots 產物。
  - 改到這些檔才會觸發：`ios/**`、`capacitor.config.ts`、`utils/native.ts`、`CollageTool.tsx`、`guidedWindowGpu.ts`、`lutGpu.ts`、`glEffects.ts`、`photoFx*.ts`、`nativeQA.ts`、`nativeCollageLayer.ts`、`creativePhotoLayout.ts`。
- 查結果：
  ```
  gh api "repos/jijiwo537-crypto/abai-newphoto/actions/runs?head_sha=<sha>" --jq '.workflow_runs[]|"\(.name) \(.conclusion)"'
  ```
  產物用 `gh api .../actions/runs/<id>/artifacts` 找到後下載。
- 等 CI 時用背景指令（`run_in_background`）跑 until 迴圈，自己繼續做別的。

### 本機
- `npm test` 本來就有約 30 個失敗（原始碼字串比對的舊測試，不在 CI 裡）。要判斷有沒有弄壞：用 `git worktree` 開舊版跑一次，比對失敗清單。
- `npx tsc --noEmit -p .` 本來就有一批型別錯誤，只看你改的檔有沒有新增。
- 網頁比對：先開 `npx vite --port 4321 --host 127.0.0.1`，再跑 `BASE_URL=http://127.0.0.1:4321/ node tests/native-parity/scene/tiled.cjs`，其他比對同理。
- Playwright 和 Chromium 已裝好。注意：本機是軟體 GL（SwiftShader），效能數字不能當真，只看正確性。Chromium 也不是 WebKit。

### 實機專業測試（使用者在 Mac 上跑桌面的「ABAI專業測試.command」）
- 會自動從 `origin/main` 更新，自動操作 iPhone 跑 `utils/nativeQA.ts`。
- 使用者貼回兩份：「測試紀錄（這次）」和「穩定性紀錄（這次）」。
- **聰明略過**：
  - 每個項目的指紋＝全域網頁檔＋`QA_RULES_VERSION`＋它的工具一路 import 到的程式＋它用到的原生分組。
  - 原生分組有 core、camera、video、layer、jsc；`QAPlugin.swift` 不算。
  - 對照表在 `vite.config.ts` 的 `NATIVE_GROUPS`／`qaFingerprints` 和 `nativeQA.ts` 的 `QA_TOOL_OF`。
  - 指紋一樣、上次乾淨通過，就略過：一般 14 天；連續通過 ≥3 次的 30 天。沒過或閃退就歸零。
  - 強制全跑：執行編號加 `:all`。
- **改了某項測試「怎麼做、怎麼判定」，要把 `QA_RULES_VERSION` 加一**（現在是 14）。只改回報文字不用加。
- **怎麼看測試結果**（使用者貼回「測試紀錄（這次）」）：
  - 每項一行：✅ 過、❌ 沒過、💥 網頁程序被關（閃退）、⏭ 聰明略過。後面是秒數、網頁畫布最高／回主頁後還佔幾 MB、GPU 貼圖 MB。
  - 「✓／✗ 按著 vs 放手（…）：平均差 X、區塊最大 Y、p99 Z」：門檻是區塊最大 ≤8、平均 ≤1.5，超過就是畫面會突然變。
  - 流暢度：「每格 中位／p90／最慢、第一格 ms」，第一格 ≤50ms、p90 ≤20ms 左右算順；「重拼 N 次、套整體濾鏡 N 次」看慢在哪一段。
  - 💥 的項目看「穩定性紀錄（這次）」最後的「被關掉前最後回報」：最後動作（crumb）、畫布 MB、GPU MB、最大三張和開它的程式位置（正式版位置對回原始碼的方法見第七節）。
  - 模擬器（iOS CI）的結果在 job log 裡搜 `❌` 或項目名稱；`ABAIQA-SUMMARY` 那行是整份 JSON。
- 新的驗收點加在 `nativeQA.ts` 或穩定性紀錄（`stabilityLog`／`stabilityCrumb`），讓他跑一次就能驗好幾項。
- 規則類的檢查（不需要手機的）優先寫成 CI 守門，例如 `sdr-guard.mjs`。

---

## 五、還沒結案的問題（等實機紀錄或還沒做）

0. **12/6 實機（QA 13，42 項：35 過、7 沒過、5 閃退）**：
   - **5 次閃退都在「編輯裡的拼圖」放大＋整體效果**。崩潰前的最後動作是「照片換更清楚」或「放大整體：畫底下那層」。當時畫布約 143～195MB、GPU 約 64～106MB，都不大。
     - 推測原因：放大時 5 張照片「同時」從原圖做更清楚的版本，每張要解開 48MB 的原圖再縮，記憶體瞬間暴增。
     - 已修（`photoTiers.ts`）：做更清楚版本改成全部排隊、一次只做一張；原圖縮完立刻 `removeAttribute('src')`。**待實機確認。**
   - **編輯裡的拼圖 F1～F22 拖動**：每一格的 liveFx 只要 2ms，但第 5～6 格會插進一次完整重算（fx 約 35ms），所以 p90 落在 41～50ms。
     - 原因：`globalSceneKey` 含全域 `lutRevision`。點了整體濾鏡後拖動時，那張色表剛載好，整張被判成要重拼。
     - 已修：鍵改成只放各照片自己用的色表（`photoLutTokens`）。**待實機確認。**
   - **修圖「合併特效、合併濾鏡」**：那是按鈕，按下後拖第一根滑桿，中位 30ms、p90 113ms，沒有分段資料。「特效」p90 40ms。其餘 F2、F5 等 p90 21～22ms，屬於時間取整，算正常。

1. （已解決）原生照片層外圍全黑。
2. **三張 RAW 導入或套柔光時，網頁程序被關**：時好時壞，歷史上約一半一半。已加切頁、選照片、預熱、照片分級的「最後動作」。看下一次穩定性紀錄最後停在哪一步。
3. **創意拼圖連按特效（柔光）閃退**：長期不穩。紀錄的心跳會帶畫布 MB、GPU 貼圖 MB、最大三張和開它的程式位置。
4. **放大後拖單張＋柔光一格 87ms**：柔光在 500 萬像素那張上每格約 50ms。由 P3 根治。
5. **流暢度邊緣值**：本機重現不了，要實機分段資料（`__globalCompStats`、`dragSlider` 的慢格分類）。
   - 編輯拼圖單張拖曝光／對比 p90 約 33ms。
   - 創意拼圖「隨機圖案」後第一格 35～55ms。
   - 低保真 p90 26ms、色散第一格 51ms。
   - 動畫卡片 110ms，疑似發熱降頻。
6. **影片原生合成走不到大部分預設作品**：創意拼圖預設圖案常駐「呼吸」（`moShape.idle = 'pattern-breathe'`），有動畫就不走原生，穩定性紀錄會寫原因。
   - 想法（未做）：影片位置不動、只有上面的東西在動時，uv 只要算一次，每格只需「影片＝黑／白」兩張。
   - 先量划不划算：現在逐格是畫 27ms、擷取 38ms、傳原生 19ms。
7. **修圖套特效存檔約 8 秒**：4800 萬像素 PNG 網頁那段佔 4.8 秒，是瓶頸。只有顏色、單一朦朧／漏光／噪點的已經走原生。
   - 12/6 已改：大圖（超過畫布上限）交給原生的底圖改成逐條送原始像素（`fullResExport.ts` 的 `exportFullResToNative` 加上 `nativeImage.ts` 的 `NativeRawWriter`，邊算邊接在同一個原生檔後面），不壓 PNG。有透明或寫失敗就照舊做 PNG。**待實機看「修圖：4800 萬像素＋濾鏡＋特效」的秒數。**
   - 還沒做：原生分塊特效只收四種特殊特效單項（`ABAIPipeline` 的 `useSRGBEffects`）。要放寬得先替每種特效、組合補分塊 vs 整張的比對。
8. **修圖「合併」後拖滑桿 p90 113ms**：測試按完合併 0.45 秒就拖，剛好撞上合併的烤圖（動畫 0.68 秒後才烤）。測試已改成等合併做完再量，並另外記「合併：主執行緒最長停 X ms」。真正要看的是這個數字。
9. **原生照片層下一步的分析**：
   - **單張特效（第四段）**：網頁的光學效果（柔光等）依整個畫面（`layer.setScene`）調整，原生要先搬這部分，再補比對。
   - **創意拼圖（P4）**：圖案洞裡露出的照片是畫在另一張畫布（洞的快取）再貼回主畫面，不會經過原生層，所以不會互相蓋到（12/6 查證）。
   - **重要修正（12/6）**：靜止時主畫面會貼「含照片的預存圖塊」（`stableScene.paint`），會蓋掉原生照片。之前簡易拼圖的比對有時其實是網頁對網頁。現在原生層開著時不貼（`__abaiPhotoLayerOn`）。

## 六、集中實機驗收清單（下一次請使用者跑時一次做完）

**自動的**
1. 跑「ABAI專業測試」，貼回測試紀錄和穩定性紀錄。
   - `QA_RULES_VERSION` 14，第一次會全部重跑。
   - 會涵蓋：P1 按著 vs 放手、放大一致、流暢度、記憶體、RAW、相機不銳化、原生光學存檔、影片亮度、原生照片層。

**手動看的**（測試照不到的）
2. 用大照片各存一張創意拼圖和版面（9:16）。紀錄要出現「分塊存檔：寬×高」。
3. 影片存檔，各存一次：純影片、影片加文字、HDR 影片。
   - 要有聲音、亮度一般（不能 HDR 超亮）。
   - 紀錄要出現「原生影片合成」，或者寫出沒走原生的原因。
4. 從「檔案」App 選一段超過 10 秒的影片：要跳出提示並略過。
5. 貼圖：「空心」分類、六個空心對話框要是一條外輪廓，不能看到一塊一塊拼起來。
6. 相機相簿：多選的樣子跟導入相簿一樣（變暗＋白勾）；大圖可以兩指放大，放手彈回。
7. 簡易拼圖：選中框四邊一樣粗，取消選取時整個消失。
8. 拍照：不銳化之後不糊、暗處不會太雜（亮度降噪 35%，可以再調）。

---

## 七、技術教訓（踩過的坑）

**畫布與 GPU 記憶體**
- iPhone 單張畫布上限 16,777,216 像素。超過不會報錯，只會畫不出東西。任何大畫布都要先算面積。
- 不能把 WebGL 畫布 drawImage 進 2D 畫布：iPhone 每次都是整張讀回，以前因此閃退。要讀就只讀需要的那一小塊（`readGpuWindow`）。
- 捏合時每格重新配置 GPU 貼圖會閃退。同尺寸只用 `texSubImage2D`；`lutGpu` 的 `specSize` 記住每張貼圖配置的大小。
- `isLargeNativePhotoRegion`（照片總和 ≥2400 萬像素）一般測試照片就會觸發，不能拿它關掉常用的快路徑（12/6 誤傷過）。
- 「單獨跑都過、整套跑才閃退」通常是前一項留下的東西：畫布、GPU 貼圖、解碼好的圖、React 留住的閉包。
  - 查法：Playwright＋CDP 記憶體快照，找從根到留下來那張畫布的最短路徑。
  - 測試自己開的大畫布要放掉（`releaseCanvases`、`releaseDetachedPhotoFx`）。

**畫面一致**
- 驗證「肉眼看不出」：用手按著時的截圖和放手停下後的截圖逐像素比。單點取樣畫布不準。
- 區域繪製的小數起點，會讓反鋸齒和整張畫的不一樣，要對齊整數像素格。
- WebGL 的模糊會先縮小再模糊，縮小格線的相位跟著畫布起點走。
- 只有逐點調色可以分塊。看整張的特效（柔光、暗角…）要在整張上算。
- 重拼第一格之後 `comp.key` 會變成 `'stale'`，放大中判斷新不新鮮時不能用它擋。

**流程**
- 原生紀錄每秒會被收走，測試要判斷路線時，看 `window.__abaiLastSaveRoutes` 這類變數，不要翻紀錄。
- 正式版的錯誤位置是「檔名-雜湊.js:行:欄」。用同一個 commit 跑 `vite build --sourcemap`，雜湊會一樣，再用 source-map-js 對回原始碼。
- macOS 內建的 Bash 3：`$VAR（` 這種全形括號會被當成變數名稱的一部分，要寫成 `${VAR}`。

## 八、跟 Codex 的分工
- 說明檔是 `tests/native-parity/CODEX.md`。
- Codex 的 PR 改成 ready 時由你審。標準：實測數據變好、畫面沒差異、沒有閃退風險。
- 拼圖、存檔、影片、原生照片層是 Claude 負責。

## 九、交接審查補充（12/6 最後一次檢查）
- **工作區乾淨**：所有改動都已推到 `main` 和工作分支，沒有背景工作要接。
- **scratchpad 的工具都不在了**：文中提到的 `map.cjs`、`heap.cjs`、`remap.cjs`、`early2.mjs` 這類腳本放在舊對話的暫存資料夾，新對話看不到，要用時照第七節的方法重寫。
  - 對回原始碼：`vite build --sourcemap`，再用 source-map-js 查。
  - 記憶體快照：Playwright 加 CDP 的 `HeapProfiler`。
- **只跑某幾項實機測試**：`nativeQA.ts` 的 `QA_FOCUS`（目前是空的）。驗完要清空，過期也會自動失效。桌面啟動檔不能改，所以要用這個指定。
- **原生照片層外圍變黑「已解決」但原因不確定**：`53a0361`（底色支援半透明＋寫出紀錄）那輪還是失敗，`22992dc`（只多加狀態紀錄）卻通過。可能是模擬器時好時壞。
  - 實機驗收前不要預設打開。
  - 如果又出現，測試結果會印出底色和狀態，照第二節的說明判讀。
- **測試用的狀態紀錄要留著**：`window.__abaiLayerBacks`、`__abaiLayerState` 很便宜，留著方便下次查。
- **實機還沒驗過的新東西**：都已列在第六節的清單。`QA_RULES_VERSION` 13 的第一次實機會全部重跑，大約要比平常久。
- **每次更新的測試規則**已寫進 `CLAUDE.md`：依照這次的修改和取捨，新增專門的測試；沒改到的交給聰明略過；回報時列出會跑哪幾項。
- **使用者最新的原則**：只有外觀，以及網頁和原生會互相切換的地方，才要求跟網頁一樣（見第二節「比對原則」）。
