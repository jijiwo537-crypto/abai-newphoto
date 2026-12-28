/* 預覽用的照片小副本（跨頁拼圖）。
 *
 * 如果每張照片在畫面上都用原圖（一張 1200 萬像素解開約 48MB），
 * 但手機畫面上一格照片通常只有幾百個點寬。這裡在導入時替每張照片做一份「預覽用」的小副本，
 * 畫面上需要多少就給多少：
 *   ‧ 一般大小：用小副本（長邊 PREVIEW_LONG）；
 *   ‧ 放大到小副本不夠清楚時（畫面放大、格子裡放大、圖層拉大）：先在背景把原圖讀好、解碼完，
 *     再換上原圖（不會出現空白或閃一下）；
 *   ‧ 存檔、構圖、草稿、復原紀錄一律還是原圖的網址 —— 成品畫質不受影響。
 * 程式裡存的永遠是原圖網址；只有「畫到預覽上」的那幾個地方透過 previewSrc() 換成適合的那一份。 */
import { useEffect, useState } from 'react';
import { loadImage as loadImg, resampleImage, fitLong } from './imageResample';
import { registerTrim } from './memoryPressure';
import { nativePathOf } from './nativeBridge';
import { nativeDownsample, nativeImageSize } from './nativeImage';
import { registerBudget, scheduleBudgetCheck } from './memoryBudget';

/* 兩級小副本：一般大小的圖層（例如一頁放二十幾張）只要 1024，拉大才做 2048，再大才用原圖。
   一頁二十幾張的時候，只用一級 2048 的話預覽光照片就要兩百多 MB */
export const PREVIEW_LONG = 1024;
export const PREVIEW_MID = 2048;
/** 照片少的時候，大張的用這一級：整頁照片在 3 倍螢幕上長邊約 1750 像素，2048 只多一成七，縮放顯示會軟；3072 有 1.75 倍 */
export const PREVIEW_HIGH = 3072;

/**
 * 預覽清晰度：照片的點陣只比螢幕多一、兩成時，系統縮放顯示會糊成八成左右，要有約 2 倍才跟成品一樣利。
 * need＝剛好夠用的像素；回傳實際要準備多少。拖動、縮放中都是同一份（不會動的時候變糊、放手才清楚）。
 * 記憶體：解開後 3072 約 28MB、2048 約 13MB。照片越多給得越保守，最多約 260MB（iPhone 13 Pro 也安全）；
 * 超過 16 張照舊只給剛好夠用的。絕不會因為這個去讀原圖。
 */
export function sharpNeed(need: number, photos: number): number {
  if (!(need > 0) || photos > 16) return need;
  const cap = (photos <= 4 ? PREVIEW_HIGH : PREVIEW_MID) * 0.97;
  return Math.max(need, Math.min(cap, need * 2));
}
/** 這個專案裡有幾張照片（有小副本的才算，小圖本來就不佔多少） */
export const previewPhotoCount = () => { let n = 0; for (const e of copies.values()) if (e.small) n++; return n; };

interface Entry { small: string | null; smallLong: number; long: number; orig: HTMLImageElement | null; origReady: boolean; origLoading: boolean;
  mid: string | null; midLong: number; midLoading: boolean; midFails?: number; type: string;
  /** 畫面上是不是正在用原圖；不用了從什麼時候開始（共用記憶體預算靠它挑要放掉哪一張） */
  wantOrig?: boolean; wantAt?: number; idleAt?: number;
  /** 小副本是原生端做的檔案網址（不是 blob），收掉時不用 revoke */
  nativeSmall?: boolean }
const copies = new Map<string, Entry>();
const pending = new Map<string, Promise<void>>();
let session = 0;
let version = 0;
const subs = new Set<(v: number) => void>();
const bump = () => { version++; whenPreviewStill(tell); };
const tell = () => subs.forEach(f => f(version));

/* 手指正在縮放、移動時，畫面一格都不能被「換更清楚的那份」打斷（換一份要整個編輯器重畫一次）。
   等 0.14 秒沒有再動才換；按著停住也算停，所以按著和放手一樣會變到最清楚。 */
const STILL_MS = 140;
let movedAt = -1e9, stillTimer: ReturnType<typeof setTimeout> | 0 = 0;
const waiting = new Set<() => void>();
export const markPreviewMove = () => { movedAt = performance.now(); };
export function whenPreviewStill(f: () => void) {
  const left = STILL_MS - (performance.now() - movedAt);
  if (left <= 0 && !stillTimer) { f(); return; }
  waiting.add(f);
  if (!stillTimer) stillTimer = setTimeout(flushStill, Math.max(1, left) + 4);
}
function flushStill() {
  stillTimer = 0;
  const left = STILL_MS - (performance.now() - movedAt);
  if (left > 0) { stillTimer = setTimeout(flushStill, left + 4); return; }
  const all = [...waiting]; waiting.clear(); all.forEach(f => f());
}

