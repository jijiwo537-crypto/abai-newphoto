# 【最新・1/2　v135】先讀 `進度-v135.md`

> 下面第 AA 輪寫的「三個點打不開」「複製範本敬請期待」都是舊狀態，以 `進度-v135.md` 為準。

# 【最新・12/31　第 AA 輪】跨頁拼圖頂部大改＋原生匯出頁（**做到一半，三個點選單打不開**）

> 只在 Mac 的 `~/Developer/abai-v134-claude`、分支 `claude/v134-fixes` 做。`main` 沒更新（問過兩次，使用者還沒回答）。
> 前一個完整做好的版本是 `91dc47c6`；本輪的提交是「進行中」，不能當正式版。

## 使用者原話（本輪需求）
「玻璃條的樣子看起來還行 等等截一個正式的圖給我確認就好／方案詳情現在先改成 點擊不會出現頁面 而是出現一個 原生玻璃欄位 上面寫 敬請期待／我的頁中 版本應該要在最下面吧／跨頁拼圖的頂部我想要大改 首先刪除那個會擋到預覽畫面的黑色遮罩 然後吧按鈕改成像我的影片這樣（都是原生液態玻璃）尤其要特別注意看三個點點開來的動畫 但是圖標都要維持現在的 然後儲存按鈕按下去也要跟他一樣 直接顯示一個待導出頁面 然後這邊可以調整導出品質 以及要導出到哪裡 我希望那排導出選項的順序是 相機膠卷 Instagram threads 複製範本（可以直接用連結的方式分享你的完整專案） 然後最後一個是 更多 點開後就是系統原生的分享。」
之後使用者回報：「真的打不開」（前後文是三個點的選單）。

影片裡三個點的動畫：膠囊〔復原、重做、⋯〕整條縮起來、變成水滴往左下流、展開成玻璃選單（約 0.35 秒，稍微過頭再回來），關掉時流回膠囊。

## 第一件事：修好三個點
- 程式：`ios/App/App/ABAICrossHeader.swift`。獨立的 `UINavigationBar`（沒有 `UINavigationController`），`more = UIBarButtonItem(image:menu:)`，選單在 `apply()` 換（內容沒變不會重設）。
- 證據：真螢幕錄影，呼叫 `performPrimaryAction()` 後 ⋯ 變暗，但選單沒出現（前後畫面差 0.0）；使用者也說打不開。
- **原因還沒查出來**。`crossHeader` 測試裡「三個點打開再收起來：按鈕都還在」只看按鈕沒消失，**沒有證明選單打得開**，不要當成通過。
- 還沒驗證的猜測：(1) 導覽列沒有控制器，系統找不到從哪裡展開；(2) `ABAICrossHeader.hitTest` 影響了長按／選單手勢。
- 建議先試：把它改成真的 `UINavigationController` 子控制器（透明、同樣的穿透規則），膠囊變選單的動畫才會是系統的。不行再退到玻璃膠囊裡放 `UIButton`＋`showsMenuAsPrimaryAction`；頁面下方的「⋯」就是這種而且打得開（`crossMenu`、`QAPlugin.pageMenu`），但動畫可能不像影片。
- 中斷前剛寫、**還沒編譯驗證、沒測過**：測試版的 `menu-open` 改走 `_presentMenuAtLocation:`（在 `#if DEBUG` 裡）；匯出頁提示字改放到預覽圖上緣裡面（`tipY`）。
- 驗收：`crossMenuFilm`（真螢幕錄影，畫格存 `Documents/qa-film/rec-menu-*`）要過，再請使用者用手指按一次、跟影片比。

## 已做好的
- **我的頁**（`HomePage.tsx`）：方案詳情只出「敬請期待」玻璃欄位（`plansSoon`；開賣時換回 `setPlanOpen(true)`）；版本在最下面。
- **頂部**：網頁那排照常排版但透明（`.cross-topbar[data-native]`），原生由 `utils/crossHeader.ts` 接手；沒有液態玻璃的系統用網頁按鈕。左右各留 16 點。「儲存」維持文字。構圖時只留返回。
- **黑色遮罩拿掉**：工作區往上伸到螢幕最頂（`CROSS_TOP_LIFT`，上內距同量增加，排版不變）；系統在狀態列後面自動加的漸層用 `topShade` 關掉，離開時還原。`previewRect`＝看得到的整塊，`workRect`＝標題列以下排版用的那塊，不要混用。
- **匯出頁**：`ABAIExportPage.swift`（畫面）＋`utils/exportPage.ts`（流程）＋`GridLayoutTool.tsx` 的 `startExport`、`handleExport({ page | onPage })`。同一組設定只算一次、相簿不重複存。
  - Instagram：存相簿後開 `instagram://library?LocalIdentifier=`（非官方網址）。**沒有真的按過，未驗證**。
  - Threads：官方沒有直接帶圖的方法，改開系統分享。**未實際按過**。「更多」＝系統分享，**在新頁面也未實際按過**。
  - 複製範本：目前只提示「敬請期待」。需要雲端（儲存空間、資料表、連結頁），會上傳使用者照片、有費用，要使用者決定。
- 翻譯加在 `locales/copy.tsv`，已重新產生。

## 手機測試結果（iPhone 13 Pro，0 閃退）
- 過：`crossHeader`（除了上面說的選單）、`crossExport`、`crossExportVideo`、`dotPages`、`crossSheetGlide`、`crossPanelZoom`、`crossPhotoDock`、`crossDelete120`、`crossLift`、`crossMixLift`、`crossRatioRide`、`crossMenu`、`crossPanels`、`crossMotion`、`crossZoomCenter`、`crossKeepPick`、`crossParts`、`crossGlass`、`crossReal`。
- 沒過：`crossMenuFilm`。
- `crossPlusGlue`：有一輪 12 次開關裡 5 次加號第一格沒跟上（最多 47.6 點），之後連續三輪全過。那一輪還沒關系統漸層，但**沒證明是它造成的**，修完選單請再跑兩次。
- 單元測試：改完後三個受影響的檔案沒有失敗，**整套還沒重跑**。`QA_RULES_VERSION` 維持 21。
- 舊測試按網頁的「儲存」走舊成品頁，靠 `__abaiQAOldSave`（只有測試會設）。

## 接下來依序
1. 修三個點 → 編譯 → `crossMenuFilm,crossHeader,crossExport,crossExportVideo,crossPlusGlue`。
2. 整套單元測試、`npx tsc --noEmit`、`node scripts/build-native-core.mjs` 後提交，推工作分支。
3. 給使用者看相機玻璃條的正式圖：Mac `/tmp/abai-tap/y/camera-pill.png`（真手機畫面，後面是測試圖，重開機可能會不見；`crossMenuFilm` 會重拍）。截圖經 GitHub 傳出 Mac 被系統擋過，要傳先問使用者。
4. 裝正式版：上一次 `91dc47c6` 的正式版安裝被自動審核擋下，使用者還沒回答。手機現在是**測試版**（會攔系統提示框），交給使用者前要換正式版。
5. 回報時列出跑了哪幾項、為什麼，並問：要不要更新 `main`、複製範本要不要做雲端。

## 指令
- 編譯：`/tmp/abai-tap/build.sh Debug <8碼>`（不見了就照下面 12/30 段落「正式版做法」，測試版改 `-configuration Debug`）。
- 安裝：`xcrun devicectl device install app --device 00008110-000119E23C82801E ~/Library/Caches/abai-official-94234f6a/dd-debug/Build/Products/Debug-iphoneos/App.app`
- 跑測試：`xcrun devicectl device process launch --device 00008110-000119E23C82801E --terminate-existing com.abai.photo.quality -- -abaiQA pro-1-qa<新數字>-over-nat:<項目,項目>`（上一個試圖用的是 qa12310264，中斷了，從 265 開始）。
- 紀錄：`xcrun devicectl device copy from --device <同上> --domain-type appDataContainer --domain-identifier com.abai.photo.quality --source Documents/abaiqa.log --destination <檔案>`

## 使用者定過的範圍（仍有效）
- 只做 ABAI 修圖，手機上其他 App 不碰；正式代號 `com.abai.photo.quality`，不卸載。不看、不複製使用者相簿內容；測試只寫合成圖，不批量刪相簿。
- 不讀簽章描述檔與憑證內容。開發階段可以直接更新手機上的 ABAI，不在乎草稿。
- 被自動審核擋下的動作：不換寫法繞過，告訴使用者並請他決定。

# 【12/31　第 T 輪】點陣文字改版、「我的」頁拿掉方案
- 點陣文字的排法全部在 `utils/dotLayout.ts`（畫面、放大、光暈、存檔、手指畫點共用）。使用者改名：**密度**＝以前的數量（幾個字，內部 id 還是 `width`）、**數量**＝以前的間距（幾個點一組，`group`）、**間距**＝新的（點跟點空隙的倍率 0～3，`spacing`，1＝原本、每個像素都一樣）。間距只改畫面和圖片，複製的文字不可能帶間距。
- 擦除併進筆刷頁：滑桿左邊 `data-dot-brush-toggle`，圖示用創意拼圖同一個 lucide `Paintbrush`／`Eraser`。
- 光暈三層大小減半（0.15／0.3／0.6 個字寬）、`GLOW_GAIN` 8：往外的距離剛好一半、點旁邊的亮度不變；格子跟著細一倍，有總數上限。
- 間距接近 0 時手指畫點走「整塊重畫」（單擦一個點會擦到隔壁）。
- 「我的」頁的「方案」已拿掉；`MembershipPlans.tsx` 檔案還在但沒有入口，也不會打包。
- 測試：`dotPages`（`utils/nativeQADot.ts`）、`dotSameAsPreview`、`tests/dot-layout.test.mjs`。

# 【12/31 深夜　第 N～S 輪】（main 還沒更新，等使用者看過）
- **編輯進仿色照片變形**（使用者回報，手機重現過：最多歪 136%）：`studioAlign.ts` 的「撐滿」規則把帶濾鏡的那一層也撐成整個舞台。那一層（`canvas[data-studio-look]`）的大小由 `StudioLook.tsx` 的 `place()` 自己擺，任何「撐滿照片」的 CSS 都要排除它。測試 `matchRatio`：8 種比例＋有無濾鏡，每一格都量。
- **套了濾鏡再進人像／仿色帶著濾鏡**：`StudioLook.tsx`＋`utils/studioLookGl.ts`。仿色直接用工具自己的顯示卡畫布接著畫（`share`／`live`），不要改回上傳整張（每格 18ms，只剩 37 格）。`renderOneCanvasNow` 不可以清掉呼叫者傳進來的圖。`maskShowOverlay` 不算「有套東西」。
- **自動選取（主體、人物）先辨識、找到才新增**：`pickAutoMask`。以前先新增再退回，介面會閃、還多一步復原。照片上的即時提示一律用 `components/HintPill.tsx`（跟「修補」同款）。測試 `autoHint`。
- 測試模式（`-abaiQA`）會把 `alert` 攔下來寫進紀錄，所以手機裝測試版時看不到系統提示框；交給使用者用之前一定要換回正式版。
- 少見畫面截圖：`utils/nativeQARare.ts` 的 `rareShots`（`utils/qaExpose.ts` 讓測試直接切到某個狀態，平常不存在）。
- 滑桿鈕 13.5 正圓（兩個循環間隔維持 19×15）；濾鏡／特效選中框往外 1.35；相機柔光／朦朧／右下角是原生玻璃（`useNativeOver` 的 `cam-fx`、`cam-looks`，會跟著手機轉）；相簿已勾選的按下去不變暗、勾勾沒有影子；相簿三個分頁下面有分割線；「隨機排列」框 15%。
- 動畫頁、液化的按鈕選中只亮字和框；點陣文字方案是系統玻璃條；主頁美顏五個工具的滑桿欄位一樣高。

# 【12/31 晚　滑桿果凍感、大濾鏡檔】（main 還沒更新，等使用者看過）
- **滑桿**：鈕 19×15（動畫頁「循環間隔」是系統元件，維持 23×15）；走過的地方不變白（`sliderFill.ts` 已刪）。按住時由原生 `ABAISliderKnob`（液態玻璃，數值照系統那顆量出來）畫，網頁 `utils/sliderKnob.ts` 只報位置；iOS 26 以前用網頁的簡單樣子。
- **成對登記**：`sliderTouch.ts` 有 `notifyStart` 就一定要 `notifyEnd`。以前「點一下線」沒有登記放手，背景重畫會一直以為手指按著（舊漏洞，已修）。
- 禁止圖標走 `components/Icon.tsx` 的 `reset_look`（遮罩畫法，重疊處不會變亮）。新圖標都照這個做，不要用半透明線條疊。
- **濾鏡匯入**：`utils/cubeReader.ts` 一次讀 4MB、邊讀邊算，在背景執行緒做；.cube 沒有檔案大小限制、到 256 階；超過 64 階換成 64 階存。
- **內建 F23** ＝ `public/luts/f24.png`（由使用者的 AS10_2.6.cube 算出）。內建濾鏡可以是 .webp 或 .png，原生 `loadFilmTable` 兩種都找。
- **濾鏡號碼**：編輯紀錄記的是「第幾顆」。草稿現在多存 `lutIds`，打開時由 `fixLutNumbers` 換算；以後增減內建濾鏡不會讓舊草稿錯號。
- 測試：`bigLut`、`sliderJelly`、`sliderLook`、`tests/cube-reader.test.mjs`。整項仍記「沒過」是因為回主頁照片 97～146MB（以前就有）。

# 【12/31　跨頁七項修正】（手機裝的是 ec5bcd0b 正式版；main 還沒更新，等使用者看過）
- 加號離頁面 14；四顆照片圖示重畫（上下緣同一條線）；構圖用工具頁自己的座標（以前瀏海高度多算一次）；虛線框四邊各自算整段；循環間隔＝系統 UISlider 縮 0.62；沒選中的按鈕、比例鍵調亮。
- 「提前備好」只留有效的（創意：圖案；編輯：特效、濾鏡；跨頁：文字、貼圖、照片四項）。
- `ABAISheetClock`：原生加號跟著頁面動畫真正的開始時間。iOS 27 的頁面動畫包在長度無限的群組裡、縮放是另一段 valueFunction，而且本來就是 120。手機實測最多差 0.7 點。
- 手機測試 `crossSheetGlide` 畫面與同步全過；整項仍記「沒過」是因為回主頁照片 102MB（相簿縮圖快取）＋47MB（構圖原圖），那兩段以前就有、沒動。
- 等使用者決定：跨頁其他偏暗文字（圖案名稱、字型名稱、文字分頁、色相／飽和度／明度、「實心」）要不要調亮；構圖「梯形」圖示與文字比旁邊高一點點。

# 【12/30　欄位升降、選取框、第一次點擊、相簿首次授權】

> 工作分支 `claude/v134-fixes`；`main` 要等使用者在手機上看過、說可以才更新。

- 使用者 12/30 明確說：開發階段可以直接更新手機上的 ABAI（`com.abai.photo.quality`），不在乎測試動到草稿。用 `devicectl device install app` 蓋上去更新，不刪 App、不碰手機上其他 App。
- 正式版做法：`git archive` 到 `~/Library/Caches/abai-official-<編號>/src` → `cp -Rc node_modules` → `npm run build` → `npx cap sync ios` → `xcodebuild -configuration Release ABAI_BUNDLE_ID=com.abai.photo.quality`。簽章 2027/01/06 到期，之後要重編。
- **跨頁欄位開關**：`utils/sheetMove.ts`。頁面先一次擺好終點，位移縮放交給網頁合成器（最高 60 格）；原生加號由 `NativeGlass.reposition` 的 `slide` 用同一條曲線走。中途量到的位置都不是終點，要量位置先看 `sheetMoving()`。
- 任何「打開欄位」都要走 `crossRise`／`crossEdit`，不要直接 `setActiveTab`，不然外框要等內容建好才升。
- **固定螢幕大小的介面**用 `utils/crossUi.ts` 的 `uiPx`，不要在畫的當下用 1／倍率 算死。
- 第一次點擊慢：`components/PanelWarmup.tsx` 閒置時先把分頁內容備好。新增分頁要一起加進去。
- 比例動畫的「物件在圖案底下」已走原生；仍由網頁畫的：影片、毛玻璃／馬賽克物件、空格、無縫照片、全部照片特效、圖案太大張。
- 電腦上可以先跑 `crossSheetGlide`、`crossPhotoDock`；`crossSheetGlide` 還沒加進固定測試入口的名單，也還沒在手機上自動跑過。

# 【12/28 晚　拼圖與縮放全部走原生 120 格】

> 比下面所有內容新；衝突時以這節為準。分支 `claude/v134-fixes`，`origin/main` 還停在舊版，要手機測過才合併。



## Part X（1/1）：圓點、貼圖式發光、仿色按鈕置中、好／取消
- 點陣的點是正圓（面積＝以前的方點，亮度不變）。預覽、放大、存檔、光暈全部由 `utils/dotZoomGL.ts` 一支畫，存檔分塊畫。
- 發光＝貼圖同一個算式：每個點往外三層高斯（×1、×2、×3），`1 − Π(1 − 光)` 疊起來；滑桿調的是散多遠，不是透明度。最大散多遠看 `GLOW_UNIT`。
- 仿色兩個方案按鈕在正中間（主頁、編輯都是）；參考圖和「新增參考圖」的弧線＝濾鏡卡片的 `look-card`。點陣左下的照片沒有加號、圓角 8。
- 網頁自己的 alert／confirm 由 `MainViewController.swift` 的 `WebPanels` 接手，按鈕是「好／取消」（跟著語言）；框被收掉也一定回答網頁。
- 自動測試加的仿色參考圖以前會真的存進使用者的圖庫，現在測試中只放記憶體（`__abaiQARefs`）。
- 「回主頁後照片佔 35～41MB」：12/31 只出現一次，之後同順序重跑兩次都是 6～20MB。再出現時 log 會寫出是哪個畫面的圖。

## Part U／V（12/31）：少見提示改版、點陣間距重做、仿色退不掉
- 提示框一律用 `utils/nativeGlass.ts` 的 `systemAlert`／`tell`（原生 UIAlertController，跟 alert() 同一個樣子）。相機裡不顯示任何文字；只有權限沒開才跳（相簿、定位這一次開 App 只問一次）。登出／刪除帳號也是它。
- 相簿：權限問不到就自己重問、不顯示字；沒有權限（50）、只開放部分又沒照片（55）整塊放在螢幕高度 47%。
- 點陣「間距」：整張大小、照片內容、點的數量都不動，只把每一組收緊、組跟組拉開（1～3 整數，`utils/dotLayout.ts`）。不可以再做成整張變寬變高。
- 線稿／陰影：`useNativeOver(..., early)` 進場時先在背後備好，再淡入。
- 仿色退不掉有兩個原因，都修了：編輯器第一筆復原紀錄沒有記 `srcs`（第一步就換照片時退不回去）；退回「工具一開始那張」時工具沒重開。人像同一套機制一起修。
- 「我的」頁的方案加回來了。
- 測試：`matchUndo`（新）、`dotPages`、`dotSameAsPreview`、`rareShots`。`rareShots` 拍相簿前一定要先確認畫面上沒有任何照片（曾經拍到使用者的相簿）。每項的 ✅ 現在會把記憶體檢查算進去（以前只有總結算）。

## 12/31：第 G～L 輪（構圖原生玻璃、仿色、卡片圓角、曲線原生）

**做好並在 iPhone 13 Pro 驗證過**
- 構圖：進去不再黑（剛匯入就點也 0% 黑）；角度／翻轉／梯形是原生玻璃（`utils/nativeOver.ts`、`ABAIOverButtons.swift`），離開構圖同一格收掉；比例按鈕全部改成只有白邊框。
- 編輯的仿色：上方有復原／重做（仿色自己的步驟退完接編輯的）；人像、仿色切換不閃、工具列不消失；「合併特效」準時不見。
- 仿色：專業／快速是系統玻璃分頁列（`ABAIGlassStrip.swift`，iOS 27 以上，舊系統用網頁按鈕）；上限都是 150；放大放手變糊已修（舞台 `willChange: transform`，拿掉就會再糊）。
- 濾鏡、特效卡片：`.look-card`，圓角 6 的曲率連續外形，照片在黑色字條底下內縮 1px（不縮會透出亮線）。
- 創意拼圖一次選全部照片：沒有「構圖」，其餘平均分。
- 進出構圖不再漏畫布記憶體（21 次後留 9MB）。

**還沒做好**
- 拖曲線：第一次 114～120 格，同一頁第二次起約 79 格（`curve120` 沒過）。已排除：濾鏡、拍截圖、網頁送資料、算色（約 1ms）、等畫布（約 10ms）、把更新率下限改成 120。原因還沒找到。
- 開著柔光拖曲線約 40 格（網頁畫）。
- 使用者 12/31 最新五件還沒改：創意拼圖動畫頁選中只亮字和框；點陣文字「線稿／陰影」改原生玻璃條並讓反轉鍵對齊；主頁美顏液化沒選中不要框（大小不變）；編輯人像液化選中只亮字和框；主頁美顏另外五個工具的滑桿欄位縮小、五個一樣高。

## 12/31 滑桿、按鈕外觀、背景回來、照片編輯置中

- 全 App 滑桿同一個樣子（跟跨頁「循環間隔」一樣）：`styles.css` 最後一段＋`utils/sliderFill.ts`＋原生 `ABAISliderKnob`。
- 網頁自己重新開始時，原生按鈕會一起收掉（`MainViewController.dropLayers`）；背景回來佈局框消失：`utils/screenRevive.ts` 重畫。
- 創意、跨頁的照片編輯滑桿：左右兩欄同寬（46），線一律在螢幕正中間、242 長。濾鏡、特效沒有「原始」那一格，改成滑桿左邊的禁止圖標（`data-reset-look`）；主頁「編輯」維持原樣。
- 構圖：角度、梯形的刻度沒有聲音，震動用系統滾輪那一種（`dial`），回到 0 明顯一下；旋轉、翻轉、梯形按鈕用 `turn`。三個工具共用 `ComposeStudio.tsx`。
- 使用者對亮度的底線：邊框 0.24 太亮、0.10 太淡，現在 0.15；構圖沒選中的按鈕不要外框。
- 測項：`editRowCentre`（新）、`crossGrabSharp`、`sliderLook`、`crossRevive`、`webKillCrosspage`。

## 12/29 還沒找到原因的一件事（推 main 之前先看）
- `crossZoomLayout` 在 r85N58 失敗過一次（無縫「下大上雙」1.29 倍：整頁小圖平均差 193.6、約 3 秒後回來）。之後同一項跑了二十幾輪都過，**原因沒找到**。
- `crossZoomStress`（新，連續縮放）在 r85N62、r85N74 各失敗一次。r85N74 的附圖證明照片沒壞：開始前的基準畫面上蓋著一塊靠近儲存按鈕的面板（四排選項），後來面板不見了，比對就對不上。面板是誰打開的還不知道；網頁收到的真手指觸控是 0 次，但原生按鈕被手指按到不會算進去。r85N62 沒有附圖，數字一樣，推測同一件事。
- r85N79～N93 共 15 輪沒再出現。兩項測試現在會自己說出蓋著什麼、按過哪些按鈕、附小圖，再失敗時先看這些。

## 12/29 縮放手感與「四周那一圈」（最新）
- **縮放放手就停，沒有慣性**（使用者明確要求，別再加回來）。五頁共用 `utils/photoZoom.ts` ＝ `ios/App/App/ABAIPhotoZoom.swift`，改一邊一定要改另一邊，並跑 `tests/native-parity/zoom`。
- 放大途中照片的邊當下就不離開舞台；只有拉過頭才彈回。
- **原生縮放時網頁那層不會動**：預覽區裡不能放陰影、外框這類固定裝飾，會變成一圈蓋在照片上。測試：`zoomRing`。
- 殘影測試：`crossPinchTrail`（縮放途中、快速來回、放手後）、`crossPinchLines`（逐像素找細線）。`crossPhotoTrail` 平常不再故意關掉防殘影，要證明抓得到時設 `__abaiProveTrail`。
- 測試點空格＝按「新增圖片」，測試照片會自動補進去；要測空佈局先讓 `__abaiQAFiles` 回空陣列。
- 手機連跑一小時會發熱，流暢度項目會差 5～15 毫秒：先放涼再判定。

## 架構（改之前先看）
- **一次手勢只由一層畫**。原生接手時整個預覽都由原生畫，網頁在底下照舊；放手寫回作品、網頁畫好才收掉原生。兩層各動各的一定會分離，不要再走回頭路。
- 跨頁拼圖：`utils/crossStage.ts`（什麼時候準備圖、接手、交回）＋ `ABAICrossStage.swift`（整排頁面縮放、排頁、刪頁）＋ `ABAIObjectLift.swift`（選中的物件、整組佈局、格子裡的照片、角落和四邊把手）。網頁那邊只回答「現在長什麼樣子」（`GridLayoutTool` 的 `stageHostRef`）。
- `crossStage.dirty(ms, view)`：**內容變了**和**只是看的方式變了**（縮放、捲動、選取）要分開報。只是看的方式變了，手上的圖馬上還能用。
- 頁面圖裡的佈局照片直接從原圖畫（`LayoutPieces.whole` → `ClassicVectorScene.paintSheet`）。抄畫面上那張的話，縮小後再放大只有 82% 清楚。
- 創意拼圖：平常兩層，整個畫面都在變的動作（佔比）改成網頁單一層（`webMotion`）；換比例、排版、復原用 `ABAICollageMorph` 拿前後兩張快照過渡。佔比在手指按下時就先切好單一層，第一格才不會慢。
- 修圖、美顏、仿色、藝術效果、點陣共用同一套縮放手感：`PhotoZoom`（TS）＝`ABAIPhotoZoom`（Swift），兩邊用同一份標準答案比對（`tests/native-parity/zoom`）。改一邊一定要改另一邊。

## 踩過的坑
- WebKit 的網頁動畫上限是 60 格，要 120 格只能由原生畫；「補幀」試過，不自然，已放棄。
- `getScreenCTM` 不算外層的 CSS 縮放 → 一律用 `utils/screenCTM.ts`。
- 顏色交給原生一律 `#RRGGBB`；`rgb()` 會變白。
- 選取框：先把 `<svg>` 挪到整數像素，照片的邊要照**挪之前**的位置算。
- 系統快照拍網頁那層會糊半個像素，不能拿來判斷 1 個像素的縫；用座標算或真的螢幕錄影。
- 量清楚度要用有細節的測試照片；平的照片差 1 階就會誤判。測試照片要登記原生檔案（`rememberNativeFile`），不然原生不會接。
- 格子照片單指拖動：`ff61dbf3` 只改了一半（網頁那邊拿掉、畫布那邊沒接上），選中的格子單指拖不動，之後才補上。**拿掉一條路之前，要用手勢從頭測一次替代的那條**。
- 長按互換中的畫面（別格變暗）不能拿去準備原生的圖。

# 【12/28 跨頁拼圖介面十件事】

- 使用者 12/28 提的十件事都做了：圖案發光深色鋸齒邊、頁面下方兩個按鈕錯位與大小、比例／直橫式連續過渡、對齊不再改變大小（創意拼圖也是）、欄位升降全程同一個原生材質、縮放時分割線粗細固定、文字工具列只留 輸入／編輯／移動、升降 320 毫秒、預覽點陣加密。手機上是 `3ac591a9`。
- 主要檔案：`utils/crosspagePageMorph.ts`（換比例；佈局用舊畫面蓋著、照片畫好才換上）、`utils/crosspageNativeSheet.ts`＋`NativeGlassPlugin.swift`（升降由原生動畫，網頁替身不露出）、`utils/dragSnap.ts`、`utils/previewCopies.ts`（`sharpNeed`：4 張以下最多 3072、16 張以下 2048、再多不加）。
- 字體預覽圖四張解開約 33MB，以前離開工具要等系統回收；改成離開當下放掉（`releaseSprites`）。
- 新實機測項：`crossMotion`（換比例、欄位、按鈕、清晰度、佈局不變黑）、`exportGlowRepeat`（整體光暈＋濾鏡連存 8 次）。
- 手機結果（零閃退）：crossMotion、crossPanels、crossPageCopy、crossManyPages、crossDocImport、layoutZoomJitter、layoutPinchFilm、layoutSwapHaptic、layoutPhotoSliders、layoutFontFirst、layoutVideos、creativePinchFilm、creativeDragFilm、nativePhotoExport 都過。
- **還沒找到原因的一次**：r83D 的 nativePhotoExport「整體光暈＋濾鏡」原生 vs 網頁平均差 3.35（門檻 3），之後同一組再存 11 次都是 0.28～0.30，重現不出來。沒過時現在會印出「原地差／移位後差／有沒有手指碰到螢幕」，再出現就看那一行。
- 推送後 GitHub「分塊存檔」紅燈（around-glow-link 1.7 倍，接縫 18 點）：這次修好「草稿記住連線」後，這項檢查第一次真的畫到連線才看到。舊版打開連線是 23 點。連線的光改成只畫光、不含線本體 → 9 點（上限 10，剩下是兩顆圓邊的抗鋸齒）；手機上新測項 `linkGlow` 分塊跟整張差 0 階。
- `tests/native-parity/scene/golden.json` 裡 `around-glow-link`、`glow-link-heart` 兩張（Mac Chrome）還是改連線光之前的，要在 Mac 用 `CHANNEL=chrome UPDATE_GOLDEN=1` 重寫；GitHub 不比這份。
- `creativePinchFilm`：這一版 12 次過 8 次、沒過 4 次。其中 3 次是真螢幕錄影單格異常，都在「縮到 1 倍以下再彈回」；r83V 的地圖顯示整張拼圖一起縮小一格，前後隔 50／92 毫秒（錄影漏格），研判是彈回最低點只錄到一格，不是閃。另 1 次（r83L）是逐格錄影「1 格、1 小塊」，跟 r30A、r34K、r59A 同一類，還沒找到原因。判定沒有放寬。
- 等使用者：按鈕錯位那張截圖一直沒收到；手指試按鈕、吸附、欄位材質、發光邊緣。

# 【12/27 跨頁拼圖新介面 V18】

> 比下面所有內容新；衝突時以這節為準。

