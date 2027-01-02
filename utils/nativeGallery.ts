import { registerTrim } from './memoryPressure';
import { beginMediaPicker } from './pickerVisibility';
/* App 自己的相簿畫面（對應 ios/App/App/PhotoLibraryPlugin.swift、components/NativeGallery.tsx）。
 *
 * openGallery 會在畫面最上層開一個相簿，選好就回傳一般的 File（同時記下原生路徑與相簿 id，
 * 之後縮圖、存回原圖的可逆編輯都用得到）。
 *   回傳 File[]：選好了（空陣列＝按了取消）
 *   回傳 null  ：用不了這個相簿（不是 App、這版 App 沒有、或使用者選擇改用系統選擇器）
 * 網頁版完全不會載入這支。 */
import { nativePlugin, fileSrc, rememberNativeFile, isVideoItem, nativeVideoFile } from './nativeBridge';
import { isRawFile } from './fileTypes';

export type GalleryFilter = 'images' | 'videos' | 'any';
export type LibraryStatus = 'authorized' | 'limited' | 'denied' | 'restricted' | 'notDetermined';
export interface LibraryAlbum { id: string; title: string; count: number; cover: string }
export interface LibraryAsset { id: string; w: number; h: number; video: boolean; duration: number; /** 檔案類型可能帶透明（PNG／WebP…），還沒確認 */ maybeAlpha?: boolean }
interface ExportedItem { path: string; name: string; type: string; assetId?: string; width?: number; height?: number }

export interface PhotoLibraryApi {
  access(): Promise<{ status: LibraryStatus }>;
  request(): Promise<{ status: LibraryStatus }>;
  albums(o: { filter: GalleryFilter }): Promise<{ albums: LibraryAlbum[] }>;
  assets(o: { album: string; filter: GalleryFilter; offset: number; limit: number }): Promise<{ total: number; items: LibraryAsset[] }>;
  /** 這幾張是不是去背圖（舊版 App 沒有這支） */
  alphaFlags?(o: { ids: string[] }): Promise<{ flags: Record<string, boolean> }>;
  /** 背景預熱去背判斷（舊版 App 沒有這支） */
  warmAlpha?(o: { limit: number }): Promise<{ started?: boolean; checked?: number }>;
  rawHero?(o: { id: string; size: number }): Promise<{ path?: string }>;
  rawIds?(o: { ids: string[] }): Promise<{ raw: string[] }>;
  thumbs(o: { ids: string[]; size: number; skipRaw?: boolean }): Promise<{ items: { id: string; path: string }[] }>;
  export(o: { ids: string[] }): Promise<{ items: ExportedItem[] }>;
  manageLimited(): Promise<void>;
  openSettings(): Promise<void>;
  addListener(event: 'libraryChanged', fn: () => void): Promise<{ remove: () => Promise<void> }>;
  /** 縮圖好一張送一張（整批的結果仍會在 thumbs 回傳） */
  addListener(event: 'thumb', fn: (t: { id: string; path: string; size: number }) => void): Promise<{ remove: () => Promise<void> }>;
}

export const photoLibrary = () => nativePlugin<PhotoLibraryApi>('PhotoLibrary');

/* ── 縮圖：畫面上看得到哪幾格就批次跟原生要，做好的記在這裡，下次打開相簿立刻就有 ── */
/** 短邊幾個像素。一格最寬 143 點（Pro Max），螢幕 3 倍＝429 */
export const THUMB_SIZE = 440;
const thumbUrl = new Map<string, string>();
const waiting = new Map<string, Array<(url: string) => void>>();
let queued: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
/* 縮圖跟誰要：相簿畫面打開時交給這裡 */
let source: PhotoLibraryApi | null = null;
/** 相簿打開時給、關掉時給 null：關掉兩秒後（導入過場已經用完縮圖）只留第一屏 */
export const setThumbSource = (api: PhotoLibraryApi | null) => { source = api; if (!api) setTimeout(() => { if (!source) dropThumbs(0); }, 2000); };
/** 大一點的縮圖（短邊約 1024，相簿縮圖檔案快取）：導入過場用，飛的時候要夠清楚。拿不到回 null */
export async function bigThumb(id: string, size = 1024): Promise<string | null> {
  try {
    const p = source ?? await photoLibrary();
    if (!p) return null;
    const { items } = await p.thumbs({ ids: [id], size, skipRaw: true });
    return items[0]?.path ? fileSrc(items[0].path) : null;
  } catch { return null; }
}

