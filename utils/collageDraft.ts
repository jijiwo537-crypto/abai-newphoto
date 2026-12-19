import { LAYOUT_PROJECT_STORE, PROJECT_LIMIT, withProjectCapacity, type ProjectCopyCommitted } from './projectCapacity';
import type { ProjectStatus } from './toolDraft';
import { draftDatabase } from './draftDatabase';
import { nativePathOf, fileSrc } from './nativeBridge';
import { remapContainerUrl } from './nativeImage';
import { isNative } from './native';
import { memBlob } from './memBlob';
/**
 * 經典拼圖的自動存檔。
 *
 * 照片在記憶體裡是 blob: 網址，重新整理就失效，所以圖檔本身要存進 IndexedDB，
 * 版面資料只留「idb:<id>」這種參考。localStorage 只放一個小旗標，
 * App 一開始就能用同步的方式知道要不要接續上次。
 */

const DB_NAME = LAYOUT_PROJECT_STORE.database;
const [STORE_META, STORE_BLOBS] = LAYOUT_PROJECT_STORE.stores;
const META_KEY = 'draft';
const PROJECT_INDEX = LAYOUT_PROJECT_STORE.index;
const projectKey = (id: string) => 'project:' + id;
const ASSET_LIMIT = 240 * 1024 * 1024;
type LayoutHeader = { id: string; at: number; status: ProjectStatus };
const validId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]{1,80}$/i.test(id);
export const newLayoutProjectId = () => globalThis.crypto?.randomUUID?.() ?? `layout-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const readHeaders = (raw: unknown): LayoutHeader[] => (Array.isArray(raw) ? raw : []).filter(
  (x): x is LayoutHeader => x && validId(x.id) && Number.isFinite(x.at)
).map(x=>({...x,status:x.status==='saved'?'saved':'draft'}));
const fileRel = (id: string, name: string) => `abai-layout-projects/${id}/${name}`;
const projectRef = /^layout-file:([a-z0-9-]{1,80})\/([a-f0-9]{64}\.[a-z0-9]{1,12})$/i;
type ArchiveAssets = { id: string; bytes: number; added: string[]; refs: Set<string> };
async function archiveNative(path: string, assets: ArchiveAssets) {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const from = path.startsWith('file:') ? path : 'file://' + path;
  const stat = await Filesystem.stat({ path: from });
  if (!(stat.size > 0) || assets.bytes + stat.size > ASSET_LIMIT) throw new Error('layout-project-asset-limit');
  const ext = path.match(/\.([a-z0-9]{1,12})$/i)?.[1] ?? 'bin';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${from}:${stat.size}:${stat.mtime}`));
  const name = Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2, '0')).join('') + '.' + ext;
  const relative = fileRel(assets.id, name);
  const existing = await Filesystem.stat({ path: relative, directory: Directory.Data }).catch(() => null);
  if (!existing) {
    await Filesystem.mkdir({ path: 'abai-layout-projects/' + assets.id, directory: Directory.Data, recursive: true }).catch(() => {});
    assets.added.push(relative);
    await Filesystem.copy({ from, to: relative, toDirectory: Directory.Data });
  } else if (existing.size !== stat.size) throw new Error('layout-project-asset-conflict');
  assets.refs.add(name);
  assets.bytes += stat.size;
  return 'layout-file:' + assets.id + '/' + name;
}
async function restoreNative(ref: string, validateOnly = false) {
  const p = projectRef.exec(ref);
  if (!p || !isNative()) throw new Error('layout-project-asset-missing');
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const path = fileRel(p[1], p[2]);
  const info = await Filesystem.stat({ path, directory: Directory.Data });
  if (!(info.size > 0)) throw new Error('layout-project-asset-missing');
  return validateOnly ? ref : fileSrc(info.uri);
}
const FLAG_KEY = 'abai:collage-draft';
/** 太久以前的草稿就不要自動接續了 */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface CollageDraft {
  coordinateVersion?: number;
  pageWidth?: number;
  savedAt: number;
  projectId?: string;
  pages: any[];
  floatingImages: any[];
  brushStrokes?: any[];
  selectedRatio: string;
  isLandscape: boolean;
}