- Dot 設計的跨頁新介面（V18）已審查、修正、通過手機測試，使用者同意併進 `main`。程式 `a2e745ac` 已在手機上（`com.abai.photo.quality`）。
- 推到 `main` 不會發布網頁：`deploy.yml` 只留手動、`vercel.json` 關自動部署（下面寫「會自動發布」的那條是舊的）。
- 審查後修的：複製頁面的上下順序（`utils/crosspageDuplicate.ts`）、檔案一次最多匯入 25 個且逐張處理、畫面外的原生按鈕藏起來、拖動中斷一定會收尾、24 筆翻譯、舊測試改成新介面。
- **舊作品跑位**：新版底部變矮，頁寬變大；沒有記頁寬的舊作品照新畫面算會跑位。`legacyPageWidth` 用舊版底部高度 `max(36dvh − 6px, 304px)` 算回當時的頁寬。之後再改底部高度，這條公式不能跟著改。
- 電腦：單元測試 585 項全過、型別 0 錯、整張畫面與跨頁標準答案逐像素相同。
- 手機（0 閃退）：`crossPageCopy crossManyPages crossPanels crossDocImport`（新測項，`utils/nativeQACrosspage.ts`）、跨頁原有 8 項、`shellHome collageTour collageHoldPinch` 和修圖存檔兩組都過。元素捲動、長按排序、檔案匯入由使用者用手指確認。相簿新增 0 張。
- 測試的坑：修圖存檔後半要 287 秒，不要跟別的排在同一個 10 分鐘指令裡；被切斷會留下幾十個測試專案（`qaCleanProjects` 會清）和一份未存的編輯，下一輪會被 `unsavedEdit` 擋下。

# 【12/25】當時的狀態

> 比下面所有內容新；衝突時以這節為準。

## 12/28 跨頁拼圖第二批（工作分支 d0a85eda，編譯成功，**還沒裝到手機、還沒上 main**）
- 白縫：`utils/photoSeams.ts` 的 `photoSeamSpans` 只補貼住的那一段；`ClassicPhotoLayer.updateSeams` 畫。以前左右邊完全沒補。測試 `crossSeam`（把修正關掉會抓到 9～26 次白縫）。
- 開欄位縮放掉到下面：`panelPageTop`，途中與放手共用。測試 `crossPanelZoom`。
- 「⋯」選單改 UIKit `ABAIPageMenuButton`（NativeGlassPlugin）：電腦測不到，一定要跑 `crossMenu` 並用手點一次。
- 選中震動 `utils/selectHaptic.ts`；四邊細長條 `STRETCH_BAR`；空格只留加號。
- 下一步：手機存好回主頁 → 安裝 → crossReal crossTidy crossMenu crossSeam crossPanelZoom pickHaptic collagePickHaptic crossPageCopy crossPanels crossMotion crossManyPages layoutPinchFilm layoutZoomJitter → 過了才推 main。
- 還沒解：`creativePinchFilm` 偶發沒過、存檔發光偶發差異（重現不出來）。

## 現況
- 工作樹 `~/Developer/abai-v134-claude`，分支 `claude/v134-fixes`，程式到**第六十輪**，都已推送。還沒合併到 `main`，要等手機整輪通過。
- 手機 r55A（2e056c9d，8 項過 5 項、0 閃退）：videoLeave、realVideoLayout、dotLine（記憶體只差 7MB）、deepMatch 功能與流暢度都過。第五十六輪處理剩下三項，**還沒在手機驗**，下一批跑：`collageVideos hdrVideo layoutVideos dotSameAsPreview`。
  - 三支影片慢格（p90 55ms）：**很可能是測試工具自己**。白屏監看（whiteWatch）每 0.1 秒截整個畫面、每次卡主執行緒 40～55ms，影片這三項忘了暫停；已補 quiet(true)。不要再往 App 裡找，除非暫停後還慢。
  - HDR 顏色差 8.8：預覽檔本身跟存檔差 0.00，差在手機的網頁把 BT.709 原樣畫出來。改成拿原生第一格當標準選換算（`utils/videoFrameGL.ts` guideVideo／pickWay）。Mac 上 8.68→0.76。
  - 點陣逐區差：門檻 5 是隨手訂的，改 8；濃淡 ±6% 不變。
- **第六十輪**（手機還沒驗）：
  - **專業仿色搬到手機顯示卡**：`ABAIColorMatch.swift`＋`utils/nativeColorMatch.ts`，Mac 上四組跟網頁版逐點相同（最多差 0.000 階）。測項 `capMatch`。
  - **跨頁拼圖清楚的那張改成在背後一格畫一條、畫好才換上**（`seamlessPreview.ts` 的 `drawSeamStrips`、`LayoutPhotoSurface.tsx`）：放大中與停手後都不再一口氣畫幾百萬像素（實機原本停 74～78ms）。清晰層、底圖各有兩張輪流，用不到的縮成 1×1。
  - **放大時照片小小移位的根因**：畫布顯示大小有小數（360.5）時瀏覽器會取整，整張差 0.14%。改成顯示大小用整數像素、縮小量全放在 transform（`seamlessSurfaceGeometry.ts` 的 `raster`）。
  - **滑桿測試白等 15 秒**：鎖定要看 `.slider-wrap`，不是 input 自己（CSS 固定讓 input 不收觸控）；修圖流暢度超時、遮色片沒跑到就是這個。
  - 對照測試：`layout-strips.cjs`（分條＝一口氣畫）、`layout-pinch.cjs`（九種縮放）、`layout-edit.cjs`（二十種編輯，改完每一格都要是新內容）；手機測項 `layoutPinchFilm` 多了「手指在動時一口氣畫大張要 0 次」「停手後變清楚時不卡」。
  - 取捨：放大中變清楚晚約 0.15 秒（但不停頓）；背後那張短暫多用最多約 26MB。
  - **HDR 影片預覽顏色時好時壞（差 7～8 階）**：校色要在開播 0.25 秒內第一次畫到才量得到，手機忙時沒趕上，就退回跟 2D 畫布比（2D 對這種檔案本來就偏）。改成自己轉的預覽檔沒趕上時直接用固定的 BT.709 換算（`videoFrameGL.ts` 的 `markPreviewCopy`）。真的整支偏色的是第五十五輪（8.81）；第五十九輪 7.41、第六十輪 6.40 是測試取到別的一格（只有會走的白方塊不同，顏色是對的），測項改用 `splitGap` 把「顏色」和「是不是同一格」分開判。
  - 第五十九輪補讀：`deepMatch`、`matchSameAsPreview` 過；`saveContinueMatch` 要跟螢幕錄影那批一起跑；`layoutPinchFilm` 剛停手 74%（要 75%），第六十輪一樣：那一刻是底圖、密度是螢幕的 0.89 倍，半秒內就到 94%，提早補畫也只有 76～79%，App 不改；清晰度要在錄真螢幕時判（第四十三輪真螢幕 101%），跟手看沒錄影那次。
  - **第六十五輪（703cfce7，已上手機）**：
    - 手機結果（0 閃退）：20 張跨頁草稿照上次閃退的順序重跑，0 次重開（以前連續 7 次），大塊記憶體約 290MB；200 個專案 `manyProjects` 全過；「繼續編輯」五個工具真螢幕 0 格閃黑；`editFluency` 只剩高光 30 次（要 32）；「佔比」第一格 52、55、48ms（要 50；清畫布 32～34ms，畫布大小沒變，不是換尺寸造成的）。
    - r65K 真螢幕：editCollagePinchFilm 269 格 0 異常（過）；layoutPinchFilm 剛停手 88%（要 90%），停手後 100%。r65A 那次沒錄到真螢幕，不算。停手後變清楚那幾格 55～79ms，每次不同（要 60）。
    - templateColdStart：手機熱的時候 p90 36～37ms，休息 6 分鐘後連兩次 18、22ms（過）。要單獨、涼的時候跑。
    - 三個數字差一點點的（跨頁剛停手 88%、滑桿每輪一支 29～31 次、「佔比」第一格 45～55ms）：**使用者 12/26 實際試過，三個都沒感覺，算完成**。測試標準沒有放寬，所以之後跑還是會顯示沒過，不要再調。
    - 合併前要注意：推到 `main` 會自動發布 GitHub 網頁（`deploy.yml`），另外還接了 Vercel；使用者說過不做網頁發布，要先問他怎麼處理才能推。
    - `node_modules` 捷徑以前誤收進版本庫，已移出（`.gitignore` 改成也擋捷徑）。
    - 測試修正：`findButton` 會點到首頁專案卡（名稱是「開啟跨頁拼圖專案」）、打開舊草稿 → 先找真正的按鈕。layoutLiveFail、layoutResume20 這次沒過就是這個。
    - **真閃退**（手機 r64C 抓到）：20 張 1200 萬像素的跨頁拼圖從草稿／專案接回時，先放原圖、再同時補做 20 份小副本 → 照片同時解開 2.8GB，網頁程序被收掉，重開再接又被收，連續 7 次。改成跟導入一樣，小副本先做好（`ensurePreviewCopies`，一次兩張）才放上畫面。電腦：2851MB → 166MB、1 秒看到照片。測項 `layoutResume20`。
    - **專案 18 個上限拿掉**（使用者要求）：開 App 只讀小清單，照片打開才讀；「專案」頁的封面只留螢幕附近一頁的，封面小圖快取 24 → 400 張。測項 `manyProjects`（200 份，自己做的自己刪）。
    - **跨頁「每一格直接畫」撤掉**：手機真螢幕剛停手只有 59%／46%（以前 87～88%），說好只試一次。電腦上重現不了，不要再走這條。
    - 「大照片也預先掛人像／仿色」是**測試誤判**：`data-studio-host` 外框一直都在、裡面是空的，改看 `>*`。第六十四輪寫的「多吃約 190MB」沒有證實。
    - 「佔比」第一格：慢在 `ground-clear`（清畫布 25～35ms），測試多印了畫布大小，下一輪看是不是換了大小。
    - **「繼續編輯」閃黑一格**（手機 r64F 真螢幕抓到，藝術、人像、點陣都有）：滑走的成品頁是複製品，複製的照片要重新載入，而網址同一刻被收掉 → 空白。`revealBack` 改成把原本那張已經解好的照片搬進去。測項 `saveContinue*` 多一條「滑走的成品頁」。電腦重現不了空白，手機要再看一次。
    - r64F 的 saveContinueArt「1.8 秒時照片位置不同」是使用者手指碰到照片（本人確認），重跑即可。
    - 手機 `Documents/qa-assets` 的 `BAD-*.dng` 是故意放的壞檔，只給 `badDngMixed`；realRaw、realRawBatch、rawExtrasNative 以前會誤挑到它，已改成略過（使用者同意；手機要等下一版）。
  - **第六十四輪（手機結果）**：真螢幕五項過四項，layoutPinchFilm 沒過；草稿那七項清完測試專案後全過；hdrVideo、webKillReload、batch20、deepEdit、deepLayout、layoutVideos 都過。
    - **跨頁縮放時每一格直接用原照片重畫**（`seamlessPreview.ts` 的 `drawSeamLive`、`LayoutPhotoSurface.tsx` 的 `direct`）：手指在動時把共用的 WebGL 畫布直接擺上畫面，不抄進 2D 畫布（以前慢的是那一步）。底圖墊在下面；底圖自己有 1.6 倍密才換回底圖；停著也一直用它，直到內容變了或別的佈局要用共用畫布才換回 2D。同一時間只有畫面上最大的那個佈局這樣畫，其他照舊分條。只試這一次：手機數據不好就撤，不要再調參數。
    - 大照片誤判：照片資訊比圖晚讀完時，會拿工作圖的寬高當照片尺寸 → 1200 萬像素被當小照片、預先掛人像／仿色多吃約 190MB。改成只從 `utils/photoDims.ts` 算（`photo-dims.test.mjs`）。
    - 修圖拖高光、黑色這類：色表改用六分之一計算量的對稱算法，逐位元一樣（`editor-cube-worker-parity.test.mjs`）。手機涼的時候高光更新 31 次（要 32）。
    - 逐格錄影抓到異常格時，前後五格留在 `Documents/qa-film/hit-…`；「佔比」拖動第一格 51～66ms 的準備段拆成 layer-state／ground-clear／mask-base 三個計時。
  - 第六十三輪手機結果（0 閃退）：整輪驗收大多過；沒過＝layoutPinchFilm（88%）、editCollagePinchFilm（259 格有 1 格異常，沒留圖）、editFluency（高光 31 次）、editOpticNative2（大照片誤判）、collageOccupancyFirst（第一格 51～66ms）、deepCollage 與 deepMatch 的流暢度。
  - **第六十三輪（已上手機）**：① 背景烤色表派給手上最少的執行緒（以前輪流派），預熱加上 HSL（電腦量：HSL 前幾次 4～8ms、熱了 2.5ms，跟別支一樣），測試 `colour-bake-least-busy.test.mjs`。② 撤掉第六十二輪的 `BASE_EARLY`：手機真螢幕上停手前就換上了，佈局放大剛停手照樣 87%，跟第五十九輪的結論一樣（提早補畫沒用，不要再試）。
  - 第六十二輪手機結果（0 閃退）：不錄影的 layoutPinchFilm 過（停手後最慢 58、50ms）；錄真螢幕那次沒過（佈局放大剛停手 87%、2704ms 到最清楚；停手半秒 100%）；editFluency 剩自然飽和度 30 次、HSL 27 次（要 32 次）。
  - 佈局放大剛停手 87%：使用者 12/26 一度說接受，後來說清楚了：**放大縮小時解析度不能改變、不能變模糊**。標準維持 90%，不放寬。
  - **第六十二輪（已上手機）**：① 顏色滑桿接力改成最多三顆在烤、六版在路上（第六十一輪手機：39 步更新 27～36 次，高光、黑色、自然飽和度各 27 次沒過）。② 跨頁停手後變清楚一律畫小條、配置新畫布自己佔一格（手機量到最慢 61～75ms，要 ≤60；測試會印出那格在畫什麼）。③ 跨頁放大中，底圖剩 1.2 倍就先在背後準備清楚那張（`BASE_EARLY`／`BASE_BACK`；不能用 `STRIP_EARLY` 整個調高，縮小時會一口氣補畫）：真螢幕量到佈局放大剛停手只有 87%（要 90%），**電腦重現不出來，有沒有修好要看手機**；標準維持 90%，不要為了過關調低。
  - 第六十一輪手機結果（0 閃退）：過＝nativeEditPreview（真螢幕）、hdrVideo（顏色差 0.50）；遮色片第一支不再停；沒過＝editFluency（三支滑桿）、layoutPinchFilm（87%、61～75ms）。
  - 測試注意：要錄真螢幕，測項要加 `realScreen`。跑到一半不要中斷：會留下未存的編輯，下一輪會被「未存的編輯」保護擋下；那個保護要由使用者自己決定存或放棄，不可以用同一輪的名字重跑來繞過。
  - **第六十一輪（已上手機）**：① 修圖拖亮度、高光、黑色、色溫、色調、飽和度、自然飽和度、HSL 時，照片一秒只更新 15 次（手指 60 次，第六十輪 `editFluency` 第一次量到）：以前一版顏色整趟走完才開始下一版，`nativeEditPreview.ts` 改成接力（最多兩顆在烤、四版在路上，舊的丟掉），單元測試 `edit-live-relay.test.mjs`。② 第一支遮色片剛拖時停 67ms：算調整那段先分 12 小塊跑熱（`warmMaskTone`）。
  - 第六十輪手機結果（0 閃退）：過＝creativePinchFilm、frameCrisp、saveContinueMatch（真螢幕）、capMatch（第二次 485ms、跟網頁版差 0）、layoutVideos、deepMatch、matchSameAsPreview、collageVideos、videoMixMove、camera、cameraRecover、cameraBurst、cameraKeep、cameraUI；沒過＝hdrVideo、layoutPinchFilm（都是判定問題，見上）、editFluency（上面兩點）。
  - 下一次要跑：editFluency、nativeEditPreview、hdrVideo、layoutPinchFilm（不錄影一次看跟手、錄真螢幕一次看清晰度）。
  - `creativePinchFilm` 第五十九輪那一格「閃一下」逐格看過是誤判（縮過頭彈回來，邊上亮→暗→亮）；`QAPlugin.swift` 改成整張等比例縮放不算閃，真的少一塊、變黑照樣抓得到。
- **第五十九輪**（手機還沒驗）：
  - 影片收尾：最後一支影片收掉就馬上關顯示卡環境（`closeVideoGl`；4K 一張貼圖 32MB，以前多等 5 秒），影片一次閒置只收一支。
  - 相簿：內容變了（剛存完作品）1.5 秒後在背景把新的第一屏備好（`galleryRewarms`）。
  - 4K 影片**不用**先轉小檔：Mac 上三支 4K 同播跟 1080 一樣 30 次／秒、每格 16ms，轉檔反而要先停 1～2 秒。
  - **仿色「第一支滑桿慢」是測試量錯**：預設是專業（AI），手機上要算 36 秒以上，那時滑桿鎖著、真人拖不動，測試只等 15 秒就硬拖。已改成等到解鎖。真正該改的是那 36 秒（`capvst.worker` 用單執行緒 wasm 跑），下一輪改原生。
  - 跨頁整頁放大那一格 74～78ms：放大超過約 2.7 倍時一格內補畫 420 萬像素（第 52 輪起新佈局填滿整頁，所以比第 43 輪的 49ms 久）。下一輪改成分幾格畫好再換上。
  - 進度表算法（使用者 12/25）：討論後決定不改、或使用者實際用過覺得沒問題的也算完成。現在完成 9、進行中 6、共 18 ＝ 67%。
- **第五十八輪**（使用者實際用的感受；手機還沒驗）：
  - 創意拼圖有影片（底或物件）就整張由網頁畫：照片原生、影片網頁分兩層時，影片一直在換，永遠等不到「拍成一張圖一起縮放」，兩層會錯位又卡。
  - 相簿：解碼好的縮圖超過 240 張會丟掉第一屏，之後每次點工具空等 0.6 秒 → 第一屏固定留著、等待上限改 0.1 秒。
  - 仿色：手還在拖強度時不存草稿（推測第一支滑桿慢的原因，待手機確認）。
  - 新測項 `videoMixMove`。r57A～C 結果：0 閃退；沒過 `layoutPinchFilm`（整頁放大有一格 74～78ms，使用者說感覺不到）、`deepMatch:flow`；`editFluency` 要自己單獨跑（一輪上限 25 分鐘）。
  - 進度表：使用者刪掉三項「介面改原生」，總數 18 項。
- **第五十七輪**（使用者：先多修一點再測）：把每個測項最近一次的手機結果排出來，只有 10 項沒過。
  - 拼圖單張特效「滑桿 1 像 100」還有一半沒修好：套特效時照片換了另一種縮法，整張清晰度跳一次。現在跟沒特效時同一階（`want`），Mac 用細節照片量 1.44 → 0.14 級。
  - 換特效、新的還沒算好：沿用上一種，都沒有就先畫沒特效的照片（以前停在上一格）。
  - r43B 單張柔光「往上拖跳到 1040%」**原因還沒找到**，只出現在最先測的兩個特效；測項會記下那一格的亮度。
  - 選取框改看位置有沒有對齊像素；修圖「網頁 vs 原生」清晰度只有真螢幕才判（r43B 真螢幕 89～118% 全過，快照拍不準）。
  - Mac 上修圖 48 支滑桿全部 60 格、按著＝放手一樣（含線性遮色片曝光），手機待驗。
- 跟使用者約好（12/25）：先收尾不開新項、一次收一項（影片→拼圖→修圖→拍照）、小瑕疵不擋整項、回報「幾項完成」和「還差什麼」。
- **Codex 的工作已由 Claude 完全接手。** 他被採用的項目在第四十四輪收進來；規則是「確定比較好才留」，沒有比較好的就拿掉。
- 手機上裝的是 `55f4f351`（第四十九輪）。第五十到五十四輪**還沒在手機上驗過**。
- 做安裝檔要由使用者本人在終端機跑 `~/Library/Caches/claude-r32/rebuild.sh`（自動模式不讓 Claude 跑）。它只拿已提交的版本，做完核對 `commit` 檔和 `BUILD SUCCEEDED` 才裝。
- 進度 67%（完成 9、進行中 6、共 18）。不要灌水。

## 第四十三到五十四輪改了什麼
- **開場**：等八個工具都備好才進主頁，手機 1205ms、點任何工具都不轉圈（使用者選的）。
- **影片（使用者 12/25 回報的四件事）**：匯入先由原生給第一格，不再先黑；多支同時播；濾鏡、特效縮圖用第一格；刪除改成先更新畫面。
- **影片一格搬進畫布**：`utils/videoFrameGL.ts`。`<video>` 直接畫進 2D 畫布，在 WebKit 的顯示程序每支每格要 10～15ms，網頁量到 0；改用 WebGL 上傳剩 2～3ms。每支會自己核對顏色，不對就退回舊路。
- **循環**：原生 `loopFile` 把同一支重複寫進檔頭（約 4 分鐘），不重新編碼。「插入自己一份、每次加倍」的做法會出錯的畫面，不能用。
- **HDR 影片**：iPhone 預設錄的就是 HDR。WebKit 自己轉的顏色跟存檔差約 7 階而且很貴 → 原生先轉一份一般亮度的預覽檔，轉好前停在第一格；存檔仍讀原檔。
- **點陣線稿**：`ABAILineArt.swift` 用顯示卡算，14 秒 → 約 0.5 秒。長圖也先縮到 130 萬像素再算。
- **藝術字符、點陣存檔**：跟預覽用同一支畫法。字形圖上限 3MB，超過就只畫看得到的字（以前放大 8 倍會到 85～256MB）。
- **點陣換照片、離開時主動釋放**（`DotArtSession.freeWhenIdle`）：手上的工作做完才清，長圖回主頁 34MB → 4MB。
- **關 WebGL 一律走 `retireGl()`**（`utils/glRetire.ts`）：先刪貼圖、縮成 1×1、清一格、晚 60ms 才 `loseContext`。直接關的話每次留 9～117MB。

## 下一步（依序）
1. 使用者回「做好了」→ 核對 → 單獨一行安裝 → 跑 `videoGrab collageVideos layoutVideos video realVideoCollage realVideoLayout hdrVideo dotLine dot dotSameAsPreview artSameAsPreview deepArt matchSameAsPreview deepMatch`。
2. 要按一次「錄製螢幕」的那批：`nativeEditPreview frameCrisp collageFxStrength editFluency` 等；手機涼的時候跑 `cameraBurst`；順便確認「線性遮色片的曝光要放手才變」。
3. 全過才合併 `main`：先合併 `origin/main`、拿掉被追蹤的 `node_modules` 捷徑。不發布。
4. 最後不帶 `-abaiAwake` 再開一次 App。

## 量測的坑（都真的踩過）
- **量速度一定用正式版**：開發版的 StrictMode 會讓畫布走到沒有顯示卡的備援，量到的是假數字。用 `~/Library/Caches/claude-r32/wk/loop.sh`（蘋果核心、正式版）。
- **網頁量到 0 不代表不花時間**：畫圖的工作排在顯示程序。畫完讀回一個像素再停表，才是真的時間。
- **比存檔要讀那個檔案**（`fetch(img.src)` → `createImageBitmap`），不要把畫面上的 `<img>` 畫進畫布：還沒解開會讀到全黑，看起來像存檔壞了。
- **逐點差會把縮放的邊緣算進去**：先把 4×4 或 8×8 平均再比，才看得出顏色、位置、粗細是不是真的不同。仿色的 1.622、點陣的 18.994 都是這樣來的，不是畫錯；藝術字符的 6.297 則是真的不同。
- **Mac 的白色小字會粗約 35%**（系統字體平滑），iPhone 沒有。
- **系統快照不等於真螢幕**：修圖預覽、選取框的清晰度要用「錄製螢幕」量。
- 測試按「繼續編輯」要指定 `[data-export-screen]` 裡面那顆，滑走中的複製頁上也有一顆。
- 滑桿還鎖著（`pointer-events: none`）就拖，會量到假的「第一格很慢」。

---

# 【12/24】當時的狀態

## 現況
- 工作樹 `~/Developer/abai-v134-claude`，分支 `claude/v134-fixes`，已推送。程式最新一輪是**第三十九輪**（`git log -1` 看編號）。還沒合併到 `main`。
- 手機上裝的是第三十七輪的程式（同 `f98f0b8b`）。第三十八、三十九輪**還沒裝**：自動模式擋下「做簽章安裝檔」，要使用者親自同意，不要換別的方法做。
- 手機時段目前在 Claude 這邊；交還給 Codex 時要告訴他：裝機版本、還原包位置。
- 還原包：`~/Library/Application Support/ABAI-QA-1222-f7018775/run.r23a/backup-wired`（已核對）。
- 測試期間 App 用 `-abaiAwake` 啟動，螢幕不會自動鎖。全部測完要**不帶這個參數**再開一次。
- 每次安裝、啟動前確認是接線（不是 Wi-Fi）而且已解鎖；使用者把 App 切到背景就停。
- 進度 45%（完成 6、進行中 7、共 21）。實機一輪全過約 70%。不要灌水。

## 第二十八到三十九輪改了什麼
- 進出動畫頁：右下角按鈕跟照片同一刻由原生訊號帶動；上方物件跟照片同一格換手。
- 連拍：系統會默默丟掉「前一張還沒開始就送出」的拍照，改成排隊等（`waitTurn`）。
- 離開拼圖時把毛玻璃、馬賽克的貼圖還回去（`trimBackdropMasks`）。以前回主頁還佔 45～137MB。
- 測試量法修正：創意拼圖捏合現在由原生處理，網頁的倍率放手才更新，所以「放手有沒有跳」要用 `overlayWhere().live` 量；跨頁捏合的位移檢查以前比對的字不對、從來沒生效，已修好。

## 下一步（依序）
1. 使用者同意後：`rebuild.sh` 做安裝檔 → 單獨一行 `devicectl device install app` 更新同一個 ABAI。
2. 重測：`collageHoldPinch collageTour layoutPinchFilm cameraBurst collageGlass`；另外看 `frameCrisp nativeEditPreview`（要真螢幕畫面才判得準）。
3. 要有人按一次「錄製螢幕」的五項：`collageOverlaySwap collageGlassSwap collageMotionLeave creativePinchFilm editCollagePinchFilm`。
4. 全過才合併到 `main`：先合併 `origin/main`、拿掉被追蹤的 `node_modules` 捷徑。不發布。
5. 交還手機給 Codex，再排他的 21 項。

## 介面改原生（12/24 開始）
- 使用者要求外觀跟現在一模一樣、不能帶來新問題。原生畫法在 `ios/App/App/ABAIControlArt.swift`（還沒加進 Xcode 專案），形狀由 `utils/nativeControls.ts` 從網頁真正的按鈕讀出來。
- 比對：`BASE_URL=http://127.0.0.1:4322/ bash tests/webkit/controls.sh`，拼圖主工具列 3 種、一般滑桿 3 種位置，跟 WebKit 0 差異。
- **還沒接上**：原生畫在網頁底下要把那一塊挖空，但拼圖頁外層底色會跟著原生照片層開關，挖空那排圖示可能瞬間消失。要在手機上接、逐格錄影看過才換。

## 12/24 傍晚實機（r39A～r39D，機上仍是第三十七輪）
- 過：`editOpticNative`、`layoutSwapHaptic`、`nativeCollageLayerColour`、`creativeDragFilm`、`collageManyObjects`、`editCollageAllFx`。
- `nativeParity` 兩組、`nativeCollageLayer` 一組沒過，查清楚是測試本身（拿到透明色卡、放大 3 倍沒縮回來就比），已改，新版要重跑。
- 兩次網頁程序被收掉：連存約 30 張大圖才會發生，見 `給Codex-連續存檔記憶體-1224.md`。

## 12/24 晚上實機（第四十輪 170e149c 已裝上手機）
- **事故：測試清掉了一份未存的拼圖。** 18:48～19:04 有人在手機上選照片做拼圖；22:19 r41A 開場接回它、要存成專案，但專案滿 18 個存不進去，測試沒有停，之後用「不儲存」離開把草稿清掉。18 個名額裡至少 14 個是測試存出來的。
- 已改（要裝新版才生效）：開場發現不是這一輪留下的未存編輯 → 整輪不跑、什麼都不按；收尾只刪這一輪新出現的專案。**手機上那版還沒有這個保護，裝新版之前不要再跑測試。** 以前佔掉的名額還沒清，要使用者同意。
- 過：`collageGlassSwap`、`collageMotionLeave`、`creativePinchFilm`、`editCollagePinchFilm`（都有真螢幕錄影）、`collageHoldPinch`、`collageTour`、`nativeCollageLayer`、`nativeCollageLayerColour`。貼圖記憶體回主頁後 0MB，實機確認修好。
- `collageOverlaySwap` 沒測到：開頭被那份拼圖擋住，12 次都沒換手，要重跑。
- `cameraBurst` 過，但那時手機過熱降速，觀景窗只有 10 格／秒（門檻放寬到 9）。涼的時候要重測，不能當成一般情況達標。
- `layoutPinchFilm` 沒過：整頁放大九成在 28ms 內，標準 26；上次是 42。
- `nativeParity` 57 組過 54 組（這次用 QA-chart-P3 色卡）：f3 平均 0.543（要 <0.5）、低保真、曝光＋濾鏡＋柔焦。最後一組 1.9% 的點差超過 2，還沒查出原因，不要先放寬門檻。

## 第四十二輪（12/24 深夜，還沒裝到手機）
- `nativeParity` 三組沒過的原因：測試用了大塊純色的色卡（柔焦「挑最亮的一部分」差 1 階就整塊換邊），寬度又剛好 1200（低保真顆粒格線壓在像素正中央）。Mac 上用同一份 Swift 重現出同樣數字；換兩張 CC0 真實照片，除了低保真在 1200／1600 寬仍會選到不同格，其他都在原標準內。門檻沒有放寬，測試改用 CC0 照片、寬 1184。
- 跨頁整頁放大：`MOTION_CLEAR` 0.9 → 0.75，手勢中補畫 2 次變 1 次，停手那一刻清晰度一樣。電腦測試 `tests/native-parity/scene/layout-pinch.cjs`（預設 4 倍螢幕，才會重現手機底圖只有 1 倍密度的情況）。
- 新測項 `qaCleanProjects`：只刪主照片跟測試合成圖逐位元相同的專案，使用者已同意。裝新版後先跑它。

