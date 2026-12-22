import { EDITABLE_PROJECT_STORE, PROJECT_LIMIT, withProjectCapacity, type ProjectCopyCommitted } from './projectCapacity';
import { draftDatabase, decodePhoto } from './draftDatabase';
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

const DB_NAME = EDITABLE_PROJECT_STORE.database;
const STORE = EDITABLE_PROJECT_STORE.stores[0];
const BLOB_KEY = 'photo';
const META_KEY = 'meta';
const PROJECTS_KEY = EDITABLE_PROJECT_STORE.index;
export type ProjectStatus = 'draft' | 'saved';
export type EditableProject = { id: string; tool: ToolKind; at: number; status: ProjectStatus };
type StoredProject = EditableProject & { meta: ToolDraftMeta; photo: Blob | string };
type ProjectIndex = (Omit<EditableProject, 'status'> & { status?: ProjectStatus } & { assets: string[]; files: string[] })[];
const projectKey = (id:string) => 'project:v1:'+id;
const published = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event('abai:projects-changed')); };

export async function listEditableProjects(): Promise<EditableProject[]> {
  const index = await tx<ProjectIndex | undefined>('readonly',s => s.get(PROJECTS_KEY));
  return (index ?? []).map(({id,tool,at,status}):EditableProject => ({id,tool,at,status:status === 'saved' ? 'saved' : 'draft'})).sort((a,b)=>b.at-a.at);
}
function archiveActiveDraft() {
  return withProjectCapacity('editable', otherCount => database.transaction(STORE,'readwrite',t => {
    const store=t.objectStore(STORE);
    const meta=store.get(META_KEY) as IDBRequest<ToolDraftMeta | undefined>;
    const photo=store.get(BLOB_KEY);
    const index=store.get(PROJECTS_KEY) as IDBRequest<ProjectIndex | undefined>;
    let archived:boolean|'full'=false;
    index.onsuccess=()=>{
      try {
        const value=meta.result, raw=photo.result, decoded=decodePhoto(raw);
        if (!value || (!isFileRef(decoded) && (!(decoded instanceof Blob)||!decoded.size))) return;
        const h=value.state?.__histKey;
        const id=typeof h==='string' && h ? value.tool+':'+h : value.tool+':'+value.savedAt;
        if (otherCount + (index.result?.length ?? 0) >= PROJECT_LIMIT && !index.result?.some(entry=>entry.id===id)) { archived='full'; return; }
        const status:ProjectStatus=index.result?.find(entry=>entry.id===id)?.status === 'saved' ? 'saved' : 'draft';
        const summary={id,tool:value.tool,at:value.savedAt,status};
        const entry={...summary,assets:[...assetRefs(value.state)],files:[...fileRefs(value.state),...(isFileRef(decoded)?[decoded]:[])]};
        // Copy raw storage, keeping WebKit's ArrayBuffer fallback representation.
        store.put({...summary,meta:value,photo:raw},projectKey(id));
        store.put([entry,...(index.result??[]).filter(item=>item.id!==id)],PROJECTS_KEY);
        archived=true;
      } catch {t.abort();}
    };
    return ()=>archived;
  }));
}
const FLAG_KEY = 'abai:tool-draft';
/** 太久以前的就不要問了 */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type ToolKind = 'editor' | 'beauty' | 'collage' | 'match';

export interface ToolDraftMeta {
  /** 只用來辨認本次工作階段已成功提交的 Blob。舊草稿可缺省。 */
  photoRevision?: string;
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

const database = draftDatabase(DB_NAME, [STORE]);
function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return database.request(STORE, mode, run);
}

