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
