/* 照片的「解析度分級」：每張照片只留成品真正用得到的解析度。
 *
 * 照片如果都以原始尺寸留在記憶體裡（一張 1200 萬像素解開約 48MB，
 * 4800 萬像素約 190MB）——但成品最大就是長邊 4096，一張只佔一小格的照片，
 * 存檔時實際只會用到幾百萬像素，多的全部被縮掉。放好幾張大照片時記憶體爆掉、網頁閃退。
 *
 * 做法（跟專業拼圖軟體一樣）：
 *   ‧ 照片的「邏輯尺寸」永遠是原圖尺寸（排版、裁切、存檔尺寸全部照原圖算）；
 *   ‧ 實際拿來畫的那張（drawable）只做到「需要的長邊」：成品需要多少＋一點餘裕，
 *     原圖比這個小就直接用原圖，不重新編碼；
 *   ‧ 原始檔案一直留著（只是壓縮過的檔案，幾 MB）：照片被放大、換成更大的格子、
 *     預覽放大到超過現有細節、或要存檔時，從原檔重新做一張更清楚的換上去。
 * 所以成品的畫質不會變差，只是不再為「根本用不到的像素」付記憶體。 */
import { loadImage as loadImg, resampleImage, fitLong } from './imageResample';
import { registerBudget, scheduleBudgetCheck } from './memoryBudget';
import { nativePathOf } from './nativeBridge';
import { nativeDownsample, nativeImageSize, blobToNativeFile, removeNativeFilesLater } from './nativeImage';
import { isNative } from './isNative';
import { stabilityCrumb } from './stability';

/** 長邊的分級。分級是為了不要每放大一點點就重做一張 */
export const TIER_STEPS = [1280, 1600, 2048, 2560, 3072, 3584, 4096, 4608, 5120, 6144, 7168, 8192];
/** 需要的長邊 → 該做多大（多留 12% 餘裕，原圖比它小就用原圖） */
export const pickTier = (required: number, long: number) => {
  const want = required * 1.12;
  for (const t of TIER_STEPS) if (t >= want) return Math.min(t, long);
  return long;
};

interface Entry {
  ow: number; oh: number; alpha: boolean;
  /** 目前最清楚的那一張與它的長邊 */
  img: HTMLImageElement; tier: number;
  /** 正在做的那一張（同一張照片同時只做一張，要更大的話做完再做） */
  job: { tier: number; p: Promise<HTMLImageElement | null> } | null;
  /** 自己做出來的檔案網址（離開時一起收掉）。被取代的舊版本不立刻收：復原紀錄裡可能還拿著它 */
  made: string[];
  /** 換下來、但復原紀錄可能還拿著的自己開的 <img>（原生檔案網址那種）：離開工具時一起放掉像素 */
  retired: HTMLImageElement[];
}
const reg = new Map<string, Entry>();
/* 12/8 晚：這個模組自己開的 <img>（不管網址是 blob: 還是原生檔案網址）。以前只靠「網址在 made 裡」判斷是不是自己的，
   但 App 裡縮圖都是原生做好、用檔案網址交回來（不是 blob:，不會進 made）→ 離開工具、換更清楚版本時都沒放掉解碼的像素。
   實機記帳：同一行開的照片每進一次拼圖多 60MB（5 張），一路累積到網頁程序 1.6GB 被系統收掉 */
const owned = new WeakSet<HTMLImageElement>();
const own = (im: HTMLImageElement) => { owned.add(im); return im; };
/** 已經交給原生的原檔（網頁的 blob 網址 → 原生暫存檔），同一張只寫一次；離開時刪掉 */
const handedOff = new Map<string, string>();

/** 從原圖做一張長邊 long 的 */
/* 12/10 實機：回主頁後還有 60MB 分級圖 —— 離開工具（forgetTiered 全部）時還在做的那張，做好時工具已經走了，沒人放它。
   離開之後才做好、而且沒有新工具要這張照片 → 當場放掉 */
