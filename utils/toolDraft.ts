import { memBlob } from './memBlob';
import { isNative } from './native';
/**
 * 「跳出應用、回來還在」用的草稿。
 *
 * 經典拼圖有自己那一份（collageDraft.ts，版面比較複雜）；
 * 這裡是給編輯、美顏、單張拼貼共用的：照片存進 IndexedDB，
 * 各工具自己的參數存成一包 JSON。localStorage 只放一個時間戳，
 * App 一開始就能同步知道要不要問「要不要繼續上次的編輯」。
 *
 * 相機刻意不存（照使用者要求）。
 */

const DB_NAME = 'abai-tools';
/* 版本不再寫死（見下面 openDb 的說明），保留常數只為了文件用途 */
const DB_VERSION = 1;
const STORE = 'draft';
const BLOB_KEY = 'photo';
const META_KEY = 'meta';
const FLAG_KEY = 'abai:tool-draft';
/** 太久以前的就不要問了 */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type ToolKind = 'editor' | 'beauty' | 'collage' | 'match';

export interface ToolDraftMeta {
  tool: ToolKind;
  savedAt: number;
  /** 各工具自己的參數，形狀由工具決定 */
  state: any;
}

export interface LoadedToolDraft extends ToolDraftMeta {
  /** 還原出來的照片網址（object URL；批量時是第一張） */
  src: string;
  /** 批量草稿裡讀不回來、被略過的照片張數（其餘照常接回）。沒有就是 0 或不存在 */
  lost?: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

/** 真正去開資料庫。version 給 undefined＝「現在是第幾版就開第幾版」 */
function rawOpen(version?: number): Promise<IDBDatabase | null> {
  return new Promise(resolve => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    let req: IDBOpenDBRequest;
    try {
      req = version == null ? indexedDB.open(DB_NAME) : indexedDB.open(DB_NAME, version);
    } catch { return resolve(null); }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}

/**
 * 開資料庫。
 *
 * 這裡本來有一個「永遠不會好」的坑，而且它一直都在發生：
 * index.html 的暖機那一段會先跑 `indexedDB.open('abai-tools')`（不帶版本），
 * 那一下就把資料庫**建成第 1 版、而且裡面一個 store 都沒有**。
 * 等這裡再用 `open(DB_NAME, 1)` 打開時版本沒變 → onupgradeneeded 不會跑
 * → draft 這個 store 永遠不存在 → 每一次 db.transaction('draft') 都丟例外、
 * 被 tx() 吞成 null。使用者看到的就是「離開再回來，草稿永遠不見」，
 * 而且完全沒有錯誤訊息，重開 App 也不會好。
 *
 * 修法跟 exportHistory.ts 完全一樣（那邊踩過同一個坑）：
 * 先用「現在的版本」開，發現沒有那個 store 就把版本加一、逼它跑一次升級補上；
 * 也不再寫死版本 1 —— 萬一裝置上的版本比 1 高，指定 1 會直接 VersionError。
 */
function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = (async () => {
    let db = await rawOpen();
    if (db && !db.objectStoreNames.contains(STORE)) {
      const next = db.version + 1;
      db.close();
      db = await rawOpen(next);
    }
    if (db && !db.objectStoreNames.contains(STORE)) return null;
    return db;
  })();
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return openDb().then(db => {
    if (!db) return null;
    return new Promise<T | null>(resolve => {
      try {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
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

/** 跟 tx 一樣，但分得出「讀取失敗」和「沒有這筆」：ok=false 就是失敗（資料庫打不開、交易出錯） */
function txr<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<{ ok: boolean; value: T | null }> {
  return openDb().then(db => {
    if (!db) return { ok: false, value: null };
    return new Promise<{ ok: boolean; value: T | null }>(resolve => {
      try {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        let result: T | null = null, reqOk = false;
        req.onsuccess = () => { result = (req.result ?? null) as T | null; reqOk = true; };
        t.oncomplete = () => resolve({ ok: reqOk, value: result });
        t.onerror = () => resolve({ ok: false, value: null });
        t.onabort = () => resolve({ ok: false, value: null });
      } catch { resolve({ ok: false, value: null }); }
    });
  }, () => ({ ok: false, value: null }));
}

/** 同步就問得到：有沒有一份還沒過期的草稿 */
export function hasDraft(): boolean {
  return draftTime() > 0;
}

/** 草稿存檔的時間（沒有就是 0）。跟經典拼圖那一份比誰比較新時會用到。 */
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

/** 目前草稿是哪一個工具的（給首頁的詢問視窗顯示用） */
export function draftTool(): ToolKind | null {
  try {
    const raw = localStorage.getItem(FLAG_KEY + ':tool');
    return raw === 'editor' || raw === 'beauty' || raw === 'collage' || raw === 'match' ? raw : null;
  } catch {
    return null;
  }
}

let saving = false;
/** 照片存不進去（多半是手機空間不足）之後，暫停到這個時間才再試：不然每秒都把十幾張大圖重讀一次，拖慢編輯、吃記憶體。
 *  越失敗越慢：第一次 5 秒、再來 15 秒、之後 30 秒；成功一次就恢復成每秒都存 */
let backoffUntil = 0, failures = 0;
const BACKOFF_MS = [5000, 15000, 30000];
const noteFailure = () => { backoffUntil = Date.now() + BACKOFF_MS[Math.min(failures, BACKOFF_MS.length - 1)]; failures++; };
let queued: { tool: ToolKind; src: string | null; state: any; resumable: boolean } | null = null;

/* 創意拼圖的 state 內還可能有多張浮動圖片。它們同樣是 blob: 網址，
   不能原封不動塞進 meta，否則重開 App 後物件仍可選、內容卻完全透明。 */
let assetSeq = 0;
const storedAssets = new Map<string, string>();
/** 資料庫裡這個附加照片「確認還在」的時間：30 秒內確認過就不再讀一次
 *  （批量二十張，每次存草稿都把二十張各讀一遍檢查，是白做的工） */
const verifiedAt = new Map<string, number>();
const VERIFY_EVERY_MS = 30_000;

/* ── 照片檔只記檔名（App 裡） ─────────────────────────────────────────────
 * App 裡的照片本來就是原生檔案：草稿不把位元組讀進網頁、寫進資料庫，
 * 而是請原生端把檔案複製進草稿資料夾（同一個磁碟區時 iOS 用 APFS 複製：資料區塊共用，原檔之後被刪也不影響），
 * 草稿裡只記 `file:檔名`。
 *
 * 只記檔名、不記完整路徑：iOS 更新 App 時，沙盒路徑裡那一段 ID 可能改變（相機相簿也因此要 remapKeep），
 * 存完整路徑的話更新 App 後草稿照片就「不見」了。資料夾位置每次啟動向原生端問一次。
 * 今天以前存的完整路徑（`file:/…/abai-drafts/xxx.jpg`）照樣認得：取最後的檔名。
 * 不是原生檔案的（網頁版、網頁自己算出來的圖）照舊存進資料庫。 */
const FILE_PREFIX = 'file:';
const isFileRef = (v: unknown): v is string => typeof v === 'string' && v.startsWith(FILE_PREFIX);
/** 草稿檔的檔名（舊格式是完整路徑，取最後一段） */
const refName = (ref: string) => { const v = ref.slice(FILE_PREFIX.length); const i = v.lastIndexOf('/'); return i >= 0 ? v.slice(i + 1) : v; };
/** 接回草稿時確認過「已經不見」的草稿檔名（loadDraft 一開始一次問完） */
let missingFiles = new Set<string>();
async function draftApi() {
  if (!isNative()) return null;
  try { const { nativeImage } = await import('./nativeImage'); const p = await nativeImage(); return p && p.draftFile && p.draftFiles ? p : null; } catch { return null; }
}
/** 草稿資料夾現在的位置（每次啟動問一次；問不到就是 null，這次就不用檔案方式） */
let draftDirP: Promise<string | null> | null = null;
function draftDir(): Promise<string | null> {
  if (!draftDirP) draftDirP = (async () => {
    try { const api = await draftApi(); const r = api ? await api.draftFiles!({ keep: [], prune: false }) : null; return r && typeof r.dir === 'string' && r.dir ? r.dir.replace(/\/+$/, '') : null; }
    catch { return null; }
  })().then(d => { if (!d) draftDirP = null; return d; });
  return draftDirP;
}
/** 這個網址是原生檔案的話，放進草稿資料夾，回傳 `file:檔名`；不是／舊版 App／失敗就回 null（呼叫端改存資料庫） */
async function keepAsFile(src: string): Promise<string | null> {
  try {
    const api = await draftApi(); if (!api) return null;
    if (!(await draftDir())) return null;
    const { nativePathOf } = await import('./nativeBridge');
    const path = nativePathOf(src); if (!path) return null;
    const r = await api.draftFile!({ path });
    const name = r && (typeof r.name === 'string' && r.name ? r.name : typeof r.path === 'string' ? r.path.split('/').pop() : '');
    return name ? FILE_PREFIX + name : null;
  } catch { return null; }
}

/* ── 草稿檔的回收：誰在用就不能刪 ─────────────────────────────────────────
 * 以前的做法是「延後 30 秒、到時候再讀一次草稿用到哪些檔」。有兩個洞：
 *   ① 資料庫讀取失敗跟「真的沒有草稿」一樣回 null → 保留清單是空的 → 整個草稿資料夾被清光（故障注入重現過）
 *   ② 讀完清單、還沒刪之前，剛好有一次存檔複製了新檔案 → 新檔案被刪
 * 現在：
 *   ‧ 讀取一定要「確定成功」才清；任何一步讀不到就整次不清（寧可多留，不可錯刪）
 *   ‧ 清理和存檔共用同一把鎖：清理進行中，存檔等它；存檔進行中，清理等它
 *   ‧ 草稿以外的人要讀草稿檔（例如「最近輸出」讀原圖）先借用（leaseDraftUrl），借用中的檔案不刪
 * 延後幾秒只是把連續的存檔合併成一次清理（省工），不再拿來當安全機制。 */
let pruning: Promise<void> | null = null;
const leases = new Map<string, number>();
/** 要讀這個網址的檔案（如果是草稿檔）之前先借用，讀完呼叫回傳的函式歸還。不是草稿檔就什麼都不做 */
export function leaseDraftUrl(url: string | null | undefined): () => void {
  const ref = url ? storedAssets.get(url) : undefined;
  if (!ref || !isFileRef(ref)) return () => {};
  const name = refName(ref);
  leases.set(name, (leases.get(name) || 0) + 1);
  let done = false;
  return () => { if (done) return; done = true; const n = (leases.get(name) || 1) - 1; if (n > 0) leases.set(name, n); else leases.delete(name); };
}
let pruneTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleFilePrune(delay = 5_000) {
  if (!isNative()) return;
  if (pruneTimer) clearTimeout(pruneTimer);
  const ms = Number((globalThis as any).__draftPruneMs) || delay;   // 自動測試用來縮短等待
  pruneTimer = setTimeout(() => { pruneTimer = null; void pruneFilesNow(); }, ms);
}
async function pruneFilesNow(): Promise<void> {
  const api = await draftApi(); if (!api) return;
  while (saving || pruning) { await (pruning ?? new Promise(r => setTimeout(r, 50))); }
  let release!: () => void;
  pruning = new Promise<void>(r => { release = r; });   // 同一拍設好鎖：之後開始的存檔都會等
  try {
    const meta = await txr<ToolDraftMeta>('readonly', s => s.get(META_KEY) as IDBRequest<ToolDraftMeta>);
    const main = await txr<Blob | string>('readonly', s => s.get(BLOB_KEY) as IDBRequest<Blob | string>);
    if (!meta.ok || !main.ok) return;   // 讀不到不等於沒有：整次不清
    const refs = [...assetRefs(meta.value?.state)].filter(isFileRef);
    if (isFileRef(main.value)) refs.push(main.value);
    const keep = [...new Set([...refs.map(refName), ...leases.keys()])];
    if (leases.size) scheduleFilePrune(10_000);   // 有人借用中：之後再清一次
    await api.draftFiles!({ keep, prune: true });
    const kept = new Set(keep);
    for (const [src, key] of storedAssets) if (isFileRef(key) && !kept.has(refName(key))) { storedAssets.delete(src); verifiedAt.delete(key); }
  } catch { /* 清不掉就下次再清 */ }
  finally { pruning = null; release(); flushQueued(); }
}
if (typeof window !== 'undefined') scheduleFilePrune(20_000);
/** `file:檔名` → 網頁能顯示的網址（原生存檔、縮圖認得它是哪個檔案） */
async function fileRefUrl(ref: string): Promise<string> {
  const dir = await draftDir();
  if (!dir) throw new Error('no-draft-dir');
  const path = `${dir}/${refName(ref)}`;
  const bridge = await import('./nativeBridge');
  const url = bridge.fileSrc(path);
  bridge.rememberNativePath(url, path);
  const norm = FILE_PREFIX + refName(ref);
  storedAssets.set(url, norm); verifiedAt.set(norm, Date.now());
  return url;
}

async function storeStateAsset(src: string): Promise<string | null> {
  const cached = storedAssets.get(src);
  /* 草稿資料夾的檔案只有這裡會刪（pruneAssets），不用一直重新確認 */
  if (cached && isFileRef(cached)) return cached;
  if (!cached) {
    const ref = await keepAsFile(src);
    if (ref) { storedAssets.set(src, ref); verifiedAt.set(ref, Date.now()); return ref; }
  }
  if (cached) {
    if (Date.now() - (verifiedAt.get(cached) ?? 0) < VERIFY_EVERY_MS) return cached;
    const hit = await tx<Blob>('readonly', s => s.get(cached) as IDBRequest<Blob>);
    if (hit instanceof Blob && hit.size > 0) { verifiedAt.set(cached, Date.now()); return cached; }
    storedAssets.delete(src); verifiedAt.delete(cached);
  }
  try {
    const response = await fetch(src);
    const blob = await response.blob();
    if (!blob.size) return null;
    const key = `asset:${Date.now().toString(36)}-${assetSeq++}`;
    const written = await tx<IDBValidKey>('readwrite', s => s.put(blob, key));
    if (written == null) return null;
    const verified = await tx<Blob>('readonly', s => s.get(key) as IDBRequest<Blob>);
    if (!(verified instanceof Blob) || !verified.size) return null;
    storedAssets.set(src, key); verifiedAt.set(key, Date.now());
    return key;
  } catch {
    return null;
  }
}

/** 這個字串是「重開 App 就會失效」的素材網址（blob:、App 暫存檔）嗎？ */
const isVolatileAsset = (v: string) => v.startsWith('blob:') || v.includes('/_capacitor_file_/');
const ASSET_KEYS = new Set(['src', 'url', 'origSrc', 'referenceSrc']);

async function externalizeState(value: any, seen = new Map<string, string>()): Promise<any> {
  /* 一項一項來（不用 Promise.all）：批量有二十張照片時，同時開二十個讀取＋寫入，資料庫與記憶體都會瞬間塞滿 */
  if (Array.isArray(value)) { const out: any[] = []; for (const v of value) out.push(await externalizeState(v, seen)); return out; }
  if (value && typeof value === 'object') {
    const out: any = {};
    for (const [key, raw] of Object.entries(value)) {
      /* 固定的那幾個欄位以外，任何欄位裡的 blob:／App 暫存檔網址也一樣把檔案存起來
         （物件、遮罩、紋理、影片封面…）—— 只存網址的話，重開 App 後那張圖就不見了 */
      const known = ASSET_KEYS.has(key);
      if (typeof raw === 'string' && raw && (known ? !raw.startsWith('data:') : isVolatileAsset(raw))) {
        if (raw.startsWith('idbtool:')) { out[key] = raw; continue; }
        let stored = seen.get(raw);
        if (!stored) {
          stored = await storeStateAsset(raw) || undefined;
          if (stored) seen.set(raw, stored);
        }
        if (!stored) {
          if (known) throw new Error('tool-draft-asset-persistence-failed');
          out[key] = raw; continue;   // 其他欄位存不了就照舊（不讓整份草稿失敗）
        }
        out[key] = `idbtool:${stored}`;
      } else {
        out[key] = await externalizeState(raw, seen);
      }
    }
    return out;
  }
  return value;
}

/* ── 接回草稿時把附加照片讀出來 ───────────────────────────────────────────
 * 原生 App 的批量照片：寫成原生檔案、網頁只拿「檔案網址」（網頁記憶體裡不留照片位元組；存檔時原生端也能直接讀原檔，
 * 保留廣色域與拍攝資訊）。這一次啟動寫出的檔案記在 localStorage，下一次啟動先清掉（同一次執行中照片還在用，不能清）。
 * 其他情況（網頁版、寫不出來）退回原本的記憶體複本。 */
const FILES_KEY = FLAG_KEY + ':files';
let filesPurged = false;
const runFiles: string[] = [];
async function purgeOldFiles(): Promise<void> {
  if (filesPurged) return;
  filesPurged = true;
  try {
    const old = JSON.parse(localStorage.getItem(FILES_KEY) || '[]');
    localStorage.removeItem(FILES_KEY);
    if (!isNative() || !Array.isArray(old) || !old.length) return;
    const { nativeImage } = await import('./nativeImage');
    const api = await nativeImage();
    for (const p of old) if (typeof p === 'string') await api?.remove({ path: p }).catch(() => {});
  } catch { /* 清不掉就算了，系統會清暫存 */ }
}
const EXT_OF: Record<string, string> = { 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif', 'image/webp': 'webp', 'image/gif': 'gif' };
/** 一張批量照片的位元組 → 網址。asFile：App 裡優先走原生檔案 */
async function blobToUrl(blob: Blob, asFile: boolean): Promise<string> {
  if (asFile && isNative() && blob.size > 256 * 1024 && !blob.type.startsWith('video/')) {
    try {
      const [{ blobToNativeFile }, bridge] = await Promise.all([import('./nativeImage'), import('./nativeBridge')]);
      const path = await blobToNativeFile(blob, EXT_OF[blob.type] || 'jpg');
      if (path) {
        runFiles.push(path);
        try { localStorage.setItem(FILES_KEY, JSON.stringify(runFiles)); } catch { /* 私密瀏覽 */ }
        const url = bridge.fileSrc(path);
        bridge.rememberNativePath(url, path);   // nativePathOf(網址) 要認得它（原生存檔、縮圖都靠這個）
        return url;
      }
    } catch { /* 寫不出來：退回記憶體複本 */ }
  }
  return URL.createObjectURL(await memBlob(blob));
}
/** 從資料庫讀一個附加照片。iOS 的資料庫偶爾第一次讀不到，等一下再讀一次 */
async function readAsset(id: string): Promise<Blob | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const blob = await tx<Blob>('readonly', s => s.get(id) as IDBRequest<Blob>);
    if (blob instanceof Blob && blob.size > 0) return blob;
    if (attempt === 0) await new Promise(r => setTimeout(r, 150));
  }
  return null;
}
/** 一項一項來（不用 Promise.all）：不會同時把整批照片的資料都拿在手上 */
async function internalizeState(value: any, urls = new Map<string, string>()): Promise<any> {
  if (Array.isArray(value)) { const out: any[] = []; for (const v of value) out.push(await internalizeState(v, urls)); return out; }
  if (value && typeof value === 'object') {
    const out: any = {};
    for (const [key, raw] of Object.entries(value)) {
      if (typeof raw === 'string' && raw.startsWith('idbtool:')) {
        const id = raw.slice(8);
        let url = urls.get(id);
        if (!url && isFileRef(id)) {
          if (!missingFiles.has(id)) { try { url = await fileRefUrl(id); urls.set(id, url); } catch { url = undefined; } }
        } else if (!url) {
          const blob = await readAsset(id);
          if (blob) {
            url = await blobToUrl(blob, false);
            urls.set(id, url);
            storedAssets.set(url, id); verifiedAt.set(id, Date.now());   // 下次存草稿直接沿用，不用把同一張照片再寫一次
          }
        }
        if (!url) throw new Error('tool-draft-asset-missing');
        out[key] = url;
      } else {
        out[key] = await internalizeState(raw, urls);
      }
    }
    return out;
  }
  return value;
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const SNAP_FX_KEYS = ['isSoftActive', 'isBlurActive', 'isGrainActive', 'isHalationActive', 'softManuallyAdjusted', 'blurManuallyAdjusted',
  'grainManuallyAdjusted', 'halationManuallyAdjusted', 'userSoft', 'userBlur', 'userHalation', 'userGrain'];

/**
 * 批量編輯的草稿（state.batch）：照片一張一張讀回來。
 * 有讀不到的（資料庫偶爾失敗、檔案不見）→ 略過那幾張、其餘照常接回，並把每張各自的資料（調整、構圖、遮色片、復原紀錄、連結）
 * 跟著重新編號；以前只要一張讀不到，整份草稿（所有照片的調整）都被當成壞掉刪掉。
 * 回傳 null＝這份草稿沒有批量（走一般流程）；{ dead:true }＝一張都讀不回來。
 */
async function internalizeBatch(state: any, urls: Map<string, string>): Promise<{ state: any; firstSrc: string; lost: number } | { dead: true } | null> {
  const b = state?.batch;
  if (!isObj(b) || !Array.isArray(b.list) || !b.list.length) return null;
  const n = b.list.length;
  const got: (string | null)[] = [];
  for (const it of b.list) {
    const v = isObj(it) ? it.src : null;
    if (typeof v !== 'string' || !v) { got.push(null); continue; }
    if (!v.startsWith('idbtool:')) { got.push(v); continue; }
    const id = v.slice(8);
    let url = urls.get(id) ?? null;
    if (!url && isFileRef(id)) {
      if (!missingFiles.has(id)) { try { url = await fileRefUrl(id); urls.set(id, url); } catch { url = null; } }
    } else if (!url) {
      const blob = await readAsset(id);
      if (blob) {
        try { url = await blobToUrl(blob, true); } catch { url = null; }
        if (url) { urls.set(id, url); storedAssets.set(url, id); verifiedAt.set(id, Date.now()); }
      }
    }
    got.push(url);
  }
  const ok = got.map((u, i) => (u ? i : -1)).filter(i => i >= 0);
  if (!ok.length) return { dead: true };
  const map = new Map<number, number>(ok.map((o, i) => [o, i]));
  const remap = (o: any) => { const out: Record<number, any> = {}; if (isObj(o)) for (const [k, v] of Object.entries(o)) { const i = Number(k); if (map.has(i)) out[map.get(i)!] = v; } return out; };
  const curKept = map.has(Number(b.idx));
  const nb: any = {
    ...b,
    list: ok.map(i => ({ ...(isObj(b.list[i]) ? b.list[i] : {}), src: got[i] })),
    solo: remap(b.solo), ownGeo: remap(b.ownGeo), ownMask: remap(b.ownMask), hist: remap(b.hist),
    linked: Array.isArray(b.linked) ? ok.map(i => b.linked[i]) : undefined,
    idx: map.get(Number(b.idx)) ?? 0,
  };
  let top = { ...state };
  if (!curKept) {
    /* 「目前這張」讀不回來：最上層那份（目前這張即時的參數、復原紀錄）就不能套到別張去。
       換成新的目前這張自己的那一份（切走時留下的），沒有就從預設開始 */
    top.params = top.geo = top.selectedLutIdx = top.fx = top.history = undefined;
    const snap = nb.solo[nb.idx];
    if (isObj(snap) && isObj(snap.params) && isObj(snap.geo)) {
      top.params = snap.params; top.geo = snap.geo; top.selectedLutIdx = snap.selectedLutIdx;
      top.fx = Object.fromEntries(SNAP_FX_KEYS.filter(k => k in snap).map(k => [k, snap[k]]));
      if (isObj(nb.hist[nb.idx])) top.history = nb.hist[nb.idx];
    }
    delete nb.solo[nb.idx]; delete nb.hist[nb.idx];
  }
  /* 只剩一張：不再是批量，就是一般的單張編輯 */
  top.batch = ok.length > 1 ? nb : undefined;
  return { state: top, firstSrc: got[ok[0]]!, lost: n - ok.length };
}

/** 這份參數裡用到的附加照片（idbtool:asset:…） */
function assetRefs(value: any, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') { if (value.startsWith('idbtool:')) out.add(value.slice(8)); }
  else if (Array.isArray(value)) value.forEach(v => assetRefs(v, out));
  else if (value && typeof value === 'object') for (const v of Object.values(value)) assetRefs(v, out);
  return out;
}
/** 清掉「這份草稿已經用不到」的附加照片。以前從來不清：每換一張照片、每次批量編輯都多留一份在手機裡，越積越多。
 *  keep 給 null＝全部清掉（放棄草稿） */
async function pruneAssets(keep: Set<string> | null): Promise<void> {
  scheduleFilePrune();
  const keys = await tx<IDBValidKey[]>('readonly', s => s.getAllKeys());
  if (!keys) return;
  for (const k of keys) {
    if (typeof k !== 'string' || !k.startsWith('asset:') || (keep && keep.has(k))) continue;
    await tx('readwrite', s => s.delete(k));
    for (const [src, key] of storedAssets) if (key === k) storedAssets.delete(src);
    verifiedAt.delete(k);
  }
}

/* 這一次執行中，資料庫裡的主照片是不是「現在這份草稿」的（存照片成功或接回草稿時為 true，放棄草稿時清掉） */
let photoOwned = false;
let queuedWaiters: ((ok: boolean) => void)[] = [];
/** 佇列裡等著的那一次存檔：鎖空出來就馬上做 */
function flushQueued() {
  if (saving || pruning || !queued) return;
  const next = queued, waiters = queuedWaiters;
  queued = null; queuedWaiters = [];
  void saveDraft(next.tool, next.src, next.state, next.resumable).then(ok => waiters.forEach(w => w(ok)));
}

/**
 * 存一份草稿。同一時間只留一份（最後動的那個工具）。
 * src 給 null 就沿用上一次存的那張照片，只更新參數 —— 照片沒換的時候不用重存一次。
 * 反過來 state 給 null 也一樣是「沿用上一次的參數」，只換照片。
 * 回傳是否「真的寫進去了」：暫停重試中、空間不足、資料庫失敗都是 false
 * （呼叫端據此知道照片沒存成，下一次要再帶照片，不能只存參數）。
 */
export async function saveDraft(tool: ToolKind, src: string | null, state: any, resumable = true): Promise<boolean> {
  if (Date.now() < backoffUntil) return false;
  if (saving || pruning) {
    /* 佇列只有一格，不能直接覆蓋 —— 那會把「還沒寫進去的那張照片」蓋掉。
       實際發生過的順序：選完照片的那一次存檔被排進佇列，緊接著的參數自動存檔
       （src 是 null）把整格換掉，結果草稿只有參數、沒有照片，
       「繼續上次的編輯」回來就是一片空白。
       改成合併：照片與參數各自保留最新的非 null 值，誰都不會被對方蓋掉。
       清理草稿檔進行中也排隊（見 pruneFilesNow 的鎖） */
    queued = {
      tool,
      src: src ?? queued?.src ?? null,
      state: state ?? queued?.state ?? null,
      resumable: resumable || queued?.resumable || false,
    };
    return new Promise<boolean>(r => queuedWaiters.push(r));
  }
  saving = true;
  try {
    return await saveDraftNow(tool, src, state, resumable);
  } catch {
    return false;
  } finally {
    saving = false;
    flushQueued();
  }
}

async function saveDraftNow(tool: ToolKind, src: string | null, state: any, resumable: boolean): Promise<boolean> {
    if (src) {
      let stored = false;
      /* App 裡的原生照片：只記路徑（見上面 keepAsFile） */
      const hit = storedAssets.get(src);
      const ref = hit && isFileRef(hit) ? hit : await keepAsFile(src);
      if (ref) {
        storedAssets.set(src, ref); verifiedAt.set(ref, Date.now());
        const written = await tx<IDBValidKey>('readwrite', s => s.put(ref, BLOB_KEY));
        stored = written != null;
      } else try {
        const response = await fetch(src);
        const blob = await response.blob();
        if (blob.size > 0) {
          const written = await tx<IDBValidKey>('readwrite', s => s.put(blob, BLOB_KEY));
          const verified = written == null ? null
            : await tx<Blob>('readonly', s => s.get(BLOB_KEY) as IDBRequest<Blob>);
          stored = verified instanceof Blob && verified.size > 0;
        }
      } catch { /* handled below */ }
      /* 讀不到照片時絕不能照樣更新 meta/旗標，否則會把上一份可用草稿
         變成「物件可選、圖片全透明」的壞草稿。 */
      if (!stored) { noteFailure(); return false; }
      photoOwned = true;
    } else {
      /* 只存參數的那一次：資料庫裡的照片必須是「這一次」存進去（或接回）的那張。
         不然第一次存照片失敗之後，參數會配到上一份草稿留下的別張照片 —— 接回時就是錯的照片 */
      if (!photoOwned) return false;
      const existing = await tx<Blob | string>('readonly', s => s.get(BLOB_KEY) as IDBRequest<Blob | string>);
      if (!isFileRef(existing) && (!(existing instanceof Blob) || !existing.size)) return false;
    }
    /* state 給 null 的意思跟 src 一樣是「不要動它」（見上面的說明）。
       不能不分青紅皂白直接寫進去，不然「只存照片」那一次
       （state 是 null）會把先前存好的參數清成 null。 */
    const prev = state == null
      ? await tx<ToolDraftMeta>('readonly', s => s.get(META_KEY) as IDBRequest<ToolDraftMeta>)
      : null;
    /* 只沿用「同一個工具」的參數。跨工具不能沿用 —— 上一份是編輯的參數、
       這一次存的是創意拼圖，接回去會是另一個工具看不懂的東西。
       （正常流程離開工具時會 clearDraft，但硬關掉 App 的話舊的那份會留著。） */
    const keep = prev && prev.tool === tool ? prev : null;
    let persistedState = keep?.state ?? null;
    if (state != null) {
      try { persistedState = await externalizeState(state); }
      catch { noteFailure(); return false; }
    }
    const meta: ToolDraftMeta = { tool, savedAt: Date.now(), state: persistedState };
    const metaWritten = await tx<IDBValidKey>('readwrite', s => s.put(meta, META_KEY));
    if (metaWritten == null) { noteFailure(); return false; }
    failures = 0; backoffUntil = 0;
    /* 新的參數寫好之後才清：先清再寫的話，中途 App 被關掉，草稿會指向已經刪掉的照片 */
    await pruneAssets(assetRefs(persistedState));
    try {
      if (resumable) {
        localStorage.setItem(FLAG_KEY, String(meta.savedAt));
        localStorage.setItem(FLAG_KEY + ':tool', tool);
      } else {
        /* 只預存素材，不代表使用者已開始編輯；首頁不能因此跳出「繼續編輯」。 */
        localStorage.removeItem(FLAG_KEY);
        localStorage.removeItem(FLAG_KEY + ':tool');
      }
    } catch { /* 私密瀏覽會擋 */ }
    return true;
}

export async function loadDraft(): Promise<LoadedToolDraft | null> {
  if (!hasDraft()) return null;
  const meta = await tx<ToolDraftMeta>('readonly', s => s.get(META_KEY) as IDBRequest<ToolDraftMeta>);
  const blob = await tx<Blob | string>('readonly', s => s.get(BLOB_KEY) as IDBRequest<Blob | string>);
  const bad = () => {
    try {
      localStorage.removeItem(FLAG_KEY);
      localStorage.removeItem(FLAG_KEY + ':tool');
    } catch { /* ignore */ }
    return null;
  };
  if (!meta || Date.now() - (meta.savedAt || 0) > MAX_AGE_MS
      || (!isFileRef(blob) && (!(blob instanceof Blob) || !blob.size))) return bad();
  try {
    await purgeOldFiles();
    /* 草稿檔一次問完哪些不見了（只檢查、不刪） */
    missingFiles = new Set();
    const refs = [...assetRefs(meta.state)].filter(isFileRef);
    if (isFileRef(blob)) refs.push(blob);
    if (refs.length) {
      const api = await draftApi();
      /* 新版草稿卻是沒有這支的 App（不可能，保險）：當成全部不見 */
      const r = api ? await api.draftFiles!({ keep: refs.map(refName), prune: false }).catch(() => null) : null;
      const miss = r ? new Set(r.missing) : null;
      for (const x of refs) if (!miss || miss.has(refName(x))) missingFiles.add(x);
    }
    if (isFileRef(blob) && missingFiles.has(blob) && !meta.state?.batch) return bad();
    const urls = new Map<string, string>();
    const got = await internalizeBatch(meta.state, urls);
    if (got && 'dead' in got) return bad();
    const batch = got as { state: any; firstSrc: string; lost: number } | null;
    const restoredState = await internalizeState(batch ? batch.state : meta.state, urls);
    /* 批量：第一張就是批量清單的第一張（上面已經讀好、不必再複製一份主照片）；其他照舊 */
    const src = batch ? batch.firstSrc
      : isFileRef(blob) ? await fileRefUrl(blob)
      : URL.createObjectURL(await memBlob(blob as Blob));
    photoOwned = true;   // 接回的這份草稿的照片，之後「只存參數」可以沿用
    return { ...meta, state: restoredState, src, ...(batch && batch.lost ? { lost: batch.lost } : {}) };
  } catch {
    return bad();
  }
}

export async function clearDraft(): Promise<void> {
  /* 明確選「放棄」時，不能讓已排隊的自動存檔在清除後又寫回來。 */
  queued = null;
  while (saving) await new Promise(resolve => setTimeout(resolve, 0));
  queued = null;
  for (const w of queuedWaiters.splice(0)) w(false);
  photoOwned = false;
  backoffUntil = 0; failures = 0;
  storedAssets.clear(); verifiedAt.clear();
  try {
    localStorage.removeItem(FLAG_KEY);
    localStorage.removeItem(FLAG_KEY + ':tool');
  } catch { /* ignore */ }
  await tx('readwrite', s => s.delete(META_KEY));
  await tx('readwrite', s => s.delete(BLOB_KEY));
  await pruneAssets(null);
}
