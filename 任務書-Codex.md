# ABAI：Codex 任務書（外殼與出貨品質）

目標：不新增功能，讓 App 從打開到存檔的每一步都達到頂尖水準。
你負責整塊「外殼與出貨」，從找原因、修改、測試到實機驗收都由你完成，不用等 Claude。
Claude 同時負責整塊「畫面引擎」。兩邊各自做完就是成品。

## 固定規則
- 對阿白只用繁體中文，白話、先講結論。先讀 `CLAUDE.md` 和 `交接-給下一位Claude.md`。
- 只做 ABAI 修圖 App，僅 iOS。bundle ID 固定 `com.abai.photo.quality`，顯示名稱 ABAI，不卸載、不裝成另一個 App。
- 不動 `main`、不合併、不發布、不刪相簿、不動原照。需要阿白本人批准的權限，停下回報。
- 從 `claude/v134-fixes` 最新一版開新分支 `codex/shell-quality`，用自己的 worktree，不直接推到 Claude 的分支。
- 不出現 HDR 亮度；畫面不能有看得出的差異；不增加閃退風險（最低機型 iPhone 13 Pro）。

## 檔案歸屬（避免互相覆蓋）
| 你的 | Claude 的，請不要改 |
|---|---|
| `App.tsx`、`index.*`、`vite.config.ts`、`styles.css` | `components/CollageTool.tsx`、`GridLayoutTool.tsx`、`creativeParts.tsx`、`layoutParts.tsx`、`layoutPanels.tsx`、`LayoutPhotoSurface.tsx` |
| `HomePage`、`NativeGallery`、`GalleryOverlay`、`CameraInterface`、會員與登入 | `utils/collage*`、`nativeCollageLayer.ts`、`scenePixelGrid.ts`、`selectionFrame.ts`、`nativePreview.ts`、`layout*` |
| `ImageEditor.tsx`、`BeautyStudio.tsx`、`ColorMatchStudio`、`ArtStudio`、`DotArtStudio` 和你的 AI 功能 | `NativeCollageLayerPlugin.swift`、`ABAICollage*`、`ABAICanvas*`、`ABAIPipeline.swift`、`scripts/native-core` |
| 相簿、相機、登入相關 Swift；`Info.plist`；`locales/`；`.github/workflows` | `utils/nativeQA.ts`、`QAPlugin.swift` |

- 你的實機測項放新檔 `utils/nativeQAShell.ts`；`nativeQA.ts` 只准加一行引入和一行展開清單。
- 真的需要改對方的檔案時，寫在回報裡，不要自己改。

## 工作（依順序，每項獨立提交）
數字是 2026-12-21 在 f8ef36ec 量到的；請先重量一次再改。

1. **打開更快、更省記憶體**
   現況：`App.tsx` 直接載入全部工具，打開就要讀約 5.2 MB 程式（main 1.4、CollageTool 2.7、collageHoles 1.1）。
   做法：首頁先出現，其他工具分開載入，並在首頁閒置時預先載好，點下去不能多等。
   驗收：實機冷啟動和首頁記憶體的前後數字；第一次打開每個工具不能比現在慢，也不能閃空白。
   取捨：載入順序變複雜，所以每個工具都要測「剛開 App 立刻點」。

2. **安裝包瘦身**
   現況：App 內容 99 MB。最大幾項：ImageMagick 14.4、線稿模型 17.2、線稿執行檔 11.2、人臉執行檔兩份各約 9.5 MB。
   做法：查清楚 ImageMagick 哪些格式真的還需要，iOS 內建能解的改走內建。線稿模型評估改 Core ML，輸出看得出差異就不換。`order.html`、`animation-tuner.html`、各種 Lab 頁不進正式包。
   最低系統已由 Claude 改成 iOS 16.4，舊系統用的那份人臉執行檔也拿掉了（在 `claude/v134-fixes`）。你不用再改，合併進來就好。
   驗收：列出每種支援格式的真檔案匯入結果，前後一致。

3. **出錯時不讓使用者猜**
   現況：程式裡有約 461 處錯誤被直接略過（含測試碼；很多是刻意的，不要全部改）。
   做法：只追會影響使用者的路徑：匯入、iCloud 下載、相簿只開放部分、空間不足、存檔、草稿、登入、網路中斷。每種都要有清楚的說明、可以重試、作品不遺失。
   驗收：每種情況都有自動測試或實機證據。

4. **四種語言與系統文字**
   現況：App 有繁中、英、日、韓，但相機、相簿、位置的授權說明只有繁中，專案預設地區又是英文。
   做法：補齊系統授權文字的在地化；檢查四種語言有沒有截斷、漏翻、混用。

5. **無障礙：取消**（阿白 12/21 決定不做；已經做好的不用拆）

6. **修圖頁外殼一致性**
   `ImageEditor.tsx` 有 11,659 行。把介面、狀態、存檔流程拆成清楚的模組，不改行為。復原、滑桿、觸覺、按鈕禁用、離開確認在各工具之間一致。
   驗收：現有像素標準答案完全相同。

7. **自動檢查補洞**
   現況：完整測試只在推到 `main` 時跑。讓工作分支也會跑型別、測試、打包、iOS 編譯。不能用跳過或放寬測試換取通過。

8. **AI 功能：獨立進行，先給阿白看效果**（阿白 12/21 決定）
   範圍：仿色穩定性、分區仿色、AI 消除、首頁 AI 超清。之前做的效果阿白覺得不好，所以先看效果、再決定要不要放進 App。
   - 從最新的 `claude/v134-fixes` 開新分支 `codex/ai-preview`，用另一個 worktree。**不要跟第 1～7 項放在同一個分支或同一次提交。**
   - 先做一個獨立的效果對比網站，跟 App 分開：可以放自己的照片、左右拖拉比較前後、可以放大看細節；同一個功能列出幾種做法並排，讓阿白直接挑。
   - 照片只在本機處理，不上傳；網站只給阿白看，不公開。
   - 每種做法都寫清楚：要多久、模型多大、iPhone 13 Pro 跑不跑得動、哪些照片會失敗。電腦上的速度不能當成手機的速度。
   - 阿白確認效果之前，不放進 App。

## 完成標準
- 型別 0 錯誤、`npm test`、打包、像素標準答案、iOS 編譯全部通過。
- 實機驗收集中一次做完；開始前先跟阿白確認手機沒有被另一邊使用。
- 每項回報：改了什麼、前後數字、取捨、哪些還沒證實。沒量到就寫沒量到。