let leaveEpoch = 0;
async function make(src: string, e: Pick<Entry, 'ow' | 'oh' | 'alpha'>, long: number): Promise<{ img: HTMLImageElement; url: string } | null> {
  const ep = leaveEpoch;
  const m = await make0(src, e, long);
  if (m && ep !== leaveEpoch && !reg.has(src)) { m.img.removeAttribute('src'); if (m.url.startsWith('blob:')) URL.revokeObjectURL(m.url); return null; }
  return m;
}
/* 1/2：1600 萬 → 600 萬像素。一般 1200 萬像素的照片由網頁縮，每張要先整張解開（約 48MB）；用了很久之後再一次放 36 張，
   網頁程序會超過上限被系統關掉。從相簿選的本來就走原生，這裡只是讓其他來源也一樣 */
export const NATIVE_SHRINK_FROM = 6_000_000;
async function make0(src: string, e: Pick<Entry, 'ow' | 'oh' | 'alpha'>, long: number): Promise<{ img: HTMLImageElement; url: string } | null> {
  /* App 裡、照片從系統選擇器來的：原生端用 ImageIO 在解碼時就縮小，WebKit 不必解開原圖 */
  const nativePath = nativePathOf(src);
  if (nativePath) {
    const r = await nativeDownsample(nativePath, long);
    if (r) {
      const img = own(await loadImg(r.url));
      try { await img.decode?.(); } catch { /* 解碼延後也沒關係 */ }
      return { img, url: r.url };
    }
  }
  /* App 裡、照片不是從系統選擇器來的（分享、拖進來、測試產生的檔案）：大照片先把檔案交給原生，
     原生解碼時就縮小 —— 網頁不必整張解開 4800 萬像素（約 190MB）再縮（12/6 實機：3 張 4800 萬像素的創意拼圖，
     換成長邊 6144 那一下網頁程序被關）。原生寫檔失敗就照舊網頁縮 */
  if (!nativePath && isNative() && src.startsWith('blob:') && e.ow * e.oh >= NATIVE_SHRINK_FROM) {
    try {
      let path = handedOff.get(src);
      if (!path) {
        const blob = await (await fetch(src)).blob();
        path = await blobToNativeFile(blob, e.alpha ? 'png' : 'jpg');
        handedOff.set(src, path);
      }
      const r = await nativeDownsample(path, long);
      if (r) {
        const img = own(await loadImg(r.url));
        try { await img.decode?.(); } catch { /* 解碼延後也沒關係 */ }
        return { img, url: r.url };
      }
    } catch { /* 照舊網頁縮 */ }
  }
  const original = await loadImg(src);
  const { w, h } = fitLong(e.ow, e.oh, long);
  try { const m = await resampleImage(original, w, h, e.alpha, 0.97); if (m) own(m.img); return m; }
  // 原圖整張解開的像素（1200 萬像素約 48MB）縮完就放，不等系統回收（這個 <img> 只有這裡用）
  finally { original.removeAttribute('src'); }
}

/* 做更清楚版本的工作，所有照片排成一列、一次只做一張：
   放大時五張照片會同時要求換清楚，每張都要把原圖整張解開再縮（約 48MB＋縮好的那張），五張一起做記憶體瞬間多出好幾百 MB，
   iPhone 會直接把網頁程序關掉（實機 12/6：「照片換更清楚」之後閃退）。排隊之後同一時間最多一張，畫面上那張換得慢一點點而已 */
let makeQueue: Promise<unknown> = Promise.resolve();
const queuedMake = <T,>(job: () => Promise<T>): Promise<T> => {
  const run = makeQueue.then(job, job);
  makeQueue = run.catch(() => null);
  return run;
};

const mayHaveAlpha = (type: string) => /png|webp|gif|avif|svg/i.test(type || '');

/**
 * 打開一張照片：讀原圖尺寸（只讀檔頭，不整張解碼），再做出「起始長邊」那一張。
 * initialLong 傳 Infinity＝整張照原圖。回傳畫用的那張與原圖尺寸（邏輯尺寸）。
 */