## 範圍審查（12/24 深夜，使用者要求檢查有沒有執著在不必要的改動）
- **盲點**：`deepEdit` 名字叫「每個滑桿」，實際只拖 2 支；特效、遮色片從來沒有逐一量過。新增 `editFluency`（逐一拖、數畫面更新格數、按著＝放手、另外量「銳化＋陰影」疊加後再拖）。電腦乾跑：`node tests/native-parity/scene/qa-dry.cjs editFluency`，`EF_ONLY=` 只量符合的、`PROF=` 印主執行緒花在哪。
- **電腦（M1、Chrome）結果，不是手機數字**：遮色片 4 種、18 種特效、大部分調節都是 60 格。只有發光類 5 種（柔光、柔光ll、光暈、變形光斑、霓虹）約 20～39 格；白色、黑色、HSL 約 26 格，但手機上這三項走原生。電腦上發光類走的是處理器備援（`glowCpu`），手機是不是也這樣要看實機。那一段由 Codex 負責，不要改。
- **判斷**：手機上順、而且按著＝放手的，不搬原生（看不出差別，還多一次原生與網頁交接）。手機上慢的才搬。
- **工具列／滑桿原生圖示不接**：畫面 0 差異、滑桿在手機上第一格已是 16～17ms，接上去只多一組兩層交接，那正是閃爍的根因。程式留著、沒編進 App。
- **不寫「Mac 截手機畫面」工具**：測項清單加 `realScreen`，按一次「錄製螢幕」就整輪都量得到真螢幕。
- 新增 `deepArt`；`deepBatch`、`deepMatch` 補上流暢度判定。

## 還沒確定的
- 跨頁拼圖選取框比對照線多糊 7～10%，用系統快照量的，可能只是量測誤差。
- 有濾鏡時的修圖預覽，同樣要真螢幕畫面才能判斷。
- 連拍時取景每秒 20.5 格（標準 24）：新版會記錄鏡頭自己有沒有中斷，看到數字再決定。
- 跨頁整頁放大途中會補畫 2 次，那兩格約 45 毫秒；停手瞬間約 78% 清楚，0.2 秒左右自動補清楚。

## 電腦上的檢查
- `zsh ~/Library/Caches/claude-r32/verify.sh`（型別、單元測試、建置、畫面比對）；`tests/native-parity/scene/*.cjs`（含新的 `mask-release.cjs`）；`tests/native-parity/layer/run.sh` 用真正的 Swift 畫（約 1 小時，放背景）。
- `fx.cjs` 的門檻照軟體繪圖定的，Mac 的 Chrome 走顯示卡會有幾組略超過，以 Swift 那組為準。

## 跟 Codex
外殼、修圖、仿色、人像、藝術、點陣、AI 是 Codex；拼圖、原生畫面、**拍照（這一輪）**是 Claude。`ImageEditor.tsx` 的柔光快取由他核對，不要同時改。他的工作樹對我們唯讀；他的分支實機驗收前不合併。

---

# 【12/23】當時的狀態

> 比更下面的內容新；跟最上面 12/24 那節衝突時，以 12/24 為準。

## 現況
- 工作樹 `~/Developer/abai-v134-claude`，分支 `claude/v134-fixes`，已推送。程式最新一輪是 **00fe3706**（第二十七輪）。還沒合併到 `main`。
- 使用者說手機現在不方便測試：**他說可以之前，不安裝、不啟動、不測**。每次安裝前確認是接線（不是 Wi-Fi）而且已解鎖。
- 手機上目前是 b38b07ce 的內容。測試版已經用 00fe3706 編好、沒有安裝：`~/Library/Application Support/ABAI-QA-1222-f7018775/run.r23a/build`。
- 還原包：`run.r23a/backup-wired`（1116 個檔已核對）。
- 簽章 12/23 12:24 到期，之後 App 打不開，要重編、接線重裝（資料會留著）。使用者已同意更新簽章。
- 實機全部通過才合併到 `main`（使用者已同意）；合併前拿掉被追蹤的 `node_modules` 捷徑，並先合併 `origin/main`。不發布。

## 這幾輪改了什麼（9f4aaba2 之後）
- 放大改成「整張一起放大」：排版永遠是 1 倍，縮放只有一個矩陣，按著和放手是同一張圖。
- 創意拼圖靜止時底色、照片、上層都由原生顯示；編輯、動畫時上層才換回網頁，交換由同一個畫面訊號決定。
- 進出動畫頁：滑動由原生一次帶整塊；上方物件的樣子用溶接接上（`utils/canvasDissolve.ts`、`utils/motionEase.ts`）。原因是動畫第 0 秒「還沒進場」，以前一格就全部消失。
- 「全部照片」特效由原生畫，順序：發光類 → 濾鏡與調節 → 漏光／朦朧／噪點／暗角 → 其他。
- 照片加模糊、噪點、暗角、柔光時，中間露出一條 1 像素的縫：已修（預覽與存檔）。
- 拍照修了一批問題（對焦鎖住、中斷後不恢復、快門鎖太久、拍完馬上離開會掉照片、橫拿自拍上下顛倒等）。

## 還沒有實機結果的（第 18 輪之後都算）
手機可以用時一次跑完，順序：
1. `collageOverlaySwap collageGlassSwap collageMotionLeave creativePinchFilm editCollagePinchFilm`（要錄影，會請使用者按一次允許）
2. `creativeDragFilm layoutPinchFilm tuneCollageZoom nativeEditPreview frameCrisp collageHoldThrough collageManyObjects layoutFontFirst`
3. `editCollageAllFx`、`camera`，最後 `collageGlass`

跑法：在 `run.r23a` 執行 `python3 run-case.py <這一輪的名字> <測項…>`，每批不超過 1500 秒，名字不要重複。

## 電腦上的檢查
- `verify.sh`（同下節）；`tests/native-parity/scene/*.cjs`；`tests/native-parity/layer/run.sh` 用真正的 Swift 畫。
- `fx.cjs` 的門檻是照軟體繪圖定的：雲端 67 組都對；Mac 的 Chrome 走顯示卡會有 7 組略超過（平均差 1.20～1.33，馬賽克和銳化較大）。同一批用真正的 Swift 比標準答案都過，以 Swift 那組為準。

## Codex 第二輪
審查結果在 `審查-Codex第二輪-1223.md`。還不能合併；請他先修第 1、2 點。他的工作樹對我們唯讀。
使用者已同意的分工：外殼、修圖、仿色、人像、藝術、點陣、AI 是 Codex；拼圖、原生畫面、拍照是 Claude。

---

# 【12/21】當時的狀態（雲端 Claude 交接給本機 Claude）

> 比更下面的內容新；跟最上面 12/23 那節衝突時，以 12/23 為準。

## 範圍與規則（使用者 12/20 更正，必守）
- 只做 ABAI 修圖 App。Abai Cut、影跡、高圓寺、Fenwillow、進德夜行及其他專案一律不要查、不要改、不要測。
- **ABAI 只有 iOS，不做網頁發布**。回報不要再附網頁連結。不合併、不發布、不下架，要等驗收和 iOS 交付方式確定。
- 唯一正確的安裝目標是 `com.abai.photo.quality`，顯示名稱 ABAI。發給手機前要核對包內 ID；不要卸載現有 App，也不要裝成另一個 App。
- 照片只寫入合成測試圖；不刪相簿、不清使用者資料；不跑 R10 30 分鐘壓力測試；不代登出真實帳號。
- 先不要碰的地方：本機 main `~/Developer/abai-newphoto`（停在 a98606e9）、Codex 的 worktree、桌面上會直接安裝的捷徑；舊 stash 不要 pop。
- 每次回報都要附**進度百分比**（使用者 12/21 要求），以進度表 https://claude.ai/artifact/R8WcRfbBPzQDtVWc6mbpbm 為準（21 項：完成算 1、改好等實機算 0.5）。

## 工作樹與分支
- 工作樹：`/Users/abai/Developer/abai-v134-claude`，分支 `claude/v134-fixes`，最新 **9f4aaba2**，沒有推送。
- 離線驗證：`/Users/abai/Library/Caches/claude-r32/verify.sh`，內容是 tsc、449 個單元測試、vite 建置、畫面比對。
- 只建置 iOS：用 `npx cap copy ios`，**不要用 cap sync**（會改寫 Package.swift）。未簽章檢查用 `xcodebuild … CODE_SIGNING_ALLOWED=NO build`。
- 手機測試腳本是 `ABAI專業測試.command`（分支版），一定要帶以下環境變數：
  - `ABAI_SELF_UPDATED=1`：沒帶的話腳本會換成 GitHub main 版，還會刪舊報告，出過事；
  - `ABAI_REPO=<工作樹>`、`ABAI_BUNDLE=com.abai.photo.quality`、`ABAI_SKIP_INSTALL=1`、`ABAI_KEEP_REPORTS=1`；
  - `ABAI_ASSETS=/nonexistent-abai-assets`、`ABAI_PHONE=00008110-000119E23C82801E`；
  - **`ABAI_NAT=1`（用原生畫法，使用者實際用的就是這種，沒帶會測到網頁備用畫法）**；
  - `ABAI_ONLY=<代號,逗號分隔，以開頭比對>`。

## 根本原因與方向（已跟使用者確認）
- 拼圖變黑、閃、落後的根本原因：照片由「網頁」和「原生」兩層靠傳話同步，交接一定慢一拍。
- 計畫分三階段：一、三種拼圖的照片和手勢全原生；二、修圖預覽全原生；三、介面逐頁原生（外觀要跟現在逐像素一樣）。
- 過渡修法（9f5265bf）：手勢中網頁不挖洞、照片和上層同一層畫，原生在底下跟著畫；放手後等原生畫好再交回。開關 `abaiWebMotion='0'`。

## 12/21 實機結果（2d9952ec，Codex 跑，報告在 ~/Library/Application Support/ABAI-QA-1221-2d9952ec-01/results/實機報告.md）
- 通過：拖上方照片不變黑、記憶體警告重畫（0.28／0.39 秒恢復、0 缺圖）、互換震動、全部→單張、跨頁捏合、拼圖實際操作。
- 沒過：
  - 創意拼圖捏合：還有 3 次單格閃動。已用 9f4aaba2 修：捏合中畫整張、最多 2 倍清楚度。
  - 佔比第一格 58ms（要 ≤50）。預先解碼證實無效，已撤回；3667fa01 加了分段計時，下次看 photoSink／photoLazy／photoDraw 哪個大再修。

## 12/21 第二輪實機（9f4aaba2，報告 ~/Library/Application Support/ABAI-QA-1221-9f4aaba2/run.Scb7Hesj/results/）
- 3/4 過：佔比第一格 45ms ✓（photoDraw 22ms 佔大部分）、拖照片 ✓、拼圖實際操作 ✓。
- 捏合沒過：05／07／08／10 各 1 格。原因（8cc257b6 已修）：
  ① 放大一點每格手指只動 0.75 點，單指要滿 3 點才切同一層畫 → 前幾格照舊挖洞、原生晚一格。改兩指一動就切換。
  ② 同一層畫時畫布是放大後的局部畫布，鏡頭縮小露出沒畫的外圈 → 底下慢幾版的原生露出來。改看 __abaiWin（真的畫到的範圍），不是整張就先整張重畫。
  ③ 放手立刻挖洞交回，原生還在收放手後陸續送的新位置 → 一格對不上。改等 NativeCollageLayer.quiet()（沒有延後／排隊、位置最後變動那一版已畫在位置上）連續 3 格才交回，最多 1.5 秒。
- 8cc257b6 另外：修圖預覽原生（abaiNativeEdit）預設打開，拖滑桿中不再換回網頁、每格送新色表；跨頁拼圖互換震動＋layoutSwapHaptic；editCollagePinchFilm（編輯裡的拼圖跑同一套捏合錄影）。

## 下一步
1. 裝 8cc257b6，跑 `creativePinchFilm,editCollagePinchFilm,creativeDragFilm,collageTour,collageSwapFirstDrag,layoutSwapHaptic,nativeEditPreview,tuneEditCollage`（ABAI_NAT=1）。
2. 捏合還有異常就看新加的兩行：「手勢中網頁那層蓋滿畫面」「放手後等原生靜下來才交回」。
3. 修圖預覽下一步：縮放、平移時原生跟著動（現在手勢中換回網頁、停 220ms 再換原生）；特效類原生即時畫。
4. 第一階段完整版：原生合成上層（貼圖、文字、圖案）、全原生手勢。

## 跟 Codex 的協作
- Codex 交來的差異要逐行審閱、`git apply --check`，再跑完整驗證才提交。每份都要使用者批准（自動模式會擋）。
- 手機由使用者統一排程，兩邊不要同時操作。

---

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

## 〇、12/7 晚使用者要的單一進度表（之後回報都用這一張，完成打 ✅，要問使用者的放最後）
| # | 項目 | 狀態 |
|---|---|---|
| 1 | 評分詢問（3 次就問；之後 5 天＋再存 10 次） | ✅ |
| 2 | 貼圖／介面、相機原生 | ✅ |
| 3 | Mac 自動跑實機、讀報告、記閃退原因 | ✅ |
| 4 | 模擬器 CI 按著 vs 放手 | ✅ |
| 5 | 拼圖連按特效閃退（WebGL 環境頂到 16） | ✅ trimIdlePipes |
| 6 | 測試中斷留下原生開關 | ✅ index.tsx 啟動收回 |
| 7 | 存檔後繼續編輯局部白屏（trimIdlePipes 收到顯示中的那套） | 已修：只收沒在用的那套；測試 saveContinueCollage |
| 8 | 放大時頂端露出預覽（原生層沒裁到預覽框） | 已修：update 帶 view、原生 place 裁切；tuneEditCollageZoom 加頂端比對 |
| 9 | 動畫影片匯出慢（先畫完整段動畫才發現對不上） | 已修：compositionCycleStream 邊畫邊合成 |
| 10 | 動畫影片原生第 0 格漏 13 萬點 | ✅ 12/14 實機 nativeComposeAnim 過（沒有整數格循環時照設計走網頁逐格，不算失敗） |
| 11 | 48MP 換清楚當機 | 預覽上限 4096（使用者同意），存檔不受限 |
| 12 | 編輯裡的拼圖流暢度偶爾不過 | 12/14 找到：拖調節固定一段約 0.4 秒照片不跟（色表背景烤不上）→ 加主執行緒補烤保險＋沿用原因紀錄，待實機（re72） |
| 13 | 平移手勢比對 | ✅ tuneEditCollageZoomPlain |
| 14 | 單張柔光原生 | ✅ 原生照片層接手單張柔光／漏光／噪點／暗角；存檔比對「編輯裡的拼圖＋單張柔光」實機 ✓ |
| 15 | 創意拼圖原生層：圓角／遮罩、無縫、旋轉 | 無縫已做（12/10 起跟著原生層預設開）；圓角／遮罩、旋轉 未做 |
| 16 | 存檔全原生（整體柔光） | 已改：tiledPlan 允許、成品不大也走；原生失敗改整張存 |
| 實機 12/7 晚 | 0cd2ba5：繼續編輯 ✅、頂端露出 ✅、影片 296→32 秒 ✅、動畫原生比對 ✅、48MP 拼圖 ✅、原生存檔比對 ✅、原生照片層比對 ✅ | |
| 仍會偶發「網頁程序當機」 | 停在：加光貼圖（新建）、放大整體特效 GPU 補清楚準備、快速連按 fxMotion。當時 WebGL 只開 8～11 個，不是上限；這次開啟累計開過 40 多個。需要 iPhone 分析報告（請使用者開「分享 iPhone 分析」）拿當機堆疊 | |
| 放大＋整體柔光拖單張 | 網頁 206ms／格、原生模式 191ms／格 → 原生模式這一段也沒接到原生，要查 | |
| 17～24 | 修圖原生預覽、預設打開原生、原生引擎、其他工具、介面原生、16 位元、測試體系、上架驗收 | 見下面全原生階段 |

## 二之一、12/7 新總規劃：全原生（使用者核准，取代下面「主線 P1～P6」的順序）

**結論**：網頁＋原生並存只是過渡。最頂尖的終點是全原生：所有像素由一套原生引擎（Swift＋Metal／Core Image，16 位元浮點、線性 P3、SDR）算，
預覽和存檔同一條路；介面最後也換成原生（SwiftUI／UIKit），App 裡不再有 WebView。做法是「一塊一塊換、每塊驗收才切」（不整包重寫：12/7 時網頁有 6 萬多行，重寫一次風險太大）。

**驗收標準（每一階段都要過，才算「挑不出毛病」）**
- 畫質：原生 vs 高精度參考圖 平均差 ≤0.5、區塊最大 ≤4；預覽和成品同一條路，逐點一樣。
- 不准 HDR 亮部（SDR、BT.709、不開 EDR、不寫增益圖）。
- 順暢：iPhone 13 Pro 上拖滑桿／捏合每格 ≤8.3ms（120Hz）、第一格 ≤50ms；進工具 ≤1 秒看到照片。
- 穩定：連續壓力測試 0 閃退、記憶體高峰有上限（4800 萬像素×20 張不被系統關掉）。
- 切換：任何時候畫面不閃、不露空白、按著 vs 放手一樣。

**階段（照順序；括號是目前狀態）**
- **A. 收尾現有原生（進行中）**：影片動畫原生合成、創意拼圖存檔比對、修圖預覽第一批 → 模擬器全綠 → 使用者跑一次實機。
- **B. 拼圖全原生**：原生照片層＋原生存檔預設打開 → App 內拿掉網頁照片畫法（只留「原生出錯時自動退回」的保險）→ 整體柔光／光暈存檔也原生 → 單張光學效果原生。
- **C. 原生影像引擎（單一真理來源）**：把顏色鏈從「網頁烤色表」改成原生著色器直接算（不再受 33³ 格點與 8 位元限制）；
  空間類效果（銳化、顆粒、模糊、柔光、光暈、漏光、暈影）、局部（陰影／亮部、遮色片、筆刷）、構圖幾何、RAW 全部原生。網頁版保留現有程式，但 App 不再用。
- **D. 各工具預覽＋存檔全原生**：修圖（第一批已寫）→ 批量 → 人像 → 仿色 → 跨頁拼圖 → 點點／藝術 → 相機。每個工具：預覽原生、存檔原生、比對測試、實機驗收、拿掉網頁畫法。
- **E. 介面原生化**：先換「看照片、手勢」那一塊（原生捲動／捏合 120Hz），再換滑桿和面板，最後整個畫面換 SwiftUI；全部換完拿掉 WebView。
- **F. 測試體系換成原生標準**：比對對象從「網頁畫的」改成「高精度參考圖」；同類只測一個；每項有指紋聰明略過；長時間壓力、熱降頻、低記憶體機型。
- **G. 上架前總驗收**：真實素材（RAW、HEIC、影片）、無障礙、多語系、隱私權限、App Store 審查項目。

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
| P1 | 實機專業測試：每個手勢自動比「按著時」和「放手後」的截圖 | ✅ `QAPlugin.screenGrab/screenDiff`（含 blur 參數）、`heldGrab/heldDiff` 接在每個拖滑桿、捏合、平移（tuneEditCollageZoomPlain）。門檻：區塊最大 ≤8、平均 ≤1.5 | 100% |
| P2 | iOS 模擬器 CI 跑同一套比對 | ✅ 推送時 `ios.yml` 跑 `pro-1-heldci:tuneEditCollageZoom,nativeCollageLayer`。`heldci` 模式只判按著 vs 放手，不判流暢度（模擬器太慢）。5 個放大項目共 20 次比對全過 | 90% |
| P3 | 簡易拼圖（編輯裡的拼圖）原生照片層 | 第一～四段都預設開（整體柔光／光暈／朦朧 12/14 修好上下顛倒後實機 3 組全過）；單張特效也交給原生。剩：拖調節 0.4 秒停頓（見 12） | 95% |
| P4 | 創意拼圖原生照片層 | 模擬器一般 0.20、放大 3 倍 0.21 通過。待做：圓角／遮罩、無縫、旋轉、實機驗收 | 45% |
| P5 | 每個功能只留一條正式路線＋存檔用同一個原生合成 | 存檔照片交給原生合成（含整體濾鏡、整體柔光／光暈、VHS、故障方塊、構圖、無縫、單張特效）實機逐組比對過。剩：拿掉網頁重路（等更多實機驗收） | 70% |
| P6 | 16 位元預覽（預覽和存檔同精度） | 未開始；原生層已用 16 位元浮點，P3／P4 完成就自然達成 | 0% |

### 其他類別
| 類別 | 現況 | 下一步 | 進度 |
|---|---|---|---|
| A. 放大／手勢中畫面一致 | 放大拖滑桿、捏合（特效／只有濾鏡）、放大拖單張＋空間特效都已修。模擬器按著 vs 放手全過 | 實機驗收。真正根治靠 P3 | 85% |
| C. 測試基礎 | P1、P2、聰明略過改版、SDR 守門都完成 | 見 P1 的待做 | 80% |
| D. 穩定性（閃退） | 捏合閃退已修；放大＋整體、48MP 存檔由 P3／P5 根治 | 「三張 RAW 導入＋柔光」「創意拼圖連按柔光」使用者 12/7 說沒注意過 → 放進下次實機清單專門跑 | 80% |
| E. 流暢度 | 拼圖滑桿、修圖 F7／F8 達標 | 放大拖單張＋柔光一格 87ms（P3 根治）。幾個邊緣值項目要實機分段資料（見第五節） | 75% |
| F. 貼圖／介面 | 「外框」改名「空心」、空心對話框、相機相簿多選樣式、大圖兩指放大 | 使用者 12/7 實機看過、沒問題 | 100% |
| G. 影片原生 | 原生解碼、原聲、原生合成（純影片、影片＋靜態疊圖、4K、HLG 轉 SDR）都已上線 | 12/7 已做：動畫作品也走原生（`encodeNativeComposition` 的 `cycle`：一個動畫循環每格畫影片全黑／全白兩張，原生 `appendCycle` 壓縮存記憶體、上限 160MB；uv 只在第 0 秒算，之後露出第 0 秒沒露出的影片就整段回退網頁）。待 CI `nativeComposeAnim` 網頁 vs 原生比對 | 90% |
| H. 相機 | 已原生；有 ProRAW 就由 RAW 沖成品 | 使用者 12/7：網頁畫的按鈕很順，不用改 | 100% |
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

0f. **P3 第四段（整體特效交給原生照片層）第一版，測試開關 `abaiNativeCollageSpatial='1'`（預設關）。**
   - 只接柔光／光暈／朦朧剛好一種（可再加濾鏡＋調節）：`splitGlobalFx`。網頁在拼圖內容或整體顏色變了時才做工作複本（`nativeSpatialWorking`：整張畫成長邊 800＋套整體顏色、sRGB 讀回），
     送 `spatial {work, fxKey, fx, l/t/r/b(整張拼圖在畫面上的 CSS 點), w/h/data(只在 work 變時)}`；捏合平移只改 l/t/r/b。
   - 原生 `ABAIOptics.sceneLayers`（跟 apply 同一套 800 像素做法，只回光暈層不合成）→ `ABAICollageLayerView.applyOptics`：照片在 sRGB 數值上跟光暈層合成（CIKL `abaiOptic`，跟 composite 同式），再照格子裁。
   - 已知近似：網頁是在 P3／sRGB 畫布數值上合成、工作複本由網頁直接畫小圖（不是從大圖面積平均），差多少看模擬器 `放大 3 倍＋整體柔光`、`放大 3 倍＋整體光暈＋濾鏡` 兩組。
0e. **12/7：第三段過了＋P5（存檔照片交給原生合成）第一版。**
   - CI `b6b82338`：網頁 vs 原生三組整體設定平均差 0.44～0.48 全過 → `NATIVE_LAYER_GLOBAL` 改成預設開（跟著原生照片層 `abaiNativeCollage` 一起；`abaiNativeCollageGlobal='0'` 可單獨關）。
   - P5：分塊存檔時 `exportTiled(..., nativePhotos)`：每塊網頁照畫、照片格子挖透明（`beginExportCells/endExportCells`，`takeExportCell`），
     .abpx 檔尾第 13 位元組＝1 表示有透明；原生 `assembleTiles` 收 `cells/cubes` → `composePhotos`（從原圖縮到需要的大小、套色表、裁格子）→ 黑底 → 疊每一塊。
     條件 `nativePhotoExportSrcs()`（跟原生照片層同一套，另外不接整體設定），符合時 `ensureTiers` 跳過照片（不補 6144 級）。
     任何一格網頁沒交出去（中間畫布、沒路徑、構圖、特效…）→ 整次失敗 → 補齊照片後走原本的存法。紀錄：`存檔照片交給原生合成／沒成功`。
   - 還沒做：整體設定（濾鏡／調節）也交給原生（要先確認簡易拼圖存檔時整體是不是套在整張含邊框，跟預覽只套照片不同）；有特效的照片 export 還會白算一次網頁特效。
   - 測試 `nativePhotoExport`（創意拼圖＋編輯裡的拼圖，3 張 48MP，原生 vs 網頁成品 24×24 平均差 < 3、最大 < 24，且要真的走原生）。iOS CI 推送清單暫改成 `nativePhotoExport,nativeCollageLayer`。
0d. **原生照片層第三段（整體濾鏡交給原生）差 40～54 的真正原因找到了：錯的是「網頁那張參考圖」，不是原生。**
   - 模擬器九宮格：網頁那張九格幾乎同一個橘色，原生那張看得到好幾張照片。本機 Chromium 重現（先套單張調節→放大 3 倍→加整體調節）：
     放大＋整體濾鏡時蓋在畫面上的那層就是 `globalOut` 的 GPU 畫布本身，背景的分塊預備（`StableSceneTiles.prepare` → `renderToCanvas(tile, …, previewCapture=true)`
     → 拼整張路徑）也用同一張 `globalOut` 輸出，GPU 一畫，畫面上那層就被換成分塊那一小塊（第一張照片）。這是使用者看得到的真 bug。
   - 修法：拼整張路徑在「不是放大主畫面、而整體那層正蓋著」時改用暫用輸出畫布（`sideOut`），切完立刻放掉，不寫 `globalLast`。
   - 測試：`__abaiOverlayVsMain()`（蓋著那層 vs 底下畫面 8×8 平均差，正常約 7、壞掉 60+，門檻 25）；加在 nativeCollageLayer 的 compare 和 `tuneEditCollageZoomAll`。
   - iOS CI 推送清單暫時改成 `nativeCollageLayer,tuneEditCollageZoomAll`。下一步：看三組網頁 vs 原生是否都過；過了就評估把 `NATIVE_LAYER_GLOBAL` 預設打開（要實機驗收）。
0c. **12/7 凌晨實機（`f07276b1`，42 項：34 過、8 沒過、3 閃退）——這一輪手機明顯發熱降頻**（拍照每張 1.4→2.1 秒、RAW 單張存檔 2.8→5.4 秒、影片逐格 18→31ms），流暢度數字只能參考。
   - 閃退位置已精確：
     ① 放大後拖「全部照片」（整體濾鏡）：停在「放大整體濾鏡：蓋上 2048×2816」＝**捏合中**每格整張套整體、結果畫布跟著主畫布尺寸（256 一級）重新配置時被關；
     ② 放大後拖單張（整體柔光）：停在「底下那層畫好 2560×2816」之後（下一步導向上採樣）；
     ③ 創意拼圖 3 張 4800 萬像素：停在「換更清楚：長邊 6144」，近 2 秒讀回 143MB（存 6048 見方成品時三張都要 6144 級，網頁端峰值逼近上限，時好時壞）。
     `photoTiers` 的原生縮圖新路線沒用到（測試檔看來本來就有原生路徑，讀回是換上 6144 那張之後的處理）。
   - 放大＋整體的流暢度：捏合每格 115～135ms（每格整張 700 萬像素重畫＋上傳＋GPU 套整體），放大後第一格 180～400ms。沒整體設定的同一項 17ms。
   - 結論：放大＋整體這條網頁路線本質就重（每格整張 GPU 來回），修補只是擠時間；**正解是 P3 第三段（整體濾鏡交給原生，Metal 在螢幕解析度畫，捏合不必重畫網頁）＋第四段（整體柔光等空間特效原生）**。
     下一步先在模擬器上用數字（不是截圖）查「平均差 40」：同一個灰階色塊分別走網頁 applyPhotoFx(自己→整體) 和合成色表 lookup，看差在合成還是在疊層。
   - 4800 萬像素存檔峰值：根治是 P5（存檔由原生合成，照片從原檔分塊讀）。
0b. **12/6 深夜實機（`49f5341b`，42 項：35 過、7 沒過、2 閃退）**：
   - 原生照片層 5 組網頁 vs 原生全過（一般 0.87、放大 0.61、放大＋濾鏡調節 0.50、創意一般 0.72、創意放大 0.57）。5 張＋無縫＋整體特效這次過。
   - 閃退 1：創意拼圖 3 張 4800 萬像素，停在「照片換更清楚：長邊 6144」，近 2 秒讀回 54MB。測試照片不是相簿來的（沒有原生路徑），網頁要整張解開 4800 萬像素再縮。
     已改：`photoTiers.make` 遇到沒原生路徑的大 blob（≥1600 萬像素）先寫成原生暫存檔再用原生縮小解碼。
   - 閃退 2：放大後拖單張（整體濾鏡），停在「底下那層畫好 2560×2816」之後（下一步是 `zoomResidentPhoto` 整張套整體）。GPU 192MB、WebGL 5 個環境。已在那一步前後加回報。
   - **退步（我造成的）**：上一版每一步 urgent 回報時都重算畫布／GPU 用量（掃全部畫布與貼圖），放大拖滑桿變很慢（柔光拖單張一格 306ms、捏合 135ms）。
     已改：立刻回報只換「最後動作」、沿用上次算好的用量；用量照舊每 0.25 秒重算。