/** 這幾張裡哪些是 RAW（問不到就當作都不是） */
export async function rawAssetIds(ids: string[]): Promise<Set<string>> {
  try {
    const p = source ?? await photoLibrary();
    if (!p?.rawIds) return new Set();
    return new Set((await p.rawIds({ ids })).raw || []);
  } catch { return new Set(); }
}

/** RAW 照片導入過場用的預覽：跟編輯器同一套 RAW 引擎沖的（無銳化、同樣明暗）。不是 RAW、拿不到回 null */
export async function rawHeroThumb(id: string, size = 1024): Promise<string | null> {
  try {
    const p = source ?? await photoLibrary();
    if (!p?.rawHero) return null;
    const r = await p.rawHero({ id, size });
    return r?.path ? fileSrc(r.path) : null;
  } catch { return null; }
}

export const cachedThumb = (id: string) => thumbUrl.get(id);

/* 解碼好的縮圖：網址拿到之後先在背景解碼並留著，相簿格子一出現就直接有圖（不會先灰一下再淡入）。
   相簿開著時最多留 240 張（每張約 1MB），超過就丟最舊的；離開相簿、回到主頁後只留每種相簿的第一屏（再打開照樣立刻有圖）。 */
const decodedThumbs = new Map<string, HTMLImageElement>();
const firstScreens = () => { const keep = new Set<string>(); firstPages.forEach(p => p.items.slice(0, FIRST_SCREEN).forEach(a => keep.add(a.id))); return keep; };
const decodeThumb = (id: string, url: string) => {
  if (decodedThumbs.has(id) || !source && !firstScreens().has(id)) return;   // 相簿沒開著：只先解好第一屏（以前背景預熱一次解一百多張，白佔一百多 MB）
  const im = new Image();
  im.src = url;
  void im.decode().then(() => {
    decodedThumbs.set(id, im);
    /* 12/25：每種相簿的第一屏不能丟。以前單純丟最舊的 —— 最舊的正好是第一屏，相簿往下滑過一次，
       之後每次點工具都等不到「第一屏備妥」，空等滿 0.6 秒才滑出來（使用者：點工具很慢才開啟相簿） */
    if (decodedThumbs.size > 240) dropThumbs(240);
  }).catch(() => { /* 解不出來就照原本淡入 */ });
};
const dropThumbs = (max: number) => {
  const keep = firstScreens();
  for (const [k, im] of [...decodedThumbs]) { if (decodedThumbs.size <= max) break; if (!keep.has(k)) { decodedThumbs.delete(k); im.removeAttribute('src'); } }
};
registerTrim('gallery-thumbs', () => dropThumbs(0));
/** 解碼好留著的縮圖一共多大（測試看的） */
export const thumbsHeldMB = () => { let b = 0; for (const im of decodedThumbs.values()) b += im.naturalWidth * im.naturalHeight * 4; return Math.round(b / 1048576); };
/** 相簿一打開看得到的張數 */
export const FIRST_SCREEN = 18;
export const isThumbDecoded = (id: string) => decodedThumbs.has(id);

/* 「最近項目」第一頁的清單（依篩選分開記）：預熱或上一次打開時拿到的，下次打開先用它畫，不用等 */
const firstPages = new Map<string, { total: number; items: LibraryAsset[] }>();
export const cachedFirstPage = (filter: GalleryFilter) => firstPages.get(filter);
export const rememberFirstPage = (filter: GalleryFilter, page: { total: number; items: LibraryAsset[] }) => { firstPages.set(filter, page); };

export function requestThumb(id: string, done: (url: string) => void): () => void {
  const hit = thumbUrl.get(id);
  if (hit) { done(hit); return () => {}; }
  let list = waiting.get(id);
  if (!list) { list = []; waiting.set(id, list); queued.push(id); }
  list.push(done);
  if (!timer) timer = setTimeout(flush, 16);
  return () => {
    const l = waiting.get(id);
    if (!l) return;
    const i = l.indexOf(done);
    if (i >= 0) l.splice(i, 1);
    /* 還沒送出去、也沒人要了（滑過去了）：從待辦拿掉，先做真正停在畫面上的 */
    if (!l.length) { waiting.delete(id); queued = queued.filter(q => q !== id); }
  };
}