const database = draftDatabase(DB_NAME, [STORE_META, STORE_BLOBS]);
const tx = database.request;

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
const retryAt = new Map<string, number>();
/** 影片：iOS 上用 fetch 讀 App 檔案網址的影片常常直接失敗，而且整段讀進記憶體也沒必要 —— 不存檔案本身，只記網址 */
const isVideoSrc = (src: string) => /\.(mov|mp4|m4v|3gp|hevc|webm)(\?|#|$)/i.test(src);

async function putBlob(src: string, assets?: ArchiveAssets): Promise<string | null> {
  if ((retryAt.get(src) ?? 0) > Date.now()) return null;
  const id = await putBlobOnce(src, assets);
  if (!id) retryAt.set(src, Date.now() + 15_000);
  else retryAt.delete(src);
  return id;
}

async function putBlobOnce(src: string, assets?: ArchiveAssets): Promise<string | null> {
  const hit = savedSrc.get(src);
  if (hit) {
    const existing = await database.readAsset(STORE_BLOBS, hit);
    if (existing instanceof Blob && existing.size > 0) {
      if (assets) { assets.bytes += existing.size; if (assets.bytes > ASSET_LIMIT) throw new Error('layout-project-asset-limit'); }
      return hit;
    }
    savedSrc.delete(src);
  }
  try {
    const response = await fetch(src);
    if (!response.ok && !src.startsWith('blob:') && !src.startsWith('data:')) return null;
    const blob = await response.blob();
    if (!blob.size) return null;
    if (assets) { assets.bytes += blob.size; if (assets.bytes > ASSET_LIMIT) return null; }
    const id = `b${Date.now().toString(36)}-${blobSeq++}`;
    const written = await database.writeAsset(STORE_BLOBS, id, blob);
    if (!written) return null;
    const verified = await database.readAsset(STORE_BLOBS, id);
    if (!(verified instanceof Blob) || !verified.size) return null;
    savedSrc.set(src, id);
    return id;
  } catch {
    return null;
  }
}

/** 把版面裡所有的圖檔換成 idb: 參考，順便把 blob 存進去 */
async function externalize(value: any, seen: Map<string, string>, assets?: ArchiveAssets): Promise<any> {
  /* 一項一項來（不用 Promise.all）：很多張素材時不會同時讀寫一大堆、記憶體不會瞬間塞滿 */
  if (Array.isArray(value)) { const out: any[] = []; for (const v of value) out.push(await externalize(v, seen, assets)); return out; }
  if (value && typeof value === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(value)) {
      /* 固定欄位以外的 blob:／App 暫存檔網址也存檔案本身（重開 App 後網址就失效了） */
      const known = k === 'src' || k === 'url' || k === 'origSrc';
      const volatile = typeof v === 'string' && (v.startsWith('blob:') || v.includes('/_capacitor_file_/'));
      if (!assets && typeof v === 'string' && /\/abai-layout-projects\/[a-z0-9-]+\//i.test(v)) { out[k] = v; continue; }
      if (assets && typeof v === 'string' && volatile && isNative()) {
        const direct = nativePathOf(v) ?? (v.includes('/_capacitor_file_/') ? decodeURI('/' + v.split('/_capacitor_file_/')[1].replace(/^\/+/, '')) : null);
        if (direct) {
          let ref = seen.get(v);
          if (!ref) {
            const relative = direct.match(/\/abai-layout-projects\/([a-z0-9-]+)\/([a-f0-9]{64}\.[a-z0-9]{1,12})$/i);
            if (relative?.[1] === assets.id) {
              const { Filesystem, Directory } = await import('@capacitor/filesystem');
              const found = await Filesystem.stat({ path: fileRel(assets.id, relative[2]), directory: Directory.Data });
              if (!(found.size > 0) || (assets.bytes += found.size) > ASSET_LIMIT) throw new Error('layout-project-asset-limit');
              ref = 'layout-file:' + assets.id + '/' + relative[2]; assets.refs.add(relative[2]);
            } else { ref = await archiveNative(direct, assets); }
            seen.set(v, ref);
          }
          out[k] = ref; continue;
        }
      }
      /* 影片：不把整段讀進網頁存起來。App 檔案網址就留著；相簿選的影片是「空殼」blob 網址（重開就失效），換成它在 App 裡的檔案網址 */
      if (typeof v === 'string' && v.includes('/_capacitor_file_/') && isVideoSrc(v)) { out[k] = v; continue; }
      if (typeof v === 'string' && v.startsWith('blob:')) {
        const np = nativePathOf(v);
        if (np && isVideoSrc(np)) { out[k] = fileSrc(np); continue; }
      }
      if (typeof v === 'string' && v && !v.startsWith('idb:') && (known || volatile)) {
        let id = seen.get(v);
        if (!id) {
          const stored = await putBlob(v, assets);
          if (stored) { id = stored; seen.set(v, stored); }
        }
        if (!id) {
          /* App 檔案網址存不進去：留網址（檔案還在 App 裡）；只有 blob 網址（重開就消失）才算真的存不了 */
          if (assets || (known && !v.includes('/_capacitor_file_/'))) throw new Error('draft-image-persistence-failed');
          out[k] = v; continue;
        }
        out[k] = `idb:${id}`;
      } else {
        out[k] = await externalize(v, seen, assets);
      }
    }
    return out;
  }
  return value;
}

async function internalize(value: any, urls: Map<string, string>, validateOnly = false): Promise<any> {
  if (Array.isArray(value)) { const out: any[] = []; for (const v of value) out.push(await internalize(v, urls, validateOnly)); return out; }
  if (value && typeof value === 'object') {
    const out: any = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && v.startsWith('idb:')) {
        const id = v.slice(4);
        let url = urls.get(id);
        if (!url) {
          const blob = await database.readAsset(STORE_BLOBS, id);
          if (blob instanceof Blob && blob.size > 0) {
            url = validateOnly ? v : URL.createObjectURL(await memBlob(blob));
            urls.set(id, url);
          }
        }
        if (!url) throw new Error('draft-image-missing');
        out[k] = url;
      } else if (typeof v === 'string' && projectRef.test(v)) {
        let url = urls.get(v);
        if (!url) { url = await restoreNative(v, validateOnly); urls.set(v, url); }
        out[k] = url;
      } else if (typeof v === 'string' && v.includes('/_capacitor_file_/')) {
        /* 存的是 App 檔案網址（影片）：App 更新後沙盒路徑可能換了，換成現在的才找得到 */
        out[k] = validateOnly ? v : await remapContainerUrl(v);
      } else {
        out[k] = await internalize(v, urls, validateOnly);
      }
    }
    return out;
  }
  return value;
}

