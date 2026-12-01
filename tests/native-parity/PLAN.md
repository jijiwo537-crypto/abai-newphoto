# ABAI 計畫（2026-12-01 改版：看實機數據決定）

## 原則
- 實機量到（iPhone 13 Pro）：App 裡自己開的 JavaScriptCore 沒有 JIT，同一份繪圖程式比網頁引擎慢約 100 倍。
  所以**不再全面改原生**：介面、拼圖／文字／符號繪製、動畫留在網頁（已經順、已經一模一樣）。
- **原生只做原生明顯比較好的事**：照片處理（Metal）、大圖與廣色域存檔、相機、相簿、記憶體控制。
- 每一項：改之前用專業測試量一次、改之後再量一次，數字變好才算完成；畫面不能有肉眼看得出的差異。
- 每一項有時間上限：一個問題最多兩輪實測沒解決，就記下來先做下一項，不卡住整個計畫。

## 路線（照順序）
| # | 項目 | 狀態 |
|---|---|---|
| 1 | 原生照片引擎（濾鏡、調節、特效、RAW、匯出、大圖分塊、P3） | ✅ 完成（實機比對 54/54） |
| 2 | 流暢度：編輯裡的拼圖「先套整體濾鏡再拖單張調節」 | 進行中：21～29 → 30～33 格／秒；再一輪實測 |
| 3 | 穩定性：網頁程序被 iOS 關掉 → 0 次（畫布用完放掉、測試本身的記憶體） | Codex（第 3 項）＋ Claude |
| 4 | 流暢度：修圖 F7／F8／遮色片、跨頁拼圖背景／圖片滑桿 | Codex（第 1、2 項） |
| 5 | 原生存檔路線補齊：創意拼圖、跨頁拼圖、影片的成品走原生（大圖不爆記憶體、P3） | 下一個（Claude） |
| 6 | 相機：實測後決定是否改原生（快門延遲、預覽流暢度、記憶體） | 待實測 |
| 7 | 上架前總驗收：專業測試全綠、真實 RAW／影片素材、長時間壓力測試 | 最後 |

不再做：原生重做介面面板（已做的版面／圖案分頁保留不刪）、原生 JavaScriptCore 繪圖比對。

---

（以下是舊版計畫，留作參考；跟上面衝突時以上面為準）

# ABAI 全原生化計畫

決定（使用者確認）：只做 iPhone（最低 iPhone 13 Pro）、Swift／SwiftUI＋Metal；一個工具一個工具換，過渡期新舊並存；
網頁版保留當「標準答案」，只做比對、不再加新功能。

## 畫質標準（以頂級 iOS 修圖 App 為準）

- 網頁版是「外觀」的標準答案，不是畫質上限：原生正式引擎與網頁版比對用 ΔE2000 < 1（人眼看不出），不要求逐位元
- ABAIColorCore.swift（逐位元移植）保留當參考實作：證明公式移植正確，CI 持續逐位元比對
- 正式引擎：16 位元浮點全程、Display P3 工作色域、參數在 GPU 逐像素算（不經 8 位元色彩表）、濾鏡 LUT 16 位元浮點
- 預覽依螢幕實際像素即時算；存檔分塊處理（4800 萬像素不爆記憶體）
- 只在輸出 8 位元時抖色；輸出 JPEG／HEIC（保留 P3），可選 10 位元 HEIC

## 階段

| 階段 | 內容 | 通過條件 |
|---|---|---|
| 0 | 功能清單（inventory.md）＋比對測試框架 | 使用者確認清單；框架能對同一組操作跑網頁版與原生版、比對成品 |
| 1 | 原生影像引擎（Metal／Core Image）：濾鏡（LUT）、調節、特效、RAW、匯出 | 每個濾鏡／調節／特效與網頁版逐像素比對在門檻內；實機拖滑桿每格 < 8ms |
| 2 | 創意拼圖原生畫面 | inventory 創意拼圖全部項目通過；流暢度、記憶體、草稿項目通過 |
| 3 | 編輯／批量編輯 | 同上 |
| 4 | 跨頁拼圖 | 同上 |
| 5 | 仿色、美顏、藝術、點陣、相機、主頁 | 同上 |
| 6 | 移除網頁層 | 全部工具已切換且實機測試全綠 |

