/* 仿色的參考圖庫：可以放很多張、隨時切換、可以刪除。
   存在瀏覽器自己的資料庫（IndexedDB）裡 —— 離開仿色、換別的照片、關掉 app 再開，都還在。
   存進去之前縮到長邊 1600（仿色只看顏色統計，AI 也只跑 384 的小圖，存原檔只是浪費空間與記憶體）。
   所有用到的地方共用同一份清單（見 useMatchRefs）。 */
import { useEffect, useState } from 'react';

/** thumb：底下那排格子用的小圖（64×76 點，3 倍螢幕）。12/8 深夜：以前格子直接掛 1600 的那張，40 張全解開約 300MB，
    每進一次仿色又多一份（實機回主頁後 223 張、帳面 2.3GB，4800 萬像素修圖一開就被系統收掉） */
export type MatchRef = { id: string; url: string; thumb?: string };

const DB = 'abai-match-refs', STORE = 'refs', LONG = 1600, MAX_REFS = 40;
let list: MatchRef[] = [];
let loaded: Promise<void> | null = null;
const subs = new Set<(l: MatchRef[]) => void>();
const emit = () => { const l = list.slice(); subs.forEach(f => f(l)); };

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  if (mode === 'readwrite' && (window as any).__abaiQARefs) return undefined;   // 自動測試中：只放在記憶體，不寫進使用者的參考圖庫、也不擠掉舊的
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), s = t.objectStore(STORE);
    const q = f(s);
    t.oncomplete = () => { db.close(); res(q ? (q as IDBRequest<T>).result : undefined); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}

/** 格子用的小圖：短邊 228px（76 點×3），JPEG */
const THUMB_SHORT = 228;
async function makeThumb(src: Blob | HTMLImageElement): Promise<Blob | null> {
  let url = '';
  try {
    const im = src instanceof HTMLImageElement ? src
      : await new Promise<HTMLImageElement>((res, rej) => { url = URL.createObjectURL(src); const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    try { await im.decode(); } catch { /* 照畫 */ }
    const W = im.naturalWidth, H = im.naturalHeight, k = Math.min(1, THUMB_SHORT / Math.max(1, Math.min(W, H)));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.85));
    c.width = c.height = 0;
    if (src !== im) im.removeAttribute('src');   // 自己開的那張用完就放掉解碼像素
    return b;
  } catch { return null; }
  finally { if (url) URL.revokeObjectURL(url); }
}
/** 舊的參考圖（沒有小圖）：背景一張一張補做、寫回資料庫，做好一張就更新畫面 */
async function backfillThumbs(rows: any[]) {
  for (const r of rows) {
    if (r.thumb || !r.blob) continue;
    await new Promise(res => setTimeout(res, 50));
    const thumb = await makeThumb(r.blob);
    if (!thumb) continue;
    try { await tx('readwrite', s => { s.put({ ...r, thumb }); }); } catch { /* 存不進去：這次還是能用 */ }
    const item = list.find(x => x.id === r.id);
    if (item && !item.thumb) { item.thumb = URL.createObjectURL(thumb); emit(); }
  }
}
function ensureLoaded() {
  if (!loaded) loaded = (async () => {
    let rows: any[] = [];
    try {
      rows = (await tx<any[]>('readonly', s => s.getAll())) || [];
      rows.sort((a, b) => b.t - a.t);   // 新的在前面
      list = rows.map(r => ({ id: r.id, url: URL.createObjectURL(r.blob), thumb: r.thumb ? URL.createObjectURL(r.thumb) : undefined }));
    } catch { list = []; }
    emit();
    void backfillThumbs(rows);
  })();
  return loaded;
}
const revokeRef = (r: MatchRef) => { URL.revokeObjectURL(r.url); if (r.thumb) URL.revokeObjectURL(r.thumb); };

/** 縮到長邊 LONG、存成 JPEG（品質 0.92：顏色統計看不出差別） */
async function shrink(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    /* 先在背景解碼完（decode 不佔主執行緒），下面 drawImage 只剩縮小：不然整張原圖在畫的那一格同步解碼，實機選完參考圖卡 74ms */
    try { await im.decode(); } catch { /* 解不了就照原本畫的時候解 */ }
    const W = im.naturalWidth, H = im.naturalHeight, k = Math.min(1, LONG / Math.max(W, H));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
    const b = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.92));
    c.width = c.height = 0;
    return b || file;
  } finally { URL.revokeObjectURL(url); }
}

/** 加進圖庫（可以一次很多張），回傳加進去的那些（排在最前面） */
export async function addMatchRefs(files: Blob[]): Promise<MatchRef[]> {
  await ensureLoaded();
  const added: MatchRef[] = [];
  const t0 = Date.now() + files.length;
  for (const [i, f] of files.entries()) {
    let blob: Blob;
    try { blob = await shrink(f); } catch { continue; }   // 讀不出來的檔案（不是圖）略過
    const thumb = await makeThumb(blob);
    const id = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    try { await tx('readwrite', s => { s.put({ id, blob, thumb: thumb || undefined, t: t0 - i /* 照選的順序排（第一張在最前面） */ }); }); } catch { /* 存不進去（私密瀏覽）：這次還是能用 */ }
    added.push({ id, url: URL.createObjectURL(blob), thumb: thumb ? URL.createObjectURL(thumb) : undefined });
  }
  list = [...added, ...list];
  // 太多張就把最舊的拿掉
  while (list.length > MAX_REFS) { const old = list.pop()!; revokeRef(old); tx('readwrite', s => { s.delete(old.id); }).catch(() => {}); }
  emit();
  return added;
}

export async function removeMatchRef(id: string) {
  await ensureLoaded();
  const r = list.find(x => x.id === id);
  list = list.filter(x => x.id !== id);
  emit();
  if (r) setTimeout(() => revokeRef(r), 3000);   // 畫面上可能還在用，晚一點再放掉
  try { await tx('readwrite', s => { s.delete(id); }); } catch { /* noop */ }
}

export function useMatchRefs(): MatchRef[] {
  const [l, setL] = useState<MatchRef[]>(list);
  useEffect(() => { subs.add(setL); ensureLoaded().then(() => setL(list.slice())); return () => { subs.delete(setL); }; }, []);
  return l;
}