export async function openTiered(src: string, type: string, initialLong: number): Promise<{ img: HTMLImageElement; ow: number; oh: number }> {
  /* App 裡有原生路徑時，尺寸只讀檔頭；原圖要等真的需要原尺寸才讀進 WebKit */
  const nativePath = nativePathOf(src);
  const nativeSize = nativePath ? await nativeImageSize(nativePath) : null;
  const head = nativeSize ? null : await loadImg(src);
  const ow = nativeSize ? nativeSize.width : head!.naturalWidth, oh = nativeSize ? nativeSize.height : head!.naturalHeight, long = Math.max(ow, oh);
  const alpha = mayHaveAlpha(type);
  const tier = Math.min(long, initialLong >= long ? long : pickTier(initialLong / 1.12, long));
  let img: HTMLImageElement | null = null, made: string[] = [];
  if (tier < long) {
    stabilityCrumb(`照片導入：長邊 ${tier}（原圖 ${ow}×${oh}）`, true);
    try { const m = await queuedMake(() => make(src, { ow, oh, alpha }, tier)); if (m) { img = m.img; made = m.url.startsWith('blob:') ? [m.url] : []; } }
    catch { /* 做不出來就用原圖，不影響功能 */ }
  }
  const full = !img;
  if (!img) img = own(head ?? await loadImg(src));
  else if (head) head.removeAttribute('src');   // 只拿來讀尺寸的原圖：縮好的那張已經有了，原圖解開的像素當場放
  const prev = reg.get(src);
  if (prev) prev.made.forEach(u => URL.revokeObjectURL(u));
  reg.set(src, { ow, oh, alpha, img, tier: full ? long : tier, job: null, made, retired: prev ? [...prev.retired, ...(owned.has(prev.img) && prev.img !== img ? [prev.img] : [])] : [] });
  scheduleBudgetCheck();
  return { img, ow, oh };
}

/** 接回草稿時打開一張物件照片：草稿只有網址、沒有檔案類型，先問出類型（去背圖要保留透明）。分級做不出來就用原圖；連原圖都讀不到回傳 null */
export async function openObjectPhoto(src: string, initialLong: number): Promise<HTMLImageElement | null> {
  let type = /\.(png|webp|gif|avif)(\?|$)/i.test(src) ? 'image/png' : /^data:([^;,]+)/.exec(src)?.[1] ?? '';
  if (!type && src.startsWith('blob:')) try { type = (await (await fetch(src)).blob()).type; } catch { /* 讀不到就當一般照片 */ }
  try { return (await openTiered(src, type, initialLong)).img; }
  catch { return loadImg(src).catch(() => null); }
}

/** 這張照片現在畫用的長邊與原圖長邊（不是分級管理的照片回傳 null） */
export function tierOf(src: string): { tier: number; long: number; img: HTMLImageElement } | null {
  const e = reg.get(src);
  return e ? { tier: e.tier, long: Math.max(e.ow, e.oh), img: e.img } : null;
}

/**
 * 需要長邊 required 的細節：現在那張不夠的話從原檔做一張更清楚的。
 * 回傳 null＝現在這張已經夠（或不是分級照片）；否則回傳做好的那張（呼叫端換上去）。
 */