## 每個工具的測試（全部要過才切換）

1. 功能：inventory 每一項按得到、有效果、沒有錯誤
2. 成品比對：同一組操作，網頁版與原生版成品逐像素比對（每個濾鏡、調節、特效各一張；尺寸、色域、亮度分布）
3. 流暢度：拖滑桿、雙指縮放、拖照片 —— 以「畫面實際換了幾次」計；選取框在放手的那一格出現
4. 記憶體：iPhone 13 Pro 連續操作（多張 1200 萬／4800 萬像素、RAW、影片）最低可用記憶體、不被系統收掉
5. 草稿：中途被關掉 → 重開接回；復原／重做每一步
6. 真實素材：桌面「ABAI測試素材」的 RAW 與影片
7. 手勢：點（鬆手瞬間才選中）、長按、拖、捏、兩指旋轉 —— 不在 inventory 自動清單裡，另外逐項列

## 網頁時代的取捨：原生後怎麼處理

| 現有做法 | 當初原因 | 原生後 |
|---|---|---|
| 特效預覽解析度分級長大、縮放中不升級 | 網頁大圖重算太慢 | 刪除：直接用顯示需要的解析度即時算 |
| 特效／濾鏡背景預熱 | 網頁第一次用要編譯著色器 | 刪除：Metal 著色器建置時編譯 |
| 色彩表丟背景執行緒烤，拖動中先顯示上一格 | 網頁主執行緒一卡滑桿就卡 | 修改：GPU 直接算 |
| 編輯過的照片存 2D 快照、釋放 GPU 管線 | WebGL context 數量上限 | 刪除：共用一個 MTLDevice |
| 選取框晚一格才畫 | 避免跟網頁重畫搶時間 | 刪除：選取框獨立圖層 |
| 去背圖靠畫小圖檢查像素 | 網頁拿不到檔案資訊 | 修改：直接讀 CGImage 的 alpha 資訊 |
| 影片用空殼 File＋原生路徑 | 網頁不能讀進幾百 MB | 刪除：AVFoundation 直接用 |
| 毛玻璃改半透明黑底 | 網頁層重算毛玻璃很慢 | 修改：用原生材質 |
| 簡易拼圖「整張」先拼好再套效果再切塊 | 網頁上每張分開算太慢 | 重新設計：每張分開算 |
| 草稿只存調整步驟、照片記相簿位置 | 與網頁無關 | 保留 |
| RAW 無銳化沖洗、亮部保護 | 與網頁無關 | 保留（已是原生） |
| 復原／重做紀錄 | 與網頁無關 | 保留 |

（每換一個工具時，會再列出該工具專屬的取捨並逐項評估。）

## 預估改善（推估，實測後更新）

| 面向 | 約可解決 |
|---|---|
| 閃退／被系統重開 | 8～9 成 |
| 拖滑桿／畫面跟不上 | 8～9 成 |
| 縮放卡頓 | 9 成 |
| 選取框延遲 | 9 成以上 |
| RAW／影片／存檔 | 6～7 成 |
| 草稿接回／復原 | 5 成 |
| 新功能邏輯 bug | 0（靠測試） |

## 進度（第 1 階段：原生影像引擎）