// 只保留最新的待寫快照。等待中的呼叫者都等到該快照真正提交，包含離開前的手動儲存。
type Pending = { draft: CollageDraft; done: ((ok: boolean) => void)[] };
let queued: Pending | null = null;
let writing: Promise<void> | null = null;
let clearing: Promise<void> | null = null;
let projectWork: Promise<unknown> | null = null;

export function saveDraft(draft: Omit<CollageDraft, 'savedAt'>, manual = false): Promise<boolean> {
  if (manual) retryAt.clear();
  return new Promise(resolve => {
    const payload = { ...draft, savedAt: Date.now() };
    if (!queued) queued = { draft: payload, done: [] };
    queued.draft = payload;
    queued.done.push(resolve);
    flush();
  });
}

function flush() {
  if (writing || clearing || projectWork || !queued) return;
  const { draft, done } = queued;
  queued = null;
  writing = persist(draft).catch(() => false).then(ok => {
    writing = null;
    done.forEach(f => f(ok));
    flush();
  });
}

async function persist(payload: CollageDraft) {
  const data = await externalize(payload, new Map());
  const written = await tx(STORE_META, 'readwrite', s => s.put(data, META_KEY));
  if (written == null) return false;
  localStorage.setItem(FLAG_KEY, String(payload.savedAt));
  return true;
}

export async function loadDraft(): Promise<CollageDraft | null> {
  if (!hasDraft()) return null;
  const raw = await tx<CollageDraft>(STORE_META, 'readonly', s => s.get(META_KEY));
  if (!raw || Date.now() - (raw.savedAt || 0) > MAX_AGE_MS) return null;
  const urls = new Map<string, string>();
  try { return await internalize(raw, urls); }
  catch {
    for (const url of urls.values()) if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    return null;
  } // 暫時讀不到素材，保留重試機會
}