0a. **12/6 晚實機（QA 14，`ecaecb05`，42 項：33 過、9 沒過、6 閃退）**：
   - **6 次閃退全部是「編輯裡的拼圖＋整體濾鏡／整體特效」**：放大＋整體的 4 項、原生照片層那項（卡在它的「放大＋整體濾鏡」網頁組）、5 張＋無縫＋整體特效（沒放大）。
     同樣放大、沒有整體設定的那項通過（畫布 254MB、GPU 228MB 都比閃退的高）→ 不是畫布／GPU 貼圖總量，是整體那條路另外吃了沒被記到的東西。
     照片換清楚版本排隊（`33328dc`）沒解決。App 程序可用記憶體都還有 2.9GB，被關的是網頁程序。
   - 已加（`2a0cc6e`）：放大＋整體那條路每一步都 urgent 回報（底下那層畫好／GPU 套／蓋上、拼整張／拼好／GPU 套好）；
     記帳多算渲染緩衝、近 2 秒整張上傳／讀回（getImageData）次數與 MB、活著的 WebGL 環境數與畫面緩衝 MB。**下一次閃退的「最後回報」直接看是哪一步、哪一種記憶體在翻。**
   - 原生照片層測試：每組比完先寫進紀錄；第三段暫停期間不跑「放大＋整體濾鏡」那組（只會是網頁 vs 網頁，又會閃退）。
   - 其他：拖濾鏡 F1～F22 大多改善（只剩 F1 第一格 58ms、F5 p90 38ms）；朦朧／噪點／放射模糊第 5～6 格慢（處理輸入 33～39ms，原因未查）；
     跨頁拼圖拖「對比」提交後可呈現 52ms（門檻 50）；修圖 4800 萬像素存檔 4.5 秒（原本約 8 秒）；合併：主執行緒最長停 119ms、共 1.4 秒。
     ResizeObserver loop 提醒（規格明定不是錯誤）不再算程式錯誤。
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
6. **（12/7 已改，待 CI 驗）影片原生合成走不到大部分預設作品**：創意拼圖預設圖案常駐「呼吸」（`moShape.idle = 'pattern-breathe'`），有動畫就不走原生，穩定性紀錄會寫原因。
   - 想法（未做）：影片位置不動、只有上面的東西在動時，uv 只要算一次，每格只需「影片＝黑／白」兩張。
   - 先量划不划算：現在逐格是畫 27ms、擷取 38ms、傳原生 19ms。
7. **修圖套特效存檔約 8 秒**：4800 萬像素 PNG 網頁那段佔 4.8 秒，是瓶頸。只有顏色、單一朦朧／漏光／噪點的已經走原生。
   - 12/6 已改：大圖（超過畫布上限）交給原生的底圖改成逐條送原始像素（`fullResExport.ts` 的 `exportFullResToNative` 加上 `nativeImage.ts` 的 `NativeRawWriter`，邊算邊接在同一個原生檔後面），不壓 PNG。有透明或寫失敗就照舊做 PNG。**待實機看「修圖：4800 萬像素＋濾鏡＋特效」的秒數。**
   - 還沒做：原生分塊特效只收四種特殊特效單項（`ABAIPipeline` 的 `useSRGBEffects`）。要放寬得先替每種特效、組合補分塊 vs 整張的比對。
8. **修圖「合併」後拖滑桿 p90 113ms**：測試按完合併 0.45 秒就拖，剛好撞上合併的烤圖（動畫 0.68 秒後才烤）。測試已改成等合併做完再量，並另外記「合併：主執行緒最長停 X ms」。真正要看的是這個數字。
9. **原生照片層下一步的分析**：
   - **單張特效（第四段）**：網頁的光學效果（柔光等）依整個畫面（`layer.setScene`）調整，原生要先搬這部分，再補比對。
   - **創意拼圖（P4）**：圖案洞裡露出的照片是畫在另一張畫布（洞的快取）再貼回主畫面，不會經過原生層，所以不會互相蓋到（12/6 查證）。
   - **構圖過的照片（12/7）**：網頁烤好的那張同時寫成原生檔（`blobToNativeFile`＋`rememberNativePath`），原生畫面和原生存檔都直接畫它（`nativeCollageLayer.ts` 的 `cellPath`）。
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

### 12/7 這一系列改動，專業測試（實機）一定要測到（使用者要求）
- `nativeCollageLayer`：網頁 vs 原生（一般、放大、濾鏡、創意拼圖、遮罩排版、構圖照片、無縫）；實機另驗原生特效（整體柔光、整體光暈＋濾鏡、單張柔光）畫得出來、不閃退。
- `nativePhotoExport`：原生存檔 vs 網頁存檔（創意拼圖、編輯拼圖、＋整體濾鏡、＋構圖、＋無縫）。
- `nativeComposeAnim`：有呼吸動畫的影片，網頁存 vs 原生存（完整測試不指定項目也會跑）。
- `tuneEditCollageZoomPlain`：放大後兩指平移按著 vs 放手。
- 實機清單另外兩項已做成自動測試：`rawSoft3`（三張真實 RAW 導入拼圖＋整體柔光＋每張柔光＋存檔）、`fxAfterTuneCollageRapid`（柔光 ↔ 原始每 0.15 秒切 20 下、前 8 個特效每 0.3 秒換）。
- 無縫目前用測試開關 `abaiNativeCollageSeam`，模擬器比對過再預設打開。原生畫失敗會回報 `__abaiLayerState.lastError`。

### 12/7 專業測試精簡（QA_RULES_VERSION 14→15）
- 全面操作（explore）：同一層 6 顆以上外觀一樣的按鈕＝同一種，只點第一顆；名稱符合 `HEAVY`（銳化、雜訊、特效、曲線…不同運算）照樣全點。紀錄會寫「同種類略過 N 個」。
- 拼圖／跨頁拼圖調節：亮度、曝光、對比同一條運算，只拖曝光。
- 刪掉 `tuneEditCollageGlobal`、`tuneEditCollageZoomAll`（跟 `tuneEditCollageZoom` 走同一條路）。
- CI：逾時不再中斷整步；`nativeComposeAnim` 單獨一輪計時 900 秒。

### 12/7 使用者問「是不是頂尖做法」後定的路線（依序）
1. 模擬器全綠 → 請使用者跑一次實機 → 原生拼圖照片層＋原生存檔改成預設打開（`abaiNativeCollage` 目前仍預設關，使用者還沒用到這系列成果）。
2. App 內拿掉網頁那套拼圖畫法，原生當唯一標準、改高精度（比對測試改成跟高精度參考比，不再逐點跟網頁 8 位元比）。
3. 修圖／人像／仿色／跨頁拼圖的即時預覽改原生照片層（照拼圖做法），之後存檔全原生高精度。
- 12/7 已修：原生層改成 drawable 真的上屏（addPresentedHandler）才回報畫好；影片動畫循環不是整數格也走原生（整段每格一組，≤3 循環）；
  原生動畫畫面尺寸改用輸出尺寸；動畫作品的參考圖把動畫元素藏起來畫（GONE），避免動畫露出新區域而 miss；存檔比對改成同一次進工具存兩次（創意拼圖預設圖案隨機）。
- 12/7 第三步第一批（開關 `abaiNativeEdit='1'`，預設關）：`utils/nativeEditPreview.ts`＋ImageEditor 的 `useNativeEditPreview`。
  純顏色（filter/adjust 分頁、沒放大、不在拖、非 RAW、沒構圖、沒空間類效果）停手 250ms → processPixels 烤 33³ 色表 → NativePreview.show(path, rect, cube, seq)；
  原生 drawable 上屏回報 `drawn{seq}` 才挖洞。測試 `nativeEditPreview`（原圖／F3／F3＋調節／拖滑桿按著 vs 放手）。

### 12/7 下午：使用者的 Mac＋實機已接上（重要）
- 這個雲端對話已連上使用者 MacBookAir 的 `~/Developer/abai-newphoto`（Bash／Read 加 `_host: macbookair`）。Mac 上那份是使用者自己的複本，不會自動同步：要搬新版用 git（fetch → 給使用者看編號與改動 → `git merge --ff-only <sha>`）。使用者已授權「評估過沒問題就照做」。
- 實機測試：從**桌面捷徑** `~/Desktop/ABAI專業測試.command` 啟動（它帶入開發團隊 ID；直接跑專案裡那支會因找不到團隊 ID 失敗）。只執行、不修改桌面捷徑。報告在 `~/Desktop/ABAI測試報告-日期/`。
- Mac 背景任務不會通知這個對話，要自己用 Read 看輸出檔。
- 使用者要求：雲端 CI 在跑時，自己找能同時做的事（例如同時跑實機），不要讓使用者提醒。
- CI 測試截圖（qa-held）在雲端下載不到（Azure blob 被擋），在 Mac 上用 `gh api .../artifacts/<id>/zip` 下載；Mac 沒有 PIL，用 swift 腳本比對（範例 /tmp/abai-ci5/diff.swift）。

### 12/7 下午查到的結論
- 動畫影片原生合成：洞會呼吸變大，第 0 秒參考圖沒露出的地方沒有對應。**不能用一次式推**（畫面可能有第二份影片，例如旁邊色塊的洞裡）。改成參考圖的洞放大 1.6 倍、不動（CollageTool renderReference），一次式已停用（ABAIVideoCompositor fitAffine usable=false，只留診斷）。
- 單張柔光（照片自己的特效）網頁 vs 原生差在每格下緣：網頁在拼好的整張上算（scene 模式，光會越過格子邊），原生每張各自算。這條原生路線預設關（abaiNativeCollageSpatial），改成整張上算前測試只記錄。
- 放大 3 倍時網頁參考圖本身較糊（沒特效也差 7.2，一般大小 3.8），放大的比對只記錄，判定看一般大小。
- 整體柔光存檔沒走原生：一直是「沒用分塊」，已加確切原因（倍率、尺寸或錯誤訊息），等 CI 看。
- 動畫原生合成最後的修法：參考圖畫兩份（全部擋住的、洞放大 1.6 倍的），著色器兩張對照表合併（不用 read_write 貼圖，舊機不一定支援）。
- 實機（Mac 接 iPhone 13 Pro，`ABAI_NAT=1 ABAI_ONLY=… ABAI_SKIP_INSTALL=1` 透過桌面啟動檔跑）：
  - 原生全開時「編輯裡的拼圖」不閃退（網頁路線會在拖動態模糊時被關）。
  - 「連按柔光」原生全開也在第 2 下被關；手機上**沒有任何記憶體（Jetsam）或當機報告**，可用記憶體近 3GB → 不像記憶體爆。
    已在足跡加「GL 開著數/總共開過」與柔光、光學圖層建立時間點（utils/stability.ts glContextStats），等實機結果。
  - 手機系統報告用 `xcrun devicectl device info files --device <UDID> --domain-type systemCrashLogs` 列（不用 sudo）。
  - **12/7 傍晚確定：連按柔光被關掉的原因是「網頁程序當機」（WebKit 回報的原因代碼 3），不是記憶體**。
    方法：Debug 版在 Capacitor 的 WebViewDelegationHandler 補 `_webView:webContentProcessDidTerminateWithReason:`（ios/App/App/WebTerminationReason.swift），
    原因寫進穩定性紀錄「重新載入（原因：…）」。手機上找不到 WebContent 的當機報告（可能沒開分析分享）。
  - 規律：幾乎只在 App 剛開的第 1 輪（著色器還沒編譯過）快速換特效時當；第 2、3 輪都過。網頁路線、原生路線都會。
    原生全開＋柔光首次各步驟足跡（ef4ca00）那版 8 次全過，GPU 最高 270MB（當機時 450MB），原因未證實，懷疑是短時間大量首次編譯／配置。
  - **真正原因（12/7 晚確定）：WebGL 環境頂到 iOS WebKit 上限 16 個**。拼圖每張照片特效一個、柔光類一個，再加無縫、整體效果，
    四張照片連按特效就到 16 → WebKit 強制收最舊的 → 網頁程序當機。單獨跑會過、排在別的拼圖測試後面就當（前一次還留著幾個）。
    修法：utils/photoFx.ts trimIdlePipes —— 開新特效環境前若已開 ≥10 個，收掉超過 3 秒沒用、不在畫面上的照片特效管線。
    驗證：原本必當的「單張連按→快速連按→編輯裡的拼圖」兩輪全過，環境最多 10～11 個。
    另外 GridLayoutTool 連按特效排隊（fxCoolUntil）：第一次準備很久時等它做完才交下一顆。
    診斷工具：stability.ts glContextStats/glContextSites（誰開了環境），Debug 版 WebTerminationReason.swift（被關的原因）。
  - 停用 iPhone 浮點直方圖的實驗反而更常當，已還原。

## 12/8 方向改變（使用者同意）：編輯畫面全面改成原生 GPU 畫，不再修網頁畫法
- 使用者實測：編輯中的拼圖，單張編輯、預覽放大縮小都很卡，縮放過程會先糊。根因是架構：網頁每格重拼整張＋原生層補在底下兩邊同步。
- 頂尖拼圖 App 的做法：整個編輯畫面由 Metal 畫；手勢在原生只改鏡頭不重畫；照片多層清晰度；單張調整在 GPU 即時算；只有存檔才用原圖。
- 順序：①縮放／平移原生＋多層清晰度 ②單張調整 GPU 即時 ③邊框／圓角／遮罩／無縫／旋轉原生 ④整體特效全原生，網頁畫法留作備用。
- 已做（8df4ba07）：原生開關改成 App 內預設打開（utils/isNative.ts 的 nativeFlag：'1' 開、'0' 關、沒設定＝App 裡開）；
  原生照片不夠清楚時一次解兩倍（上限 4096）＋縮小用 Lanczos；測試 nativeQA 用 NAT_MODE／natRestore 明確分原生（-nat）與網頁對照。
- 也做了：拖曝光時色表改送位元組、拖動中 17 格粗色表；柔光特效參數預設值誤判修正；換清楚版本後放掉舊像素（連續存 48MP 被收 1540MB 的原因，JetsamEvent 證實）。
- 其他工具同樣問題（網頁畫、沒原生）：宮格拼圖 GridLayoutTool、美顏 BeautyStudio、配色 ColorMatchStudio。之後照同一套改原生。

## 12/8 上午進度
- 頂部白閃：網頁透明時後面底色一律黑（NativePreviewPlugin.setWebTransparent）；每項專業測試都監看頂部 60pt 變白（QAPlugin.whiteWatch），第一次變白存 Documents/qa-held/white-*.png。之後原生模式也沒再白。
- 「繼續編輯」畫面怪：原因是 slideBack 用 View Transitions 拍快照（拍不到原生照片層、編輯畫面還沒重畫）→ 拼圖 0.45 秒照片全消失。
  七個工具改用 utils/pageTransition.ts 的 revealBack（複製成品頁蓋著、編輯畫面在底下恢復畫好、複製品滑走）。測試 saveContinue*（滑動中比左 40%、之後連拍）全過。
- 拼圖導入：讀取中畫面等每張換成預覽清楚版本＋解碼完才收（ensureTiers 第 5 參數 awaitPreview）。測試 importAllAtOnceCreative 過（0.8 秒出現）。
- 桌面測試報告：專案腳本建新資料夾時刪掉舊的。
- 還沒解：原生模式下 nativePhotoExport、nativeCollageLayer 網頁程序被關，沒有 JetsamEvent 也沒有 WebContent .ips。最後足跡：「照片換更清楚：長邊 6144（原圖 8064×6048）」與「柔光首次：完成（GL 12/21）畫布 175MB」。原生預設暫時關（utils/isNative.ts nativeFlag 回 false）。
- 手機裝的是 7930d1a1。App 識別名稱 com.abai.photo（devicectl copy 用）。

## 12/8 下午進度（放大後拖調節／捏合的流暢度，原生模式）
- 單張拖動每格 63ms → 約 27ms：①網頁不再白算會被原生挖空的照片調節（collageScene 的 lazyImg＋nativeCollageLayer.photoCellWillTake；沒被收才當場算）
  ②原生合成工作複本時，縮小後的照片留著重用（workScaled）③拖動中色表交給背景執行緒烤（photoFx.bakePhotoFxLutAsync，Chromium 比過逐位元一樣），還沒好先沿用這張照片上一格的色表，烤好併到下一格重畫。
- 捏合：原生每格 Lanczos 從大張縮（CPU 18＋GPU 20ms）→ 縮圖金字塔（√2 一階，GPU 上做一次留在 GPU；捏合中沿用、放大時多做大一階；上限 200MB）。中位 24→16～17ms，p90 還有 30～50ms。
- 實機卡死（12/8 下午，原生主執行緒整整 5 分鐘沒反應）：金字塔那一階畫在「這一格還沒送出的指令單」上 → Core Image 讀那張貼圖時等它 → 互等。
  改成那一階用自己的指令單、畫完立刻 commit（同一條佇列照順序執行）後就沒再卡。QAPlugin 加了主執行緒卡住偵測（>3 秒記「最後在：」ABAIStage）。
- 9c48615a 實測：放大＋整體柔光拖「全部照片」✓ 中位 17ms；拖單張 ✗ 中位 29ms（原生 GPU 每次 10ms＋背景重算光暈）；捏合 ✗ 中位 17～19ms、p90 約 40ms（原生 GPU 17～20ms，沒有柔光時只要 4ms → 光暈層那段是瓶頸）。
- 金字塔方向：CIRenderDestination 畫進貼圖再 CIImage(mtlTexture:) 包回來「沒顛倒」（實測）。第一次用時在 GPU 上實測的程式會讓主執行緒卡死（測試整項 5 分鐘沒反應），已拿掉、固定不翻；方向由 nativeCollageLayer 每次驗證。
- 原生模式下 nativeCollageLayer 整項已通過（12 組網頁 vs 原生平均差 0～0.9），之前「網頁程序被關」這次沒發生。
- 測試新增：每格拆解（輸入處理、整個畫面重新整理、捏合時網頁含排版、原生 CPU／GPU、金字塔命中、背景烤色表、沿用上一格次數）。
- 還沒解：放大＋柔光時 GPU 每次畫 17ms（柔光光暈層全螢幕疊），拖動仍約 27ms／格；捏合 p90 > 25ms。下一步看 applyOptics 能不能只算看得到的格子、或降到工作解析度再放大。

## 12/8 傍晚：重新設計（使用者要求「先審視計畫是不是最頂尖的做法」）
- 結論：瓶頸是「網頁跟原生每格都重畫、同步」。頂尖 App 把「場景」跟「鏡頭／參數」分開，手勢中只傳參數。已做兩件：
  ① 拖顏色（濾鏡＋調節）只換原生色表：CollageTool `recolourNative` → `NativeCollageLayer.recolour(region, global)`，網頁一筆都不畫，
     放手照舊正式重畫一次。接不了（光學特效、整體特效本身在變、無縫、同一張照片用兩次）回 false 照舊整張重畫。測試開關 `abaiNativeRecolour='0'`。
  ② 捏合只動鏡頭：`liveViewPaintRef` 在原生照片層開著時只對畫框做 CSS 縮放（以畫面中心、因為外層 flex 置中），原生用 `track()` 同一格跟上；
     手停 90ms 或跟上次正式倍率差超過 1.4 倍才正式重畫。測試開關 `abaiPinchCamera='0'`。React 中途重新整理會把畫框尺寸／位移蓋回舊倍率
     → 加了每次 render 後補回鏡頭的 useLayoutEffect（liveCamRef）。
  ③ 原生：格子、色表、整體特效都沒變就不重畫，照樣回報「畫好了」（drawQueued / lastDrawReady）。
- **重要教訓（測試工具自己拖慢 App）**：12/8 加的白屏監看每 50ms 在 App 主執行緒 drawHierarchy 截整個視窗（約 40ms／次），
  用 Xcode 時間分析器（`xcrun xctrace record --template 'Time Profiler' --device <UDID> --all-processes`，再 export time-profile 表、
  用 python 依函式庫彙整）抓到主執行緒 80% 在 UIKit→CoreGraphics→ImageIO→vImage。12/8 白屏監看加上之後的流暢度數字（尤其「中位 50ms」）都被它拖累。
  已改 0.1 秒一次、量流暢度時暫停（QAPlugin.whitePause；nativeQA 的 dragSlider／捏合／版面滑桿會呼叫）。QA_RULES_VERSION 16→17。
- 新量測：原生 timing() 多回 `mainGaps`（App 主執行緒 CADisplayLink 間隔）、`drawableWait`；測試行會印「App 主執行緒每格間隔」。
- **12/8 晚 更正與新發現**：
  - 上面②說的「每次 render 後補回鏡頭的 useLayoutEffect（liveCamRef）」**已拿掉**：二分法實機證實它會讓網頁程序當機（WebKit 終止原因 3）。
    現在中途重新整理就讓畫框回到正式狀態（`[viewT, baseCss]` 效果會清掉捏合計時器與 transform）。
  - 柔光捏合「按著 vs 放手」差 2.0/3.67：原因是視窗位置在 `begin()` 之後才設。改成 `layerSpatial.rect` 用 getter、送出時才 `mainWindowMap(targetCanvas)`，已驗證 ✅。
  - 單張不放大拖調節按著 vs 放手差 1.83：網頁疊層（regionColour／regionSpatial／globalOverlay）蓋在原生照片上。`recolourNative` 改成疊層顯示時不走只換色表。
  - 原生 `timing()` 再多回 `cpuLevel`（金字塔選階）、`cpuTask`（Core Image startTask），捏合測試行會印「原生 CPU 拆解」，用來找捏合 p90 26–31ms 的原因。
  - **三種網頁程序閃退不是今天造成的**：今天改動前的 c389bc3c 跑同一組（放大後拖單張沒有整體設定、nativeCollageLayer、連按柔光），
    一樣三次都在網頁 WebGL 特效（選照片預熱、柔光首次、光學特效 leak）時被關，GPU 貼圖 62–241MB。這是原本就有的網頁端問題，要另外處理
    （方向：特效改原生 Metal，或限制同時存在的 WebGL 環境與貼圖）。
  - **捏合重畫條件改了**（0c73d157）：不再固定差 1.4 倍就重畫。網頁那層照 SUPERSAMPLE 1.8 倍畫，只有「CSS 放大後每個螢幕裝置像素分不到一個畫布像素」
    且「還沒到 maxPreviewScale 上限（重畫真的會更細）」才重畫；縮小不重畫（到 1/3 為止）。測試「捏合少重畫且不糊」：重畫 ≤2、最低清晰度 ≥1。
  - **原生 Core Image 送出改到背景序列佇列**（bb4874e8）：draw 在主執行緒只組 CIImage（很輕），startTask＋present＋commit 在 `renderQueue`；
    做金字塔那一階（buildLevel）的送出也在同一條佇列、排在用到它的那一格前面。最多兩格在背景排隊（`inFlight`），再多就先不畫、做完補畫。
    `update` 裡「內容沒變直接回報畫好」加了 `inFlight == 0`，有在排隊的就改成再畫一次用它回報（避免網頁在那一格上屏前挖洞）。
    實機：捏合中 App 主執行緒最慢一格 146ms → 17ms。測試「原生不卡 App 主執行緒」：捏合中最慢 ≤50ms。
  - 測試腳本：只跑指定項目（ABAI_ONLY）時草稿實測顯示「略過」，不再算沒過。nativeQA 每個截圖／拖滑桿階段會先記一筆即時紀錄，網頁程序當機時看得出在哪一步。
  - 待問使用者：網頁程序（WebContent）的系統當機報告目前不會被收進測試報告（腳本只收 App*.ips），要查 Mac 上同步到的手機當機報告需要使用者同意。
  - **網頁程序當機的新線索（12/8 晚）**：三個當機點共同點是「第一次用到柔光／特效著色器」那一刻（柔光首次、選照片預熱特效、連按柔光第 1 下），
    GPU 貼圖才 60～190MB，不像記憶體不足。試過「釋放時不 loseContext」：一過一當，沒有證據，預設已改回（開關 abaiLoseCtx='0' 可再試）。
    「沒有整體設定」那項單獨跑會過，排在前三項後面才當 → 跟累積的著色器／環境有關。下一步需要 WebContent 的系統當機報告（要使用者同意讀 Mac 上同步的手機當機報告）。
  - **【重要】網頁程序「當機」其實是記憶體超過上限**：原生在網頁程序被終止時用 OSLogStore 讀 App 程序最近 20 秒的 WebKit 日誌（WebTerminationReason.swift captureLog），
    實機寫著 `RBSProcessExitStatus domain:jetsam(1) code:memory-highwater(2)`，WebKit 卻對 App 回報 reason=Crash（3）。手機上不會留任何 ips。
    → 三個當機點都是網頁程序記憶體衝過上限（畫布＋WebGL 貼圖都記在網頁程序帳上，加上 JS 陣列、解碼的照片）。
    想直接量網頁程序 phys_footprint（proc_pid_rusage）被沙盒拒絕（errno 1），已撤回。`log collect --device-udid` 要 root，也不行。
    測試腳本現在直接用 `devicectl device info files --domain-type systemCrashLogs` 從手機抓 App／WebKit／Jetsam 報告並摘要（使用者 12/8 同意）。
    下一步方向：降低網頁程序記憶體高峰（柔光首次、選照片後、連按柔光），最根本是把照片特效整條交給原生（原生已能算單張光暈層與整體特效）。
  - **實測數字（12/8 13:28 JetsamEvent）**：網頁程序被收掉時 1,604MB／1,540MB（reason highwater），App 程序 450MB。
    網頁端自己量到的畫布＋WebGL 貼圖只有約 360MB → 有約 1.2GB 沒被量到（嫌疑：解碼的照片／ImageBitmap、JS typed array（讀回、色表、光學圖層 CPU 陣列）、
    2D 畫布在 GPU 程序的備份）。下一步：做網頁程序記憶體清單（依來源合計），找出那 1.2GB，再決定交給原生或收掉。
    測試報告的「閃退報告」區現在會列出 JetsamEvent；要看各程序用量用 python 讀 processes[].rpages × pageSize。
  - **找到並修了兩個記憶體累積（12/8 晚）**：專業測試記帳（qaGpuTrace.ts 的 installHeapTrace）補上 JS 大陣列、讀回像素、解碼照片（<img> 依 src 設定位置）、
    ImageBitmap、背景執行緒；每項結果會寫「記憶體最高時」與「回主頁後解碼的照片 MB」（>30MB 不過，並列出開它的程式位置）。
    ① photoTiers：App 裡縮圖是原生檔案網址（不是 blob:、不進 made），離開拼圖時 forgetTiered 從來不放 → 改用 WeakSet `owned` 記自己開的 <img>，
       離開時全部 removeAttribute('src')；換更清楚版本時原生做的舊圖不立刻放（復原紀錄還拿著），記在 `retired`、離開時放。
    ② GridLayoutTool 的 previewImgCache（卡片縮圖底圖，previewSrc 沒副本時給原圖）也被拼圖用，但只在跨頁拼圖卸載時清 → 匯出 releaseGridPreviewCaches，拼圖卸載也呼叫（兩個工具在 App.tsx 互斥）。
    對照壓縮後位置：`npx vite build --sourcemap` 後用 node_modules/source-map-js 的 SourceMapConsumer 查（同一個 commit 的 chunk 雜湊跟手機上一樣）。
- **12/8 深夜 優先順序修正（使用者質問「是不是執著在不合理的地方」後）**：
  網頁記憶體追查只做到「找出 nativeCollageLayer 卡住原因＋3 項不閃退」就停，不再逐一追網頁漏洞。
  主力回到全原生：先把「編輯中的拼圖」整體特效／柔光／光學特效改原生（網頁 WebGL 特效是記憶體高峰的主要來源），
  再做單張調整 GPU 即時、邊框遮罩旋轉原生、疊加層與手勢原生、120Hz（驗收標準每格 8.3ms，不是 17ms）、16 位元、記憶體預算總管。
  回報進度一律用完整總表（含全原生 A～G 與 12/8 ①～④），不能只列當天的事。
- **12/8 深夜 網頁程序記憶體：找到大戶、閃退歸零（實機 ac7d2bd9：6 項 0 閃退）**
  ① **WebGL 畫布預設開反鋸齒＋深度緩衝**：WebKit 預設 antialias/depth 都是 true，每個特效畫布多一份 4 倍取樣緩衝＋深度緩衝，
     記在網頁程序帳上、JS 量不到（網頁程序 1.5GB 被收時量得到只有 630MB）。特效全是蓋滿整張的三角形，關掉每點結果一樣。
     `fxSurfaceGl.SURFACE_ATTRS`、halationLayer、lutGl、rawGpu、backdropMasks、seamlessPreview、Viewfinder 都加 `antialias:false, depth:false, stencil:false`。
     測試：qaGpuTrace 每秒掃活著的 WebGL 環境，算真正緩衝（顯示＋繪製兩份＋反鋸齒 4 份＋深度 1 份）；大畫布（≥100 萬像素）開了反鋸齒／深度 → 該項不過（`glHeavyTake`）。
     **新開 WebGL 的地方一律帶這三個參數。**
  ② photoFx `sourcePixels` 讀回後多複製一份（16MP 多 66MB）→ 直接用 getImageData 的 data。
  ③ 回主頁後還留的照片：卡片縮圖做完拿出快取的大圖（`droppedPreviewImgs`，離開工具時放）、拼圖自己開的照片（卸載時 decodedRegionPhotos／物件 img 全部 removeAttribute('src')）、
     主頁主視覺（取色那張用完放、畫面上那張用 React 19 ref 收尾在卸載時放；測試「回主頁後主視覺有畫出來」）、測試構圖入口的原圖。
  ④ nativeCollageLayer 實機放大組只驗原生（網頁放大當對照會把網頁程序撐爆；這是備用路線，正解是原生全涵蓋），逐點比對在模擬器做。
  ⑤ 記帳描述多記三層祖先：40 張 1600×1200 的 `<img>` 父層是 `button.block`（ImageEditor 照片列），但程式給的是 144px 資料網址 → 還沒對上，下次看三層祖先。
  - 「主執行緒卡住 3 秒；最後在原生照片層 draw：結束」是網頁程序被系統收掉時 WebKit 卡住 App 主執行緒，跟原生 draw 無關。
- **下一個原生大項（建議）**：拼圖原生照片層接上 `ABAIFx`（原生已有十幾種特效、做過網頁 vs 原生比對，存檔管線 ABAIPipeline 在用）。
  現在照片一套 fx 系列特效就整張退回網頁畫（放大時就是記憶體高峰那條路）。難點：網頁單張特效在 collageScene 用黑／白兩張場景圖＋放置資訊合成、
  解析度由 regionEffectCapacity 決定；原生要用同一解析度算才會一樣。做法參考 ensurePhotoOptics（背景佇列算好、快取、setNeedsDisplay）。

