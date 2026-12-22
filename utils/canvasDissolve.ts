/* 12/23（使用者：進出動畫頁，上方的東西會閃一下）
   真螢幕錄影逐格看：滑動一到定位，圖案、文字在同一格全部消失（動畫第 0 秒大家都還沒出場）；離開時從動畫中途一格跳回靜止。
   兩邊都改成平順溶接。每一格都是「舊 ×(1−p)＋新 ×p」的精確混合：兩張一樣的地方完全不變，半透明的遮罩也不會變深或變淡 */
const ctxOf = (c: HTMLCanvasElement) => c.getContext('2d') as CanvasRenderingContext2D;
/** 現在畫面的複本（同一種色域） */
export function canvasCopy(cv: HTMLCanvasElement): HTMLCanvasElement | null {
  if (!cv.width || !cv.height) return null;
  try {
    const c = document.createElement('canvas'), colorSpace = ctxOf(cv)?.getContextAttributes?.()?.colorSpace ?? 'srgb'; c.width = cv.width; c.height = cv.height;
    const g = c.getContext('2d', { colorSpace }) as CanvasRenderingContext2D | null; if (!g) return null;
    g.drawImage(cv, 0, 0); return c;
  } catch { return null; }   // 記憶體不夠就不溶接，照舊直接換
}
export const canvasFree = (c: HTMLCanvasElement | null | undefined) => { if (c) c.width = c.height = 1; };
export const smooth = (p: number) => { const t = Math.max(0, Math.min(1, p)); return t * t * (3 - 2 * t); };
/** cv 上已經畫好「新的」：變成 舊 ×(1−p)＋新 ×p。next 有給就用它當新的（cv 上原本的內容不算） */
export function canvasMix(cv: HTMLCanvasElement, from: HTMLCanvasElement, p: number, next?: HTMLCanvasElement) {
  const g = ctxOf(cv), W = cv.width, H = cv.height, q = Math.max(0, Math.min(1, p));
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true; g.filter = 'none'; g.shadowColor = 'transparent';
  if (next) { g.globalCompositeOperation = 'copy'; g.globalAlpha = q; g.drawImage(next, 0, 0, W, H); }
  else if (q < 1) { g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.fillStyle = `rgba(0,0,0,${q})`; g.fillRect(0, 0, W, H); }
  if (q < 1) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 - q; g.drawImage(from, 0, 0, W, H); }
  g.restore();
}
/** 在 cv 上從 from 溶接到 to（to＝cv 現在的樣子，結束時原樣放回）。主執行緒剛好在忙的那幾格不算時間，不會一次跳完 */
export function canvasDissolve(cv: HTMLCanvasElement, from: HTMLCanvasElement, to: HTMLCanvasElement, ms: number, alive: () => boolean): Promise<void> {
  return new Promise(done => {
    let spent = 0, last = performance.now();
    canvasMix(cv, from, 0, to);
    const step = () => {
      if (!alive()) { done(); return; }
      const now = performance.now(); spent += Math.min(34, now - last); last = now;
      canvasMix(cv, from, smooth(spent / ms), to);
      if (spent >= ms) done(); else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