/** 預覽畫面目前放大幾倍（跨頁拼圖的雙指縮放）。畫到預覽上需要多少像素要乘它 */
let viewZoom = 1;
export function setPreviewZoom(k: number) {
  // GridLayoutTool 只在手勢結束提交倍率。小幅連續縮放也可能剛好跨過解析度門檻。
  const next = Math.max(1, k || 1);
  if (next === viewZoom) return;
  viewZoom = next;
  bump();
}
export const previewZoom = () => viewZoom;

/* 雙指縮放手勢進行中：每一頁的內容當成一張固定的圖，只跟著整條一起放大縮小，
   中途不重畫、不換解析度（不然每一格各自重新對齊像素，看起來就是一直在細微地動）。
   手指放開才照最後的倍率畫一次清楚的。 */
let gestureActive = false;
export const setPreviewGesture = (on: boolean) => { gestureActive = on; };
export const previewGesture = () => gestureActive;

/** 用完的照片立刻放掉解碼記憶體（一張 1200 萬像素約 48MB），不等系統哪天回收 */
const drop = (im: HTMLImageElement | null | undefined) => { if (im) { im.onload = im.onerror = null; im.removeAttribute('src'); } };

/** 原圖縮成長邊 target 的一份，回傳網址 */
async function shrink(im: HTMLImageElement, target: number, type: string): Promise<string> {
  const { w, h } = fitLong(im.naturalWidth, im.naturalHeight, target);
  const r = await resampleImage(im, w, h, /png|webp|gif|avif/i.test(type), 0.95);
  if (!r) throw new Error('shrink');
  /* 只需要網址；這張解碼好的圖先留一下（畫面換上同一個網址時不用重新解碼、不會閃），換好就放掉。
     以前丟著等系統回收，回主頁後還佔 27MB（12/28 實機 pickHaptic 抓到） */
  setTimeout(() => drop(r.img), 1500);
  return r.url;
}

/** 導入照片時呼叫（等它做完再放進畫面）：原圖比 PREVIEW_LONG 大就做一份小副本 */
export async function ensurePreviewCopy(url: string, type = ''): Promise<void> {
  if (!url || copies.has(url)) return Promise.resolve();
  const run = pending.get(url);
  if (run) return run;
  const owner = session;
  const p = (async () => {
    /* App 裡、照片從系統選擇器來的：原生端用 ImageIO 在解碼時就縮小，WebKit 完全不必解開原圖 */
    const nativePath = nativePathOf(url);
    if (nativePath) {
      const size = await nativeImageSize(nativePath);
      const long = size ? Math.max(size.width, size.height) : 0;
      const small = long > PREVIEW_LONG * 1.15 ? await nativeDownsample(nativePath, PREVIEW_LONG) : null;
      if (owner !== session) return;
      if (small) {
        copies.set(url, { small: small.url, smallLong: PREVIEW_LONG, long, orig: null, origReady: false, origLoading: false, mid: null, midLong: 0, midLoading: false, type, nativeSmall: true });
        bump(); return;
      }
    }
    try {
      const im = await loadImg(url);
      if (owner !== session) { drop(im); return; }
      const w = im.naturalWidth, h = im.naturalHeight, long = Math.max(w, h);
      if (!long || long <= PREVIEW_LONG * 1.15) { copies.set(url, { small: null, smallLong: long, long, orig: im, origReady: true, origLoading: false, mid: null, midLong: 0, midLoading: false, type }); return; }
      const small = await shrink(im, PREVIEW_LONG, type).finally(() => drop(im));
      if (owner !== session) { URL.revokeObjectURL(small); return; }
      copies.set(url, { small, smallLong: PREVIEW_LONG, long, orig: null, origReady: false, origLoading: false, mid: null, midLong: 0, midLoading: false, type });
    } catch {
      if (owner !== session) return;
      copies.set(url, { small: null, smallLong: 0, long: 0, orig: null, origReady: true, origLoading: false, mid: null, midLong: 0, midLoading: false, type });
    }
    bump();
  })();
  pending.set(url, p);
  try { await p; }
  finally { if (pending.get(url) === p) pending.delete(url); }
}

/** 一整批（接回草稿）：一次最多兩張，記憶體尖峰只多兩張原圖。任何一張失敗或卡住都不擋整份（最多等 20 秒） */
export async function ensurePreviewCopies(urls: (string | undefined)[]): Promise<void> {
  const list = [...new Set(urls.filter((u): u is string => !!u))]; let next = 0;
  const worker = async () => { while (next < list.length) await ensurePreviewCopy(list[next++]).catch(() => {}); };
  await Promise.race([Promise.all([worker(), worker()]), new Promise(r => setTimeout(r, 20000))]);
}

/* need=0 是縮圖、卡片這類「不知道多大」的查詢，不算數；同一張照片可能好幾處同時在畫，
   剛剛（1.5 秒內）還有人要原圖就先不算閒置 */
