# 給 Codex 的工作說明（ABAI 原生化：協助 Claude）

你是這個專案的協作工程師，主要負責人是 Claude。目標是把 iPhone App「ABAI」從「網頁（WebView）＋Capacitor」全面改成原生（Swift＋Metal），而且**畫出來要跟網頁版一模一樣**。網頁版是標準答案，原生版必須跟它比對。

開始前先讀：
- `tests/native-parity/PLAN.md`：整體計畫、目前進度、已知取捨
- `git log --oneline -40`：最新進度
- 本檔的分工規則

## 你的任務（照順序做；做完一項再做下一項）

網頁版有三個效果是用 WebGL 畫的。原生 App 裡，共用核心（JavaScriptCore 跑網頁同一份繪圖程式，畫布指令交給原生 `ABAICanvas2D`）**沒有 WebGL**，所以這三個現在會走退回路線，畫出來跟網頁不同。請把它們改成原生 Metal，讓結果跟網頁 WebGL 版一致。

1. **`utils/selectedMotionWarp.ts`**（約 60 行，動畫的變形效果）——最小，先做這個，把整個流程走通
2. **`utils/waveWarp.ts`**（約 300 行，物件「波浪」常駐動畫）
3. **`utils/backdropMasks.ts`** 的 WebGL 渲染器（約 400 行，遮罩材質：毛玻璃、馬賽克、磚牆、負片、單色等）——時間不夠就留到下一次

每一項的做法：
- **著色器逐行照搬**：GLSL → Metal（MSL）。座標系、取樣方式（`texture2D` 的線性取樣、邊界 clamp）、預乘透明度、8 位元中間結果都要跟 WebGL 一樣。可以參考現成的轉譯器 `scripts/gen-native-fx.mjs`（它把 `utils/glEffects.ts` 的 GLSL 自動轉成 `ios/App/App/ABAIFxShaders.swift`）和執行器 `ios/App/App/ABAIFx.swift`（用 render pipeline＋全螢幕三角形，跟 WebGL 一樣）。
- **新增 `ios/App/App/ABAIGLHost.swift`**：提供 `ABAIGLHost.install(in ctx: JSContext, host: ABAICanvasHost)`，在 JS 裡註冊一個原生函式（例如 `__ncWarp(kind, srcCanvasId, dstCanvasId, params)`），用 `host.canvas(id)` 拿到原生畫布（`ABAICanvas2D`，RGBA8 預乘、sRGB、第 0 列在上）。**不要改 `ABAICore.swift`**：寫好之後告訴 Claude，Claude 來接上 `install`。
- **網頁模組加「原生優先」的接口**：在那三個 `utils/*.ts` 裡，取得 WebGL 之前先檢查 `(globalThis as any).__ncWarp`，有的話交給原生、沒有就照原本的 WebGL 路線。**網頁版的行為必須完全不變**（瀏覽器裡沒有 `__ncWarp`）。
- **比對測試**（驗收標準）：照 `tests/native-parity/fx/` 的樣子新增 `tests/native-parity/warp/`：
  - `gen-golden.cjs`：在瀏覽器（Playwright）用網頁模組本身產生標準答案
  - `main.swift`：Metal 版算同一組參數，跟標準答案比 ΔE2000（用 `tests/native-parity/common/deltaE.swift`）
  - 門檻：平均 < 0.3、99% < 1（隨機圖樣類最多 1% 像素可以不同，要寫明原因）
  - 加進 `.github/workflows/native-parity.yml`：標準答案在 `golden` 工作（ubuntu）產生，比對放在 `swift` 工作（macOS）**既有的步驟後面**。**不要新增第二個 macOS 工作**：GitHub 的 Mac 測試機常常排不到，第二個 Mac 工作排 15 分鐘就會被放棄。
- 新增的 Swift 檔要加進 `ios/App/App.xcodeproj/project.pbxproj`（照現有 `AB0000000000000000000Dxx` 的寫法，用 `E01`～`E0F`／`E11`～`E1F` 當 ID，避免撞號）。

## 不要碰的檔案（Claude 正在改，同時改會衝突）

- `components/CollageTool.tsx`、`components/GridLayoutTool.tsx`
- `utils/collage*.ts`、`utils/gridShapePaint.ts`、`utils/selectedAnimations.ts`、`utils/stableText.ts`、`utils/symbolGeometry.ts`、`utils/textDeco.ts`、`utils/fonts.ts`
- `scripts/native-core/`、`scripts/build-native-core.mjs`、`public/native/`
- `ios/App/App/ABAICore.swift`、`ABAICanvasHost.swift`、`ABAICanvas2D.swift`、`ABAIFont.swift`、`ABAIFontLoader.swift`
- `tests/native-parity/text/`、`tests/native-parity/objects/`、`tests/native-parity/PLAN.md`

如果你的任務**一定要**改到上面的檔案，先停下來，把需要的改動寫在你的 PR 說明裡，由 Claude 來改。

## 工作規則

- 在自己的分支工作：`codex/metal-warp`（從最新的 `main` 開）。**不要推到 `main`**。
- 每完成一項就 commit，訊息用繁體中文，說清楚改了什麼、怎麼驗證的。
- 驗證要照實寫：CI 的結果（有過／沒過、數字）貼在 PR 說明裡。沒驗證到的不要寫成通過。
- 不能有閃退風險：所有 Metal 資源建立失敗、尺寸是 0、超過上限，都要安全退回（回傳 false 讓 JS 走原本路線），不能 crash。
- 最低支援 iPhone 13 Pro。
- 做完（或時間快到時）開一個 PR 到 `main`，說明：做了哪幾項、比對數字、還沒做完的部分。