export function clearDraft(): Promise<void> {
  queued?.done.forEach(f => f(false));
  queued = null;
  if (clearing) return clearing;
  clearing = clearNow(projectWork).finally(() => { clearing = null; flush(); });
  return clearing;
}

async function clearNow(activeProjects: Promise<unknown> | null) {
  await writing;
  await activeProjects;
  savedSrc.clear();
  retryAt.clear();
  try { localStorage.removeItem(FLAG_KEY); } catch { /* 私密瀏覽 */ }
  await database.transaction([STORE_META, STORE_BLOBS], 'readwrite', t => {
    t.objectStore(STORE_META).delete(META_KEY);
    sweepBlobs(t);
    return () => true;
  });
}

// All mutations share the same writer. Only the compact index is read on the home screen.
function withProjects<T>(work: () => Promise<T>, fallback: T): Promise<T> {
  const previous = projectWork ?? clearing ?? writing;
  const p = Promise.resolve(previous).then(work).catch(() => fallback);
  projectWork = p;
  void p.then(() => { if (projectWork === p) { projectWork = null; flush(); } });
  return p;
}

export async function listLayoutProjects(): Promise<LayoutHeader[]> {
  return readHeaders(await tx(STORE_META, 'readonly', s => s.get(PROJECT_INDEX))).sort((a, b) => b.at - a.at);
}

function sweepBlobs(t: IDBTransaction) {
  const used = new Set<string>();
  const meta = t.objectStore(STORE_META);
  const blobs = t.objectStore(STORE_BLOBS);
  function visit(v: unknown, d = 0) {
    if (d > 64) throw new Error('layout-project-depth');
    if (typeof v === 'string' && v.startsWith('idb:')) used.add(v.slice(4));
    else if (v && typeof v === 'object') for (const x of Object.values(v)) visit(x, d + 1);
  }
  const scan = meta.openCursor();
  scan.onsuccess = () => {
    const item = scan.result;
    if (item) { try { visit(item.value); } catch { t.abort(); return; } item.continue(); return; }
    const files = blobs.openKeyCursor();
    files.onsuccess = () => {
      const file = files.result;
      if (file) { if (!used.has(String(file.primaryKey))) blobs.delete(file.primaryKey); file.continue(); }
    };
  };
}

export function archiveLayoutProject(draft: Omit<CollageDraft, 'savedAt'>, id: string): Promise<boolean> {
  if (!validId(id) || !Array.isArray(draft.pages)) return Promise.resolve(false);
  return withProjects(() => withProjectCapacity('layout', async otherCount => {
    const headers = await listLayoutProjects();
    if (!headers.some(x => x.id === id) && otherCount + headers.length >= PROJECT_LIMIT) return false;
    const at = Date.now();
    const assets: ArchiveAssets = { id, bytes: 0, added: [], refs: new Set() };
    let committed = false;
    try {
      const data = await externalize({ ...draft, projectId: id, savedAt: at }, new Map(), assets);
      committed = !!await database.transaction([STORE_META, STORE_BLOBS], 'readwrite', t => {
        const s = t.objectStore(STORE_META);
        const index = s.get(PROJECT_INDEX);
        index.onsuccess = () => {
          const prev = readHeaders(index.result);
          if (!prev.some(x => x.id === id) && otherCount + prev.length >= PROJECT_LIMIT) { t.abort(); return; }
          s.put(data, projectKey(id));
          s.put([{ id, at, status: prev.find(x=>x.id===id)?.status ?? 'draft' }, ...prev.filter(x => x.id !== id)], PROJECT_INDEX);
          sweepBlobs(t);
        };
        return () => true;
      });
      return committed;
    } finally {
      if (!committed && assets.added.length) {
        const { Filesystem, Directory } = await import('@capacitor/filesystem');
        for (const path of assets.added) await Filesystem.deleteFile({ path, directory: Directory.Data }).catch(() => {});
      }
    }
  }), false);
}