function readSnapshot() {
  return database.transaction(STORE, 'readonly', t => {
    const store = t.objectStore(STORE);
    const meta = store.get(META_KEY) as IDBRequest<ToolDraftMeta | undefined>;
    const photo = store.get(BLOB_KEY);
    return () => ({ meta: meta.result, photo: decodePhoto(photo.result) });
  });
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
let clearing: Promise<void> | null = null;
let queued: { tool: ToolKind; src: string | null; state: any; resumable: boolean; manual: boolean } | null = null;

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
    (globalThis as any).__abaiQADraftCopies = ((globalThis as any).__abaiQADraftCopies ?? 0) + 1;   // 真機測試用（A12）：實際複製了幾次照片檔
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
 *   ‧ 草稿以外的程式要讀草稿檔時先借用（leaseDraftUrl），借用中的檔案不刪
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
  /* 專業測試期間（使用者的草稿已備份、測完要原樣還原）：不清任何草稿照片檔，否則還原回來的草稿會缺圖 */
  try { if (localStorage.getItem('abai:qa-noprune')) return; } catch { /* 讀不到就照常 */ }
  const api = await draftApi(); if (!api) return;
  while (saving || pruning) { await (pruning ?? new Promise(r => setTimeout(r, 50))); }
  let release!: () => void;
  pruning = new Promise<void>(r => { release = r; });   // 同一拍設好鎖：之後開始的存檔都會等
  try {
    const snapshot = await readSnapshot();
    if (!snapshot) return;
    const projects = await tx<ProjectIndex | undefined>('readonly',s=>s.get(PROJECTS_KEY));
    if (projects === null) return; // Do not prune anything if project index could not be read.
    const refs = [...fileRefs(snapshot.meta?.state),...(projects ?? []).flatMap(p=>p.files)];
    if (isFileRef(snapshot.photo)) refs.push(snapshot.photo);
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
    const hit = await database.readAsset(STORE, cached);
    if (hit instanceof Blob && hit.size > 0) { verifiedAt.set(cached, Date.now()); return cached; }
    storedAssets.delete(src); verifiedAt.delete(cached);
  }
  try {
    const response = await fetch(src);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.size) return null;
    const key = `asset:${Date.now().toString(36)}-${assetSeq++}`;
    const written = await database.writeAsset(STORE, key, blob);
    (globalThis as any).__abaiQADraftCopies = ((globalThis as any).__abaiQADraftCopies ?? 0) + 1;
    if (!written) return null;
    const verified = await database.readAsset(STORE, key);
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
    const blob = await database.readAsset(STORE, id);
    if (blob instanceof Blob && blob.size > 0) return blob;
    if (attempt === 0) await new Promise(r => setTimeout(r, 150));
    else if (blob === null) throw new Error('draft-read-failed');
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
  /* 真機測試用：模擬第幾張讀不回來（只在測試設定時有作用；跟真的讀不回來走同一條路） */
  const qaIdx = (globalThis as any).__abaiQAMissingIdx; if (Array.isArray(qaIdx)) for (const i of qaIdx) if (i >= 0 && i < got.length) got[i] = null;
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
 */
function fileRefs(value:any,out = new Set<string>()):Set<string> {
  if (isFileRef(value)) out.add(value);
  else if (Array.isArray(value)) value.forEach(v=>fileRefs(v,out));
  else if (value && typeof value === 'object') Object.values(value).forEach(v=>fileRefs(v,out));
  return out;
}
async function pruneAssets(keep: Set<string>): Promise<void> {
  scheduleFilePrune();
  const projects = await tx<ProjectIndex | undefined>('readonly',s=>s.get(PROJECTS_KEY));
  if (projects === null) return;
  for (const project of projects ?? []) for (const asset of project.assets) keep.add(asset);
  const keys = await tx<IDBValidKey[]>('readonly', s => s.getAllKeys());
  if (!keys) return;
  const stale = new Set(keys.filter((k): k is string =>
    typeof k === 'string' && k.startsWith('asset:') && !keep.has(k)));
  if (!stale.size) return;
  // 保留原有的儲存鎖，一起提交刪除，失敗則保留快取供下次重試。
  const removed = await database.transaction(STORE, 'readwrite', t => {
    const store = t.objectStore(STORE);
    for (const key of stale) store.delete(key);
    return () => true;
  });
  if (!removed) return;
  for (const [src, key] of storedAssets) if (stale.has(key)) storedAssets.delete(src);
  for (const key of stale) verifiedAt.delete(key);
}

/* 只有剛存好或已接回的同一工具可以沿用主照片。 */
let photoOwner: ToolKind | null = null;
let queuedWaiters: ((ok: boolean) => void)[] = [];
/** 佇列裡等著的那一次存檔：鎖空出來就馬上做 */
function flushQueued() {
  if (saving || pruning || clearing || !queued) return;
  const next = queued, waiters = queuedWaiters;
  queued = null; queuedWaiters = [];
  void saveDraft(next.tool, next.src, next.state, next.resumable, next.manual).then(ok => waiters.forEach(w => w(ok)));
}

/**
 * 存一份草稿。同一時間只留一份（最後動的那個工具）。
 * src 給 null 就沿用上一次存的那張照片，只更新參數 —— 照片沒換的時候不用重存一次。
 * 反過來 state 給 null 也一樣是「沿用上一次的參數」，只換照片。
 * 回傳是否「真的寫進去了」：暫停重試中、空間不足、資料庫失敗都是 false
 * （呼叫端據此知道照片沒存成，下一次要再帶照片，不能只存參數）。
 */
export async function saveDraft(tool: ToolKind, src: string | null, state: any, resumable = true, manual = false): Promise<boolean> {
  if (!manual && Date.now() < backoffUntil) return false;
  // 只預存素材時，不能抹掉仍可接續的上一份草稿。第一次編輯時由呼叫者重送照片。
  if (!resumable && state == null && hasDraft()) return false;
  if (saving || pruning || clearing) {
    if (queued && queued.tool !== tool) {
      queued = null;
      for (const done of queuedWaiters.splice(0)) done(false);
    }
    /* 佇列只有一格，不能直接覆蓋 —— 那會把「還沒寫進去的那張照片」蓋掉。
       實際發生過的順序：選完照片的那一次存檔被排進佇列，緊接著的參數自動存檔
       （src 是 null）把整格換掉，結果草稿只有參數、沒有照片，
       「繼續上次的編輯」回來就是一片空白。
       改成合併：照片與參數各自保留最新的非 null 值，誰都不會被對方蓋掉。
       清理草稿檔進行中也排隊（見 pruneFilesNow 的鎖） */
    if (queued?.manual && !manual) return new Promise<boolean>(r => queuedWaiters.push(r));
    queued = {
      tool,
      src: src ?? queued?.src ?? null,
      state: state ?? queued?.state ?? null,
      resumable: resumable || queued?.resumable || false,
      manual: manual || queued?.manual || false,
    };
    return new Promise<boolean>(r => queuedWaiters.push(r));
  }
  saving = true;
  try {
    const saved = await saveDraftNow(tool, src, state, resumable);
    if (!saved || !manual) return saved;
    const archived = await archiveActiveDraft();
    if (archived === true) published();
    if (archived === 'full') alert('專案已達 18 個。請先移除不需要的專案，再儲存這份編輯。既有專案不會自動刪除。');
    return archived === true;
  } catch {
    return false;
  } finally {
    saving = false;
    flushQueued();
  }
}

// 同一 blob: URL 在有效期內不可變。必須在同一筆交易核對版本及主照片仍在，才可以只提交參數。
let committedBlob: { src: string; revision: string } | null = null;
function updateMatchingPhoto(meta: ToolDraftMeta, revision: string) {
  return database.transaction(STORE, 'readwrite', t => {
    const store = t.objectStore(STORE);
    const key = store.getKey(BLOB_KEY);
    const previous = store.get(META_KEY) as IDBRequest<ToolDraftMeta | undefined>;
    let matched = false;
    previous.onsuccess = () => {
      if (key.result === undefined || previous.result?.tool !== meta.tool ||
          previous.result.photoRevision !== revision) return;
      try {
        store.put({ ...meta, photoRevision: revision }, META_KEY);
        matched = true;
      } catch { t.abort(); }
    };
    return () => matched;
  });
}

async function saveDraftNow(tool: ToolKind, src: string | null, state: any, resumable: boolean): Promise<boolean> {
    if (!src && photoOwner !== tool) return false;
    const prior = photoOwner === tool && (!src || src === committedBlob?.src) ? committedBlob : null;
    if (src && !prior) { photoOwner = null; committedBlob = null; }
    /* state 給 null 的意思跟 src 一樣是「不要動它」（見上面的說明）。
       不能不分青紅皂白直接寫進去，不然「只存照片」那一次
       （state 是 null）會把先前存好的參數清成 null。 */
    const prev = state == null ? await tx<ToolDraftMeta>('readonly', s => s.get(META_KEY)) : undefined;
    if (prev === null) return false; // 交易失敗與沒有舊紀錄（undefined）不同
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
    const reused = prior ? await updateMatchingPhoto(meta, prior.revision) : false;
    if (reused === null) { noteFailure(); return false; }
    if (!reused) {
      // 版本變更、資料被清除或第一次寫入。沒有新來源時不可把參數接到其他作品。
      if (prior && !src) return false;
      committedBlob = null;
      let photo: Blob | string | undefined;
      if (src) {
        photoOwner = null;
        const hit = storedAssets.get(src);
        const ref = hit && isFileRef(hit) ? hit : await keepAsFile(src);
        if (ref) {
          storedAssets.set(src, ref); verifiedAt.set(ref, Date.now());
          photo = ref;
        } else {
          try {
            const response = await fetch(src);
            if (response.ok) photo = await response.blob();
          } catch { /* 保留上一份完整草稿 */ }
          if (!(photo instanceof Blob) || !photo.size) { noteFailure(); return false; }
        }
      } else {
        if (photoOwner !== tool) return false;
        const existing = await database.readAsset(STORE, BLOB_KEY);
        if (!isFileRef(existing) && (!(existing instanceof Blob) || !existing.size)) return false;
      }
      if (src?.startsWith('blob:') && photo instanceof Blob && globalThis.crypto?.randomUUID) {
        meta.photoRevision = crypto.randomUUID();
      }
      const committed = await database.writeAsset(STORE, BLOB_KEY, photo, store => {
        store.put(meta, META_KEY);
      });
      if (!committed) { noteFailure(); return false; }
      if (photo instanceof Blob) (globalThis as any).__abaiQADraftCopies = ((globalThis as any).__abaiQADraftCopies ?? 0) + 1;   // 真機測試用（A12）：主照片存進資料庫也算一次複製
      if (src && meta.photoRevision) committedBlob = { src, revision: meta.photoRevision };
    }
    photoOwner = tool;
    failures = 0; backoffUntil = 0;
    try {
      if (resumable) {
        localStorage.setItem(FLAG_KEY, String(meta.savedAt));
        localStorage.setItem(FLAG_KEY + ':tool', tool);
      } else {
        /* 只預存素材，不代表使用者已開始編輯；首頁不能因此跳出「繼續編輯」。 */
        localStorage.removeItem(FLAG_KEY);
        localStorage.removeItem(FLAG_KEY + ':tool');
      }
    } catch { return false; }
    await pruneAssets(assetRefs(persistedState));
    return true;
}

// 手動重試不受背景自動儲存的退避時間限制。
const sessionKeys = new Map<string,string>();
function editableState(tool:ToolKind,src:string|null,state:any) {
  if (state?.__histKey || !src) return state;
  const key=tool+':'+src;
  let id=sessionKeys.get(key);
  if (!id) {
    if (sessionKeys.size >= 40) sessionKeys.delete(sessionKeys.keys().next().value!);
    id=globalThis.crypto?.randomUUID?.()??String(Date.now())+Math.random();
    sessionKeys.set(key,id);
  }
  return {...state,__histKey:id};
}
export function saveExitDraft(tool: ToolKind, src: string | null, state: unknown) {
  return saveDraft(tool, src, editableState(tool,src,state), true, true);
}
export async function saveExportProject(tool:ToolKind,src:string|null,state:unknown, onArchived?:(id:string)=>void) {
  const editable=editableState(tool,src,state);
  const saved=await saveDraft(tool,src,editable,false,true);
  if (saved && typeof editable?.__histKey === 'string') onArchived?.(tool+':'+editable.__histKey);
  if (!saved) alert('成品已產生，但未能儲存可續編的專案。既有專案未受影響。');
  return saved;
}
/** Promote a specific archived revision only after the output is actually saved. */
export async function markEditableProjectSaved(id:string):Promise<boolean> {
  const changed=await database.transaction(STORE,'readwrite',t=>{
    const store=t.objectStore(STORE);
    const index=store.get(PROJECTS_KEY) as IDBRequest<ProjectIndex|undefined>;
    const project=store.get(projectKey(id));
    let result=false;
    project.onsuccess=()=>{
      const headers=index.result;
      const header=headers?.find(x=>x.id===id);
      if (!headers || !header || !project.result) return;
      if (header.status !== 'saved') {
        store.put(headers.map(x=>x.id===id?{...x,status:'saved'}:x),PROJECTS_KEY);
        store.put({...project.result,status:'saved'},projectKey(id));
      }
      result=true;
    };
    return ()=>result;
  }).catch(()=>false);
  if (changed) published();
  return !!changed;
}
/** Duplicate the persisted revision without changing the active recovery snapshot. */
export async function duplicateEditableProject(sourceId?: string, onCommitted?: ProjectCopyCommitted): Promise<boolean> {
  const unique = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const copied = await withProjectCapacity('editable', otherCount => database.transaction(STORE, 'readwrite', t => {
    const store = t.objectStore(STORE);
    const index = store.get(PROJECTS_KEY) as IDBRequest<ProjectIndex | undefined>;
    const project = sourceId ? store.get(projectKey(sourceId)) as IDBRequest<StoredProject | undefined> : undefined;
    const activeMeta = !sourceId ? store.get(META_KEY) as IDBRequest<ToolDraftMeta | undefined> : undefined;
    const activePhoto = !sourceId ? store.get(BLOB_KEY) : undefined;
    let result: { id: string; at: number } | null = null;
    const last = project ?? activePhoto!;
    last.onsuccess = () => {
      try {
        const prev = index.result ?? [];
        if (otherCount + prev.length >= PROJECT_LIMIT) return;
        const source = project?.result;
        const meta = source?.meta ?? activeMeta?.result;
        const photo = source?.photo ?? activePhoto?.result;
        const decoded = decodePhoto(photo);
        if (!meta || (!isFileRef(decoded) && (!(decoded instanceof Blob) || !decoded.size))) return;
        const id = meta.tool + ':' + unique;
        const at = Date.now();
        const state = { ...meta.state, __histKey: unique };
        const summary = { id, tool: meta.tool, at, status: 'draft' as const };
        store.put({ ...summary, meta: { ...meta, state, savedAt: at }, photo }, projectKey(id));
        store.put([{ ...summary, assets: [...assetRefs(state)], files: [...fileRefs(state), ...(isFileRef(decoded) ? [decoded] : [])] }, ...prev], PROJECTS_KEY);
        result = { id, at };
      } catch { t.abort(); }
    };
    return () => result;
  })).catch(() => null);
  if (!copied) return false;
  // Reuse the displayed cover before publishing the new project into the grid.
  try { onCommitted?.(copied); } catch { /* The database copy is already committed. */ }
  published();
  return true;
}

export async function removeEditableProject(id:string) {
  let clearedAt: number | undefined;
  const removed=await database.transaction(STORE,'readwrite',t=>{
    const store=t.objectStore(STORE);
    const index=store.get(PROJECTS_KEY) as IDBRequest<ProjectIndex | undefined>;
    const active=store.get(META_KEY) as IDBRequest<ToolDraftMeta | undefined>;
    active.onsuccess=()=>{try {
      const current = active.result;
      const histKey = current?.state?.__histKey;
      const currentId = current ? current.tool + ':' + (typeof histKey === 'string' && histKey ? histKey : current.savedAt) : null;
      if (current && currentId === id) {
        store.delete(META_KEY);
        store.delete(BLOB_KEY);
        clearedAt = current.savedAt;
      }
      store.delete(projectKey(id));
      store.put((index.result??[]).filter(p=>p.id!==id),PROJECTS_KEY);
    } catch {t.abort();}};
    return ()=>true;
  });
  if (removed) {
    if (clearedAt !== undefined) try {
      if (localStorage.getItem(FLAG_KEY) === String(clearedAt)) {
        localStorage.removeItem(FLAG_KEY);
        localStorage.removeItem(FLAG_KEY + ':tool');
      }
    } catch { /* Recovery storage is optional. */ }
    published();
  }
  // Asset pruning is deferred until normal storage maintenance, under its lock.
  return removed === true;
}

// 只在確認專案已消失時清理索引。交易內再次檢查，保護同時寫回的專案。
export async function forgetMissingProject(id:string) {
  return database.transaction(STORE, 'readwrite', t => {
    const store = t.objectStore(STORE);
    const key = store.getKey(projectKey(id));
    const index = store.get(PROJECTS_KEY) as IDBRequest<ProjectIndex | undefined>;
    index.onsuccess = () => {
      if (key.result === undefined && index.result?.some(item => item.id === id))
        store.put(index.result.filter(item => item.id !== id), PROJECTS_KEY);
    };
    return () => key.result === undefined;
  });
}

export async function loadDraft(projectID?:string): Promise<LoadedToolDraft | null> {
  if (!projectID && !hasDraft()) return null;
  const snapshot = projectID
    ? await tx<StoredProject | undefined>('readonly',s=>s.get(projectKey(projectID)))
    : await readSnapshot();
  if (!snapshot) return null;
  const meta = snapshot.meta, blob = decodePhoto(snapshot.photo);
  if (!meta || (!projectID && Date.now() - (meta.savedAt || 0) > MAX_AGE_MS)
      || (!isFileRef(blob) && (!(blob instanceof Blob) || !blob.size))) return null;
  try {
    await purgeOldFiles();
    /* 草稿檔一次問完哪些不見了（只檢查、不刪） */
    missingFiles = new Set();
    const refs = [...fileRefs(meta.state)];
    if (isFileRef(blob)) refs.push(blob);
    if (refs.length) {
      const api = await draftApi();
      /* 無法查詢時保留草稿，只有原生明確回報缺少的檔案才略過。 */
      const r = api ? await api.draftFiles!({ keep: refs.map(refName), prune: false }).catch(() => null) : null;
      if (!r) return null;
      const miss = new Set(r.missing);
      /* 真機測試用：模擬原生回報某些草稿檔不見了（只在測試設定時有作用） */
      const qaMiss = (globalThis as any).__abaiQAMissing; if (Array.isArray(qaMiss)) for (const n of qaMiss) miss.add(String(n));
      for (const x of refs) if (miss.has(refName(x))) missingFiles.add(x);
    }
    if (isFileRef(blob) && missingFiles.has(blob) && !meta.state?.batch) return null;
    const urls = new Map<string, string>();
    const got = await internalizeBatch(meta.state, urls);
    if (got && 'dead' in got) return null;
    const batch = got as { state: any; firstSrc: string; lost: number } | null;
    const restoredState = await internalizeState(batch ? batch.state : meta.state, urls);
    /* 批量：第一張就是批量清單的第一張（上面已經讀好、不必再複製一份主照片）；其他照舊 */
    const src = batch ? batch.firstSrc
      : isFileRef(blob) ? await fileRefUrl(blob)
      : URL.createObjectURL(await memBlob(blob as Blob));
    committedBlob = null;
    photoOwner = projectID ? null : meta.tool;   // 接回的這份草稿的照片，之後「只存參數」可以沿用
    return { ...meta, state: restoredState, src, ...(batch && batch.lost ? { lost: batch.lost } : {}) };
  } catch {
    return null;
  }
}

export function clearDraft(): Promise<void> {
  queued = null;
  for (const done of queuedWaiters.splice(0)) done(false);
  if (clearing) return clearing;
  clearing = clearNow().finally(() => { clearing = null; flushQueued(); });
  return clearing;
}

async function clearNow() {
  while (saving || pruning) await (pruning ?? new Promise(resolve => setTimeout(resolve, 10)));
  photoOwner = null;
  committedBlob = null;
  backoffUntil = 0; failures = 0;
  storedAssets.clear(); verifiedAt.clear();
  const cleared = await database.transaction(STORE,'readwrite',t=>{
    const store=t.objectStore(STORE); store.delete(BLOB_KEY); store.delete(META_KEY);
    return ()=>true;
  });
  if (!cleared) return; // The active draft and its support files are still owned.
  try {
    localStorage.removeItem(FLAG_KEY);
    localStorage.removeItem(FLAG_KEY + ':tool');
  } catch { /* 私密瀏覽 */ }
  await pruneAssets(new Set());
}

// Grid thumbnails are owned by the caller and must be revoked when discarded.
const projectThumbSide = 320;
const projectThumbByteLimit = 28 * 1024 * 1024;
async function thumbDimensions(blob:Blob):Promise<[number,number]|null> {
  const d=new DataView(await blob.slice(0,65536).arrayBuffer());
  const size=d.byteLength;
  if (size>=24 && d.getUint32(0)===0x89504e47) return [d.getUint32(16),d.getUint32(20)];
  if (size>=4 && d.getUint16(0)===0xffd8) {
    let pos=2;
    while (pos+8<size && d.getUint8(pos)===255) {
      const marker=d.getUint8(pos+1), n=d.getUint16(pos+2);
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker))
        return [d.getUint16(pos+7),d.getUint16(pos+5)];
      if (n<2 || marker===0xda) break;
      pos+=n+2;
    }
  }
  return null;
}
function paintProjectThumb(source:CanvasImageSource,width:number,height:number):Promise<string|null> {
  if (!width || !height || !Number.isFinite(width*height)) return Promise.resolve(null);
  const ratio=Math.min(1,projectThumbSide/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(width*ratio));canvas.height=Math.max(1,Math.round(height*ratio));
  const ctx=canvas.getContext('2d');
  if(!ctx) return Promise.resolve(null);
  try {ctx.drawImage(source,0,0,canvas.width,canvas.height);}
  catch {return Promise.resolve(null);}
  return new Promise(resolve=>canvas.toBlob(blob=>{
    canvas.width=canvas.height=0;
    resolve(blob?URL.createObjectURL(blob):null);
  },'image/webp',.84));
}
function projectVideoFrame(url:string, signal?:AbortSignal):Promise<string|null> {
  return new Promise(resolve=>{
    if (signal?.aborted) { resolve(null); return; }
    const video=document.createElement('video');
    video.muted=true;video.playsInline=true;video.preload='metadata';
    let done=false, drawing=false;
    const finish=(thumb:string|null)=>{
      if (done) {if(thumb)URL.revokeObjectURL(thumb);return;}
      done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);
      video.onerror=video.onloadedmetadata=video.onloadeddata=video.onseeked=null;
      video.removeAttribute('src');video.load();
      resolve(thumb);
    };
    const draw=()=>{
      if (done||drawing||video.readyState<2)return;
      drawing=true;
      void paintProjectThumb(video,video.videoWidth,video.videoHeight).then(finish,()=>finish(null));
    };
    const timer=setTimeout(()=>finish(null),2000);
    const abort=()=>finish(null);
    signal?.addEventListener('abort',abort,{once:true});
    video.onerror=abort;
    video.onloadedmetadata=()=>{try {if(video.duration>0 && Number.isFinite(video.duration)) video.currentTime=Math.min(.04,video.duration/2);} catch { /* loadeddata can still provide a frame */ }};
    video.onloadeddata=video.onseeked=draw;
    video.src=url;
  });
}
/** Create a small, revocable thumbnail from one explicitly resolved local source. */
export async function projectThumbnailUrl(source:Blob|string,nativePath?:string,signal?:AbortSignal):Promise<string|null> {
  if (typeof document==='undefined'||signal?.aborted) return null;
  let temporaryURL:string|undefined;
  let tempPath:string|undefined;
  try {
    if(nativePath) {
      const {nativeDownsample,nativeImage}=await import('./nativeImage');
      const native=await nativeDownsample(nativePath,projectThumbSide);
      if(native){
        if(native.path!==nativePath) tempPath=native.path;
        try {
          if (signal?.aborted) return null;
          const response=await fetch(native.url,{signal}).catch(()=>null);
          const blob=response?.ok?await response.blob():null;
          if(blob?.size) return URL.createObjectURL(blob);
          // Some WebKit versions can render but not fetch capacitor file URLs.
          const {Filesystem}=await import('@capacitor/filesystem');
          if (signal?.aborted) return null;
          const raw=await Filesystem.readFile({path:native.path.startsWith('file://')?native.path:'file://'+native.path}).catch(()=>null);
          if (signal?.aborted) return null;
          if (raw?.data instanceof Blob && raw.data.size) return URL.createObjectURL(raw.data);
          if (typeof raw?.data==='string' && raw.data.length && raw.data.length<2*1024*1024) {
            const type=native.path.endsWith('.png')?'image/png':'image/jpeg';
            return URL.createObjectURL(new Blob([Uint8Array.from(atob(raw.data),x=>x.charCodeAt(0))],{type}));
          }
        } finally {
          if(tempPath){const p=tempPath;tempPath=undefined;void nativeImage().then(api=>api?.remove({path:p})).catch(()=>{});}
        }
      }
      if (signal?.aborted || typeof source !== 'string') return null;
      if (/\.(mov|mp4|webm|m4v|3gp)(?:[?#]|$)/i.test(nativePath)) return projectVideoFrame(source,signal);
      // Keep a bounded byte fallback for formats unsupported by the native downsampler.
      const { Filesystem } = await import('@capacitor/filesystem');
      const path=nativePath.startsWith('file://')?nativePath:'file://'+nativePath;
      const stat=await Filesystem.stat({path}).catch(()=>null);
      if (signal?.aborted || !stat?.size || stat.size>projectThumbByteLimit) return null;
      const retry=await fetch(source,{signal}).then(r=>r.ok?r.blob():null).catch(()=>null);
      return retry ? projectThumbnailUrl(retry,undefined,signal) : null;
    }
    if(typeof source==='string'&&!/^blob:|^data:image\//i.test(source)) return null;
    if(typeof source==='string'&&source.startsWith('data:')&&source.length>projectThumbByteLimit*1.35) return null;
    const blob=typeof source==='string'?await fetch(source,{signal}).then(r=>r.ok?r.blob():null):source;
    if(signal?.aborted||!blob?.size||blob.size>projectThumbByteLimit)return null;
    if(blob.type.startsWith('video/')) {
      temporaryURL=URL.createObjectURL(blob);
      return await projectVideoFrame(temporaryURL,signal);
    }
    const dims=await thumbDimensions(blob);
    if(dims && (Math.max(...dims)>20000||dims[0]*dims[1]>55_000_000))return null;
    if(typeof createImageBitmap==='function' && (dims||blob.size<=6*1024*1024)){
      const scale=dims?Math.min(1,projectThumbSide/Math.max(...dims)):1;
      // Let the browser preserve orientation (including EXIF rotations).
      const options:ImageBitmapOptions = dims&&scale<1
        ? (dims[0]>=dims[1]?{resizeWidth:Math.max(1,Math.round(dims[0]*scale))}:{resizeHeight:Math.max(1,Math.round(dims[1]*scale))})
        : {};
      const bitmap=await createImageBitmap(blob,options).catch(()=>null);
      if(bitmap){try {return signal?.aborted?null:await paintProjectThumb(bitmap,bitmap.width,bitmap.height);} finally{bitmap.close();}}
    }
    if(blob.size>3*1024*1024 || (dims&&dims[0]*dims[1]>12_000_000))return null;
    temporaryURL=URL.createObjectURL(blob);
    const image=new Image();
    image.decoding='async';
    image.src=temporaryURL;
    const stop=()=>image.removeAttribute('src');
    signal?.addEventListener('abort',stop,{once:true});
    try {
      await image.decode();
      return signal?.aborted?null:await paintProjectThumb(image,image.naturalWidth,image.naturalHeight);
    } finally { signal?.removeEventListener('abort',stop); stop(); }
  } catch { return null; }
  finally {if(temporaryURL)URL.revokeObjectURL(temporaryURL);}
}

export async function loadEditableProjectThumbnail(id?:string, signal?:AbortSignal):Promise<string|null> {
    try {
      const item=id?await tx<StoredProject|undefined>('readonly',s=>s.get(projectKey(id))):await readSnapshot();
      if(!item)return null;
      const batch=item.meta?.state?.batch?.list;
      const inputs=[decodePhoto(item.photo),...(Array.isArray(batch)?batch.slice(0,4).map(x=>x?.src):[])];
      for(const input of inputs){
        if (signal?.aborted) return null;
        if(isFileRef(input)){
          const dir=await draftDir();
          const name=refName(input);
          if(!dir||!name||name==='.'||name==='..'||/[\/\\]/.test(name))continue;
          const path=dir+'/'+name;
          const {fileSrc}=await import('./nativeBridge');
          const thumb=await projectThumbnailUrl(fileSrc(path),path,signal);
          if(thumb)return thumb;
        } else {
          const source=typeof input==='string'&&input.startsWith('idbtool:')?await readAsset(input.slice(8)).catch(()=>null):input;
          if(typeof source==='string'||source instanceof Blob){
            const thumb=await projectThumbnailUrl(source,undefined,signal);
            if(thumb)return thumb;
          }
        }
      }
    } catch { /* Unavailable source leaves the default icon. */ }
    return null;
}