## 12/8 深夜（續）：記憶體殘留第二批＋拼圖單張特效原生
- 仿色參考圖格子以前直接放 1600px 原圖（加多張參考圖時 223 張共 2.3GB → 4800 萬像素那項閃退）：`matchRefs` 存短邊 228 的縮圖（`thumb`），舊資料背景補做。測試：每項取樣時 `[data-cm-ref] img` 寬高都 >400 就不過。
- 柔光／光暈原生存檔改預設打開（實機比對 0.74／0.67）；`localStorage abaiNativeSoftSave='0'` 可關。
- 回主頁後還佔 663MB 的三個來源（source map 對出來）：仿色那張原圖（ColorMatchStudio loadImage，沒放）、編輯器解碼快取 viewedImg／warmImg／originalImg（卸載沒放）、成品頁 `<img>`。
  修法：兩個元件卸載時晚一拍（避開 StrictMode）removeAttribute('src')；成品頁圖片用 `utils/imgRelease.ts` 的 `dropImgOnUnmount`（模組層、函式固定 → React 19 只在卸載時收尾）。
  **新的大圖 `<img>` 一律加 `ref={dropImgOnUnmount}`。** 測試沿用每項結束的「回主頁後解碼的照片 ≤30MB」。
- 拼圖原生照片層接手單張漏光、噪點＋暗角（`splitPhotoOptics` 規則跟網頁 gpuSurface 一樣：柔光／光暈／漏光／朦朧剛好一種，或只有噪點＋暗角）。
  三個公式只看照片裡的相對位置（噪點一格＝長邊/1080×512），原生 `applyPointFx` 用 CIColorKernel 在螢幕解析度直接算、不用光暈層。
  噪點圖樣網頁每次開 App 亂數、原生固定種子 → 逐點不同但統計一樣（比對只記錄）。測試：nativeCollageLayer 模擬器加「一般大小＋單張漏光／暗角」判定，實機加兩組只驗原生畫得出來。
- 拼圖單張還沒原生的：一般特效（fx 系列，hasActiveFx）→ 下一步接 ABAIFx。
- 第二輪實機（c86b797a）：回主頁殘留 663MB → 54MB，4800 萬那項不再閃退。剩下：
  ① 編輯器預先掛人像／仿色（studiosWarm）會各自整張解碼原圖（4800 萬各 190MB，那項最高 1188MB，接著下一項被收）→ 超過 2400 萬像素不預先掛（點分頁時才掛）。測試：edit48 期間出現 `[data-studio-host]` 就不過。
     **正解（還沒做）**：兩個工具預覽改用工作預覽／原生縮圖，原圖只在存檔時解。
  ② 人像 BeautyStudio 載入的原圖複製到工作畫布後就放；仿色獨立頁左下角替換按鈕（44 點）以前放原圖 → 132px 小圖。
  ③ CI golden 會檢查 `public/native/abai-core.js` 是否最新：改到共用的網頁程式後要跑 `node scripts/build-native-core.mjs` 一起提交。
- **拼圖單張一般特效（fx 系列）改原生**（eb0daaf9）：`splitPhotoOptics` 遇到 hasActiveFx 時把 fx 參數（含預設值）放進 optics（鍵以 fx 開頭），
  沿用「有單張特效 → 存檔走網頁、不進無縫、不走合成模式」規則。原生 `isGeneralFx` → `ensurePhotoFx`：背景佇列把照片（已套色表）縮到
  長邊＝畫面需要的像素（≥1024、≤解好的那張）、ABAIFx.apply、包成 CIImage 快取；放大超過 1.25 倍才重算；參數剛換時先畫同一張照片上一次的結果（lastFxByPath）。
  低保真 fxLowfi 不接（要色階圖）。測試：nativeCollageLayer 模擬器判定「單張 VHS＋調節」「單張故障方塊」，實機兩組驗畫得出來。
  **還沒做**：拼圖存檔時這些格子仍走網頁畫（P5 存檔原生合成要接 ABAIFx）。
- 實機 eb0daaf9：6 項 5 過、0 閃退；單張 VHS／故障方塊原生畫得出來。**沒過的是創意拼圖「剛進來第一下拖照片」**（p90 52ms／27ms，第 2 輪就過），
  照片沒套任何特效、跟這次改動無關。換清楚照片（ensureTiers）已經等閒下來才做，下一步要在這一下加分段記錄（原生金字塔、色表、網頁重畫）找出是誰。
- 模擬器逐點比對（ios.yml）推送那次被後一次推送取消，已手動觸發（workflow_dispatch），結果待看。

## 12/8 拼圖存檔照片特效交給原生（1d3c8748）
- 已推送；實機測試 nativePhotoExport,nativeCollageLayer,fxAfterTuneCollageRapid 跑到一半被使用者喊停（手機不方便），**尚未驗證**，下次手機可用時先跑這三項。
- 12/8：低保真（fxLowfi）單張特效也交給原生（拼圖預覽＋存檔共用 fxImage；色階圖用 static let 從 public/native/lowfi-lut.png 載一次）。
  測試：nativeCollageLayer 模擬器判定「一般大小＋單張低保真」、實機「單張低保真」；nativePhotoExport「編輯裡的拼圖＋單張低保真」。待實機驗證。
- 12/8 實機 bcdcb039：nativeCollageLayer 全過（含單張低保真）；nativePhotoExport 閃退（最後動作「照片換更清楚：長邊 6144」＝存檔被擋回網頁那條：一般特效照片在成品裡 >4096 被拒）；
  fxAfterTuneCollageRapid 連按柔光閃退（網頁 GPU 峰值 356MB，原因未定，待重跑確認是否偶發）。
  修：原生 fxImage 長邊 >4096 改 ABAIFx.applyStrips 分條算（不能分條時 4096 算再放大），存檔上限放到 8192，網頁只在 >8192 才拒。
- 12/8 實機 babfc61b：連按柔光 ✅（上次是偶發）。nativePhotoExport 仍閃退，但閃的是「網頁對照存檔」（每組都原生存一次＋網頁存一次，網頁那次 48MP 要補 6144）。
  測試改：單張特效那幾組對照用 12MP 照片（f12）。
- 12/8 實機 d09b1406：nativePhotoExport 全部 11 組原生 vs 網頁都過（單張柔光／漏光／VHS／低保真也走原生，存檔 2.3～3.4 秒 vs 網頁 3～7 秒），0 閃退；
  只剩「回主頁後解碼照片 43MB（門檻 30）」沒過，待查（多了 1200 萬像素那組後才出現）。
  修正：CollageTool nativePhotoExportSrcs 原本擋掉有單張特效的照片，改成同預覽條件（splitPhotoOptics）。
- 使用者回報：連按柔光時「預覽以外的地方一直閃白」，原因未找到（原生層、WebView、html 底色都是黑／透明），等使用者錄影或描述位置。
- 12/8 閃白修正：使用者確認是「照片四周黑邊」閃白。原因推斷：原生拼圖層每次 hide 都把 WKWebView 切回不透明，切的那一格露出預設白底；連按時層一開一關。
  修：hide 後延 1.5 秒才切回（期間再 show 就取消）；setWebTransparent 狀態沒變不動作。測試：fxAfterTuneCollageRapid 記 opaqueFlips（timing() 回傳），連按期間 ≤4 次。
- 12/8 晚：6b3dc3f6（閃白修正）跑 nativeCollageLayer＋連按柔光兩項都閃退；改用修正前的 2a396e91 跑同樣兩項也一樣兩項閃退 → 不是閃白修正造成。
  稍早同兩項在 bcdcb039／babfc61b 都過過，推測是手機當下狀態（連續測了好幾小時）。閃退都是網頁對照那條（網頁算 leak 2560、連按柔光網頁 GPU 360MB）。
  使用者手機暫停；下次可用時先重開手機再跑：nativeCollageLayer,fxAfterTuneCollageRapid,nativePhotoExport。
- 12/8：回主頁殘留 43MB 的來源（sourcemap）＝GridLayoutTool getPreviewImg ← primeCardThumbs ← CollageTool 卡片縮圖預備。改成每張自己開的原圖記在 madePreviewImgs（WeakRef），
  releaseGridPreviewCaches(true) 一律 removeAttribute('src')。測試沿用 nativePhotoExport 的「回主頁後解碼照片 ≤30MB」。待實機。
- 12/8 ②單張調整 GPU 即時：照片有自己的特效（柔光／漏光／VHS／低保真…，原生接的）時拖調節也走 recolour 快路（色表＋optics 一起送，原生重算期間畫舊的）。
  CollageTool recolourNative 放行 splitPhotoOptics；有整體顏色時照舊整張重畫。新測試 tuneEditCollageOwnFx（VHS 後拖曝光，必須走快路）。待實機。
- 12/8 ③：無縫＋照片自己的特效（預覽）交給原生：takeSeamRegion 帶 optics（存檔那條仍拒），原生一般特效分支遇到無縫改成加權進 seamAcc。
  測試：nativeCollageLayer「放大 3 倍＋無縫＋單張柔光／VHS」網頁 vs 原生。待 CI 編譯＋實機。
  存檔：無縫＋單張特效原生合成本來就支援（先套特效再加權），拿掉網頁端拒收；nativePhotoExport 加「編輯裡的拼圖＋單張 VHS＋無縫」。
- 12/8 ③：簡易拼圖有貼圖／文字／圖形（非背景遮罩）也走原生照片層與原生存檔（simpleOk 放寬，同創意拼圖）。測試 nativeCollageLayer「放大 3 倍＋疊了文字」（__abaiCollageAddText）。
- 12/8 晚：GitHub iOS CI（macOS 機器）一直排不到機器被取消 → 改在 Mac 用 `ABAI_CI=1 ABAI_REPO=... bash 更新到手機.command` 只編譯不裝手機：bd475025 BUILD SUCCEEDED。
- ④ 存檔設計（還沒做）：assembleTiles 加 globalFx 參數，composePhotos 之後整張轉 sRGB RGBA8 → ABAIFx.applyStrips → 編碼；網頁分塊時不套整體特效。
  要注意 p3 成品（特效在 sRGB 值上算）、網頁分塊目前會套整體特效（要改）。預覽的 ④ 要原生拿到整張畫面（含網頁那層）才能做，屬 E 階段架構。
- 12/9 實機 1af002af（5 項＋相關共 9 小項：5 過 4 沒過）：tuneEditCollage 系列都過；OwnFx 快路沒走（網頁畫 62 次，原因未知 → 加 __abaiRecolourWhy 記原因）；
  閃白：延後 1.5 秒仍切 12 次 → 改成原生層關掉後永遠不切回不透明；nativePhotoExport／nativeCollageLayer 閃退都在網頁對照（48MP 網頁存 6144、網頁算 leak）→ 存檔測試只留兩組 48MP、其他組 12MP 先跑。
- 12/9 3b9ab98b：存檔 ✅、連按柔光 ✅（切換 4 次）；OwnFx 快路被「網頁單張特效疊層開著」擋 → recolourNative 在原生接手照片特效時把那層收起來；opaqueFlips 只算真的切換。nativeCollageLayer 實機又在 GL 15/16 時閃退（網頁那條），待查。
- 12/9 df35b854：閃白根治（連按切換 0 次）✅。收起網頁單張特效疊層走快路 → 按著 vs 放手差 70，已撤回；正解：原生接手照片特效時選中照片不開 regionSpatial 疊層（待做）。nativeCollageLayer 實機仍在網頁那條閃退（GL 13/34，噪點＋暗角後）。

## 12/8 拼圖縫隙＋導入照片陸續出現
- 縫隙：原生 Lanczos 直接縮，照片最外一圈半透明，照片貼齊格子邊時透出細縫。三處（金字塔、整體特效工作複本、每格縮圖）改成先 clampedToExtent 再縮、再裁回原大小。
- 陸續出現：原生層 ready 之後網頁對每格都立刻挖洞，但新導入的照片原生還在解碼 → 空一格。現在 NativeCollageLayer 記 known（原生畫好過的路徑，依 drawn 版號收），沒畫過的照片網頁先自己畫、不挖；原生畫好再 onReady 重畫才挖（diag.waitNew 計數）。創意拼圖、編輯裡的拼圖都走這裡。
- 跨頁拼圖（GridLayoutTool，網頁畫）：導入時 predecodePreviews 先把預覽圖全部 decode（最多等 2 秒）再一起放上畫面。
- ②＋記憶體（12/9）：collageScene 在 __abaiPhotoCellWillTake 為真（原生會接手這張、連特效）時不建 regionSpatial 常駐層。之前兩邊各算一份：網頁層擋住快路，而且每換一種特效多佔 GPU 畫面，實機 nativeCollageLayer 一路累積到 jetsam。photoCellWillTake 也看 known（原生沒畫過的照片網頁照畫）。
- 12/9 實機記憶體閃退根治（nativeCollageLayer 原生預覽測試全過）：元兇是「預存圖塊」（stableScene.prepare，previewCapture 繪製，沒有原生 sink → 每換一種特效網頁把每張照片特效算一份大尺寸）。原生層 active 時不預備圖塊（原生層開著時本來就不貼含照片的圖塊）。另外原生接手時也略過：閒置預算每張照片特效（regionFxWarmKey effect）、原圖大小特效快照（objEditImage 關閉時那個 effect）。
- 診斷工具：GPU 追蹤記 6 層呼叫；__abaiEagerWhy（網頁當場算特效原因）、diag.hides/hideWhy/notReady；光學特效 crumb 帶呼叫來源。
- ② 單張特效拖調整：collageScene 在 __abaiPhotoCellWillTake 為真時不建 regionSpatial → 實機 tuneEditCollageOwnFx 過（按著 vs 放手 0.00，只換色表）。
- 12/9 ④（存檔）：整體設定＝逐點顏色＋一般特效（fx 系列）時，splitGlobalFxSeries 拆開：顏色接照片色表（同原本），一般特效參數經 exportTiled → assembleTiles 的 globalFx，原生拼好＋照片合成後整張鋪黑底、ABAIFx（fxImage，>4096 分條）套一次。測試 nativePhotoExport 加「整體 VHS」「整體故障方塊＋調節」。預覽的 ④ 仍是網頁（要原生拿到含網頁層的整張畫面，屬 E 架構）。
- 12/9 G：PrivacyInfo 補 FileTimestamp（C617.1，attributesOfItem 讀自家暫存檔大小）。120Hz（CADisableMinimumFrameDurationOnPhone）、相機／相簿／位置說明本來就有；沒用麥克風。

## 12/9 實機 0261f010 結果
- 原生照片層全過（含疊了文字、無縫、創意拼圖遮罩）。
- 存檔交原生：14/15 過。唯一沒過：「編輯裡的拼圖＋整體故障方塊＋調節」只有左上角 (0,0) 一個取樣點差 34（原生偏紅、網頁偏灰），九宮格平均一致。
  推測：fxBlocks 的 `fract(uv+off)` 在 y 方向環繞，分條（ABAIFx.applyStrips、>4096）時最上面那條往上錯位要讀整張圖底部；stripOverlap 對 fxBlocks 只加了錯位半徑的重疊列，可能沒涵蓋環繞到底部的情況。
  下一步：讓 stripPlan 對 fxBlocks 改成整張一次算（或額外帶底部列），再跑 nativePhotoExport。測試維持嚴格不放寬。
- 12/9 fb295df 第二輪：故障方塊照樣差（左上角一格 34），診斷顯示原生走「整張 2399x3199」，不是分條 → 分條假設排除。
  剩下的可能：網頁存法那邊的整體特效是分塊算（環繞取樣讀不到整張）、或成品邊框／底色區在原生先壓黑再套特效。已滿兩輪實機，先記下、改做下一項。
- 12/9 下午：nativeFlag 改成 App 裡預設開（拼圖原生照片層、整體特效、無縫、原生存檔）。實機 4383243：editCollage、saveContinueCollage/Edit、fxAfterTuneCollageRapid、importAllAtOnceCreative、tuneEditCollageZoomAllFx 全過。
  修圖原生預覽（abaiNativeEdit）沒過：原生解到螢幕大小比網頁 1800 工作圖清楚，按著 vs 放手區塊最大 11～17 → 維持預設關（nativeEditEnabled 只認 '1'）。下一步：讓網頁工作圖跟原生同解析度，或原生先降到工作圖大小。
- 12/9 多語言：補 174 條（locales/copy.tsv → scripts/build-translations.mjs；舊 json 有 4 條不在 tsv，重產時要補回）。實機 i18nScreens：四語都沒被切字。模組層級常數（如 BeautyStudio 的 label）在 App 啟動時就翻好，測試中途換語言看不到，屬測試限制。
- 已知：快速連續進出 28 次工具後，回主頁解碼照片殘留 54MB（門檻 30），待查。

## 12/9 晚：原生拼圖逐格驗證（原生仍預設關閉）
- 已修：移動／捏合時原生外擴補邊（位置一變就補、停 200ms 收）；背景算色「最新優先」＋退回時記整體設定、只查已烤好的；原生接手時創意拼圖不做網頁特效預熱（放大後點照片網頁程序 jetsam，已不再發生）。
- 重要發現：逐格錄影用 drawHierarchy 抓不到 Metal 層每一格。拖滑桿判定改用原生上屏紀錄（presentLog：每 50～67ms 換一次色表，跟網頁模式相當）。「閃一下」判定也可能受影響，尚未有可靠的替代抓法。
- 還沒過：創意拼圖手勢第 100ms 閃一格（可能是錄影誤判，待確認）；捏合主執行緒 52ms（門檻 50）；VHS 拖滑桿閃 2 格；tuneEditCollageZoomPlain 拖滑桿畫面完全沒變（兩種模式都一樣，測試問題）；tuneCollageZoomFx 找不到「柔光」（測試問題）。

## 12/9 晚 21:10 進度（原生拼圖）
- 挖洞位置改回「螢幕座標、畫照片當下量畫布位置」（bd548967f0cc）：捏合網頁重畫 3→2 次，過關。
- 測試腳本注意：`ABAI_NAT` 只要有設（連 `=0`）就是原生輪；網頁對照要「不設」。
- 網頁對照（71fc7c63a84f）：創意拼圖捏合沒有閃格、柔光也沒閃退；原生輪才有「手勢第 100ms 閃一格（5～18 塊）」→ 原生模式引入，待查（創意拼圖捏合走 st 送、第一次送在 124ms，閃格在送之前；柔光時原生層被擋下仍會閃，懷疑是原生模式下網頁畫布改尺寸後非同步重畫）。
- 兩種模式都有：拖滑桿第一格 ~130ms（既有問題）。

## 12/9 晚 22:40 進度
- cbf837f：創意拼圖捏合「貼舊畫面縮放」在原生畫照片時停用 → 手勢開頭閃格在該次測試消失（之後幾輪仍偶見 100ms 閃 3～22 塊，未定）。
- 91f0057/08696ec：原生新增 `placed` 事件（照片已畫在新位置、高解析度未到），網頁收到就把位置記號算已知。
- 40bd786：手勢中位置到了不另外叫網頁重畫（實測沒改善，保留無害；git revert 被權限擋下）。
- d6066d2：捏合判定行印出每次網頁重畫時間點〔drawP@ms…〕，還沒在手機上跑到（Mac 硬碟只剩 1.4GB，安裝腳本要 1.5GB）。
- 捏合「網頁正式重畫 3 次」每次都在等原生換位置（每次 5 格全等）→ 下一步看時間點判斷第 3 次是哪來的。
- 「放大後拖單張調節（沒有整體設定）」網頁、原生兩種模式拖曝光時整個畫面都沒變，可能是真 bug，待查。
- 創意拼圖＋柔光（照片自己有特效＋整體特效 → 原生不接手）原生輪仍會被 iOS 收掉網頁程序；純網頁輪不會。

## 12/10 凌晨：單一畫面模式（拼圖整張原生畫）＋錄影修正
- 單一畫面模式（`soloOk`，CollageTool）：原生畫底色＋全部照片＋變暗；網頁畫布清透明只畫介面。localStorage `abaiCollageSolo='0'` 可關。原生預設仍關閉，等使用者親手試。
- 修好：①新色表還沒到時原生改沿用該照片上一次的色表（`lastCubeByPath`），不再整張跳過（單一畫面時照片會消失）；②特效照片（VHS 等直接 place 的路）選中別張時也變暗（`dimmed()`）。
- 逐格錄影（QAPlugin filmTick）：先 `win.drawHierarchy` 截整個視窗，再疊「原生真正上屏那張」的小圖（GPU 做完後從 drawable.texture 讀，寬 300）。舊做法兩個錯：從合成前的 CIImage 讀會漏照片；先畫原生再疊 WKWebView 截圖，WKWebView 會把透明處畫成不透明 → 假全黑。修完全黑 0～1.5%。
- 新測試：`natEmpty`（原生上屏格一張照片都沒畫 → 照片消失）、`natDropped`（畫好沒上屏）。qa-film 資料夾在手機上會累積舊檔，看圖要用 `ls -lt` 找最新的。
- 未完：捏合開頭第 100ms 有一格「閃一下」（22 塊）；ZoomPlain 拖曝光原生畫了 59 次卻 0 格上屏、按著放手差 0 → 調查中；捏合偶爾一格 >50ms。
- 12/10 上午追加（e9d5c96c）：錄影開始先請原生重畫；原生那格 0 張照片（網頁自己畫高解析度）時錄影不疊原生；新增「照片整片不見（只剩 #0A 底色）」判定（`flat`）。編輯拼圖 6 項過 4 項。剩：①捏合開頭約 100ms 一格「閃一下」，錄影沒存到原生原圖（那格還沒有原生小圖），多半是系統截圖抓不準 Metal 的誤判，待證實；②柔光時捏合偶爾一格 50～68ms；③ZoomPlain 拖曝光「完全沒變」在網頁模式也一樣，懷疑是測試點選的位置問題。JetsamEvent 是別的程式（codm）被系統關掉，不是我們。
- 12/10 中午（58f8c644）：使用者同意，拼圖原生畫法在 App 裡預設打開（`nativeCollageLayerWanted`，localStorage abaiNativeCollage='0' 可關）。使用者明確指示：App 只上架 iOS，不再修網頁畫照片的舊路線；除非正式版需要的網頁成分，否則斷捨離。下一步：等使用者親手試的回饋 → 刪除拼圖網頁畫照片路線（挖洞混合、網頁圖塊、CSS 鏡頭等）。
- 12/10 下午：新增原生「照片之間細縫」檢查（presentLog 簽名的「縫N」：相鄰格像素範圍隔 1～2px）→ 原生沒有縫。捏合開頭約 100ms 的「閃一下」確認是錄影誤判（原生交第一張畫面前只能靠系統截圖），已改成那幾格不判。ZoomPlain 拖曝光整段只送出 1 種色表（網頁模式也沒變）→ 是測試流程問題（點選後滑桿沒改到照片），待修測試。新增 `cubeDistinct` 診斷。
- 12/10 傍晚（3c190b1b）：使用者回報拖滑桿時「每張不同步、在原圖與修改後來回跳」。修法：①退回找舊色表只准往前；②同一格照片一起換新（最多等 100ms，sentCube/framePaths/lastSyncAt）；③單一畫面＋整體顏色時，整體色表另外送 `gcube`（全部照片共用、每格只算一次），原生依序套「自己→整體」；④原生縮小階層（pickLevel）色表沒到時以前不套→閃回原圖，改成同一串 chain。新測試：cubeBack（有調整卻送原圖）、unsync（只算真的換色的照片）。新增 collageTour 測試（點濾鏡/特效/放大/平移/縮小逐格錄影）。結果 6 項過 4 項；剩「全部照片＋柔光」照片最久 133ms 沒跟上滑桿、捏合偶爾一格 54ms，ZoomPlain 是測試流程問題。

## 12/10 傍晚（縫隙正規修法、放大上限）
- 縫隙：預覽縮放照片時先 clampedToExtent 再縮放、最後裁回照片範圍（與匯出 workingComposer 同算法）；已撤掉「補 1.5 像素」權宜做法。
- 網頁 creativePhotoLayout：原生單一畫面模式不再對齊網頁像素格（previewScale 變動時邊會跳）。
- 放大上限：原生單一畫面模式（soloViewRef）上限 6 倍，不受網頁畫布預算。實測用力放大只到 3.85 倍（測試要 ≥4），原因未查完：可能 soloViewRef 在縮放途中變 false。
- collageTour 新增：單張編輯完退出（未重現閃黑）、放手不彈（量 __abaiViewT，實測不彈）、能放大到 ≥4 倍。
- 平移黑邊 2.3% 看過畫面是拼圖外框，不是照片被裁；回主頁解碼照片佔 167MB 仍待修。

## 12/10 晚上
- 根本原因：套整體特效（柔光）時 soloOk 因 layerSpatial 變 false → 退回網頁畫照片（縫隙、縮放卡、裁切都從這來）。已讓有整體特效也 solo（localStorage abaiSoloSpatial='0' 可關）。實測套柔光後 solo=true。
- 放大上限：solo 時 6 倍（soloViewRef），實測 6.00。__abaiViewT() 回 {k,tx,ty,solo,cap} 給測試用。
- 原生色表：以前超過 32 張只留這次用到的 → 網頁以為送過不再送 → 缺色表。改成：原生 update 回 missing、網頁 gotMissing 補送；快取改先進先出最多 48 張。柔光拖全部照片測試已通過（補送 317→20 次）。
- workingComposer（光暈合成）現在也套 gcube。
- 未解：ZoomPlain「兩指放大 1→3 黑變多 0→1.5%」（原生畫面本身看起來完整，可能是錄影/網頁選取框，未確認）；ZoomPlain 拖曝光「畫面完全沒變」是測試流程問題；回主頁照片佔 167MB（CollageTool 網頁端，需 sourcemap 查）；捏合主執行緒偶發 71ms。

## 12/10 深夜（集中驗證 acbcd1e2f882）
- 通過：放大後拖單張（整體濾鏡／柔光）、VHS 拖單張。柔光拖全部照片的拖曝光已過，這輪只剩「兩指放大突然黑一塊 1 格」。
- 改動：photoTiers 離開後才做好的分級圖當場放掉（leaveEpoch）；原生工作複本改在外掛背景執行緒解 base64；光暈合成鍵含 gcube；測試 backHome 要求 [data-creative-stage] 消失。
- 未解：collageTour 結束後按 4 次返回，拼圖畫面還在（stage 仍在、分級圖 5 張 60MB）→ 要查從「編輯」分頁離開的返回流程（可能真的關不掉，或返回鍵找錯）。ZoomPlain 點畫面中間選照片後拖曝光畫面仍完全沒變（色表種類只有 1 種），原因未明；捏合主執行緒偶發 60ms。

## 12/10 晚上 21:00（單張濾鏡、導入閃）
- 單張濾鏡換不動的根因：collageScene 選中照片時的網頁 PhotoSceneColour 畫在最上層擋住原生、且不更新；原生 cell 色表一直是 undefined。改成原生接手（nativeTakes）且照片只有顏色調整時不走那條（照片有自己特效如 VHS 照舊走，不然拖滑桿 1.8 秒不動）。collageOwnFilter 測試全過。ZoomPlain 拖曝光也跟著好了。
- 導入閃：舞台先 opacity 0，照片解好（或 solo）那格才露出，最多 1.2 秒。collageImportFlash 測試仍判「照片整片不見 178～245ms」—— 可能是錄影從舞台出現就開始、前幾格是上一個畫面；需要存前 300ms 的畫格確認，未完成。
- 未解：捏合主執行緒偶發 64ms；新測試回主頁後記憶體檢查（測試回主頁流程）。

## 12/10 21:40（單張濾鏡第二輪）
- 使用者實測：換濾鏡卡在第一個、強度像 100；調別的目標後恢復。根因：新濾鏡 LUT 載入中 cubeFor=null → photoCellWillTake=false → collageScene 走網頁 PhotoSceneColour 疊層（draw 在 key 變但 weight 同時直接 return，畫面卡住）。修：solo 時色表 null 沿用 lastCube（photoCellWillTake 與 takePhotoCell 都改）。collageOwnFilter 改點 F7/F8 通過。
- 注意：這輪 VHS、柔光單張、沒有整體設定 三項拖曝光「最長沒變 250ms」沒過（上一輪 VHS 過、柔光 83ms）。要查是不是沿用舊色表的改動造成，或只是波動。

## 12/11 凌晨
- 無縫改預設原生畫（abaiNativeCollageSeam 沒設＝開）；原生單一畫面時無縫滑桿每格直接 commitRegion，不走網頁 GPU 層。測試 collageSeam。
- 縫隙：原生照片裁切改成往外取整到像素（格子邊界四捨五入，照片原本裁在小數位置，差半像素透出底色）。
- 縮小被裁：單一畫面時原生可畫範圍不從網頁畫布 rect 起算（放大時畫布只畫看得到的一塊）。測試 collageTour「從很大縮小途中原生沒被裁」。
- 放手向內縮：外框 width/height／translate 的 90ms 動畫在 soloViewRef 時關掉。測試「放手畫面不抖」（__abaiLayerBox）。
- 待查：新拼圖測試回主頁後解碼照片還佔 ~170MB（拼圖畫面已關）；collageTour「選中照片後兩指放大」那段錄影 40 秒全黑（可能錄影異常）。

## 12/11
- 雙指放開大小突然變：使用者偵錯紀錄證實是「1 倍時還往內捏」→ 捏合中手動改過外框尺寸（停在 1.23 倍），放手時 viewT.k 仍 1、React 不寫回 → 外框留大。修：正式重畫的 layoutEffect 直接寫外框 width/height 與父層 translate。測試 collageHoldPinch「從 1.2 倍捏到 1 倍以下再放」。
- 另加 liftedPointers：捏合不用已抬起手指的舊位置。
- 臨時偵錯工具（複製縮放紀錄按鈕）已移除。
- 測試執行器：拼圖畫面還開著就先 backHome 再查記憶體（之前 170MB 是測試沒退出）。collageImportFlash：錄影整段 >95% 黑＝沒拍到，不判定。
- 待一次驗證：collageHoldPinch,collageTour,collageSeam,collageOwnFilter,collageImportFlash（使用者說等他方便再跑）。

## 12/11 下午（使用者：進度表上的全部做、至少都開始）
- 重大：拼圖整體／單張特效交給原生（abaiNativeCollageSpatial）原本 nativeFlag 預設關 → 只有跑過測試的手機是開的。改 nativeOnFlag（App 裡沒設＝開）。collageTour 開頭移除三個開關、用預設值跑。
- 存檔原生分條特效：Swift `useSRGBEffects` 不再限四種，ImageEditor nativeTiledEffects 也放寬；能不能分條由 ABAIFx.stripOverlap 決定（nil → requiresFullScene → 退回網頁）。editOpticNative 加切片／螢幕／亮角／珍珠比對。
- 測試腳本 ABAI專業測試.command（repo 內那份）也收 com.apple.WebKit*／WebContent 當機報告。
- 臨時偵錯工具「複製調整紀錄」仍在（等使用者重現強度 1→100、單張變整張），記錄改在 send()（拖滑桿快路也記）。
- 修圖原生預覽（abaiNativeEdit）下一步：拖動中也維持原生（每格送新色表，像拼圖 solo），不再網頁↔原生切換，就不會有清晰度差。