| 部分 | 原生檔案 | 驗證（CI：.github/workflows/native-parity.yml） | 狀態 |
|---|---|---|---|
| 色彩核心（調節、曲線、HSL、濾鏡、調色輪）參考實作 | ABAIColorCore.swift | 111 組 32³ 主表／33³ 色彩表跟網頁逐位元一致 | ✅ |
| 局部陰影／亮部（底圖、增益表） | ABAIColorCore.swift | 底圖、6 組增益表逐位元一致 | ✅ |
| 正式色彩引擎（GPU 逐像素浮點） | ABAIDevelop.swift | 對公式 ΔE：99% 0.000、最大 < 1；局部 6 組同樣 | ✅ |
| 特效 FX_DEFS 19 個（由 glEffects.ts 自動轉譯） | ABAIFx.swift、ABAIFxShaders.swift（產生檔） | 44 組 vs 網頁：全部 99% < 1；低保真顆粒有 0.08% 像素雜湊翻轉 | ✅ |
| 光學效果（柔焦、光暈、漏光、模糊、暈影、雜訊） | ABAIOptics.swift | 12 組 vs 網頁 HalationLayer：平均 ΔE ≈ 0 | ✅ |
| 整條流程（色彩 → 光學 → 特效）接進 App | ABAIPipeline.swift、QAPlugin.nativeRender | iOS 模擬器「網頁 vs 原生」54/54 組在門檻內、沒有閃退；實機待跑 | ✅（實機待確認） |
| 編輯器專屬（銳化、顆粒、彩色雜訊 II、遮色片） | — | — | 第 3 階段跟編輯器一起 |
| 大圖分塊存檔、P3 廣色域 | — | — | 待做 |

已知取捨：
- 特效中間貼圖用 8 位元（跟網頁同外觀）；色彩流程用浮點
- 彩色雜訊圖樣：網頁每次亂數產生，原生用固定種子（同一張照片每次存出來一樣）
- 光學效果多種同時開：網頁走 CPU 畫布（順序 雜訊→模糊→柔焦→漏光→光暈→暈影），原生走 GPU 同一順序，兩者本來就略有不同

## 進度（第 2 階段：創意拼圖）

| 部分 | 原生檔案 | 驗證 | 狀態 |
|---|---|---|---|
| 版面範本（由網頁原始碼產生）、格子、裁切、點陣邊界、點擊 | ABAILayoutTemplates.swift、ABAICollageLayout.swift | 1,347 項逐位元一致 | ✅ |
| 版面幾何（比例、遮罩區、四周包圍、遮罩照片） | ABAICollageGeometry.swift（網頁抽成 utils/collageGeometry.ts） | 452 項逐位元一致 | ✅ |
| 照片區繪製 | ABAICollageRenderer.swift | 7 組 vs 網頁 paintPhotoRegion 在門檻內 | ✅ |
| Canvas 2D 相容層 | ABAICanvas2D.swift | 紋理、圖形測試一起驗 | ✅ |
| 紋理（點點、星星、愛心、條紋、格紋） | ABAIPattern.swift | 24 組在門檻內 | ✅ |
| SVG 路徑解析 | ABAISVGPath.swift | 59 種圖形 × 2 尺寸在門檻內 | ✅ |
| 原生共用核心（JavaScriptCore 跑同一份純幾何） | ABAICore.swift、public/native/abai-core.js | 112 組圖形路徑逐字一致 | ✅ |
| 挖洞圖案（共用核心錄畫布指令、原生重播） | ABAICore.holeShapeOps、ABAICanvas2D.replay | 20 種 × 2 尺寸 vs 網頁 fillShapePath：平均 ΔE ≤ 0.12 | ✅ |
| 物件／圖案／發光／連線／遮罩層繪製程式共用 | utils/collageObjectPaint.ts、collagePatternPaint.ts、collageMaskTop.ts、collageAnim.ts、gridShapePaint.ts（從 CollageTool／GridLayoutTool 原封搬出） | 網頁版型別檢查、建置、回歸測試跟搬移前完全相同 | ✅ |
| 原生畫布接 JS（共用核心直接跑網頁繪圖程式）、CoreText 字型、字體下載 | scripts/native-core/canvas-shim.js、ABAICanvasHost.swift、ABAICanvas2D.swift、ABAIFont.swift、ABAIFontLoader.swift | 文字 207 組、物件 1,266 組 WebKit vs 原生：符號大多過，文字尚未過（修正中） | 進行中 |
| 三個 WebGL 效果改 Metal（波浪 waveWarp、動畫變形 selectedMotionWarp、遮罩材質 backdropMasks） | ABAIGLHost.swift（Codex） | 見 CODEX.md | 交給 Codex |
| 物件（文字／符號／貼圖／圖形）、每種動畫：要求跟網頁完全一樣 | — | 文字／符號在 iOS 模擬器與實機比對（同一套 CoreText 字型與備用字型）；動畫逐格比對（第 0 格、中段、最後、循環接回） | 進行中 |
| 整張畫面共用（renderScene 整段搬出；作品狀態 → 畫面狀態） | utils/collageScene.ts、collageSceneEnv.ts、collageSceneNative.ts（renderSceneJSON） | Chromium：真正的 CollageTool 存檔路線 vs 狀態轉換＋renderCollageScene，7 種作品逐像素相同；Mac：WebKit vs 共用核心＋原生畫布（比對中） | 進行中 |
| 原生畫面（UI、手勢、草稿、復原、存檔） | 見下方設計 | — | 待做 |

