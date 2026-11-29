import { nativePathOf, fileSrc } from './nativeBridge';
import { remapContainerUrl } from './nativeImage';
import { memBlob } from './memBlob';
/**
 * 經典拼圖的自動存檔。
 *
 * 照片在記憶體裡是 blob: 網址，重新整理就失效，所以圖檔本身要存進 IndexedDB，
 * 版面資料只留「idb:<id>」這種參考。localStorage 只放一個小旗標，
 * App 一開始就能用同步的方式知道要不要接續上次。
 */

const DB_NAME = 'abai-collage';
const DB_VERSION = 1;
const STORE_BLOBS = 'blobs';
const STORE_META = 'meta';
const META_KEY = 'draft';
const FLAG_KEY = 'abai:collage-draft';
/** 太久以前的草稿就不要自動接續了 */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface CollageDraft {
  coordinateVersion?: number;
  pageWidth?: number;
  savedAt: number;
  pages: any[];
  floatingImages: any[];
  brushStrokes?: any[];
  selectedRatio: string;
  isLandscape: boolean;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise(resolve => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS);
        if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return openDb().then(db => {
    if (!db) return null;
    return new Promise<T | null>(resolve => {
      try {
        const t = db.transaction(store, mode);
        const req = run(t.objectStore(store));
        let result: T | null = null;
        req.onsuccess = () => { result = req.result as T; };
        req.onerror = () => { /* transaction handlers below settle the promise */ };
        t.oncomplete = () => resolve(result);
        t.onerror = () => resolve(null);
        t.onabort = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  });
}

/** 同步就能問到的旗標：App 啟動時用它決定要不要問「要不要繼續上次的編輯」。 */
export function hasDraft(): boolean {
  return draftTime() > 0;
}

/** 草稿存檔的時間（沒有就是 0）。跟其他工具的草稿比誰比較新時會用到。 */
export function draftTime(): number {
  try {
    const raw = localStorage.getItem(FLAG_KEY);
    if (!raw) return 0;
    const t = Number(raw);
    if (!t || Date.now() - t > MAX_AGE_MS) return 0;
    return t;
  } catch {
    return 0;
  }
}

/** 同一張照片只存一次：blob 網址 → IndexedDB 的 key */
const savedSrc = new Map<string, string>();
let blobSeq = 0;

/** 存失敗過的網址：同一個網址不要每次自動存草稿都再整個讀一次（跨頁拼圖放了影片時，
 *  每秒一次把幾百 MB 的檔案讀進記憶體、失敗、再讀，網頁最後被系統關掉） */
const failedSrc = new Set<string>();
/** 影片：iOS 上用 fetch 讀 App 檔案網址的影片常常直接失敗，而且整段讀進記憶體也沒必要 —— 不存檔案本身，只記網址 */
const isVideoSrc = (src: string) => /\.(mov|mp4|m4v|3gp|hevc|webm)(\?|#|$)/i.test(src);

async function putBlob(src: string): Promise<string | null> {
  if (failedSrc.has(src)) return null;
  const id = await putBlobOnce(src);
  if (!id) failedSrc.add(src);
  return id;
}

async function putBlobOnce(src: string): Promise<string | null> {
  const hit = savedSrc.get(src);
  if (hit) {
    const existing = await tx<Blob>(STORE_BLOBS, 'readonly', s => s.get(hit) as IDBRequest<Blob>);
    if (existing instanceof Blob && existing.size > 0) return hit;
    savedSrc.delete(src);
  }
  try {
    const response = await fetch(src);
    if (!response.ok && !src.startsWith('blob:') && !src.startsWith('data:')) return null;
    const blob = await response.blob();
    if (!blob.size) return null;
    const id = `b${Date.now().toString(36)}-${blobSeq++}`;
    const written = await tx<IDBValidKey>(STORE_BLOBS, 'readwrite', s => s.put(blob, id));
    if (written == null) return null;
    const verified = await tx<Blob>(STORE_BLOBS, 'readonly', s => s.get(id) as IDBRequest<Blob>);
    if (!(verified instanceof Blob) || !verified.size) return null;
    savedSrc.set(src, id);
    return id;
  } catch {
    return null;
  }
}

/** 把版面裡所有的圖檔換成 idb: 參考，順便把 blob 存進去 */
async function externalize(value: any, seen: Map<string, string>): Promise<any> {
  /* 一項一項來（不用 Promise.all）：很多張素材時不會同時讀寫一大堆、記憶體不會瞬間塞滿 */
  if (Array.isArray(value)) { const out: any[] = []; for (const v of value) out.push(await externalize(v, seen)); return out; }
  if (value && typeof value === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(value)) {
      /* 固定欄位以外的 blob:／App 暫存檔網址也存檔案本身（重開 App 後網址就失效了） */
      const known = k === 'src' || k === 'url' || k === 'origSrc';
      const volatile = typeof v === 'string' && (v.startsWith('blob:') || v.includes('/_capacitor_file_/'));
      /* 影片：不把整段讀進網頁存起來。App 檔案網址就留著；相簿選的影片是「空殼」blob 網址（重開就失效），換成它在 App 裡的檔案網址 */
      if (typeof v === 'string' && v.includes('/_capacitor_file_/') && isVideoSrc(v)) { out[k] = v; continue; }
      if (typeof v === 'string' && v.startsWith('blob:')) {
        const np = nativePathOf(v);
        if (np && isVideoSrc(np)) { out[k] = fileSrc(np); continue; }
      }
      if (typeof v === 'string' && v && !v.startsWith('idb:') && (known || volatile)) {
        let id = seen.get(v);
        if (!id) {
          const stored = await putBlob(v);
          if (stored) { id = stored; seen.set(v, stored); }
        }
        if (!id) {
          /* App 檔案網址存不進去：留網址（檔案還在 App 裡）；只有 blob 網址（重開就消失）才算真的存不了 */
          if (known && !v.includes('/_capacitor_file_/')) throw new Error('draft-image-persistence-failed');
          out[k] = v; continue;
        }
        out[k] = `idb:${id}`;
      } else {
        out[k] = await externalize(v, seen);
      }
    }
    return out;
  }
  return value;
}

async function internalize(value: any, urls: Map<string, string>): Promise<any> {
  if (Array.isArray(value)) { const out: any[] = []; for (const v of value) out.push(await internalize(v, urls)); return out; }
  if (value && typeof value === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && v.startsWith('idb:')) {
        const id = v.slice(4);
        let url = urls.get(id);
        if (!url) {
          const blob = await tx<Blob>(STORE_BLOBS, 'readonly', s => s.get(id) as IDBRequest<Blob>);
          if (blob instanceof Blob && blob.size > 0) {
            url = URL.createObjectURL(await memBlob(blob));
            urls.set(id, url);
          }
        }
        if (!url) throw new Error('draft-image-missing');
        out[k] = url;
      } else if (typeof v === 'string' && v.includes('/_capacitor_file_/')) {
        /* 存的是 App 檔案網址（影片）：App 更新後沙盒路徑可能換了，換成現在的才找得到 */
        out[k] = await remapContainerUrl(v);
      } else {
        out[k] = await internalize(v, urls);
      }
    }
    return out;
  }
  return value;
}

let saving = false;
let queued: CollageDraft | null = null;

export async function saveDraft(draft: Omit<CollageDraft, 'savedAt'>): Promise<void> {
  const payload: CollageDraft = { ...draft, savedAt: Date.now() };
  if (saving) { queued = payload; return; }
  saving = true;
  try {
    const seen = new Map<string, string>();
    const data = await externalize(payload, seen);
    const written = await tx<IDBValidKey>(STORE_META, 'readwrite', s => s.put(data, META_KEY));
    if (written == null) throw new Error('draft-meta-persistence-failed');
    try { localStorage.setItem(FLAG_KEY, String(payload.savedAt)); } catch { /* 私密瀏覽會擋 */ }
  } finally {
    saving = false;
    const next = queued;
    queued = null;
    if (next) saveDraft(next);
  }
}

export async function loadDraft(): Promise<CollageDraft | null> {
  if (!hasDraft()) return null;
  const raw = await tx<CollageDraft>(STORE_META, 'readonly', s => s.get(META_KEY) as IDBRequest<CollageDraft>);
  if (!raw || Date.now() - (raw.savedAt || 0) > MAX_AGE_MS) {
    try { localStorage.removeItem(FLAG_KEY); } catch { /* ignore */ }
    return null;
  }
  try {
    return await internalize(raw, new Map());
  } catch {
    /* 不把「物件仍在、照片卻透明」的壞草稿交給畫面；也避免每次進首頁反覆詢問。 */
    try { localStorage.removeItem(FLAG_KEY); } catch { /* ignore */ }
    return null;
  }
}

export async function clearDraft(): Promise<void> {
  /* 等正在寫入的自動存檔結束再清，避免使用者放棄後草稿又出現。 */
  queued = null;
  while (saving) await new Promise(resolve => setTimeout(resolve, 0));
  queued = null;
  savedSrc.clear();
  try { localStorage.removeItem(FLAG_KEY); } catch { /* ignore */ }
  await tx(STORE_META, 'readwrite', s => s.delete(META_KEY));
  await tx(STORE_BLOBS, 'readwrite', s => s.clear());
}
