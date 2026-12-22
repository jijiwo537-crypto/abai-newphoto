/* 是不是在 App（Capacitor）裡。獨立成小檔：utils/native.ts 會連帶載入整個 App，
   只需要這個判斷的模組（記憶體壓力、外掛工具、原生共用核心會用到的繪圖程式）從這裡匯入。 */
import { Capacitor } from '@capacitor/core';

export const isNative = (): boolean => {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
};

/** 原生功能開關（12/8 起 App 裡預設打開）：'1' 開、'0' 關、沒設定＝App 裡開、網頁版關。測試要比網頁畫法時設 '0' */
export const nativeFlag = (key: string): boolean => {
  try { const v = localStorage.getItem(key); if (v === '1') return true; if (v === '0') return false; } catch { /* 無痕 */ }
  /* 12/8 實機：預設打開後整套測試網頁程序被關 4 次，先改回預設關。
     12/9 根因已修（原生層開著時網頁還在預存含照片的整張圖塊、全解析度快照、閒置預熱），
     原生照片層、原生存檔實機全過 → App 裡改回預設打開 */
  /* 12/9 傍晚：預設打開後使用者實際操作創意拼圖／拼圖，放大縮小時照片被裁掉、拖滑桿時照片閃爍消失、
     畫面不跟滑桿 → 測試沒抓到。立刻改回預設關，補上抓得到這些問題的測試、全部修好再開 */
  return false;
};

/** 12/11：拼圖原生那幾段（整體特效、單張特效交給原生）跟原生照片層一起預設打開：App 裡沒設定＝開、'0' 關。
 *  （之前用 nativeFlag 預設關，只有跑過專業測試的手機被測試打開，一般使用者其實走網頁畫法） */
export const nativeOnFlag = (key: string): boolean => {
  /* 測試頁的假原生層（tests/native-parity/scene/soloLayer.ts）指定的開關也算開著：瀏覽器裡才比得到「交給原生的資料」 */
  if (!isNative() && !(globalThis as any).__abaiFakeLayer?.flags?.includes(key)) return false;
  try { return localStorage.getItem(key) !== '0'; } catch { return true; }
};
