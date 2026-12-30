/* App 放到背景一陣子，系統會把畫布（點陣圖）的內容收走：回來時畫布是空的，但程式記得「內容沒變」就不會重畫，
   佈局方塊、照片就一塊一塊不見（使用者 12/30 回報）。文字、線條、SVG 是瀏覽器自己會重畫，只有畫布要我們自己來。
   這裡在回到前景時發一個訊號，每一種畫布各自照現在的內容重畫一次。
   lost＝真的被收走了（拿一張小畫布當樣本，回來時看它還在不在）：連快取的點陣一起丟掉重做 */
import { trimMemory } from './memoryPressure';

export const SCREEN_REVIVE = 'abai-screen-revive';
export type ScreenRevive = { lost: boolean };
export const onScreenRevive = (cb: (d: ScreenRevive) => void) => {
  const f = (e: Event) => cb((e as CustomEvent<ScreenRevive>).detail);
  window.addEventListener(SCREEN_REVIVE, f);
  return () => window.removeEventListener(SCREEN_REVIVE, f);
};
export const reviveScreen = (lost: boolean) => {
  if (lost) trimMemory('background');
  window.dispatchEvent(new CustomEvent<ScreenRevive>(SCREEN_REVIVE, { detail: { lost } }));
};

/** 樣本要夠大才會跟真正的畫布放在同一種記憶體裡（太小的系統會改用一般記憶體，永遠不會被收走） */
const SIDE = 256;
let sample: HTMLCanvasElement | null = null;
const arm = () => {
  sample ??= document.createElement('canvas');
  sample.width = sample.height = SIDE;
  const c = sample.getContext('2d'); if (!c) return;
  c.fillStyle = '#fff'; c.fillRect(0, 0, SIDE, SIDE);
};
const wiped = () => {
  try { return !!sample && sample.getContext('2d')!.getImageData(SIDE / 2, SIDE / 2, 1, 1).data[3] < 255; } catch { return true; }
};
let installed = false;
export const installScreenRevive = () => {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  let left = 0, asked = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { left = performance.now(); arm(); return; }
    if (!left) return;
    const away = performance.now() - left; left = 0;
    requestAnimationFrame(() => { const lost = wiped(); if (lost || away > 2000) reviveScreen(lost); });
  });
  /* 在前景時顯示卡程序也可能被系統重開（記憶體吃緊）。平常自己收掉 WebGL 也會有這個事件，所以一樣看樣本還在不在 */
  window.addEventListener('abai-gl-lost', () => {
    if (asked || document.visibilityState !== 'visible') return;
    asked = window.setTimeout(() => { asked = 0; if (sample && wiped()) { arm(); reviveScreen(true); } }, 120);
  });
  arm();
};
