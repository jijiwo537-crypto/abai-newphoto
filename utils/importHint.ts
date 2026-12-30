/** 導入中的轉圈要顯示什麼字：單張 RAW 要先解析一段時間，顯示「正在解析 RAW」而不是一般的「匯入中」 */
import { useSyncExternalStore } from 'react';

let rawHint = false;
const subs = new Set<() => void>();
export function setRawImportHint(on: boolean) {
  if (rawHint === on) return;
  rawHint = on;
  subs.forEach(f => f());
}
export function useRawImportHint() {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => rawHint);
}

/* 導入影片時轉圈下面的字（12/26 使用者還在挑：匯入中／影片準備中／正在載入影片／馬上就好）。要換只改這一行，翻譯在 translations.json */
export const VIDEO_IMPORT_TEXT = '影片準備中';
let videoHint = false;
export function setVideoImportHint(on: boolean) {
  if (videoHint === on) return;
  videoHint = on;
  subs.forEach(f => f());
}
export function useVideoImportHint() {
  return useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => videoHint);
}