const origIdle = (e: Entry, need: number) => {
  if (!e.wantOrig || need <= 0) return;
  const now = Date.now();
  if (now - (e.wantAt || 0) < 1500) return;
  e.wantOrig = false; e.idleAt = now;
  if (e.orig) scheduleBudgetCheck();
};

/**
 * 預覽上畫這張照片要用哪一份網址。need＝畫面上它實際佔的「裝置像素」長邊（不知道就傳 0）。
 * 小副本夠清楚就用小副本；不夠的話原圖解碼好了就用原圖，還沒好就先用小副本、同時開始讀原圖。
 */
export function previewSrc(url: string, need = 0): string {
  const e = url ? copies.get(url) : undefined;
  if (!e || !e.small) return url;
  if (need <= e.smallLong * 0.98) { origIdle(e, need); return e.small; }
  // 中間兩級：原圖比它大很多才值得做
  const level = [PREVIEW_MID, PREVIEW_HIGH].find(l => e.long > l * 1.15 && need <= l * 0.98);
  if (level) {
    origIdle(e, need);
    if (e.mid && e.midLong >= level) return e.mid;
    if (!e.midLoading) {
      e.midLoading = true;
      const np = nativePathOf(url);
      (np ? nativeDownsample(np, level).then(r => { if (!r) throw new Error('native'); return r.url; })
          : loadImg(url).then(im => shrink(im, level, e.type).finally(() => drop(im)))).then(u => {
            if (copies.get(url) !== e) { if (u.startsWith('blob:')) URL.revokeObjectURL(u); return; }
            // 被換下來的那一級畫面上可能還在用：等換好了再收
            const old = e.mid; e.mid = u; e.midLong = level; e.midLoading = false; bump();
            if (old?.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(old), 10000);
          })
        .catch(() => { e.midFails = (e.midFails || 0) + 1; e.midLoading = e.midFails >= 3; });
    }
    // 還在產生：先沿用已解碼的原圖、或小一級的那份。
    return e.origReady ? url : e.mid ?? e.small;
  }
  e.wantOrig = true; e.wantAt = Date.now();
  if (e.origReady) return url;
  if (!e.origLoading) {
    e.origLoading = true;
    loadImg(url).then(async im => {
      await im.decode?.();
      if (copies.get(url) !== e) { drop(im); return; }
      if (!im.naturalWidth || !im.naturalHeight) { e.origLoading = false; return; }
      e.orig = im;
      e.origReady = true;
      bump();
      scheduleBudgetCheck();
    }).catch(() => { e.origLoading = false; });
  }
  // 等原圖時沿用現有的 2048 副本，避免先退回 1024。
  return e.mid ?? e.small;
}

/** 預覽用的副本換了（做好了、或改用原圖了）時讓元件重畫 */
export function usePreviewCopies(): number {
  const [v, setV] = useState(version);
  useEffect(() => { subs.add(setV); setV(version); return () => { subs.delete(setV); }; }, []);
  return v;
}
export const previewCopiesVersion = () => version;
export const subscribePreviewCopies = (f: (v: number) => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** 離開跨頁拼圖時收掉小副本 */
export function forgetPreviewCopies() {
  for (const e of copies.values()) { drop(e.orig); e.orig = null; if (e.small && !e.nativeSmall) URL.revokeObjectURL(e.small); if (e.mid && e.mid.startsWith('blob:')) URL.revokeObjectURL(e.mid); }
  session++; copies.clear(); pending.clear(); viewZoom = 1; gestureActive = false;
}

/* 記憶體吃緊時：放掉已經讀進來的大原圖（還要用的時候 previewSrc 會先用小副本、再重新讀） */
registerTrim('previewCopies', () => {
  let changed = false;
  for (const e of copies.values()) if (e.small && e.orig) { drop(e.orig); e.orig = null; e.origReady = false; e.origLoading = false; changed = true; }
  if (changed) bump();
});

/* 共用記憶體預算：已經讀進來、但畫面已經不用的原圖（放大看完又縮回去）算閒置，超過預算時從最久的放掉 */
const idleOrig = () => {
  let pick: Entry | null = null;
  for (const e of copies.values()) if (e.small && e.orig && !e.wantOrig && (!pick || (e.idleAt || 0) < (pick.idleAt || 0))) pick = e;
  return pick;
};
registerBudget('previewCopies', {
  bytes: () => { let n = 0; for (const e of copies.values()) if (e.small && e.orig) n += e.orig.naturalWidth * e.orig.naturalHeight * 4; return n; },
  oldestIdle: () => idleOrig()?.idleAt ?? Infinity,
  evictIdle: () => { const e = idleOrig(); if (!e) return false; drop(e.orig); e.orig = null; e.origReady = false; e.origLoading = false; return true; },
});
