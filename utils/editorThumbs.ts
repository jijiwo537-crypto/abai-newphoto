/* 從 utils/editorLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { loadCachedLut, saveCachedLut } from './lutStore';
import { repairLutAtlas, needsLutAtlasRepair, LUT_ATLAS_REPAIR_REVISION } from './lutAtlasRepair';
import { isPhotoInteractionBusy } from './photoInteractionIdle';
/**
 * 濾鏡解好的立方體資料，以及正在下載中的那幾顆。
 *
 * 一定要放在模組層、不能放在元件的 useRef 裡：編輯器每次開關都是一個新的元件實體，
 * 放在裡面等於「每進一次編輯器就把 24 顆濾鏡重新下載＋重新解一次」。
 * 內容只跟濾鏡檔本身有關，跟哪一張照片、哪一次編輯都無關，所以整個 App 共用一份就好。
 */
export const LUT_CACHE: Record<string, { data: Uint8ClampedArray; size: number }> = {};
export const LUT_LOADING: Record<string, Promise<void>> = {};
/** 真的還在下載／解碼中的濾鏡（失敗或完成就拿掉）：重畫只在這段期間等它 */
export const LUT_IN_FLIGHT = new Set<string>();

/* ---- 按鈕縮圖 -------------------------------------------------------------
   縮圖不走 data URL，直接把畫布畫到畫布上：
     - 少一次 PNG 編碼（量到 25 張 128×152 要 22ms）
     - 更重要的是少一次解碼 —— <img> 換 src 之後要等瀏覽器把新圖解好才會換上去，
       中間那一下就是「縮圖突然抖一下」。畫布是同一個節點改內容，不會有這個空檔。
   省下來的成本全部拿去提高解析度。                                          */

/** 縮圖的倍率：跟著螢幕的實際像素密度走，最多 3 倍（手機幾乎都是 2 或 3） */
export const THUMB_DPR = (() => {
  const d = typeof window !== 'undefined' ? (window.devicePixelRatio || 2) : 2;
  return Math.min(3, Math.max(2, Math.round(d)));
})();

/** sig：這一格是照哪一組條件算出來的，一樣就不用重算 */
export type ThumbEntry = { cvs: HTMLCanvasElement; pixels?: ImageData; v: number; sig: string; pending?: number };

/* 前後對比用的原圖（以像素陣列為鑰匙：換照片、合併後陣列換成新的，自然對不上、重做；舊的跟著陣列一起被回收） */
export const compareBitmaps = new WeakMap<Uint8ClampedArray, ImageBitmap>();
export const comparePending = new WeakSet<Uint8ClampedArray>();
export const compareOrder: { px: WeakRef<Uint8ClampedArray>; bmp: ImageBitmap }[] = [];
export function prepareCompareBitmap(px: Uint8ClampedArray | null | undefined, w: number, h: number): void {
  if (!px || !w || !h || px.length !== w * h * 4 || compareBitmaps.has(px) || comparePending.has(px) || typeof createImageBitmap !== 'function') return;
  comparePending.add(px);
  let data: ImageData;
  try { data = new ImageData(px, w, h); } catch { comparePending.delete(px); return; }
  /* 不預乘透明度、不做色彩轉換：貼出來的每個像素跟 putImageData 那條一模一樣 */
  createImageBitmap(data, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    .then(bmp => {
      compareBitmaps.set(px, bmp);
      /* 只留最近兩張：舊的像素陣列若還被別處留著，點陣圖也會一起留著（12/12 連存每次多 9MB）。
         關掉的點陣圖寬高變 0，使用處會自動改回當場貼，畫面一樣 */
      compareOrder.push({ px: new WeakRef(px), bmp });
      while (compareOrder.length > 2) { const o = compareOrder.shift()!; const k = o.px.deref(); if (k && compareBitmaps.get(k) === o.bmp) compareBitmaps.delete(k); try { o.bmp.close(); } catch { /* 已關 */ } }
    }, () => { /* 做不出來就照舊當場貼 */ })
    .finally(() => comparePending.delete(px));
}

/** 12/15 re80：前後對比點陣圖放在模組層，離開修圖後還留著（19MB），疊上下一個工具被 iOS 關掉 → 離開時全部關掉 */
export function dropCompareBitmaps(): void { for (const o of compareOrder.splice(0)) { const k = o.px.deref(); if (k) compareBitmaps.delete(k); try { o.bmp.close(); } catch { /* 已關 */ } } }
export const thumbWorkerLuts = new Set<string>();
/* 系統說記憶體不夠、而且沒有開著的編輯器時：主執行緒那份也只留縮圖列最前面 8 顆（導入時預先算縮圖要用），其他的之後用到再讀
   （讀回來走本機快取，不用重新下載）。編輯器開著時一顆都不動：畫面上正在用 */
/* 專業測試「滑桿不夠順」時要知道慢在哪一段：每一格整條繪製、GLSL 特效各花多少（只留最近 2000 筆） */
export const qaStat = (k: string, ms: number) => {
  const g = ((globalThis as any).__globalCompStats ||= { render: [], fx: [] }) as Record<string, number[]>;
  const a = (g[k] ||= []); a.push(ms); if (a.length > 2000) a.splice(0, a.length - 2000);
};
export type PreThumbs = { at: number; W: number; H: number; px: Map<string, Uint8ClampedArray> };
/** 已經先放上去的預先縮圖（鍵＝縮圖倉庫的鍵）：真正的縮圖算好時拿來比對 */
export const preThumbPx = new Map<string, Uint8ClampedArray>();
/** 兩張縮圖像素幾乎一樣（平均每個顏色差不到 1 階）：肉眼不可能分辨 */
export function thumbsAlike(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false;
  let sum = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) { sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; }
  return sum / n < 1;
}