已知取捨（第 2 階段）：
- 純幾何、不碰畫面的程式（圖形路徑等）用 iOS 內建 JavaScriptCore 執行網頁同一份來源：沒有 WebView／DOM，兩邊永遠一致
- 隨機圖樣類特效（掃描切片等）在雜湊剛好貼著門檻的那幾列可能選到不同的列（同一個效果、同樣密度）
- 網頁「調色＋光學」一步做完的 GPU 路線順序跟網頁自己其他路線不一致；原生照正規順序（調色 → 光學）

## 回歸測試怎麼跑

`npm test`（＝ `node --import ./tests/support/collage-source.mjs --test tests/*.test.mjs`）。
創意拼圖的繪製程式搬到 utils/collage*.ts 之後，很多舊測試仍直接比對 CollageTool.tsx 的原始碼文字；
預載的 collage-source.mjs 在讀檔時把每一行「呼叫共用模組」換回那段程式的原文，那些測試不用改、檢查內容不變。

## 協作（Claude ＋ Codex）

- 分工與檔案歸屬見 tests/native-parity/CODEX.md。各自在自己的分支，合併前由 Claude 審查。
- 進度以這份 PLAN.md 與 git log 為準。

## 第 2 階段原生畫面：設計

- **畫面**：SwiftUI 的工具列／面板＋一個 UIView 顯示拼圖（CALayer 放 CGImage）。拼圖內容一律由共用核心的 renderSceneJSON 畫（跟網頁同一份程式），原生只負責顯示、手勢、狀態。
- **作品狀態**：Swift 端一份跟 CollageSceneState 同欄位的 Codable 結構（＝網頁 envSrcRef＋圖案＋物件），草稿 JSON 跟網頁版互通（舊草稿可以直接打開）。
- **手勢**：UIKit 手勢辨識（點、長按、拖、捏、旋轉），點選判定用共用核心的同一份點擊程式（photoRegionHit、圖案／物件命中，從 CollageTool 搬出），點下去在「放手的那一格」選中。
- **選取框**：獨立的 CAShapeLayer 疊在拼圖上，不跟拼圖重畫搶時間（網頁時代「選取框晚一格」的取捨刪除）。
- **流暢度**：手勢中只改變換（CALayer transform），放手才重畫；動畫用 CADisplayLink 逐格呼叫 buildCollageAnim＋renderSceneJSON，量每格時間，超過 16ms 再做分塊快取。
- **復原／重做**：Swift 端存作品狀態的快照（跟網頁一樣只記內容、不記選取）。
- **存檔**：成品用 renderSceneJSON 以成品解析度畫一次，照片特效走 ABAIPipeline（Codex B），HEIC／JPEG（P3）。
- **切換方式**：先在 QA 模式（DEBUG）開原生畫面跟網頁版並排比對，全部項目過了才換掉網頁版。
