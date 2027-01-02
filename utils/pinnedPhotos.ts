/* 創意拼圖：貼上去的照片，把「解好的畫面」留住。
 *
 * 這些 <img> 沒有掛在頁面上，WebKit 會在背後把解好的像素丟掉；下一次重畫時又得在主執行緒全部重新解一遍 ——
 * 36 張照片一格要 429 毫秒（1/1 量到），放越多、越常莫名卡一下。這裡替每張留一份「畫面上用得到的大小」，
 * 重畫直接貼，不必再解。存檔不走這裡（用原圖）。
 *
 * 只在閒下來時一次做一張；總量有上限，照片預算吃緊時先放掉最久沒用的。 */
import { registerBudget, scheduleBudgetCheck } from './memoryBudget';

type Pin = { bm: ImageBitmap; long: number; used: number };
const pins = new Map<HTMLImageElement, Pin>(), waiting = new Map<HTMLImageElement, number>();
const CAP = 96 * 1048576, STEPS = [384, 512, 640, 768, 896, 1024, 1280, 1536, 2048];
const size = (p: Pin) => p.bm.width * p.bm.height * 4;
const total = () => { let n = 0; for (const p of pins.values()) n += size(p); return n; };
let running = false, epoch = 0, fullAt = -1e9;

/** 畫面上要 need 個像素（長邊）→ 留多大：多留四分之一，縮小貼的時候跟原圖貼起來看不出差別 */
export const pinLong = (need: number, long: number) => Math.min(long, STEPS.find(s => s >= need * 1.25) ?? long);

function drop(img: HTMLImageElement) { const p = pins.get(img); if (p) { pins.delete(img); p.bm.close(); } }
/** 放掉最久沒用、而且至少 2 秒沒畫到的那一張 */
function evict() {
  let pick: HTMLImageElement | null = null, at = performance.now() - 2000;
  for (const [img, p] of pins) if (p.used < at) { at = p.used; pick = img; }
  if (!pick) return false; drop(pick); return true;
}
async function work() {
  if (running) return; running = true; const at = epoch;
  try {
    while (waiting.size && at === epoch) {
      await new Promise(r => setTimeout(r, 30)); if (at !== epoch) return;
      const [img, long] = waiting.entries().next().value as [HTMLImageElement, number]; waiting.delete(img);
      const w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) continue;
      const k = Math.min(1, long / Math.max(w, h)), pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
      while (total() + pw * ph * 4 > CAP && evict()); if (total() + pw * ph * 4 > CAP) { fullAt = performance.now(); waiting.clear(); continue; }   // 放滿了：過兩秒再說，不要每一格都重試
      const bm = await (k < 1 ? createImageBitmap(img, { resizeWidth: pw, resizeHeight: ph, resizeQuality: 'high' }) : createImageBitmap(img)).catch(() => null); if (!bm) continue;
      if (at !== epoch || img.naturalWidth !== w) { bm.close(); continue; }
      drop(img); pins.set(img, { bm, long: Math.max(pw, ph), used: performance.now() }); scheduleBudgetCheck();
    }
  } finally { running = false; if (waiting.size) void work(); }
}
/** 重畫時拿這張照片：有留著、而且夠清楚就給它；沒有就先用原本的那張，同時排隊做一份 */
export function pinnedPhoto(img: HTMLImageElement, need: number): CanvasImageSource {
  const long = Math.max(img.naturalWidth, img.naturalHeight); if (pinQA.off || !long || !(need > 0) || typeof createImageBitmap !== 'function') return img;
  const want = pinLong(need, long), p = pins.get(img); if (p) p.used = performance.now();
  if (p && p.long >= Math.min(long, need * 1.1)) return p.bm;
  if (want <= STEPS[STEPS.length - 1] && performance.now() - fullAt > 2000) { waiting.set(img, want); void work(); }
  return img;
}
export const pinnedBytes = total;
/** 測試用：先不用留著的那份（比對畫面有沒有差） */
export const pinQA = { off: false };
/** 離開工具：全部放掉 */
export function releasePinnedPhotos() { epoch++; waiting.clear(); for (const img of [...pins.keys()]) drop(img); }

registerBudget('pinnedPhotos', {
  bytes: total,
  oldestIdle: () => { let at = Infinity; const old = performance.now() - 2000; for (const p of pins.values()) if (p.used < old) at = Math.min(at, p.used); return at; },
  evictIdle: evict,
});