/* 一次送一小批、最多三批同時在跑：一批裡有張要從 iCloud 下載，也不會卡住其他格子 */
let inflight = 0, streaming = false;
const arrive = (id: string, path: string) => {
  if (thumbUrl.has(id)) return;
  const url = fileSrc(path);
  thumbUrl.set(id, url); decodeThumb(id, url);
  waiting.get(id)?.forEach(fn => fn(url)); waiting.delete(id);
};
const retried = new Set<string>();
async function flush() {
  timer = null;
  const p = source ?? await photoLibrary();
  if (!p) { queued = []; waiting.clear(); return; }
  if (!streaming) { streaming = true; void Promise.resolve(p.addListener('thumb', t => { if (t.size === THUMB_SIZE) arrive(t.id, t.path); })).catch(() => { streaming = false; }); }
  while (queued.length && inflight < 3) {
    const ids = queued.splice(0, 12);
    inflight++;
    void p.thumbs({ ids, size: THUMB_SIZE }).then(({ items }) => {
      for (const it of items) arrive(it.id, it.path);
    }).catch(() => { /* 整批失敗：下面重試一次 */ }).finally(() => {
      inflight--;
      /* 這一批沒拿到的：還有人在等就再試一次（剛開相簿時系統還在準備縮圖，偶爾會空手而回） */
      for (const id of ids) {
        if (thumbUrl.has(id) || !waiting.has(id)) continue;
        if (retried.has(id)) { waiting.delete(id); continue; }
        retried.add(id); queued.push(id);
      }
      if (queued.length && !timer) timer = setTimeout(flush, queued.length ? 120 : 16);
    });
  }
}

/** 相簿一打開就先把第一頁的縮圖要好（不等格子出現在畫面上） */
export function prefetchThumbs(ids: string[]) {
  for (const id of ids) { const url = thumbUrl.get(id); if (url) decodeThumb(id, url); else if (!waiting.has(id)) { waiting.set(id, []); queued.push(id); } }   // 網址有、解碼好的被丟掉了：重新解碼（以前跳過，永遠備不妥）
  if (queued.length && !timer) timer = setTimeout(flush, 0);
}

/** 把選好的照片（相簿 id）拿出原檔，變成一般的 File */
export async function exportAssets(ids: string[]): Promise<File[]> {
  const p = await photoLibrary();
  if (!p) throw new Error('沒有相簿外掛');
  const { items } = await p.export({ ids });
  const files: File[] = [];
  let lastError = '';
  for (const it of items) {
    try {
      if (isVideoItem(it)) { files.push(nativeVideoFile(it)); continue; }
      /* RAW 不讀進網頁：一張幾十 MB，一次導入好幾張時網頁記憶體會直接爆（創意拼圖三張 RAW 導入就閃退）。
         沖洗都由原生照路徑做；萬一要走網頁的後備路線，再用 hydrateNativeFile 讀 */
      if (isRawFile(it.name || '')) {
        const f = new File([], it.name || 'photo.dng', { type: it.type || 'image/x-adobe-dng', lastModified: Date.now() });
        rememberNativeFile(f, it.path, it.assetId);
        files.push(f); continue;
      }
      const res = await fetch(fileSrc(it.path));
      if (!res.ok) throw new Error(`${it.name || '檔案'} 讀檔失敗（${res.status}）`);
      const blob = await res.blob();
      const f = new File([blob], it.name || 'photo', { type: it.type || blob.type, lastModified: Date.now() });
      rememberNativeFile(f, it.path, it.assetId);
      files.push(f);
    } catch (e: any) { lastError = String(e?.message ?? e ?? ''); }
  }
  if (ids.length && !files.length) throw new Error(lastError || '照片讀不進來');
  return files;
}

let opening: Promise<File[] | null> | null = null;