export function markLayoutProjectSaved(id:string):Promise<boolean> {
  if (!validId(id)) return Promise.resolve(false);
  return withProjects(async()=> {
    const marked=await database.transaction(STORE_META,'readwrite',t=>{
      const s=t.objectStore(STORE_META);
      const index=s.get(PROJECT_INDEX);
      const project=s.get(projectKey(id));
      let result=false;
      project.onsuccess=()=>{
        const headers=readHeaders(index.result);
        const header=headers.find(x=>x.id===id);
        if (!header || !project.result) return;
        if (header.status!=='saved') s.put(headers.map(x=>x.id===id?{...x,status:'saved'}:x),PROJECT_INDEX);
        result=true;
      };
      return ()=>result;
    });
    if (marked && typeof window !== 'undefined') window.dispatchEvent(new Event('abai:projects-changed'));
    return !!marked;
  },false);
}

export function restoreLayoutProject(id: string): Promise<boolean> {
  if (!validId(id)) return Promise.resolve(false);
  return withProjects(async () => {
    const raw = await tx<CollageDraft>(STORE_META, 'readonly', s => s.get(projectKey(id)));
    if (!raw || !Array.isArray(raw.pages) || !Array.isArray(raw.floatingImages)) return false;
    // Verify the requested project's assets before replacing the recovery pointer.
    await internalize(raw, new Map(), true);
    const now = Date.now();
    if (await tx(STORE_META, 'readwrite', s => s.put({ ...raw, savedAt: now }, META_KEY)) == null) return false;
    try { localStorage.setItem(FLAG_KEY, String(now)); } catch { return false; }
    return true;
  }, false);
}

/** Keep immutable IndexedDB assets referenced by both revisions, but copy
 * native files to the new project's own directory before publishing it. */
export function duplicateLayoutProject(sourceId?: string, onCommitted?: ProjectCopyCommitted): Promise<boolean> {
  if (sourceId && !validId(sourceId)) return Promise.resolve(false);
  return withProjects(() => withProjectCapacity('layout', async otherCount => {
    if (otherCount + (await listLayoutProjects()).length >= PROJECT_LIMIT) return false;
    const raw = await tx<CollageDraft>(STORE_META, 'readonly', s => s.get(sourceId ? projectKey(sourceId) : META_KEY));
    if (!raw || !Array.isArray(raw.pages) || !Array.isArray(raw.floatingImages)) return false;
    const id = newLayoutProjectId();
    const assets: ArchiveAssets = { id, bytes: 0, added: [], refs: new Set() };
    const copiedRefs = new Map<string, string>();
    async function copyRefs(value: any, depth = 0): Promise<any> {
      if (depth > 64) throw new Error('layout-project-depth');
      if (typeof value === 'string') {
        const hit = copiedRefs.get(value);
        if (hit) return hit;
        if (projectRef.test(value) || (isNative() && value.includes('/_capacitor_file_/'))) {
          const src = projectRef.test(value) ? await restoreNative(value) : await remapContainerUrl(value);
          const path = nativePathOf(src) ?? (src.includes('/_capacitor_file_/') ? decodeURI('/' + src.split('/_capacitor_file_/')[1].replace(/^\/+/, '')) : null);
          if (!path) throw new Error('layout-project-asset-missing');
          const ref = await archiveNative(path, assets);
          copiedRefs.set(value, ref);
          return ref;
        }
        return value;
      }
      if (Array.isArray(value)) {
        const result = [];
        for (const entry of value) result.push(await copyRefs(entry, depth + 1));
        return result;
      }
      if (value && typeof value === 'object') {
        const result: [string, unknown][] = [];
        for (const [key, entry] of Object.entries(value)) result.push([key, await copyRefs(entry, depth + 1)]);
        return Object.fromEntries(result);
      }
      return value;
    }
    let committed = false;
    try {
      const at = Date.now();
      const data = { ...await copyRefs(raw), projectId: id, savedAt: at };
      committed = !!await database.transaction(STORE_META, 'readwrite', t => {
        const store = t.objectStore(STORE_META);
        const index = store.get(PROJECT_INDEX);
        index.onsuccess = () => {
          const headers = readHeaders(index.result);
          if (otherCount + headers.length >= PROJECT_LIMIT) { t.abort(); return; }
          store.put(data, projectKey(id));
          store.put([{ id, at, status: 'draft' }, ...headers], PROJECT_INDEX);
        };
        return () => true;
      });
      if (committed) {
        try { onCommitted?.({ id, at }); } catch { /* The database copy is already committed. */ }
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('abai:projects-changed'));
      }
      return committed;
    } finally {
      if (!committed && assets.added.length) {
        const { Filesystem, Directory } = await import('@capacitor/filesystem');
        await Filesystem.rmdir({ path: 'abai-layout-projects/' + id, directory: Directory.Data, recursive: true }).catch(() => {});
      }
    }
  }), false);
}

