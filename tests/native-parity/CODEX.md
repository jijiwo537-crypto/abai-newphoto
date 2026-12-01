# 給 Codex 的工作說明（ABAI：協助 Claude）

## ⚠️ 2026-12-01 方向調整（優先於下面所有舊內容）

實機量測（iPhone 13 Pro）推翻了「全面改原生」：App 裡自己開的 JavaScriptCore 沒有 JIT，同一份繪圖程式比網頁引擎慢約 100 倍（原生 842ms／張、網頁 8ms）。
新原則：**看實機數據決定**——只有實測真的有問題（卡、吃記憶體、被 iOS 關掉、成品品質）的地方才改原生；網頁已經好的（介面、拼圖／文字／符號繪製、動畫）不動。
每一項都要：改之前在專業測試量一次、改之後再量一次，數字變好才算完成；**畫面不能有肉眼看得出的差異**。

### 現在的工作清單（照順序）
1. **#347（編輯器原生遮色片／筆刷／HSL）**：只接「實測慢」的部分。專業測試量到：修圖「遮色片」第一格 30ms、F7／F8 中位 18～19ms。接上後這幾項要達到一般一格 ≤ 16.7ms、第一格 ≤ 50ms，畫面跟網頁一樣；量不到改善就不要接。
2. **跨頁拼圖拖「背景」「圖片」滑桿掉格**（p90 26～32ms、最慢 58ms）：先在 nativeQA 加量測找出慢在哪一段，再修（可以是網頁端優化，不一定要原生）。
3. **記憶體**：專業測試裡「網頁畫布回主頁後還佔著」偏高的項目（藝術效果 271～298MB 到下一項才放、批量回主頁 100MB+），找出沒放掉的畫布並修好；網頁程序被 iOS 關掉的次數要降到 0。
4. **#348（點陣）、E 仿色、F 美顏、G 藝術、H 相機**：實測都沒有問題 → **暫停**，PR 保持草稿、不合併。日後實測出問題再拿出來。

### 流暢度怎麼算「過關」（2026-12-01 確認，取代「每格 ≤ 16.7ms」的寫法）
iPhone 的 WebKit 把 performance.now 和 rAF 時間戳取整到 1ms，60Hz 正常的一格會量成 16 或 17ms。所以「≤ 16.7ms」不能拿單格數字比，要改成看**有沒有掉格**：
- **掉格**：相鄰兩個 rAF 時間戳的間隔 ≥ 25ms（超過 1.5 個 60Hz 週期，等於少了一格）。拖動期間掉格比例 ≤ 2%，而且不能連續掉 2 格以上。
- **平均格距**：整段拖動的「總時間 ÷ 格數」落在 16.7±0.5ms。
- **第一格**（按下到第一次畫面更新）≤ 50ms。
- 「事件 → 下一格」這類延遲數字（例如 p90 21ms）是反應時間，不是格距。拿來找慢在哪一段，不當過關門檻。

「編輯裡的拼圖：先套整體濾鏡再拖單張調節（27fps）」由 Claude 處理，你不用碰。
原生拼圖畫面（ABAICollage*.swift）、CollageTool、collageActions 等拼圖檔案仍由 Claude 負責。

---

（以下是舊的工作說明，留作參考；跟上面衝突時以上面為準）

你是這個專案的協作工程師，主要負責人是 Claude。目標是把 iPhone App「ABAI」從「網頁（WebView）＋Capacitor」全面改成原生（Swift＋Metal），而且**畫出來要跟網頁版一模一樣**。網頁版是標準答案，原生版必須跟它比對。

開始前先讀：
- `tests/native-parity/PLAN.md`：整體計畫、目前進度、已知取捨
- `git log --oneline -40`：最新進度
- 本檔的分工規則

## 你的工作清單（照順序做；一項做完、PR 開好，再做下一項）

已完成：① 動畫變形 ② 波浪（PR #343，已合併，ABAIGLHost 已接上 ABAICore）。

每一項都是「網頁版是標準答案，原生版跟它比對」：新增原生 Swift／Metal 實作 ＋ `tests/native-parity/<名稱>/` 比對測試（標準答案用網頁模組本身在瀏覽器產生，原生算同一組參數比 ΔE2000，門檻平均 < 0.3、99% < 1，例外要寫明原因）。每一項一個分支、一個 PR。

**A. 遮罩材質 Metal**（分支 `codex/metal-masks`）
- `utils/backdropMasks.ts` 的 WebGL 渲染器（毛玻璃、馬賽克、磚牆、負片、單色、熱感等，含多階段模糊、格子取樣、多遮罩一次合成）改成 Metal，擴充現有 `ios/App/App/ABAIGLHost.swift`，網頁模組加「原生優先」接口。

**B. 第 1 階段收尾：大圖分塊存檔、P3 廣色域**（分支 `codex/tiled-export`）
- `ios/App/App/ABAIPipeline.swift`（照片處理整條流程，Claude 第 1 階段寫的，現在不會改）：4800 萬像素的照片分塊處理、不爆記憶體（iPhone 13 Pro 的可用記憶體為準）；色彩流程支援 Display P3 輸出（JPEG／HEIC 保留 P3，可選 10 位元 HEIC）。
- 驗收：分塊結果跟整張處理逐像素比對（接縫不能有差，模糊類效果要處理好重疊邊界）；記憶體峰值寫進 PR。