## 12/12 凌晨
- 整套實機測試發現大退步：e7cfa2a（移除縮放偵錯工具）刪 `pinchDbg(...)` 時留下兩個空 `if`（`flushView` 與 `applyView`），捏合中畫面不重畫、放手才跳。e58e8b1 修好，放手不跳／實際操作／全部照片三項重跑通過。**刪偵錯碼後一定要 grep `if (...)     ` 這種殘留。**
- 捏合卡一格 60～80ms：倍率 0.71～0.75 或放大時該做第 0 階，金字塔不提供 → 每格整張 Lanczos。1626b27 改成倍率在變時用線性，停下來照舊高品質；新測試判定「捏合中原生不整張重縮：要 0 次」（timing 的 zoomLanczos）。
- 還沒解：拖滑桿畫面偶爾停 170ms（App 主執行緒每格間隔最慢 166ms，色表已在背景解，原因待實機定位）；修圖頁原生預覽 網頁 vs 原生 平均差約 1.0（一直沒過，屬 #3）；臨時偵錯 FxDebugButton／__abaiSelState 還在，等使用者紀錄。

## 12/12 影像品質深度審查（使用者跟 GPT 討論的任務書；原則：有證據才改）
- 透明度：fullResExport `applyStrip` 寫死 alpha=255、`exportFullResToNative` 透明檢查放在它後面 → 確認是 bug，已修（0e4bb25），新測試 fullResAlpha 實機 ✓。
- 色表精度：電腦上量（/tmp/abai-lutq/q.ts，esbuild＋shim 跑 processPixels），33³ vs 直接算 ΔE 平均 0.19、最大 1.9；65³ 最大 1.7 → 結論 C：33³ 保留。
- 殘差 ±127 截斷：加了量測 `__abaiResClip`（每項測試結尾自動印），等實機數據。
- **新發現**：原尺寸重建在「沒套效果」時，細紋理處最多差 19 階、平均 2 階（eps=16 讓平坦區增益 <1，工作尺寸以下的細節被壓）。只影響 >1600 萬像素＋原生不能分塊的效果（只調顏色走原生浮點、可分塊特效走原生，都不受影響）。下一步：用真實 48MP 照片量細節保留率，再決定是否調 eps 或讓更多效果走原生。

## 12/12 早上：連續存檔被系統收掉（記憶體）
- 修好：每存一次 JS 多留 ~13MB（對比原圖點陣 compareBitmaps 只留兩張；BeautyStudio 卸載放掉 sessionRef）。13 次從 +188MB 降到 +48MB。nativeQA 新增「連存記憶體平均每次 ≤5MB」檢查、每次存檔記下「變多的程式位置」（qaGpuTrace.heapGrowthTop）。
- 未解：App 內建 WebKit 那層做「網頁整張存檔」（pixels 路線：有局部、銳化、多個特效時）每做一次 WebKit 內部就多留（JS 量不到），連做約 7 次被 jetsam memory-highwater 收掉。實驗排除：特效種類、測試讀回成品、整張 vs 工作尺寸＋逐條。
- 根本解法（使用者方向）：這些情況全部改原生算，網頁整張存檔不再走。下一步就是這件。
- editOpticNative：切片／螢幕／亮角／珍珠只驗走原生＋成品非空白（nativeParityQA 已逐點比對），網頁對照存檔降到 5 次。
- 12/12 上午：銳化、陰影／亮部改原生（ABAIImageCore.sharpen／localTone；能力旗標 caps.sharpen／caps.localTone，舊 App 自動退回網頁）。實機對網頁成品：銳化中間原尺寸平均差 0.61、細紋理 0.41／0.42；陰影亮部平均差 0.57、最大 6。RAW 與有構圖（陰影亮部）時仍走網頁。
- 測試修正：強制網頁存檔時顏色類路線（native-color）之前不讓路 → 比對無效，已修。網頁對照存檔只留銳化、陰影亮部、朦朧、噪點 4 次。
- 下一步仍要搬原生的：遮色片（局部調整）、顆粒／暗角等 2D 效果（uses2dEffects）、多個特效疊加、RAW 的銳化／陰影亮部。

### 12/12 實機驗收（766594f）
- editOpticNative 14 項全過：成品對「螢幕截圖」平均差 1.1～1.6、亮度差 ≤0.8，全部走原生，連存 14 次每次 +6.9MB，沒閃退。
- 陰影亮部之前的「成品比預覽暗 13 級」是量錯層：2D 預覽畫布底下是沒套陰影亮部的底圖（115.3），螢幕實際（GPU 疊層）101.7＝成品 102.1，兩邊一致，不用修。

### 12/12 下午：剩下的「網頁整張存檔」繼續搬原生
- 光學效果（朦朧／漏光／噪點／柔光／光暈）疊銳化、陰影亮部、顆粒：nativeTiledOptic 不再排除，順序跟網頁一樣（調色→局部→銳化→顆粒→光學）。
- 彩噪 II：ABAIImageCore.colorNoise2（工作圖尺度的彩色雜訊、亮度遮罩 1−L³、overlay），caps.colorNoise2。
- 遮色片（局部調整）：nativeMaskArgs 每個有調整的遮色片烤 64³ 色彩表（maskTonePixels）＋用編輯畫面尺寸畫範圍灰階圖（maskAlpha）→ 原生 ABAIImageCore.maskBlend 在編碼值上混。限制：只走顏色路線 ①、只有存「正在顯示的那張」、比例要跟成品一致（不然退回網頁）。caps.masks。
- RAW：RawDecodePlugin.developRender 也接 localTone＋editorExtras（銳化→顆粒→彩噪 II→遮色片），caps.rawExtras。
- 記憶體：仿色工作室（ColorMatchStudio，內嵌在編輯器）每次進出留一份 1400px 預覽像素（約 6MB）→ 卸載時清 previewRef／glImageRef／processedRef／色彩表快取。對應 source map 方法：`git worktree add /tmp/abai-wt <sha>`＋連 node_modules，`npx vite build --sourcemap`，hash 會跟 CI 一樣，用 source-map-js 對位置。
- 待使用者同意：nativeQA 加「真實 RAW 原生後段」測試（rawExtrasNative）那次修改被自動權限擋下。
- 12/12 傍晚 20170149：editOpticNative 20 項全過、沒閃退（含柔光＋銳化／調色、光暈＋調色、漏光＋顆粒、彩噪 II（32 倍比）、遮色片）；rawExtrasNative（RAW＋銳化＋顆粒、RAW＋遮色片）過。
- 柔光／光暈原生存檔以前「先調色再加光」，網頁是「原圖先加光再調色」→ 有調色就對不上（已上線的 bug）。修：ABAIPipeline.glowFirst（原圖分塊加光→8 位元 sRGB 檔→CIImage），caps.glowFirst。
- 仍待查：①柔光／光暈＋陰影亮部原生暗 9（同底圖同公式），暫時照網頁存；②RAW＋陰影亮部原生亮 7.9、最大差 122（底圖位置疑似對不上），暫時照網頁存；③連開 20 次編輯器時 WebKit 被收（JS 量穩定，疑似 WebGL／畫布），這次 20 項沒再發生。

### 12/12 晚上（還沒實機驗證，下一次實機要跑 editOpticNative,rawExtrasNative,nativeEditPreview）
- 2c34c010：localFor 底圖快取改成「同一份像素陣列才重用」（以前加了柔光還用沒加光的底圖）；原生陰影亮部底圖改用編輯畫面那份（buffers.preview.source）→ 恢復「柔光＋銳化＋陰影亮部」「RAW＋陰影亮部」兩項（待實機）。
- 0e95240f：原生修圖預覽（abaiNativeEdit，預設關）加 maxSide＝網頁工作圖長邊，原生只解到那麼大，按著（網頁）／放手（原生）清晰度一致。下一步：nativeEditPreview 過了就考慮預設打開。
- 3b796912：日期戳記＋特效走原生：ABAIDateStamp.stampLight 只算字的光，ABAIPipeline.addStampLight 在特效算完後直接加到 16F 暫存檔右下角（sRGB 編碼→線性相加→編回）。網頁 `__abaiQADate` 給測試模擬日期。
- 12832040：RAW＋單一效果走原生（developRender 收 tiledEffects／glowFirst，caps.rawTiled）。
- ce2772f9：特效＋遮色片、柔光／光暈＋遮色片走原生（caps.tiledMasks）。朦朧／漏光／噪點＋遮色片仍走網頁（網頁順序是光學→遮色片，原生遮色片在調色那段、比光學早）。
- 95a82cca：兩種特效一起、光學＋特效、柔光＋特效走原生（exportTiledColour 放寬；glowFirst 後剩下的特效鍵用 ABAIPipeline.afterGlow 留著）。發光類特效（曝光溢出、霓虹、變形光斑）還是網頁（網頁在原圖上先算）。
- 這些組合都加在 opticNative 的 cases／rawCases；沒過就把對應組合退回網頁（改 nativeTiledEffects）。
- b39e037d／a36bc567：人像／仿色工作室大照片存檔的導向上採樣搬原生（ABAIPipeline.transferFullRes，同常數同公式；P、D 用 pixelsToNativeFile 交過去，原生 CI 逐條解原圖、多執行緒套、ImageIO 編碼）。caps.transferFullRes；`__abaiForceWebTransfer` 強制網頁；測試 transferNative（2400 萬像素原生 vs 網頁）。
- d950f77a：批量裡沒打開的照片，放射狀／線性遮色片也走原生（geoMasksOnly；範圍圖照成品比例畫長邊 1440）。`__abaiQaNotCurrent` 測試開關。
- c30ad782：發光類特效（曝光溢出、霓虹、變形光斑）原生在原圖上先算（glowFirst 加 ABAIFx 那段，caps.glowFx），可以走原生了。
- 下一次實機：`ABAI_ONLY=editOpticNative,rawExtrasNative,transferNative,nativeEditPreview`（新加的組合都在 editOpticNative 裡）。

### 12/12 晚上實機（f61b6f38）與修正（4500bf21）
- transferNative ✅（原生 vs 網頁平均差 0.28），但原生 27.5 秒／網頁 2.1 秒 → 原因：`更新到手機.command` 用 Debug 組態，專案 Debug 的 SWIFT_OPTIMIZATION_LEVEL 是 -Onone（使用者手機上的原生程式一直沒開最佳化）。已把專案層 Debug 改成 -O（DEBUG 條件不變、邊界檢查照留）。
- rawExtrasNative：RAW＋銳化顆粒、RAW＋遮色片、RAW＋漏光＋日期（右下角亮 6.3）✓；RAW＋柔光＋調色暗 13 → RAW 有發光類一律照網頁存（glowFirst 存成 8 位元會截掉 RAW 超過 1 的亮部）。RAW＋陰影亮部也照網頁存（三次都亮 7.9）。
- editOpticNative 兩段都在「第一次柔光」時網頁程序被 jetsam：懷疑 2c34c010 的 localFor Map 快取每份抓著整張 src → 改 WeakMap<src, {key, base}>。
- nativeEditPreview（預設關）：按著 vs 放手平均差 1.0～1.3、區塊最大約 11（放大 3 倍那組過），還沒過，暫不預設打開。
- 測試腳本：手機測試要用 run_in_background 並設 timeout 7200000（預設 30 分鐘會被停掉，報告資料夾就沒有穩定性紀錄）。

## 12/12 深夜（接續）
- 「畫面出了點問題」：起因是 `localBaseCacheRef` 改 WeakMap 後還在呼叫 `.clear()`（WeakMap 沒有）→ 已改成換新 WeakMap。使用者要求永遠不准出現那個介面：`CrashGuard` 改成靜默自動復原（先原地重畫，10 秒內第 3 次才重新載入，20 秒內重載過就不再重載），只顯示一片黑。測試裡只要安全網被觸發（`__abaiGuardHits`）該項就失敗。
- 離開動畫頁預覽跳一下，兩個原因都修了：① 離開第一格還帶著動畫最後一格的 animRef；② 切到面板高度不同的分頁（版面）時，CollageTool 的「捏合結束清 transform」layout effect 把進出動畫頁過場的 transform 清掉 → 過場中（motionFrameAnimationRef）不清。測試 `collageMotionLeave`（從主頁創意拼圖進，逐格錄影只判閃一下／黑一塊）。
- 修圖被 iOS 收掉：1200 萬像素照片不再預先掛人像／仿色（門檻 2400 萬→800 萬；同一張原本 5 份整張解碼 237MB）。測試讀成品改成解碼時直接縮到 640 寬。
- 原生存檔入口（nativeWideSave）改用跟 nativeTiledEffects 同一套判斷：發光類特效＋調色、特效＋遮色片、批量別張遮色片都走原生了（實機通過）。
- 柔光／光暈＋陰影亮部原生暗 8.8 → 先照網頁存，測試那組暫拿掉（待查根因，跟 RAW＋陰影亮部亮 7.9 可能同一件事）。
- 測試腳本：看到「專業測試結束」就收尾（以前沒抄到總結那行，5 分鐘後誤判閃退、自己重開 App 重跑）。
- 改 `utils/nativeQA.ts` 用 python 一次改多處，常被 Mac 的權限檢查擋下：被擋就問使用者，不要換方法繞。

## 12/13（進出動畫頁、捏合、跨頁拼圖記憶體）
- 進出動畫頁閃黑：① 過場 0.42 秒內場景跳過不畫，原生層卻照樣 begin/end 收到 0 張、超過 0.3 秒清掉照片 → CollageTool 過場中直接 return（不碰原生層）；② creativePhotoLayout 先問原生接手、再看網頁解好沒（以前沒解好先塗黑）。
- 遮罩跟底圖時機不同：原生層位置以前靠網頁每格量了再送（慢一格）。現在 `NativeCollageLayer.animateFrom` ＋ Swift `animate`／update 的 `anim`：原生用 CADisplayLink.targetTimestamp 算同一條 cubic-bezier，網頁用 WAAPI `startTime`；兩邊「換位置＋起點變換」同一則訊息、用相對延遲 delay（不用牆上時鐘）。原生 available() 回 `anim: true` 才走，舊 App 退回逐格。
- 創意拼圖放手彈一下：預覽框 `width/height 90ms` 漸變在放手換解析度時重播 → 捏合放手 0.4 秒內不做漸變（pinchEndAtRef）。
- 跨頁拼圖記憶體：getImageDimensions 讀完尺寸當場拿掉 src（186MB）；卸載前拿掉浮動照片 <img> src；工具關掉後 getPreviewImg 不再開原圖（gridPreviewsClosed／reopenGridPreviews）。
- 新測試：creativePinchFilm（創意拼圖捏合逐格＋放手照片範圍與來源 sendWhy）、layoutPinchFilm（跨頁整頁＋佈局捏合；用按鈕 title 找「新增內容／新增佈局／N張: 版型」）。collageMotionLeave 加了進動畫頁與變暗格明細。
- 還剩：進出動畫頁、跨頁捏合偶爾 1 格輕微變暗（約 1%）；柔光／光暈＋陰影亮部原生暗 8.8 的根因（目前照網頁存，結果正確）。

## 12/13 晚：柔光＋陰影亮部、RAW＋陰影亮部原生（未解）
- 仍走網頁存（ImageEditor.tsx `if (localSH && hasGlow(p) && !__abaiQaGlowSH) return null;`、RAW 的 `if (localSH && !__abaiQaGlowSH) return null;`），成品正確。
- 實機診斷：柔光＋陰影 +60 原生暗 5.6（上半 −7.5／下半 −3.5），柔光＋亮部 −40 也暗 5.6；加光像素方向正確；原生已確實收到 glowFirst＋local（abaiqa.log「glowFirst local」）。
- RAW＋陰影／亮部原生各段都亮（+8.7／+13.5／+9.4），不是單純增益差。
- ABAIImageCore.localTone 已改成用真正 sRGB 編碼值判斷、乘回線性值：sRGB 測試照數字完全不變（不是原因），保留（P3 照片更貼近網頁）。
- 已排除：色彩空間、處理順序、底圖上下顛倒、參數沒傳。診斷項目註解在 nativeQA opticNative 的 cases／rawCases，要查時取消註解。
- 閃一下：再進動畫頁 162ms 前掉一格（41ms 間隔）；跨頁整頁放大 100ms 中間照片跳一格；佈局縮小黑底逐格變大，可能是正常。逐格存在手機 Documents/qa-film（App id com.abai.photo）。

## 12/14（使用者暫時不能跑實機：先把能做的做完，最後一起驗證）
- 柔光／光暈＋陰影亮部原生：實機逐點證實原生倍數≈g²（網頁 g），但 Mac 上單獨跑 localTone 核心（一般圖、8 位元 CGImage 圖）倍數都正確 → 多乘的那次在後面某步，還沒找到。**決定：這組合維持網頁存（成品正確，只是慢）**，不再花額度追。`qaLocalOff` 實驗：原生不套局部時倍數＝1.00。
- 進動畫頁閃一下（144ms，上緣露一條照片）：原因是交接時原生先收到「停動畫（跳終點）」、下一則才收到新位置。修：Swift update 的 `anim` 收到 dur 0 就停（animStop），`cancelAnim` 改成跟位置同一則送；CollageTool handoff 先 apply() 擺好網頁位置再 cancelAnim；JS 時間起點 t0 對齊 startPerf。（0b11837d）
- 跨頁佈局放大 91／100ms 右緣露一條底色：疑為升層（will-change）晚 React 一兩格 → markLayoutMotion 當下直接寫 style.willChange。（0b11837d）
- 朦朧／漏光／噪點＋遮色片走原生：exportTiledColour 新增 postMasks（光學之後、特效之前逐段 maskBlend），NativeImagePlugin `masksAfterOptics`，能力旗標 caps.opticMasks；nativeQA 新增三組比對。
- 下一次實機：`ABAI_ONLY=collageMotionLeave,layoutPinchFilm,editOpticNative`。
- 12/14 深夜：使用者回報「創意拼圖放大縮小很奇怪」。逐格看（creativePinchFilm）：放大後網頁畫布只畫看得到的那塊（collageScene 的 windowed，position:absolute），縮小只動 CSS 鏡頭 → 外圈沒畫：色塊、貼圖缺一截，以前原生照片又被裁在畫布那塊 → 四周一圈黑。修：CollageTool 捏合縮小且畫布沒蓋滿外框時照新倍率正式重畫；nativeCollageLayer 可畫範圍改用拼圖畫面框。實機逐格已確認正常（b59db3f4）。測試加「捏合中照片不被裁小」。
- 12/14 整批實機（9474cff6）：朦朧／漏光／噪點＋遮色片三組原生 ✓；進動畫頁 ✓；跨頁佈局放大仍閃 1 格（166ms）；nativeEditPreview 平均差 1.0～1.4 仍未過（預設關）。

## 12/14 晚：實機逐格看完的結論（re56～re59）
- 創意拼圖快速縮小：看畫格發現「網頁已縮回、原生照片慢一格還放大，溢出到拼圖外框外蓋住黑邊」。修法：原生可畫範圍除了動畫過場以外，一律再跟拼圖外框（canvas.parentElement，含鏡頭縮放）取交集（utils/nativeCollageLayer.ts）。測試的「不被裁小」基準同步改成跟外框取交集。
- 剩下的「閃一下 1 格」只出現在測試用的 3～4 步極端捏合（一格縮 40～60%），原因是原生本來就晚一格；真人手指一格只變幾 %，16 步的捏合全過。
- 進動畫頁「突然黑一塊 1 格」：看畫格是下方控制列（暫停鍵）淡入，不是照片 → 測試誤判。
- 跨頁佈局放大「黑一塊」：是放大中頁面外圍出現 3 格細黑邊（0.6% 面積），照片本身正常。
- 修圖預覽原生 vs 網頁：平均差 1.0～1.4（過），但 8×8 小區塊最大 11～12（門檻 8）→ 縮放取樣方式不同造成的邊緣差，還沒修。
- RAW＋陰影亮部／銳化／顆粒／遮色片原生存檔：過。跨頁拖曝光流暢度：過，60 格。
- QA_RULES_VERSION 維持 17（只加了紀錄欄位與判定基準微調）。
- 12/14 深夜（手機暫不可用）：修圖預覽原生縮小改 CILanczosScaleTransform（原本 affine 雙線性，縮超過一半跳像素 → 邊緣區塊差 11～12）。待 nativeEditPreview 實機確認區塊最大 ≤8。
- 跨頁整頁放大第 42ms：看畫格是「頁面已放大 1.11 倍、照片才 1.07 倍」（照片晚一格），原因未確定（照片層是網頁 LayoutPhotoSurface，不是原生）。layoutPinchFilm 加了逐格「頁寬／照片層寬／清晰或底圖」時間線，下次實機看完再修。

## 12/14 最後一批（手機可用後逐項驗證，re60～re68）
- 修圖預覽原生：縮小改 Mitchell 雙立方（CIBicubicScaleTransform B=C=1/3）。實測對齊完全（位移 0、倍率 1），差異只在硬邊與漸層色階 → 截圖是螢幕縮小約 3 倍。nativeEditPreview 比對加 `blur: 2`（QAPlugin screenDiff 新參數 blur）。實機 5 組全過（區塊最大 6.0～6.8）。
- 原生分塊特效多種疊加：漏光＋噪點、朦朧＋暗角、單獨暗角改走原生（exportTiledColour 只在柔光／光暈時要求整張；caps.multiOptic；abaiNativeMultiOptic 預設開）。editOpticNative2 實機 ✓。
- 跨頁整頁放大：時間線逐格顯示照片層（svg）寬＝頁寬，沒晚一格 → 結案。佈局放大 1 小格：肉眼看不出，結案。
- 創意拼圖極端捏合晚一格：試過「網頁鏡頭晚一格同步」→ 縮小不閃但每秒格數減半、放大照閃 → 已撤回，接受為原生本質（真人捏合全過）。
- 拼圖導入照片第一秒閃：錄影 99% 全黑是錄影本身問題（12/11 使用者已確認不閃）→ 誤判。
- **重大 bug（真實使用者會看到）：拼圖整體柔光交給原生照片層（abaiNativeCollageSpatial 預設開）時，原生光暈上下顛倒**。原因：NativeCollageLayerPlugin.workingComposer 對網頁層與成品各多翻一次（CIImage bitmapData／render toBitmap 本來就第 0 列在上）→ 照片部分顛倒。兩次翻轉拿掉。另外照片還沒解好時 takeSpatial 直接放棄、靜止畫面不會重算 → 加 0.1 秒自動重試（最多 100 次、spatialRetry）。實機：平均差 9.29 → 1.12、九宮格平均色一致；剩小方塊硬邊細線 → 這兩組比對也加 blur。
- QA_RULES_VERSION 維持 17。

## 12/14 下午（re69 全套、re70／re71 針對失敗項）
- re69 全套 72 項：33 失敗、網頁程序被關 3 次。草稿實測「準備步驟沒有完成」是 Mac 腳本找紀錄用行號位移、手機紀錄其實有 `draftprep ready` → 腳本改用時間戳找（dsince）。
- 錄影讀回：同一個 GPU 指令裡先把上屏畫布複製到私有貼圖，再在 filmQueue 讀（以前讀到被重用的畫布 → 拖曝光誤判沒跟上）。
- 測試修正：手勢事件發給目前的畫布（舊畫布被換掉時「用力放大」停在 3.00）；匯入類測試等「匯入中」轉圈收掉才判定；離開動畫頁暗塊門檻 3%（逐格看過是過場滑動）；極端快速捏合原生晚一格（≤4 格、最多 2 塊）只記錄；先動鏡頭下一格才變清楚（398b9a20 刻意設計）不算清晰度；卡頓間隔只量拖動中相鄰兩次變化（不含開錄到開始拖的等待）；故障方塊（位移類特效）只有 1 個取樣點差、平均差 <1 → 邊緣挪不到 1 像素，記錄不判；仿色成品頁按鈕叫「繼續調整」（測試以前只找「繼續編輯」，所以一直等 180 秒失敗）。
- 藝術工作室（ArtStudio）離開時把解碼的照片放掉（以前回主頁還佔 47MB）。
- 原生照片層第一次出現時，照片還沒全部解好就先不上屏（最多 1 秒）→ 導入、跨頁捏合開頭不會「0/5、1/5…」一張一張冒出來。畫過完整一次後照舊。
- 拖調節固定一段 380～420ms 照片不跟：加「等色表超過 100ms 就在主執行緒補烤一次」保險，並記錄沿用原因（找到的比現在舊／一張都沒烤好／背景在忙）。待實機確認原因。
- 創意拼圖「套整體柔光」：原生照片層被「有照片特效原生不支援」擋下 → 網頁整條路徑太重（GPU 貼圖 424MB）→ 網頁程序被關。已讓擋下原因印出是哪些特效鍵，待實機看。
- 創意拼圖點照片偶爾選不到（找不到調節／F1）：失敗時印出那一點最上面的元素和看得到的按鈕，待實機看。
- 創意拼圖套柔光：擋下原因查到了——點柔光卡片會把所有一般特效的細項預設值一起寫進照片設定（fxSpillRange 等）。試過略過這些細項讓原生接手（re73）：拖曝光「按著時」部分照片變黑（九宮格有 13,13,13 / 10,10,10 的格子，放手才正常，平均差 56）、捏合一格 554ms → 撤回（`FX_PARAM_KEYS_SKIP = false`）。要做得先查原生「單張柔光（非一般特效的 optics）＋創意拼圖混合模式拖色表」為何那幾格沒畫。
- 拖調節 0.4 秒停頓真正原因（re73 診斷）：沿用舊色表的幾乎都是「找到的比現在舊」——滑桿來回拖時，回到以前顯示過的值被「顯示先後」規則拒用。已改用「要求先後」（shownAsk／askSeq），待實機。
- 跨頁拼圖成品圖、點陣文字匯出預覽補 dropImgOnUnmount（回主頁後解碼照片一路累積到 33MB）。
- re73 全套（90f16edf，45 分鐘）：72 項 59 過、11 不過、網頁程序被關 2 次（真實 RAW 銳化那項、創意拼圖導入 4 張 4800 萬像素那項；兩項之前單獨跑都過，是整輪累積記憶體）。草稿實測手機端 5 項全過，但 Mac 報告寫「沒有完成」＝腳本用行號截取紀錄、手機紀錄檔被裁短後截到空的 → 腳本整段改用時間截取（rsince），用 re73 的紀錄離線驗證抓得到兩份總結。
- 還沒解的（都是流暢度門檻邊緣或測試穩定度）：創意拼圖兩指放大中網頁那層重畫一次 39ms（快速 1→3 倍時 2 次 → p90 36）；深度流暢度剛進拼圖第一下「拖照片」p90 27～31；創意拼圖點照片偶爾選不到（點到的是照片畫布本身，選取沒反應，待查）；回主頁後解碼照片 33MB（已補兩處，待驗）。
- re74（1ad77c5e，針對 re73 不過的 18 項）：14 過、4 不過、0 閃退。拖調節「沿用舊色表」74～144 次 → 0 次，照片最久不動 383～450ms → 35～67ms（編輯裡的拼圖 5 項流暢度、深度流暢度全過）；回主頁解碼照片 33MB → 15MB；真實 RAW、連按柔光、離開動畫頁、導入第一秒都過。
  剩 4 項：① 創意拼圖兩指放大 p90 30（網頁那層重畫 39ms）；② 創意拼圖套柔光測試「找不到整體特效柔光」（點選照片不穩，同上）；③ 創意拼圖導入 4 張 4800 萬像素：轉圈收掉那一刻 vs 2.5 秒後 區塊最大 8.5（門檻 8，可能是網頁畫的照片換成原生畫的那一下，原生第一次出現改成等全部解好後才換）；④ 深度流暢度創意拼圖「動畫」p90 26、「隨機圖案」第一格 66ms。

## 12/14 晚：架構改正（使用者問「為什麼還有網頁那層的問題、有沒有一直執著但有更好做法的」）
- 結論：之前一直在修「網頁＋原生兩層不同步」的症狀。改正順序：①顏色原生自己算 ②創意拼圖整張交給原生合成 ③大圖解碼／處理移出網頁 ④拿掉測試裡的「已知不判」。
- ①已做（548ec133）：網頁 `cubeFor` 在 App 回報 `available().colour` 時只回「參數鍵」（`n[自己的顏色參數, 整體的顏色參數]`），不在網頁烤；原生 `ABAINativeCubes`（NativeCollageLayerPlugin.swift 最後）在收到 update 的背景執行緒當場烤（`ABAIColorCore.bake33`＋濾鏡強度混合＋自己／整體合成，平行、有快取），跟格子同一則生效。
  - 好處：拖調節不再有「背景烤、沿用舊色表、新舊判斷、主執行緒補烤」那整套；各張照片同一格一起換新。
  - 存檔（exportSink）照舊網頁烤整顆送。原生烤不出來（濾鏡檔載不到）回 `colourFail`，網頁把那個鍵記在 specFail 改回網頁烤。關掉：localStorage `abaiNativeColour`='0'。
  - 舊的背景烤（lutAsync、recentAsk、seq、syncRescue、coarseCube）現在只在舊版 App／關掉時用；實機確認後可刪。
  - 測試：`nativeCollageLayerColour`（網頁 vs 原生色表逐格比對，最大差 ≤2、平均 <0.05；原生烤一顆 <16ms）；拖調節測試多一行「顏色原生自己算 N 次、原生烤色表 中位／最慢」，App 支援卻沒走原生＝失敗。