export function deleteLayoutProject(id: string): Promise<boolean> {
  if (!validId(id)) return Promise.resolve(false);
  return withProjects(async () => {
    let cleared = false;
    const ok = await database.transaction([STORE_META, STORE_BLOBS], 'readwrite', t => {
      const meta = t.objectStore(STORE_META);
      const index = meta.get(PROJECT_INDEX);
      index.onsuccess = () => {
        meta.delete(projectKey(id));
        meta.put(readHeaders(index.result).filter(x => x.id !== id), PROJECT_INDEX);
        const active = meta.get(META_KEY);
        active.onsuccess = () => {
          if (active.result?.projectId === id) { meta.delete(META_KEY); cleared = true; }
          sweepBlobs(t);
        };
      };
      return () => true;
    });
    if (!ok) return false;
    if (cleared) { try { localStorage.removeItem(FLAG_KEY); } catch {} }
    if (isNative()) {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      await Filesystem.rmdir({ path: 'abai-layout-projects/' + id, directory: Directory.Data, recursive: true }).catch(() => {});
    }
    return true;
  }, false);
}

/** Resolve one existing input or poster, without restoring the whole layout.
 * The caller owns the returned blob URL and must revoke it when discarded. */
export async function loadLayoutProjectThumbnail(id?:string, signal?:AbortSignal):Promise<string|null> {
  if (id && !validId(id)) return null;
  const {projectThumbnailUrl}=await import('./toolDraft');
    try {
      const record=await tx<CollageDraft|undefined>(STORE_META,'readonly',s=>s.get(id?projectKey(id):META_KEY));
      if(!record)return null;
      const refs=new Set<string>();
      const posters=new Set<string>();
      let nodes=0;
      const walk=(o:unknown,depth=0)=>{
        if(refs.size+posters.size>=12||depth>18||++nodes>1500||!o||typeof o!=='object')return;
        if (Array.isArray(o)) {for(const v of o){if(refs.size+posters.size>=12||nodes>1500)break;walk(v,depth+1);}return;}
        const obj=o as Record<string,unknown>;
        for(const key of ['poster','thumbnail','url','src','origSrc']) {
          const ref=obj[key];
          if(typeof ref==='string' && (/^(idb:|layout-file:|blob:|data:image\/)/i.test(ref) ||
              (isNative()&&/^capacitor:\/\/localhost\/_capacitor_file_\//i.test(ref)))) (key==='poster'||key==='thumbnail' ? posters : refs).add(ref);
        }
        for(const value of Object.values(obj)){if(refs.size+posters.size>=12||nodes>1500)break;walk(value,depth+1);}
      };
      walk(record.pages);walk(record.floatingImages);
      for(const ref of new Set([...posters,...refs])){
        if (signal?.aborted) return null;
        try {
          let small:string|null=null;
          if(projectRef.test(ref)||ref.includes('/_capacitor_file_/')){
            const url=projectRef.test(ref)?await restoreNative(ref):await remapContainerUrl(ref);
            const raw=url.split('/_capacitor_file_/')[1];
            const path=nativePathOf(url) ?? (raw?decodeURI('/'+raw.replace(/^\/+/,'')):undefined);
            if(path)small=await projectThumbnailUrl(url,path,signal);
          } else {
            const source=ref.startsWith('idb:')?await database.readAsset(STORE_BLOBS,ref.slice(4)):ref;
            if(source instanceof Blob||typeof source==='string')small=await projectThumbnailUrl(source,undefined,signal);
          }
          if(small)return small;
        } catch { /* Try the next input if this one is unavailable. */ }
      }
    } catch { /* No thumbnail is better than mutating a saved project. */ }
    return null;
}
