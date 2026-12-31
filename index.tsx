
import './styles.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { CrashGuard } from './components/CrashGuard';
import { installSliderTouch } from './utils/sliderTouch';
import { installScreenRevive } from './utils/screenRevive';
import { installTapOnly } from './utils/tapOnly';
import { setupNativeShell } from './utils/native';
import { nameAlertButtons } from './utils/nativeGlass';
import { installAlphaGuard } from './utils/alphaGuard';
import { installVideoLengthGuard } from './utils/videoLengthGuard';
import { installCanvasShadowSpace } from './utils/canvasShadowSpace';
/* 專業測試（原生模式）中途被取消時，測試打開的原生開關會一直留著，使用者平常用就走到還在試驗的原生路線。
   測試每做一項都會重設這個時間；超過 2 小時沒更新＝測試已經不在跑，開關收回 */
try { const t = Number(localStorage.getItem('abaiqa:natSet') || 0); if (t && Date.now() - t > 2 * 3600_000) { for (const k of ['abaiNativeCollage', 'abaiNativeCollageGlobal', 'abaiNativeCollageSpatial', 'abaiNativeCollageSeam', 'abaiNativeEdit', 'abaiqa:natSet']) localStorage.removeItem(k); } } catch { /* 無痕 */ }


const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

/* 滑桿撐大的那一圈觸控範圍：只認拖曳，點擊照樣傳給底下的按鈕。
   裝在 document 上、只裝一次，跟任何元件的生命週期無關。 */
installSliderTouch();
installScreenRevive();

/* 按鈕只認「點一下」：按著不放很久才鬆手的那一次不算數。
   跟上面一樣裝在 document 上、只裝一次。 */
installTapOnly();

/* 有的瀏覽器的畫布陰影會跟著矩陣縮放（不照規格），預覽的發光就散到看不見。
   開頭量一次，需要時改成照規格的行為（見 utils/canvasShadowSpace）。 */
installCanvasShadowSpace();

/* 包成 App 時的原生設定（目前只有狀態列的字色）。
   網頁版在函式第一行就會回去，什麼都不會載、什麼都不會做。 */
void setupNativeShell();
void nameAlertButtons();

installAlphaGuard();
/* 影片只能導入 10 秒以內：任何來源（相簿、系統選擇器、檔案 App、分享）都在這裡擋 */
installVideoLengthGuard();
const root = ReactDOM.createRoot(rootElement);
/* 開發模式的 StrictMode 會把每個元件掛載兩次，修圖頁的 GPU 因此被當成「已離開」一直走備援路；
   電腦上空跑手機測項時關掉，才會跟正式版（手機）走同一條路。正式版本來就只掛載一次，沒有差別 */
const Strict = (window as any).__qaDry ? React.Fragment : React.StrictMode;
root.render(
  <Strict>
    <CrashGuard>
      <App />
    </CrashGuard>
  </Strict>
);