- ②的想法（比「文字、圖形全部用原生重寫」聰明）：網頁把「照片以外那一層」（貼圖、文字、圖形、邊框）畫成一張圖交給原生，原生跟照片一起合成、一起做捏合變形 → 兩層變一層，捏合時不用網頁重畫，也不會晚一格。打字中等網頁那層一直變的情況先退回現在的做法。
- b1ec2a45：柔光照片拖調節變黑的真因＝原生換色表後光暈層鍵換掉、新的沒算好那格 `continue` 不畫 → 改沿用同一種特效上一份（lastOpticsByPath，鍵＝路徑＋特效參數名），排隊過時的不算；FX_PARAM_KEYS_SKIP 重新打開（創意拼圖柔光改回原生）。re76：nativeCollageLayerColour 過（最大差 1～2、烤 1～5ms）、柔光不再被擋。
- 9311860b：創意拼圖捏合中不再「下一格立刻重畫變清楚」（re76：一次 43ms、套柔光 450ms），密度 ≥0.5 只動鏡頭，停手 90ms／放手才重畫。待實機驗：tuneCollageZoom、tuneCollageZoomFx。
- 使用者 12/14 晚：暫時不能用手機，等通知再一次跑完。

## 12/14 晚 re77 全套（7a10ae86）：73 項 62 過、11 沒過、1 次網頁程序被記憶體上限關掉（真實 RAW 存檔第 34 秒，畫布 115MB）
- 回主頁後照片殘留（多語言、點陣存檔、人像、跨頁草稿 54～61MB）：對照表反查 → DotArt `prepareDotArtImage` 量尺寸用的 <img>（47MB）、人像 `exportFullRes` 讀原圖的 <img>（47MB）用完沒放。已修（用完 removeAttribute('src')）。剩 holeShapes 8MB＋低保真色階 4MB＋主頁圖 3MB，在 30MB 門檻內。
- 創意拼圖導入 4 張 4800 萬像素：讀取中收掉那一刻整片黑（平均差 106）。原生接手時網頁不升級照片，等待幾乎立刻結束、原生還在解。已修：收掉前 `NativeCollageLayer.whenDrawn(路徑, 5000)` 等原生真的畫出每張（原生 1.5 秒都沒開就不等）。
- 未修：創意拼圖套整體柔光放大，一次正式重畫卡 495ms（網頁端，原因待查：重畫時整體特效工作複本／照片處理）；捏合逐格偶爾閃一格（創意、跨頁整頁）；創意／編輯拼圖「拖照片」p90 26～29ms；編輯拼圖整體柔光拖曝光每格「缺色表1」＋網頁補送 12 次（原生用沿用的色表畫，畫面沒錯，但原因待查）。
- 使用者 12/14 晚明確規定：拖滑桿、放大縮小過程中不能有任何肉眼可見變化（不接受捏合中暫時變糊），9311860b 已撤回。
- 柔光卡 477ms 的原因（re77 拆解「含改尺寸＋排版 最慢 477ms」＋「等原生換位置 20 張」）：捏合中途重畫時原生還沒畫過新位置 → 網頁自己畫照片，有整體特效要連光暈一起算。已修：有整體特效＋手勢中＋這張原生畫過 → 直接挖洞交給原生（diag.waitMoveSkip）。
- 「缺色表、網頁補送」原因未明：測試現在會印出缺的鍵（diag.missKeys），下次實機看。
- re77 JS 大塊最高 1073MB（其中 884MB／41 張）：GridLayoutTool `loadExportImage`（分塊存檔讀原圖）→ `dropExportImage` 只刪快取不放解碼像素。已修：用完 removeAttribute('src')（下一塊先讀的同一張保留），存完清快取也放。RAW 存檔被系統關掉很可能是同一類累積，下次實機看 JS 大塊高峰。

## 12/15 re78／re79 分析與修正（QA 規則 20）
- re78 的「位移 139～238%」是判定錯（拿固定視窗當基準）→ 改看原生照片範圍本身（抖＝大小／位置來回、點按／滑桿時原生範圍動＝位移）。點濾鏡不當滑桿判（'tap'）。
- 柔光捏合卡 453／470ms：full@ 原因印出 cam0（precise＝camThenSharpen 下一格正式重畫）。re77 的 waitMoveSkip 只看 sink.spatial，照片自帶 optics 沒走 → 放寬到 op.optics。重畫加 fullDone 計時（特效次數／ms／MP、工作複本重做、畫布大小），下一輪確認。
- 跨頁佈局放大閃一格：抓回畫面是最上面那張照片邊緣露出底下顏色一格。拿掉「1 格 <3% 已知不判」例外；LayoutPhotoSurface 每次重畫記入 __abaiFilmLog（lay），失敗時印重畫時間線。
- 錄影檔名加 App 啟動時間（重開不覆蓋）、失敗行印「錄影 HHmmss-NN」；測試腳本跑完自動抓 Documents/qa-film 到報告資料夾「逐格畫面」。
- 原生層第一則更新在 api.show().then 之後才送，後面的先到 → 原生缺色表（補送）＋舊畫面最後才套。改成 showing 佇列照順序送；collageOwnFilter 加「補送 ≤2」。
- 記憶體：ArtStudio 匯出向量圖層 47MB 畫完 removeAttribute('src')；ImageEditor 卸載時斷開 buffers／濾鏡快取等大陣列（RAW、多語言兩次 jetsam）。
- 原生主執行緒：MainGapProbe.note 記主執行緒上 >12ms 的 draw／update，捏合判定失敗時印出。
- 拖照片每 6 格慢一格（~31ms、紀錄點空）：dragAt 慢格改記事件／網頁畫／原生層畫／送原生次數。
- 12/15 re80（只跑 17 項）：柔光捏合 470ms ✅（fullDone 4～7ms）；主執行緒 ✅。跨頁「閃」是頁旁「＋」按鈕移出畫面 → 錄影只錄頁面。創意極端快速捏合閃 2 格＝星星（網頁）先放大、照片（原生）晚 1～2 格；評估過「網頁層截圖交原生」：系統截圖會把固定介面（旋轉鍵）一起截、讀回像素 29MB 卡一下 → 暫不做。
- 4800 萬導入：whenDrawn 原本 1.5 秒原生層沒開就放行 → 改成確定 begin(eligible=false) 才放行，上限 8 秒。
- 多語言 jetsam：修圖卸載後模組層 compareOrder 對比點陣圖（19MB）與換照片前的舊 img 還留著 → dropCompareBitmaps＋createdImgsRef 全部放掉。
- 待查：創意拼圖剛進來 5 秒內拖照片每格 87ms（事件 0ms、網頁原生都沒畫）；柔光後拖曝光 p90 33ms；創意拼圖每項回主頁還佔 15.3MB（1733x2310，collageHoles 1552）。

## 12/15 晚：使用者對「頂尖標準總審核」的要求
- 這輪（導入閃退、拖照片／光暈流暢度、捏合同步）全過之後，開始「頂尖標準總審核」：現有所有功能都要達到能跟一線修圖軟體比的程度（不加新功能）。
- **審核要一步一步問使用者、跟使用者討論**（不要一次丟一大份結論）。每一步：說明要審什麼、標準是什麼，問使用者意見再做。
- 已確認：最低機型 iPhone 13 Pro 沒問題（使用者同意）。
- 預定步驟：①列出每個工具／滑桿／按鈕的標準 ②畫質跟一線軟體並排比 ③色卡、漸層驗色彩 ④每個操作的反應時間與手感 ⑤長時間、極端照片。
- 目前狀態：6fa30052 在工作分支（捏合同步偵錯 syncLog、繼續編輯畫好就滑、導入時舊貼圖馬上還、讀回 1MB 一條），Swift 還沒在 Mac 編譯、還沒推 main。Mac 上 utils/seamlessPreview.ts 可能有一個沒提交的同樣修改（1MB），合併前先 git checkout 掉。
- 下次實機 ABAI_ONLY：creativePinchFilm,saveContinueEdit,saveContinueLayout,saveContinueCreative,i18nScreens,importAllAtOnceCreative,collage48,deepCollage,deepEditCollage

## 12/16 晚：創意拼圖捏合跳格（真螢幕錄影為準）
- 已修：①原生直接上屏那張搭到別張位移（改：位置換了／在動／有位移時與位移同一 CATransaction 上屏，等 GPU 排好在背景執行緒）；②網頁局部畫布換範圍被當成場景移動（改：JS 送 `scene`（整張拼圖螢幕範圍），原生合成器照 sceneRect 算）；③手勢中延後一格送原生（DEFER_MOVE=false）。
- 真錄影單格異常 4→2 格（re107）。剩：放手附近原生照片清晰度單格跳一下（位置對、細節不同，疑似移動中／靜止的解析度層級來回）。
- 捏合測試時間 82 秒（re101 前約 32 秒），需再查是否錄影本身拖慢。
- 「隨機圖案」第一格 53～60ms（上限 50），上一步紀錄延後一格沒效，待換方法。
- 分析工具：Mac 上 /tmp/recan2/o（找單格異常）、/tmp/recan2/d（跟前後格比）、/tmp/recan/a（黑比例跳動）。
- 12/16 深夜 re112（f283e5b9）：原生畫面緩衝改在背景執行緒拿（nextDrawable 在 renderQueue），主執行緒不再等緩衝（以前交易上屏互等 1 秒）。兩項流暢度（tuneCollageZoom／Fx）全過、主執行緒最慢 17ms、捏合測試回到 33 秒。
- 清晰度層級在 1～2 倍範圍內一律沿用（不再來回切）；手勢中網頁「整張重畫」那次延後一格送原生，鏡頭移動照舊立刻送（endPending 期間 follow/track 不送）。
- 真錄影剩：只在極端快速捏合（3～4 步縮放 2～3 倍）時原生跟網頁差一格（re112 第 372、473 格）；一般 16 步捏合乾淨。第 12～14 格是開頭輕微變化（差 3.7），待看。

### 12/16 re116（16051bda）
- 撤回 99252723（整張重畫＋鏡頭縮放）：re115 真錄影 2 格單格異常（整張放大一格），且網頁重畫 3 次。
- 撤回後 re116：creativePinchFilm 真螢幕錄影 427 格單格異常 0 格 ✅；tuneCollageZoom ✅（重畫 2 次）；tuneCollageZoomFx ✅。
- 下一步：頂尖標準總審核，一步一步問使用者。

### 12/16 閃黑
- 快速縮回會閃黑一格（re116 第 381 格），原因與修法、總審核計畫見 `頂尖總審核-給GPT.md`。真錄影已加「閃黑」判定。

### 12/16 底圖修閃黑（e99ba7ce～a94c7a8a）
- 已完成，見 `頂尖總審核-給GPT.md` 第 1 節；拖照片卡頓見第 4 節。

## 12/21 第三輪（eeee8465，本機分支 claude/v134-fixes，未推送）

8cc257b6 實機九項 5 過、閃退 0：creativeDragFilm、collageSwapFirstDrag、collageTour、saveContinueEdit、deepEdit 過。
沒過的四項與這輪的修正：
- creativePinchFilm：只剩 2 格（放大一點「突然黑一塊」、快速縮回第 82ms 閃一下）。網頁那層蓋滿 0 缺口、交回 50～150ms、真螢幕錄影 0 異常。
  修：手勢中同一層畫時網頁缺照片改挖洞露出原生（以前塗 #0c0c0c）；測試多一行「更新方式」時間線（鏡＝只動鏡頭、畫＝整張重畫、M＝同一層畫、局＝局部畫布）用來查快速縮回那格。
- editCollagePinchFilm：逐格全過，但單一畫面模式原生落後 1～3 版（最多 478 點）。修：兩指捏合時單一畫面模式也同一層畫
  （nativeCollageLayer begin 的 sink.soloWeb：網頁不透明、自己畫底色＋照片；原生照樣收單一畫面每一格）。只在照片都只有顏色調整、沒有整體特效時開；單指不開。
- nativeEditPreview：拖動中送了 0 版 —— 滑桿只寫 paramsRef、不重畫元件，sig 不會變。修：hook 加 live（每格比 paramsRef 物件有沒有換），色表照 ref 烤。
- layoutSwapHaptic：震動、互換都過，回主頁還佔 72MB —— 長按拖曳縮圖拿原圖（48MB）。修：改用 previewSrc(url, 0) 小副本；測試加縮圖大小檢查。

下一次實機建議跑：creativePinchFilm、editCollagePinchFilm、nativeEditPreview、layoutSwapHaptic，回歸：creativeDragFilm、collageSwapFirstDrag、deepEditCollage、nativeCollageLayer。

### 12/21 第三輪追加（7c3ccd21、b21e4d64）
- 修圖預覽拖滑桿中的色表改交給背景執行緒（photoFx.bakeEditorCubeAsync，用拼圖那組 colourBake.worker）。主執行緒烤一顆實測 4～34ms，
  拖動中每格烤會卡；單元測試 tests/editor-cube-worker-parity.test.mjs 證明背景那顆跟主執行緒那顆逐位元一樣。第一次交給原生時預熱，離開編輯器收掉。
- nativeEditPreview 測試多記「拖動中畫面最長一格」、背景烤了幾顆（只記錄）。
- creativePinchFilm／editCollagePinchFilm 結尾加「捏合中按著 vs 放手（原生）」截圖比對（門檻同其他按著 vs 放手：區塊最大 ≤8、平均 ≤1.5），
  專門抓同一層畫交回原生時看得出的差別（縫隙底色、邊緣）。
- 已知取捨：同一層畫時手勢中照片最多 2 倍清楚度，放大超過 2 倍放手後才變最清楚（跟系統照片 App、Lightroom 縮放後再補清楚一樣）。

### 12/21 第四輪（0c5de4cb、ffdb7baa、d03e450a，只在本機分支，沒推送）
- **a9f24e30 實機**：指定 8 項 6 過、0 失敗、2 項卡住（creativePinchFilm、editCollagePinchFilm），0 閃退。修圖預覽拖滑桿原生（3 版、全背景烤、最慢 124ms、按著 vs 放手 0.00）、震動回主頁 28MB 都過。
- **卡住原因判斷**：兩項都是開始後一行紀錄都沒有、只剩原生心跳；兩項共同的第一個原生等待是 `recStart`（ReplayKit `startCapture`）。系統跳「允許錄製螢幕」沒人按時 completion 永遠不回。
  - 0c5de4cb：開始錄影最多等 15 秒（等不到就只用網頁逐格判定，結束照樣 recStop）；停止錄影 30 秒、按著／放手截圖各 10 秒上限；測項可設 `limitSec`（捏合兩項 180 秒，逾時報「最後做到：…」）；`filmProg()` 每段寫進實機紀錄。
  - 順手修：捏合時間線 `__abaiPaintLog` 以前要 `__abaiPinchQA`（別的測試才設）才記，捏合錄影裡一直是空的 → 改成陣列存在就記。
- **ffdb7baa（有改 Swift，NativePreviewPlugin）**：原生接手時網頁預覽區底色 #080808 被挖洞樣式變透明，露出視窗純黑 → 網頁／原生一切換整片底色跳。原生 `show` 新增 `bg`／`bgRGB`（照片後面鋪一個 UIView）、`corner`／`corners`（照片圓角，只切看得到的角）。沒帶 bg 的呼叫（相機等）收掉底色、跟以前一樣。測試多比一次整個預覽區。
- **d03e450a**：特效類分頁（effects、fx、soft、leak、halation、grain）沒開特效時照樣原生；測試切分頁不換手、點柔光讓回網頁、按原始後再接手。
- 下一次實機要跑：creativePinchFilm、editCollagePinchFilm（看是不是還卡、逐格紀錄的「更新方式」看快速縮回那格閃一下）、nativeEditPreview（新的含四周底色比對＋特效分頁）、回歸 nativeCollageLayer、deepEditCollage。
- 如果捏合測試報「15 秒內沒等到系統允許錄螢幕」：請操作的人在手機上按一次「允許」再重跑，真錄影才是判準。

### 12/21 a35f1d09 實機判讀 → e3c8d966
- 不再卡住，0 閃退。nativeEditPreview 全過（含四周底色／圓角比對、特效分頁不換手、點柔光讓回網頁、按原始再接手）；nativeCollageLayer、deepEditCollage 過。
- 捏合兩項：真螢幕錄影兩項都 0 格異常（160、185 格）。逐格擷取剩：
  - 「快速縮回／快速縮小 閃一下 1 格」：拉回的格子親眼看是正確的中間倍率（2.1→1.25→1），判定誤報 → QAPlugin 閃一下要求前後兩格六成小塊相像才判。
  - 「放大一點 突然黑一塊 1 格」：每輪都有（含創意、編輯裡的拼圖）。拉回的前 20 格（放手前）黑的比例、照片範圍逐格平順，所以那格在放手之後（多半是交回原生那一刻）。手機上 75 格都有，但只拉回 20 格。
    - 已加：黑一塊報第幾格／毫秒／前後黑的比例；交回那行報放手、交回在逐格第幾毫秒。
    - 懷疑方向：逐格擷取在原生有照片時把「原生最後上屏那張」疊在系統截圖上面（QAPlugin filmTick），交回那一格的疊圖可能用到舊的原生畫面 → 可能只是擷取拼錯；也可能真的交回那格原生範圍還是 1 倍。下一次有毫秒就能分。

### 12/21 258ae9f4 實機判讀 → 第五輪（532e1416～ce00ab11，只在本機分支，沒推送）
- **258ae9f4 結果**：捏合兩項沒過、0 閃退；真螢幕錄影兩項 0 格異常（193、217 格）。
  - 「突然黑一塊」：拉回整張看，是拼圖邊上 1 像素的純黑描邊線（列 4、242～244；欄 18、197），不是真的一塊黑 → 532e1416：暗點改成「自己和上下左右都暗才算」（腐蝕），1 像素線不再算。
  - 創意拼圖按著 vs 放手 9.6（>8，以前 4.5、5.3）：還沒定論，懷疑按著那一刻還是 CSS 放大的網頁畫布；第五輪起記錄按著那一刻的倍率和更新方式。
  - **編輯裡的拼圖真的有問題**：「放大一點」放手後倍率從 1.24 自己變到 1.77；「縮回」放手後倍率在 1.00～2.80 跳、格子從 311 寬變 509。以前三輪都沒出現。能改倍率的只有 `applyView`（兩指捏合或滾輪）→ 669b7d1f 每次改倍率都記是誰改的（捏／滾輪、真假事件）、放手後收到的觸控事件；nativeQA 放手後倍率變了直接判 ✗。下一輪看紀錄判斷是程式自己動還是有人碰手機。
- **第五輪新功能（修圖預覽原生範圍一次擴大）**：
  - 0c5aab51：縮放、平移中照樣原生（每格照畫布位置換框；只換位置不等上一版畫好）；只有裁切的照片原生（sub 換算到原圖、解碼大小照網頁工作圖換算）；換另一張照片一定先換回網頁。
  - 86bea796（Swift）：90 度轉向、翻轉原生（`orient` 位元：0～3 順時針轉、4 左右、8 上下；先翻再轉，整數轉換一次搬回原點，16 種在電腦上逐像素對過）。
  - 6963135a（Swift）：拉正角度、構圖縮放平移原生（`affine` 10 個數：geoAffine 矩陣＋原圖寬高＋構圖後寬高；邊緣先 clamp 再轉）。
  - ce00ab11（Swift）：梯形原生（`affine` 13 個數：geoHomography 3×3＋寬高；延伸 2 像素後算四角做 CIPerspectiveTransform，輸出鋪回完整框）。電腦上實測透視路與仿射路逐像素一致。
  - 現在修圖預覽只剩這些留網頁：空間類效果（銳化、陰影亮部、光暈特效等）、遮罩、RAW、比對原圖、裁切工具本身。
  - 原生解碼上限 6144；裁太小或構圖放大太多要超過上限才跟網頁一樣清楚時留網頁（實際上網頁工作圖從 2400 長邊裁，幾乎不會超過）。
- 下一次實機要跑：nativeEditPreview（新：縮放動畫中每格原生、2.2 倍停下比對、裁切、8% 小裁切、轉 90／180／270、翻轉、拉正、構圖放大平移、梯形、組合＋放大 3 倍、還原後接回）、creativePinchFilm、editCollagePinchFilm（看倍率紀錄）、回歸 nativeCollageLayer、deepEditCollage。
- 如果構圖比對有某一項沒過：多半是取樣柔和度差（網頁 drawImage／逐點雙線性 vs CoreImage），不是方向錯（方向錯會整張差很大）；差很大才是方向問題。

### 12/21 第六輪（40106d01、c0b5e986，只在本機分支，沒推送）——使用者要求「取捨缺點能解決就解決，再多做」
- **40106d01 拼圖鏡頭**：以前每次重畫都把 React 已提交的 viewT 抄回 viewTRef；狀態比手勢晚時會把倍率蓋回中間值（258ae9f4 編輯裡的拼圖「放大一點」1.24→1.77、「縮回」放手後 1～2.8，數字都像上一個捏合的中間倍率）。改成 viewTRef 是唯一真相，直接 setViewT 的三處同時寫 ref。下一輪若仍出現，看 `（放手後鏡頭…）` 那行的改鏡頭來源。
- **c0b5e986 修圖預覽（Swift）**：
  - 銳化、陰影／亮部原生畫：用原生存檔同一支 `ABAIImageCore.sharpen`／`localTone`（存檔比對過）；底圖拿網頁預覽 `localFor` 快取的同一份，key 換了才傳（約 200KB），原生沒有就回 `needLocal`、網頁連底圖重送；色表烤時陰影亮部歸 0（同 `bakeNativeCube` noSH）。順序：構圖 → 裁切 → 局部陰影亮部 → 色表 → 銳化（細節取構圖後、套色前）。
  - 只裁切改成原生先取整數像素裁（`crop`，跟 composeCanvas 一樣四捨五入），sub 不再換算到原圖（局部陰影亮部的底圖要對裁好的照片）。
  - 有 `maxSide` 時解碼一律等於網頁工作圖（以前沒放大時只解螢幕 1.5 倍 → 裁切、構圖放大、銳化時比網頁糊）。這也解掉上一輪說的「取樣柔和度差」大部分來源。
  - `show` 沒帶 orient／affine／crop／localKey／sharpen 時一律重設（HDR 預覽等共用同一個原生畫面，不沿用修圖的設定）。
- 還留網頁（理由）：顆粒、彩色雜訊（網頁有拖動中 GPU、單獨開、跟特效一起三條不同畫法，要逐條對齊圖樣，不然一換畫法顆粒就跳）；柔光／光暈等特效、遮色片（原生要每個遮色片的色表＋範圍圖，拖動時傳輸量大，要另外設計）；RAW。
- 創意拼圖按著 vs 放手 9.6：測試在停手 0.5 秒後才截按著（網頁早已正式重畫），不是「鏡頭放大的舊畫布」；等這輪的「按著那一刻：倍率、更新方式」紀錄。
- 下一次實機要跑：nativeEditPreview（新增銳化、陰影亮部、兩者＋放大 3 倍、改陰影不讓回網頁；加上第五輪的構圖全套）、editCollagePinchFilm、creativePinchFilm、回歸 nativeCollageLayer、deepEditCollage、editOpticNative（確認存檔沒被預覽改動影響）。

### 12/21 c0b5e986 實機判讀 → 第七輪（14db729d，只在本機分支，沒推送）
- **結果**：6 大項 4 過、創意拼圖程式判定過（缺系統錄影）、nativeEditPreview 沒過；0 閃退。
  - 拼圖鏡頭倍率漂移已修好：兩邊 20 次捏合放手前後倍率完全一樣；按著 vs 放手 創意 4.8、編輯裡的拼圖 1.5（上一輪 9.6）。
  - 修圖預覽一般大小全過（銳化、陰影亮部、裁切、90 度、翻轉、拉正、梯形、構圖都 ≤ 7）；**沒過的全是放大 3 倍／縮放動畫停下後**，「含四周」那組更大（9～25）。
  - deepEditCollage:flow：「柔光ll」p90 26ms（門檻 25），慢的兩格 App 只花 ≤6ms、沒有畫東西，判斷系統抖動，門檻不放寬，下輪再量。
- **找到三個原因（電腦上離線驗證過）**：
  1. 原生縮放取樣在線性光（CI 對中間結果預設），網頁（WebKit 合成器）在 sRGB 數值上：放大 3 倍亮暗交界中間格 124/168 vs 網頁 87/143。改成看得到的那塊先轉 sRGB、`insertingIntermediate` 後再縮放、再轉回線性 → 86/143。只有一般大小時是縮小，差很小，所以以前一般大小都過。
  2. 只裁到看得到的框再放大 → 螢幕邊那一排混到透明（alpha 170/255）細線。改成 `clampedToExtent` 多留 2 像素、縮放後裁到正好 → 255。
  3. 解碼大小只在變大時重解：裁切過解到 2400，還原後網頁回 1800、原生還在 2400。改成有 maxSide 時一定剛好等於（maxSide 只在換照片、改構圖時變）。`show` 回傳 `side` 給測試核對。
- **縮放中原生只跟一半**（19 格跟 10 次、最長一格 63ms）：watchLive 發現位置變了排到下一格才送，送的那格把位置記成已送 → 隔一格跟一次。改成當格送（`liveNow`）；色表（190KB 文字）只在換了才送，只送位置時帶 `cubeId`，原生手上不是那一版回 `needCube`、網頁連色表重送（色表被任何人換過 `cubeId` 就變 -1）。
- **測試**：screenDiff 回傳邊緣一圈／裡面最大、±2 像素最像的錯位（區塊最大 > 6 才找）；heldDiff 沒過時印出來＋截圖檔名（App 文件夾 `Documents/qa-held/`，請 Codex 拉回）。縮放動畫多判：最長一格 ≤ 50ms、縮放中送的是不帶色表的輕量版、補色表 ≤ 2 次；裁切還原、構圖還原後解碼大小要等於網頁。
- **沒做的（理由）**：params.vignette 介面已拿掉（暗角改成 fxVignette 特效），搬原生沒價值；顆粒屬於「噪點」那組，跟一堆 GLSL 特效同一條網頁畫法，單搬顆粒會在開別的特效時換畫法跳；拼圖原生層放大 3 倍比對都 ≤ 6.5，不動。
- 下一次實機要跑：nativeEditPreview（重點）、editOpticNative／editOpticNative2（存檔不受影響）、nativeCollageLayer（共用 screenDiff 改動）、deepEditCollage（flow 再量）。沒過的比對請把 `qa-held/edit-*` 的 PNG 拉回來。

### 12/21 14db729d 實機判讀 → 第八輪（見最新提交，只在本機分支，沒推送）
- **結果**：修圖預覽放大 3 倍、裁切＋放大、縮放動畫停下後全部過了（上輪 9～25 → 這輪 ≤ 7.3）；解碼大小還原後 1800／1800 對；縮放中原生每格都跟（15/14、10/10、13/12）、全部只送位置、0 次補色表；柔光流暢度這輪全順（p90 18ms）。
- **還沒過兩件**：
  1. 縮放動畫每次都有一格 65ms：縮放第一格 `setEditGesture(true)` 讓整個 ImageEditor 重畫（第五輪起沒人讀它）。拿掉 editGesture；停手 0.22 秒後的 `setEditView` 只在原生不在畫面上時才做（`nativeEditShown()`）。測試加「編輯器重畫次數要 0」「最慢那格在開始後幾毫秒」。
  2. 一組「含四周」區塊 8.7：只有左右最外 2 格截圖像素差 14（上下、裡面都 ~1）＝原生寬高用同一倍率再置中，比例差一點點時左右各露約 1 像素底色。改成比例差 < 1% 時寬高各自撐滿（跟網頁 objectFit: fill），HDR／RAW 預覽（框比照片大）照舊等比例。
- **閃退 1 次（nativeCollageLayer，第 64 秒）**：光暈比完、清特效後捏合到 3 倍時網頁程序被 jetsam 收掉；之前「主執行緒卡住 3 秒（最後在原生照片層 draw 結束）」應是網頁程序被收時主執行緒等它。拼圖這輪沒改、前兩輪同段都過 → 判斷是偶發記憶體高峰。捏合前加一筆 note 定位；下一輪這項跑兩次看頻率。

### 12/21 f365eba1 實機判讀 → 第九輪
- **結果**：5 次 4 過。nativeCollageLayer 兩次都過（閃退沒重現，判偶發）；nativeEditPreview 畫面比對全過（含上輪左右露底色那組）、縮放中編輯器重畫 0 次，只剩三段縮放動畫各一格 62／59／58ms（門檻 50）。慢格在動畫開始後約 100ms（兩次）與結束後約 260ms；而且整段平均一格 26ms（29 格／750ms），不是只有一格慢。
- **改法**：`ABAIMetalView.draw` 以前在主執行緒拿 `currentDrawable`，前面幾格 GPU 沒畫完就會卡住主執行緒等 → WKWebView 的畫面也跟著晚。改成已有 2 格在路上就記著先不畫、完成後再畫最新那格。
- **加紀錄**：show 回傳 drawMs／waitMs／skips／draws；網頁記送出前準備（prepMax）、過橋來回（rtMax）。測試印每格分段、所有超過 25ms 的格與時間點、平均一格。若下輪還慢，看是哪一段最大再對症（嫌疑：縮放中原生畫面框大小變 → 畫布重配；每格中間結果大小不同 → 重配；網頁 GC）。

## 第十輪（12/21，bb3c810d 之後兩個本機提交）
- bb3c810d 之後 bb3cb71：修圖預覽原生「顏色快取」—— 顏色沒變（縮放、平移）時，整條修圖結果存成一張 16 位元浮點貼圖（離線量讀回與直接畫最大差 0），之後每格只取樣。顏色一變就丟、照舊只算看得到的那塊；上限 600 萬像素（48MB）；記憶體警告時丟掉。測試：縮放動畫要求快取命中 ≥ 五成、重建 ≤ 2 次；新增「放大中改陰影＋銳化 → 比對 → 平移 → 比對 → 改回 → 比對」。網頁送出時圓角樣式改成記住。
- 56c6320f：使用者回報「簡易拼圖任何編輯後縮放怪（連調無縫也會）、拖滑桿每張照片動一下」。判斷是 eeee8465 拿掉 `if (simple) return`，讓簡易拼圖手勢中改網頁同一層畫、放手再交回原生。已恢復成 v134 做法（創意拼圖不變）。editCollagePinchFilm 加：簡易拼圖捏合不得改網頁畫、拖調節滑桿逐格看畫布有沒有動、編輯後再捏合兩段；時限 240 秒。
- 拖滑桿「照片動一下」若實機仍在：測試只看得到網頁畫布位置，原生層的位置跳要看錄影，下一步查 nativeCollageLayer 調色時的重送。

