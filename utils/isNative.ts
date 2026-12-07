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
  /* 12/8 實機：預設打開後整套測試網頁程序被關 4 次，先改回預設關，修好再開 */
  return false;
};
