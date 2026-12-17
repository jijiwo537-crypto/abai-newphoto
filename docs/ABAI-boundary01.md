# ABAI-QA-1217-boundary01　d2c1e6a7

只複驗 batchSoft 與 tuneEditCollageZoomAllFx。實機基準 62bd9e46 上輪 4/4，仍有兩個畫格異常。全程 18/46，5 項待驗、23 項未完，4 項排除，本批未計分。

## 定位與修正

重讀 19:12 的畫格。在寬 216 的 ReplayKit 畫面，掃描 y=125、175、230，取 RGB 最大值超過 45 的最左至最右像素。edit 第 96 至 99 格三列寬度為 172/172/172、201/202/202、184/184/184、216/216/216。softSwitch 第 248 格 5349 ms 外圍近黑 3584 點，前後為 0。兩者中央均無近黑。這是外界線異常，尚無證據顯示照片本身的倍率倒退。

一般拼圖由原生完整呈現時，舊 CSS 外框與原生裁切可在不同更新週期各自決定邊界。utils/nativeCollageLayer.ts 將固定祖先裁切與移動畫框分開傳送，保留照片原有的裁切交集。utils/nativePreview.ts 在原生已接手完整靜態拼圖時取消重複的 CSS 外框，混合、動畫與回退仍沿用原機制。NativeCollageLayerPlugin.swift 在原生背景與照片之間補一層固定於工作區的同色底，與移動裁切、當前底色在同一 Core Animation 交易更新。沒有放大取樣範圍、延遲銳化或改匯出。

取捨為多一個純色 CALayer，外框由原生單獨負責。若原生呈現本身存在舊幀回放，這次仍可能回縮。新舊遮罩錯位是可重現機制，尚待確認是否為唯一成因。檢查工具列外漏、工作區色差、切換與放手，不能只看腳本布林值。

## 檢查與交接

型別、兩版 iOS 建置及 QA 簽章通過。collage-edge.cjs 驗證 24 組邊緣、觸控穿透、模擬不同步及回退。viewport-coverage.sh 通過 108 組視窗、4 組擴邊、6 組外圍測試。測試包單獨紀錄網頁送出時間、代次、場景寬、裁切寬與原生接手標記，時基從 ReplayKit 啟動回覆後開始，不等於實際呈現時間。

唯一批次資料夾 /Users/abai/Library/Application Support/ABAI-QA-1217-boundary01。一次性啟動以 started 排除重入，還原普通 QA 後整理截圖和 CSV，最後原子寫入 results/實機報告.md。沒有可驗證的同對話完成回呼。下一輪先查報告的還原狀態、兩案、寬度回退及近黑候選，對照 boundary01-film 相鄰畫格與 reference 的舊版 CSV。