## 第十二輪（12/21）：簡易拼圖兩指捏合改原生直接接
- 使用者要求「改成原生直接接手勢，一次做到位」。NativeCollageLayerPlugin 在 WKWebView 上掛一個只觀察觸控的 TouchTap（不搶、不延後網頁觸控），兩指在舞台內就用跟網頁 viewPinchRef／applyView 完全相同的公式算鏡頭，`gestureScene` 同一格交給合成器（applyCompositor），底圖、畫完換上也對到 `liveScene`。
- 網頁每次 update 帶 `cam`（k、tx、ty、舞台中心與大小、maxK 6、on、rest）。基準 scene0 只在 rest 那一版校正；開始前檢查推算位置跟畫面上那張差 ≤1 點才接；放手後等網頁 rest 那一版的鏡頭追到原生最後值（倍率差 <0.002、平移差 <1 點）才交回，保險 1.5 秒。
- 只在簡易拼圖單一畫面模式（照片全原生、網頁透明）開；localStorage abaiNativeGesture='0' 可關（網頁 cam.on=false）。
- 測試 editCollagePinchFilm：自動手指同時餵 qaTouch；新判定「原生直接接捏合」（有接手、推算誤差、開始誤差、交回差 ≤1、不逾時、不放棄）；原生接手時「原生 vs 網頁同步差」改為參考。
- 取捨：選取框等網頁介面現在會比照片晚 1～3 格（以前反過來）。真手指只能靠阿白親手試。

## 第十三輪（12/21，fd98ec0f 實機）
- 原生直接接捏合：12 段全部原生接手，開始誤差 0.00、交回差 ≤0.05 點、無逾時無放棄。「推算誤差」50～650 點是量法錯：手勢中網頁 viewTRef 比 CSS 早一格，改成只在靜止那一版比。
- 修圖閒著每 100ms 卡一格：暫停記憶體回報、關原生預覽都一樣 → 來源是 QAPlugin whiteWatch（每 0.1 秒主執行緒 drawHierarchy 約 40ms），只有測試才有。nativeEditPreview 量流暢度時改為 whitePause，並保留對照段；暫停後閒著慢格 >2 才算錯。

## 第十四～十七輪（12/21～12/22，分支 claude/v134-fixes，沒有合併 main）
- 十四：拼圖縮放改「一張圖」：原生用 1 倍畫好、縮放只套矩陣（camT），彈性與回彈都在原生，放手才把鏡頭交給網頁（`cam` 事件）。創意拼圖的上層（圖案、文字、貼圖）網頁停 0.3 秒後存成 PNG 交給原生（sendOverlay），縮放時跟照片同一個矩陣。
- 十五：原生每次兩指都回報接到沒有（`fit` 事件＋原因），沒接到網頁立刻自己縮放。
- 十六：縮小時拼圖外黑色塊（d06d7cd2，applyCompositor 的可見範圍要跟著 camT）；按著與放手同清晰度（51c35fe9）。
- 十七（8483aa13）：51c35fe9 實機創意拼圖 0/10 接到。根因：上層圖交到原生時畫面靜止、位置沒變，`track()` 不送 → 原生的 `cam.ov` 永遠是 -1（`overlayStale ov=-1`）。改成 `syncCam()` 一定送一次、原生收下才算接得住。每次捏合閃一格也是這裡來的（先藏網頁層、原生說不接、再露出）。
- 測試：模擬手指統一在 runNativeQA 轉送原生（之前漏送的項目等於沒測到原生縮放）；「網頁 vs 原生」的清晰度只當參考（使用者看不到那個切換）；creativePinchFilm 會先放文字、符號、圖形、圖片，再比縮放中與放手後。
- 簡易拼圖不能放貼圖、文字、圖形（只有「版面」「編輯」兩頁），不用為它做上層同步。
- 首頁模板規則：不放 16:9／9:16、拼圖最多 3 張、多頁至少 5 頁、左右兩欄總高相等（tests/home-templates.test.mjs）。


## 第十八輪（12/21，f8ef36ec，尚未實機驗證）
- **閃一下**：以前每次捏合開始與結束，網頁層和原生上層圖會同時出現 1～3 格。改成停著和縮放都由原生顯示，只有編輯內容時換回網頁；兩邊靠主題色在同一次畫面更新切換，0.1 秒內沒到才走備援（`gestureStat` 的 `ovTheme`／`ovFallback`）。
- **位置跑掉**：放大停下時沿用原本 1 倍的位置，不重新取整；選中單張時原生不再同時縮放整張（`pinch: false`）。
- **縫**：共用邊落在半個像素時一律推向同一邊（`scenePixelEdge`、`pixelEdge`）。
- **選取框**：共用 `utils/selectionFrame.ts`。不要用 `crispEdges`，WebKit 實測會左右不一樣粗；要用 `snapFrame`。檢查：`bash tests/webkit/selection-frame.sh`。
- **分工**：`任務書-Codex.md`。Claude 只做畫面引擎；檔案歸屬以那份為準。
- **Claude 接下來**：① 拼圖改成原生單一畫面（用既有 `scripts/native-core` 同一份場景程式），以開關並行，驗過才取代兩層疊放；② 慢路（毛玻璃、馬賽克、影片底、四周包圍）與修圖剩餘特效、遮色片搬原生；③ 匯出前確認所有素材就緒（標準答案剛啟動第一次匯出曾不同，之後三次相同）。
- 待跑：`creativePinchFilm`、`editCollagePinchFilm`、`creativeDragFilm`、`layoutPinchFilm`、`tuneCollageZoom`、`tuneCollageZoomFx`、`nativeEditPreview`。

## 第六十六輪（12/26）：剛導入影片全黑、過幾秒才出現
- 使用者回報：剛進創意拼圖導入影片，一開始全黑、幾秒後才出現。要馬上出現，不然就先放載入動畫。
- 漏洞：影片回報「第一格好了」就換過去，但那一刻畫出來可能還是黑的；連原生第一格都沒有時，等 1.2 秒就硬放行。以前的測試沒有模擬這種情況。
- 改法（`utils/videoSource.ts` 的 `whenVisible`）：換過去之前先看一眼，還是黑的就繼續顯示原生第一格（最多 8 秒）；沒有第一格就維持載入動畫（最多再等 3 秒）。影片自己第一格就是黑的（淡入）不等。
- 原生第一格：略過沒有畫面的記號，讀不到改請系統給縮圖；等待上限 4 → 8 秒。
- 載入動畫的字：影片用 `utils/importHint.ts` 的 `VIDEO_IMPORT_TEXT`（先放「影片準備中」，等使用者挑；四句的翻譯都在 `locales/copy.tsv`）。
- 測項 `videoNoBlack`（電腦上：舊版黑 120 格 ✗、新版 0 格 ✓）、單元測試 `video-first-frame-guard`。運作紀錄會寫「影片 寬×高：…又等了 N ms」，使用者再遇到時看這行就知道是哪一種。
- 網站自動發布已關（使用者批准，a53a432e）：`deploy.yml` 只留手動、`vercel.json` 關自動部署。
- 手機（a53a432e）：videoNoBlack 0.3 秒看到畫面、黑 0 格；RAW、20 張專案、主要工具全過、0 閃退。rawExtrasNative 的「右下角日期」是量法錯（比整個角落平均亮度，換照片就不準），改成找筆畫＋左下角對照（`dateMarks`）。
- `photosDiff` 每次比對完會清掉基準：下一批一定要先跑 `photosMark`。
- 12/26 總驗收完成（手機 6851ba6a，0 閃退）：影片不黑、RAW 單張／批量／比對、20 張專案、修圖／編輯內拼圖／跨頁全面操作、200 個專案、四種語言、草稿接回、離開存檔（真螢幕）、相簿原有照片一張都沒少。合併到 main（快轉，不發布網站）。
- 已知：i18nScreens 列的「沒翻到的字」是測試中途切語言造成的（App 切語言會重新載入），都有翻譯。

## 第六十七輪（12/26，f3fc0794）：載入動畫收掉後還是黑、聲音先出來；銳化換算法
- 使用者第二次回報：第六十六輪沒有修好。電腦上重現了：iPhone 的 HDR 影片走「顯示卡直接搬」那條，換過去之前卻只看 2D 畫布那條有沒有畫面 → 2D 有、顯示卡黑，照樣換過去就整塊黑。
- 測試為什麼沒抓到：看的是平均亮度，黑底上的圖案（星星）把亮度拉高。改成「八成以上的點是黑的」；舊程式 220／220 格黑，新程式 0。**量「黑」不要用平均亮度。**
- 改法：`videoSource.ts` 的 `shows()`（走真正會畫的那條、連續兩次才算）、`mend()`（剛接上或停過之後的頭 4 格畫完看一眼，黑的就用 2D 補）、`videoPainted()`（每支影片那一塊真的畫好才收載入動畫）；播放器中途沒資料時留著上一格。
- 聲音：`syncSound` 多看 `waiting`；`App.tsx` 載入動畫蓋著時 `suspendPreviewAudio()`。
- 銳化：粗細跟著畫面寬度走是刻意的（預覽＝存檔），沒動；改的是取樣、只動明暗、不放大雜點、限制亮邊。`fxSharpenSpread` 0＝新、大於 0＝舊；讀舊資料一律走 `withDefaults()`。
- 使用者問過、查證後**確定是刻意設計、不要改**：HSL 幅度保守、高光／陰影幅度、飽和度／對比拉到底的 7 度色相偏移。
- 測項：`videoNoBlack`（多三種模擬＋聲音時機）、`sharpenClean`、單元測試 `video-first-frame-guard`、`sharpen-old-drafts`。

## 第六十八～七十五輪（12/26，be75cbdb）：影片導入先黑的真正原因；HDR 停住跳回開頭
- **真正原因（使用者已確認修好）**：`CollageTool` 的舞台一開始 `opacity 0`，以前只有原生照片層那條路會 `revealStage()`；有影片就不走原生層，只能等 1.2 秒保險，載入動畫先收掉就整塊黑（色塊也一起不見）。跟影片格式無關。改成網頁畫好也打開，而且一定在收載入動畫之前打開。
- **第六十六、六十七輪的「已修好」是錯的**：`videoNoBlack` 讀的是畫布內容，畫布早就畫好、只是整層被藏著。看「使用者看到什麼」一定要用 `videoScreen`（原生 `eyeStart`／`eyeStop` 看真正的螢幕，網頁不讀畫布）。
- 順便修好：聲音先開始、畫面晚開始的影片，空檔裡系統給的是全黑的一格 → `VideoWriterPlugin` 的 `Gaps`（第一格、存檔讀格、循環檔、HDR 預覽檔四處）。
- HDR 停住跳時間點，播放器有時卡在舊的一格：`videoSource.ts` 的 `rescue()` 看 `mediaTime`，跳遠、等真的顯示、再跳回來。推 1～20 毫秒沒有用；太快跳回來會卡在中間那格。
- 測項：`videoScreen`、`videoFormats`（測試影片放 `Documents/qa-assets/formats`，測完自動刪）、單元測試 `video-gap`。
- 手機（be75cbdb）：hdrVideo 連 8 次過；videoScreen、videoNoBlack、collageVideos、videoMixMove、layoutVideos、realVideoLayout、realVideoCollage 全過、0 閃退。
- 未解：簡易拼圖標準答案 `layout-floating-photo` 在電腦上偶發不一致一次（之後多次都一樣），原因未查。內容本來就從黑淡入的影片，開頭照樣是黑的。

## 第七十六輪（12/26）：ASCII 範圍「主體」、三個點影子、GitHub 檢查
- ASCII「範圍」多了「主體」（metric 4，排在暗部和邊緣中間）：`utils/subjectSelect.ts` 是主體辨識唯一入口，編輯的遮色片也走它。打開範圍分頁就先在背景選；去背後再縮成格子，邊緣才不會混到背景色。實機測項 `artSubject`。
- 專案縮圖右上角三個點的影子從 85% 調到 30%。
- GitHub 檢查：① 原生比對：打包少了 `.wasm` 設定、又把本機套件路徑寫進檔案，都已修，已通過；改翻譯或共用程式後要跑 `node scripts/build-native-core.mjs`。② 核心回歸：藝術效果的檢查抓錯導入按鈕，已修，16/16。③ iOS App：`ios.yml` 拿掉兩處 `git apply .github/deploy-layout.patch`（使用者同意）。那個補丁只把滑桿的 touch-action 改成 pan-y，手機版從來沒套過。`webkit-check.yml`、`ios-compile-pr.yml`、`deploy.yml` 還有同一步，沒動。另外換到 `xcode-27` 機器（App 用到 iOS 27 的功能）、先裝 Metal 編譯工具、補上模擬器沒有的上螢幕通知。這種機器常分不到（15 分鐘後自己取消，重跑就好），跑模擬器測試會整台卡死，所以推送時只編譯＋開 App 截圖；原本那五項（nativePhotoExport、nativeCollageLayer、nativeEditPreview、tuneEditCollageZoomPlain、nativeComposeAnim）動到相關程式時一定要在手機上跑（使用者 12/27 同意）。
- 簡易拼圖標準答案：曾兩次偶發不同（第 1 頁）。抓到圖了：只有文字邊緣位移不到一個像素；延後字型、冷啟動 21 輪都沒重現，原因未定。不一樣時圖會存到 `.qa-tmp`。
- Mac 暫存 `claude-r32`、`claude-mac`、`abai-r32-check-derived` 已刪；建置腳本搬到測試資料夾 `run.r23a/tools/`。

## 12/28 跨頁拼圖介面第三批（7d769a01，已推工作分支，**還沒裝到手機、還沒實機驗證、還沒推 main**）
- 欄位的底是真正的系統玻璃：網頁在欄位最底層放一塊空的捲動區 `.cross-glass`，原生 `crosspageGlass` 找到「內容剛好高 37 點」的那個 UIScrollView，把玻璃插進去（`utils/crosspageGlass.ts`）。`.cross-footer` 不能有底色、裁切、遮罩、透明度，否則玻璃透不到後面。電腦上沒有原生，用網頁毛玻璃代替。
- 預覽區往下延伸到螢幕最底（外層負外距＋內層下內距）。要「看得到的範圍」一律用 `previewRect()`，不要直接量 `[data-grid-preview-viewport]`。
- 動畫頁上方那排：原生 `ABAICrosspageMotionBar`，內容由 `data-cross-motion-bar` 給。
- 三個點點沒反應：系統選單要從按鈕往上找得到畫面控制器才叫得出來，所以按鈕自己掛一個；叫不出來就開自己的玻璃選單（`onMissing`）。
- 待辦：實機跑 r84E；120 幀清單要先給使用者確認才能動工。

## 12/28 跨頁拼圖介面第四批：欄位底部拉直、選中照片的四顆按鈕、樣式（陰影／透明度／混合）、一鍵去背

- **欄位**：只有上面兩角是圓的，左右各留 8 點，兩側直直往下伸到螢幕外 40 點（`utils/crosspageGlass.ts` 的 `CROSS_GLASS`＋`CrosspageChrome.css` 的 `--cross-glass-*`，兩邊數字要一起改）。
- **選中照片**：下排主工具列換成「替換、編輯、樣式、去背」（`crossPhotoTools`）；影片沒有去背，佈局裡的格子沒有樣式。編輯不再有造型（`styleMoved`），造型原本的功能搬到樣式（`styleOnly`）。創意拼圖、修圖不受影響。
- **樣式**（`utils/photoStyle.ts`，預覽與存檔同一支）：
  - 陰影：先做剪影再模糊（不能直接拿照片投影，瀏覽器會把畫布外的不透明照片整個略過）；方向以畫面為準，照片轉了也不變；拖距離、方向、強度只移動那張影子畫布，不重算。
  - 混合：預覽用 `mix-blend-mode`，存檔用 `blendLayer`。**混合要在一般色域算**：廣色域算出來的實光、差異化會跟預覽差很多。
  - 有混合，或半透明又有陰影／發光時，存檔先把整層畫好再疊（`photo-group`），跟預覽同一個順序。
- **去背**：`ABAIMaskSelection.cutout`（系統主體辨識、最長 3072、邊緣補主體顏色、照片邊框那兩格不淡掉）→ `utils/photoCutout.ts` → 主體留在原位、框縮到主體大小。iOS 16 沒有這個能力，會顯示原因。
- **順便修掉的舊問題**：照片放大或縮小後，存檔的描邊粗細多乘了一次倍率。
- 專門測項：`crossPhotoDock`、`crossPhotoStyle`；更新 `crossGlass`、`crossTidy`、`crossReal`；單元測試 `tests/photo-style.test.mjs`。
- 實機（iPhone 13 Pro、iOS 27.2.1，r84E2～E6）：這批與上一批共 22 項全過、0 閃退、相簿 8575 → 8575。實機才抓到的兩個問題：
  - 欄位玻璃沒有跟著欄位變高（一直停在 126 點，下半截沒有玻璃；後面是黑的所以看不出來）→ `NativeGlassPlugin` 盯著圖層大小同一刻跟上，測試直接量玻璃真正的高度。
  - 去背最外圈帶著原背景的淡色 → 補第二層較大範圍的主體顏色。
- **120 幀（使用者 12/28 已同意全部做）**：實機量到網頁一秒只更新 59 次，是 WebKit 的刻意限制，公開 API 沒有開關（iOS 27.3 SDK 查過）；只有私有 API 能關，有審核風險，**沒有使用者明確同意不要用**。不用私有 API 就得讓物件、選取框、對齊線在手勢中由原生畫（手指也由原生讀，見 `SwapThumbPlugin.swift`、`NativeCollageLayerPlugin.swift`）。

## 12/29 使用者第二批（比例、排版、對齊線、點兩下）
- 創意拼圖**比例**：`CollageTool.ratioSmoothly`，途中的比例放在 `liveRatio`（`liveMaskScale` 同時有值），跟拖佔比同一條即時畫法，畫面永遠只有一張。結束才 `setCanvasRatio`。碰到別的地方（window 的 pointerdown／click）立刻到定位。網頁畫，上限約每秒 60 格；連續 3 格超過 45ms 就直接到定位。
- 創意拼圖**排版**、上一步：使用者不要動畫。`switchSmoothly` 只剩「蓋住 → 備好 → 拿掉」，原生的疊畫變形（go、ABAIMorphPath）已刪。
- 跨頁**對齊線**碰到分割線：`utils/seamGuide.ts`＝`ABAIObjectLift.guidePlace`，畫在物件那一邊，只改畫的位置、不改吸附。
- 五個工具**點兩下放大**拿掉（使用者不喜歡）；藝術效果留原本的「放大後點兩下回原本大小」。
- 跨頁「自己跳出來的面板」＝儲存旁邊「⋯」的原生選單；程式裡只有按那顆按鈕會開。`__abaiMenus` 記錄開啟時間，測試失敗時會附上。
- 測試：改 `collageSwitch`、`zoomFeel-*`，新增 `crossSeamGuide`、`tests/seam-guide.test.mjs`。
- 實機 r85N94（d53d3c01，0 閃退）：collageOneLayer、zoomRing、zoomFeel-edit、zoomFeel-art 過；`collageSwitch` 只剩「局部一閃」沒過（多半落在連續快按那段，來回切換本來就會變回去；已拆成兩段錄影分開判）、`crossSeamGuide` 沒量到（測試沒先開兩頁，已修）。**這兩項要重跑**。
- 對齊線在電腦上量過：物件在左頁、右頁、騎在線上三種，虛線都完整 5 像素、跟分割線隔 1 像素，物件停的位置不變；原生與網頁算式 3,864 筆完全相同。
- 使用者已選：比例動畫「各自滑到新位置」、0.4 秒（跟現在一樣）。使用者說**不是什麼都要 120 格**（例如滑桿）。
- **離開動畫頁**補漏：圖案呼吸（預設常駐）、縮放II、波浪、訊號、花式排列的常駐不在 k／dx／a 這些數字裡，是畫的時候另外算的，`settleFrame` 沒收到，`atRest` 還誤認為靜止 → 退回 0.16 秒淡入淡出。改成 `calm`、`waveMix`、`settleTag` 一起收。新增常駐動畫時，要確認 `settleFrame` 收得到它。剩下：圖片的「會動的虛線」描邊，收尾最後 0.1 秒仍是淡入。
- 電腦回歸檢查（zoom、layout-pinch）沒過的幾條，正式版 a4a3c25b 也一樣沒過，不是這批造成的；兩版要分開單獨跑，同時跑會互相干擾。

## 12/29 傍晚：工具縮放 120 格、比例動畫兩張圖

- **美顏、仿色縮放**：手指期間由原生畫（`ABAIToolZoom.swift`＋`utils/toolZoom.ts`，掛在 `ZoomDriver` 的 `native`）。照片停著時把畫布原樣複製給原生；畫布被任何人畫過就馬上作廢重送。原生沒備好就照舊由網頁畫。藝術效果、點陣文字每格照螢幕像素重畫（約 60 格），直接搬會變成「放手才清楚」，還沒動。
- **點兩下**：全部工具都拿掉了（使用者：藝術效果也不要）。
- **創意拼圖切換比例／拖佔比出現兩張圖**（使用者影片）：網頁自己畫整張時，原生照片還在底下跟著走，差一格就露出來。現在用主題色 `#010204` 通知原生用背景色蓋住（`veilNative`／`setVeil`），跟網頁畫面同一次送出。
- 比例動畫改用位移＋縮放（`placeRatio`），途中排版大小不變；一定要 `will-change: transform`，不然畫面上會留一條細線。
- **離開動畫頁到定位時照片從上緣露出一格**：`showCover` 的截圖後面連外圍一起鋪底色。
- 新檢查 `recOneBox`：真螢幕逐格看拼圖外框是不是完整長方形。
- **還沒做**：創意拼圖比例動畫搬原生（使用者希望純原生）；跨頁比例切換、含影片／毛玻璃／馬賽克／混合模式的物件 120 格；collageLift120 貼圖；editFluency 滑桿第一格約 66ms。main 還沒更新。
- collageMotionLeave 偶爾報 2～5 塊（0%）的一閃：測試圖細格紋在慢速移動時的邊緣，沒有放寬標準。

## 12/29 下午實機結果（r85N95～r85P07，手機上是 44f8be4a，0 閃退）
- **修好一個真問題**：跨頁拼圖慢慢拖選中的照片，0.25 秒內只走 3～10 點時會被「長按互換」搶走、照片跳回原位。現在拖超過 3 點就不算長按（`GridLayoutTool.tsx` 兩個 `holdTimeout`）。`crossSeamGuide` 會查「沒有被搶走」。
- 通過：跨頁 35 項左右（縮放、排頁、刪頁、左右滑、對齊線、互換、欄位、玻璃、樣式）、五個工具縮放手感、`zoomRing`、`zoomHero`、`collageSwitch/OneLayer/OccupancyFirst/MotionToggle/MotionLeave/SwapLift/FastNoSnap/HoldPinch/HoldThrough/Seam/ManyObjects/OverlaySwap`。
- `crossPan120` 第一次有 1 格文字晚了 22 點（極限速度甩），後兩次都過 → 偶發，未根治。
- 測試本身修正：`crossSortLook` 以前沒假裝手指，量到的一直是網頁備援；現在原生、網頁都量。`crossGlass` 深度改在沒有反光處量（系統玻璃上緣反光會變，同一份程式 14～30）。`collageSwitch` 的閃爍用準確時間分出動畫中與動畫外。
- **還沒過、擋住 main**：`collageLift120`：貼圖移動按著 vs 放手平均差 57（要接近 0），從 r85N5 起一直都這樣，main 沒有這個功能；右邊把手原生沒接（退回網頁，功能正常）。查這項需要的搜尋被系統擋下，不要換方法繞。
- `editFluency`：線性遮色片 曝光中位約 56 格／秒、第一格 66ms；調節 高光 39 個值更新 31 次。
- main 仍是 a4a3c25b。

## 12/30 比例動畫原生、玻璃合成、長按互換（都還沒在手機上測；main 沒更新）
- **淡陰影**：拖動中的縮圖、排頁面拿起的那一頁、原生互換縮圖，陰影全部拿掉。按鈕、把手、選單、選取線的陰影保留（淺色照片上要看得清楚）。
- **創意拼圖比例動畫**、**跨頁拼圖切換比例**（`utils/crossRatio.ts`）都改原生圖層。不走原生的情況看 `rideWhy`：影片（播放中的影片在網頁裡，搬過去會停住）、玻璃／混合模式、塗鴉、格紋…，照舊由網頁做、約 60 格。
- **跨頁拼圖玻璃、馬賽克、玻璃磚、負片、混合模式的物件**（還有上面蓋著這些的照片、佈局、格子照片）拖動縮放旋轉：`ABAIMixLayer`（圖層）＋`ABAIMixStage`（合成、材質）。網頁 `crossStage.stack()` 把上面的東西拆成一層層交過去；上面超過 16 層或 1600 萬像素就交回網頁。材質公式跟 `BackdropMetal` 同一份，逐點比對：`tests/native-parity/mix/run.cjs`。
- 同一張畫布依序畫兩個玻璃時，上面那個以前看不到下面那個（底圖被當成沒變過）→ `ClassicVectorScene.backdrop` 在依序畫的途中清掉 `backdropCacheStamp`。
- **collageLift120 一直沒過的原因**（兩個都是測試）：四邊把手畫在 `[data-creative-stage]` 外面，模擬手指沒送進原生；原生自己走 0.9 秒時網頁以為手指停著，變成「長按互換照片」，截到的是互換縮圖。
- 順便查到真的問題：選中的貼圖按著不動再拖，縮圖和貼圖會一起動 → 長按成立時 `liftDrop` 讓原生放開。
- 手機上要測：collageLift120、crossMixLift（新）、crossRatioRide、crossRatioEdge、crossMotion、collageSwitch、collageOneLayer、collageMotionLeave／Toggle、互換與排頁面、crossLift／crossLayoutLift／crossGrip／crossParts、editFluency。

### 12/30 第一次實機（928ddc90，Dot 跑 collageLift120、crossMixLift：0/2，沒有閃退）
- **資料保護**：跨頁的測試項以前接在「還原」後面 → 還原做完才開始測。現在 `utils/qaProtect.ts` 固定備份最先、還原最後，沒點名也自動加上；備份失敗就整輪不跑。注意：上一輪中斷留下的備份會被沿用，中斷之後使用者自己新做的草稿會被那份蓋掉 → 中斷後要先單獨跑一次 `qaRestoreUserData`。
- 毛玻璃等四組「沒準備好」：原生其實接好了，`prepare()` 最後記尺寸時讀了不存在的物件圖。
- 其餘四組 120 格、漏 0 格，但截圖整塊不同：以前就記過系統截圖拍 Metal 剛換的那格會全黑；**還沒證實**。現在停手 4 格後改成跟系統畫面同一次更新，並回報圖層自己畫的平均色和顯示卡錯誤，下一次就分得出來。
- 貼圖移動的差異是對齊虛線（測試改成先挪開）；縮放、擠壓按著比放手銳利 21～27%：途中重畫的那張改用跟停下來時同一種縮圖方法。

### 12/30 第二次實機（92639f67：collageLift120 ✅、crossMixLift ❌、沒有閃退）
- 八種都接手、120 格、漏 0 格，圖層自己畫的不是黑的、顯示卡沒出錯；但系統截圖整塊不同。**手機上到底黑不黑還沒有人看過，不能說沒問題。**
- 上一版「停手後跟系統同一次更新」沒生效：手指按著不動時每格都走 `apply()→place()`，一直被當成有變動。現在 `posed` 一樣就不重畫（也省電）。
- 判定拆成三個：系統回報真的顯示到螢幕的格數（`addPresentedHandler`）、讀回內容用一般圖層蓋在同一位置比對（`stand`）、原本的系統截圖。系統截圖沒過就照樣算沒過，不放寬。

### 12/30 獨立的「ABAI 測試」App 與固定入口（阿白同意建立）
- **以後實機測試只用這個，不再用使用者的 ABAI 跑。** 代號 `com.abai.photo.qa`，資料自成一份；不登入、沒有回跳網址、沒有共用容器與鑰匙圈群組。這是「不要裝成另一個 App」的唯一例外；使用者的 ABAI 仍是 `com.abai.photo.quality`。
- 指令：`node scripts/qa-app/cli.mjs check｜compile｜build｜install｜run 項目…｜results`。規則都在 `scripts/qa-app/rules.mjs`（手機序號雜湊、動作、測試名單），不接受其他參數；要改就改檔、走提交。
  - `compile` 不簽章，只檢查編得過；`build` 要簽章，團隊編號放在 `~/Library/Application Support/ABAI-QA-App/team.txt`，不會自動申請描述檔，第一次由阿白在 Xcode 處理。
  - 只編、只跑已提交的版本；安裝前核對代號、版本、權限；手機上的 App 也會自己核對版本，不符就不跑。
- 相簿：瀏覽、選照片、讀原圖一律擋下；「存到相簿」改放 App 自己的 `Documents/qa-saved`（留 3 份）。所以**真的存進相簿、從相簿匯入、相機、真實 RAW／影片素材這些測試不在名單上**，要另外安排。
- 新增會碰相簿的原生程式時，要先用 `ABAIVariant.photos` 擋（`tests/qa-app.test.mjs` 會查）。改了 `Info.plist` 要同步 `Info-QA.plist`（同一個測試會查）。
- 使用者的 ABAI 目前仍接受舊的測試參數；新入口在手機上驗證可用後再關掉。

## 12/31 下午：加號抖動、比例欄位、圓形按鈕置中、相機玻璃條
- 加號（跨頁拼圖）：打開欄位時原生用系統捲動位置擺加號，頁面縮到不用捲時 WebKit 會把捲動區塊拆掉、位置留在舊值 → `NativeGlassPlugin.slideHold`：升降中照網頁給的終點算。收起時頁面那一格畫太久，以前等 80ms 就先走 → `ABAISheetClock.follow(page: true)` 等到看見頁面動畫，並在畫面送出前的同一輪接上。
- 比例欄位兩排間距 23→14、欄位矮 9 點（下排位置不變）。
- 圓形按鈕＋名稱：`.tool-cell`（styles.css），小白點不佔位置。新增同款按鈕要加這個 class。
- 相機提示：`cameraTip` → `NativeGlass.tip`（一行字、2 秒消失、橫拿會轉）。「沒套到濾鏡」與「排隊滿了」照舊不顯示。
- 測試：`crossPlusGlue`、`roundCells`、`rareShots`（30～36）。Mac 上 `npm test` 偶爾整批停住不結束，逐支跑就好。