/** 把一顆濾鏡的查色表準備好（先問本機快取，沒有才下載＋解碼），放進 LUT_CACHE。
 *  模組層：編輯器還沒打開（主頁在選照片）時就能先載，見 warmFilterThumbLuts */
export function loadLutIntoCache(lut: { id: string; url: string }): Promise<void> {
  if (!lut.url || LUT_CACHE[lut.id]) return Promise.resolve();
  if (LUT_LOADING[lut.id]) return LUT_LOADING[lut.id];
  LUT_IN_FLIGHT.add(lut.id);
  const p = (async () => {
    const cacheUrl = needsLutAtlasRepair(lut.url) ? lut.url + '#' + LUT_ATLAS_REPAIR_REVISION : lut.url;
    const cached = await loadCachedLut(lut.id, cacheUrl);
    if (cached) { LUT_CACHE[lut.id] = cached; return; }
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const size = img.width === img.height ? img.width / 8 : 64;
          const size2 = size * size;
          const c = document.createElement('canvas');
          c.width = img.width; c.height = img.height;
          const ctx = c.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(img, 0, 0);
          const originalData = ctx.getImageData(0, 0, img.width, img.height).data;
          c.width = c.height = 0;
          const data = needsLutAtlasRepair(lut.url) ? repairLutAtlas(originalData, img.width, img.height).data : originalData;
          const lutData = new Uint8ClampedArray(size * size * size * 3);
          for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
            const blockX = (b % 8) * size, blockY = (b / 8 | 0) * size;
            const pxIdx = ((blockY + g) * img.width + (blockX + r)) * 4, lutIdx = (b * size2 + g * size + r) * 3;
            lutData[lutIdx] = data[pxIdx]; lutData[lutIdx + 1] = data[pxIdx + 1]; lutData[lutIdx + 2] = data[pxIdx + 2];
          }
          LUT_CACHE[lut.id] = { data: lutData, size };
          saveCachedLut(lut.id, cacheUrl, lutData, size);
        } catch { /* 解不出來：下次再試 */ }
        resolve();
      };
      img.onerror = () => resolve();
      img.src = lut.url;
    });
  })().finally(() => { LUT_IN_FLIGHT.delete(lut.id); if (!LUT_CACHE[lut.id]) delete LUT_LOADING[lut.id]; });
  LUT_LOADING[lut.id] = p;
  return p;
}

/** 等這一幀畫出來之後才開始（再加 delay）：切分頁時先讓新分頁出現，縮圖再慢慢補。
 *  回傳取消函式。 */
export function afterPaint(fn: () => void, delay = 0): () => void {
  let t = 0, dead = false;
  const r = requestAnimationFrame(() => { if (!dead) t = window.setTimeout(fn, delay); });
  return () => { dead = true; cancelAnimationFrame(r); window.clearTimeout(t); };
}

/**
 * 一格一格把縮圖算出來，每做滿約 14ms 就讓瀏覽器喘一口氣，整排算完才呼叫 done。
 * make 回傳 false 代表這一格這輪先跳過（例如濾鏡檔還沒下載完）。
 * emit 是「把已經算好的貼上畫面」，一批做完就叫一次（很便宜，只是幾個 drawImage）。
 */
export function runThumbChunks<T>(
  items: T[],
  make: (item: T) => boolean,
  emit: () => void,
  cancelled: () => boolean,
  done: () => void,
): void {
  let i = 0;
  let dirty = false;
  const flush = () => { if (dirty) { emit(); dirty = false; } };
  const step = () => {
    if (cancelled()) return;
    /* 介面進場動畫中：縮圖照樣馬上開始算（不會晚出現），但每一段只算 4ms 就讓出來，
       不會有一段長時間佔住主執行緒、讓動畫掉格；平常一段 14ms */
    const deadline = performance.now() + (isPhotoInteractionBusy() ? 4 : 14);
    while (i < items.length) {
      if (make(items[i])) dirty = true;
      i++;
      if (performance.now() >= deadline) break;
    }
    flush();
    if (i >= items.length) { done(); return; }
    setTimeout(step, 0);
  };
  step();
}