export function ensureTier(src: string, required: number): Promise<HTMLImageElement | null> {
  const e = reg.get(src);
  if (!e) return Promise.resolve(null);
  const long = Math.max(e.ow, e.oh);
  if (e.tier >= long || e.tier >= required * 0.98) return Promise.resolve(null);
  const tier = pickTier(required, long);
  if (e.job && e.job.tier >= tier) return e.job.p;
  const prior = e.job?.p ?? Promise.resolve(null);
  const p = prior.then(async () => {
    if (e.tier >= tier) return null;
    try {
      let img: HTMLImageElement, url = '';
      stabilityCrumb(`照片換更清楚：長邊 ${tier >= long ? long : tier}（原圖 ${e.ow}×${e.oh}）`, true);
      if (tier >= long) img = own(await queuedMake(() => loadImg(src)));
      else { const m = await queuedMake(() => make(src, e, tier)); if (!m) return null; img = m.img; url = m.url; }
      if (reg.get(src) !== e) { if (url) URL.revokeObjectURL(url); return null; }
      if (url && url.startsWith('blob:')) e.made.push(url);
      /* 12/8 實機：連續存 5 次 4800 萬像素拼圖，網頁程序長到 1540MB 被 iOS 收掉 —— 換下來的舊版本解開的像素要等系統回收（很慢）。
         我們自己做的舊版本：等呼叫端換上新的（1.5 秒）之後主動放掉像素、收回網址 */
      const old = e.img, oldUrl = old.src;
      /* 1/2：原生檔案網址那種也一樣放（以前留到離開工具才放）。當初怕復原到舊步驟先畫出空白，
         現在 CollageTool 的 applySnap 復原時一律換成最清楚的那張，舊的沒有人用了。
         實機 36 張照片時光舊版本就多佔約 400MB，用很久之後網頁程序會超過上限被系統關掉 */
      if (old !== img && (owned.has(old) || e.made.includes(oldUrl))) {
        const blob = e.made.includes(oldUrl);
        if (blob) e.made = e.made.filter(u => u !== oldUrl);
        e.retired.push(old);
        window.setTimeout(() => {
          if (e.img === old) return;
          old.removeAttribute('src'); e.retired = e.retired.filter(x => x !== old);
          if (blob) URL.revokeObjectURL(oldUrl);
        }, 1500);
      }
      e.img = img; e.tier = tier >= long ? long : tier;
      scheduleBudgetCheck();
      return img;
    } catch { return null; }
  }).finally(() => { if (e.job?.p === p) e.job = null; });
  e.job = { tier, p };
  return p;
}

/** 給專業測試：每張照片手上還留著的自己做的版本數（12/8：換下來的舊版本要放掉，不能越存越多） */
(globalThis as any).__abaiTierHeld = () => { let most = 0, mb = 0; for (const e of reg.values()) { most = Math.max(most, e.made.length); const k = e.tier / Math.max(e.ow, e.oh); mb += Math.round(e.ow * k) * Math.round(e.oh * k) * 4 / 1048576; } let old = 0; for (const e of reg.values()) for (const im of e.retired) old += im.naturalWidth * im.naturalHeight * 4 / 1048576; return { photos: reg.size, most, mb: Math.round(mb), oldMB: Math.round(old) }; };

/** 已經不用的照片（或離開工具時）：把自己做的檔案網址收掉 */
export function forgetTiered(src?: string) {
  if (!src) leaveEpoch++;
  const list = src ? [src] : [...reg.keys()];
  for (const s of list) {
    const e = reg.get(s); if (!e) continue;
    /* 整個工具離開（不帶 src）：我們自己做的那張（網址在 made 裡）連解碼好的像素一起放 —— 拿掉 src 當場還給系統，
       不等回收（iOS 回收很慢，一張 1200 萬像素約 48MB，拼圖五張就兩百多 MB 一路帶到下一個工具） */
    if (!src && (owned.has(e.img) || e.made.includes(e.img.src))) e.img.removeAttribute('src');
    if (!src) { for (const im of e.retired) im.removeAttribute('src'); e.retired = []; }
    e.made.forEach(u => URL.revokeObjectURL(u)); reg.delete(s);
    const h = handedOff.get(s); if (h) { handedOff.delete(s); removeNativeFilesLater([h], 30_000); }
  }
}

/* 計入共用記憶體預算：這些是畫面和存檔正在用的那一張，不能放，但會讓其他快取讓出空間 */
registerBudget('photoTiers', {
  bytes: () => { let n = 0; for (const e of reg.values()) { const k = e.tier / Math.max(e.ow, e.oh); n += Math.round(e.ow * k) * Math.round(e.oh * k) * 4; } return n; },
  oldestIdle: () => Infinity,
  evictIdle: () => false,
});