/** 打開相簿。limit：最多選幾張（0＝不限，1＝點一下就完成） */
export function openGallery(o: { limit: number; filter: GalleryFilter; noAlpha?: boolean; /** 導入單張時播放大過場：哪一個工具（edit／beauty／match），終點照它的版面算 */ hero?: string; /** 有上限但不在相簿裡寫出「最多可選 N 張」 */ quiet?: boolean; /** 選到 RAW 時最多幾張（0＝不限） */ rawLimit?: number;
  /** 點下去就直接進工具（不顯示匯入中）：見 NativeGallery 的 onInstant */ onInstant?: (thumb: string | null) => void; onInstantFail?: () => void;
  /** 編輯的導入相簿：上面多一排「編輯／拼圖／批量編輯」（見 NativeGallery 的 modes），選好時 onMode 回報是哪一種 */
  /** 多選時下方那一條左邊的字 */ trayHint?: string;
  onExternalImportCover?: (visible: boolean) => void; modes?: boolean; initialMode?: 'edit' | 'collage' | 'batch'; onMode?: (mode: 'edit' | 'collage' | 'batch') => void }): Promise<File[] | null> {
  if (opening) return opening;              // 連點兩下不會疊兩個相簿
  opening = (async () => {
    const p = ((window as any).__abaiQAGallery as PhotoLibraryApi | undefined) ?? await photoLibrary();   // 實機測試掛勾：假的相簿
    if (!p) return null;
    const [{ createRoot }, { createElement }, { NativeGallery }] = await Promise.all([
      import('react-dom/client'), import('react'), import('../components/NativeGallery'),
    ]);
    return await new Promise<File[] | null>(resolve => {
      const host = document.createElement('div');
      host.setAttribute('data-abai-gallery', '');
      document.body.appendChild(host);
      const root = createRoot(host);
      const releaseVisual = beginMediaPicker();
      let closed = false;
      const close = (files: File[] | null) => {
        if (closed) return;
        closed = true;
        const unmount = () => {
          root.unmount();
          host.remove();
          releaseVisual();
        };
        if (!files?.length) {
          // Cancellation/handoff has already finished its exit transition.
          // Keep the dock suppressed until the host itself is gone.
          queueMicrotask(() => { unmount(); resolve(files); });
        } else {
          resolve(files);
          // Successful import overlays stay in place until the next tool
          // has claimed the handoff; a separate visual lease prevents flashes.
          setTimeout(unmount, 40);
        }
      };
      root.render(createElement(NativeGallery, { api: p, limit: o.limit, filter: o.filter, noAlpha: !!o.noAlpha, hero: o.hero, quiet: !!o.quiet, rawLimit: o.rawLimit || 0, onInstant: o.onInstant, onInstantFail: o.onInstantFail, modes: !!o.modes, initialMode: o.initialMode, trayHint: o.trayHint, onMode: o.onMode, onExternalImportCover: o.onExternalImportCover, onClose: close }));
    });
  })().finally(() => { opening = null; });
  return opening;
}

/** 測試用：相簿內容變了之後，在背景重新備好第一屏的次數 */
export let galleryRewarms = 0;
/** App 打開後在背景預熱相簿：哪些是去背圖、第一頁的清單、前幾十張縮圖（已解碼）。
 *  之後打開相簿一出來就是完整的，不會先灰一片。沒有相簿權限時什麼都不做（不會跳詢問）。 */
let warmed = false;
export function warmGalleryAlpha() {
  setTimeout(() => {
    void (async () => {
      const p = await photoLibrary();
      if (!p) return;
      const { status } = await p.access();
      if (warmed || (status !== 'authorized' && status !== 'limited')) return;
      warmed = true;   // 剛安裝時 App 打開那次還沒有權限，要等使用者按同意後再做一次（NativeGallery 呼叫）
      void p.warmAlpha?.({ limit: 800 }).catch(() => {});
      const warm = async (thumbs: number) => {
        for (const filter of ['images', 'any'] as GalleryFilter[]) {
          try {
            const r = await p.assets({ album: 'recents', filter, offset: 0, limit: 150 });
            rememberFirstPage(filter, r);
            prefetchThumbs(r.items.slice(0, thumbs).map(a => a.id));
          } catch { /* 拿不到就等打開時再拿 */ }
        }
      };
      await warm(48);
      /* 相簿內容變了（剛存完作品、拍了新照片）：趁還沒打開相簿，先把新的第一屏備好。
         相簿開著時它自己會更新；連續好幾次變動（存一整批、iCloud 同步）只在停下來 1.5 秒後做一次 */
      let again: ReturnType<typeof setTimeout> | null = null;
      const later = () => {
        if (again) clearTimeout(again);
        again = setTimeout(() => { again = null; if (document.hidden || opening) return; void warm(FIRST_SCREEN).then(() => { galleryRewarms++; }); }, 1500);
      };
      await p.addListener('libraryChanged', later);
    })().catch(() => {});
  }, 2500);
}