**C. 編輯器專屬效果（第 3 階段的一部分）**（分支 `codex/editor-fx`）
- 找出 `components/ImageEditor.tsx`／`utils/photoFx.ts` 用到、但 `ABAIPipeline` 還沒有的效果：銳化、顆粒、彩色雜訊 II、遮色片（局部調整的遮罩）等，原生實作在新檔（例如 `ios/App/App/ABAIEditorFx.swift`），接進 `ABAIPipeline`（只新增、不改既有流程的結果）。
- 驗收：每個效果、每個關鍵參數至少一組比對。

**D. 點陣（第 5 階段）**（分支 `codex/dot-art`）
- `utils/dotArt.ts`、`utils/dotArtCore.ts`（＋ worker）的影像運算移植成原生（Swift＋必要時 Metal），`components/DotArtStudio.tsx` 不動。
- 驗收：各種點陣樣式、參數比對。

**E. 仿色（第 5 階段）**（分支 `codex/color-match`）
- `utils/aiColorMatch.ts`、`utils/matchRefs.ts` 等的色彩轉移運算移植成原生；`components/ColorMatchStudio.tsx` 不動。

**F. 美顏（第 5 階段）**（分支 `codex/beauty`）
- `utils/beauty/` 的影像運算（磨皮、液化等）移植成原生；臉部偵測可以用 Apple Vision 取代 MediaPipe，但要寫清楚差異與比對方式。`components/BeautyStudio.tsx` 不動。

**G. 藝術字元畫（第 5 階段）**（分支 `codex/art`）
- `utils/art*.ts`（`artGlyphGpu`、`artTrackingGpu`、`artSampling`、`artMaterials` 等）的運算移植成原生／Metal；`components/ArtStudio.tsx` 不動。

**H. 相機效果（第 5 階段）**（分支 `codex/camera`）
- `utils/cameraEffects.ts`、`utils/cameraLuts.ts`、`utils/cameraPreview.ts` 移植成原生（`ios/App/App/ABAICameraFx.swift` 已經存在，先讀懂它再擴充）。

**I. 無縫拼接（照片之間羽化）Metal**（分支 `codex/metal-seamless`）
- `utils/creativeSeamless.ts`（＋`utils/seamlessPreview.ts`、`utils/creativeFeatherSurface.ts`）的 WebGL 羽化接縫改成 Metal，擴充 `ABAIGLHost.swift`。
- 介面：新增 `utils/nativeSeamless.ts`，匯出一個 class，方法跟 `CreativeSeamless` 一樣（`beginFrame`、`present`、`hide`、`paint`、`flush`），`paint(...)` 透過 `__ncSeam(...)` 交給原生，做不到時回傳 false（照片會改走一般畫法）。
- 原生整張畫面（Claude 的 `utils/collageSceneEnv.ts`）會用 `hooks.gpu.CreativeSeamless` 接上這個 class；你不用改 collageSceneEnv。
- 驗收：多張照片＋開無縫（`photoRegion.seamless`，各種羽化量），跟網頁 `CreativeSeamless.paint` 的結果比對。

原則：只移植「運算／繪圖引擎」，各工具的畫面（React 元件）先不動——原生畫面由 Claude 統一做（手勢、選取、草稿、復原、存檔要全 App 一致）。

## 不要碰的檔案（Claude 正在改，同時改會衝突）

- `components/CollageTool.tsx`、`components/GridLayoutTool.tsx`
- `utils/collage*.ts`、`utils/gridShapePaint.ts`、`utils/selectedAnimations.ts`、`utils/stableText.ts`、`utils/symbolGeometry.ts`、`utils/textDeco.ts`、`utils/fonts.ts`
- `scripts/native-core/`、`scripts/build-native-core.mjs`、`public/native/`
- `ios/App/App/ABAICore.swift`、`ABAICanvasHost.swift`、`ABAICanvas2D.swift`、`ABAIFont.swift`、`ABAIFontLoader.swift`
- `tests/native-parity/text/`、`tests/native-parity/objects/`、`tests/native-parity/PLAN.md`

如果你的任務**一定要**改到上面的檔案，先停下來，把需要的改動寫在你的 PR 說明裡，由 Claude 來改。

## 工作規則

- 每一項在自己的分支工作（上面寫的名稱，從最新的 `main` 開）。**不要推到 `main`**。
- 每完成一項就 commit，訊息用繁體中文，說清楚改了什麼、怎麼驗證的。
- 驗證要照實寫：CI 的結果（有過／沒過、數字）貼在 PR 說明裡。沒驗證到的不要寫成通過。
- 不能有閃退風險：所有 Metal 資源建立失敗、尺寸是 0、超過上限，都要安全退回（回傳 false 讓 JS 走原本路線），不能 crash。
- 最低支援 iPhone 13 Pro。
- 做完（或時間快到時）開一個 PR 到 `main`，說明：做了哪幾項、比對數字、還沒做完的部分。
