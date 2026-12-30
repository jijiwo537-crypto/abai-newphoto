/* 相機的相簿：存在相機頁外面（模組層級），離開相機再進來照片都還在；關掉 App、更新 App 之後也還在
 *（手機上只記檔案路徑，照片本身在原生的相機相簿資料夾）。
 *
 * 12/22 從 components/CameraInterface 搬出來：後製改成排隊做（utils/cameraShots），照片可能在離開相機頁之後才沖好，
 * 那時相機頁已經不在了。所以這裡才是唯一的一份，相機頁只是照著顯示：
 * 一律用 changeRoll 改（改完存檔、通知畫面），不會有「畫面拿著舊的那份、又把新照片蓋掉」的事。 */
import { fileSrc, nativePathOf, rememberNativePath } from './nativeBridge';
import { nativeImage, nativeDownsample } from './nativeImage';
import { thumbFromUrlWeb, THUMB_EDGE } from './photoThumbs';
import type { RawLook } from './nativeCamera';

export interface RollRaw { path: string; protectEV: number; look: RawLook }

/** 照片網址、RAW、日期、愛心、濾鏡標籤、縮圖。photos／rawShots／favorites／thumbs 改的時候一律換成新的物件，畫面才知道變了 */
export const camRoll = {
  photos: [] as string[],
  /** 拍出來的照片 → 同一張的 RAW 檔（DNG）＋拍的時候用的濾鏡 */
  rawOf: new Map<string, RollRaw>(),
  rawShots: new Set<string>(),
  /** 有日期戳記的照片 → 沒印日期的同一張＋日期字 */
  dateOf: new Map<string, { clean: string; date: string }>(),
  favorites: new Set<string>(),
  /** 拍照時用的濾鏡（大圖右上的標籤） */
  labels: new Map<string, string>(),
  /** 自己建立的 blob 網址（刪照片時要回收） */
  owned: new Set<string>(),
  thumbs: {} as Record<string, string>,
  loaded: false,
};

let version = 0;
const listeners = new Set<() => void>();
export const onRoll = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
export const rollVersion = () => version;
/** 改相簿的唯一入口：改完存進手機、通知畫面 */
export function changeRoll(edit: () => void) {
  edit();
  version++;
  saveCamRoll();
  listeners.forEach(cb => cb());
}

const ROLL_KEY = 'abai-camera-roll-v1';
type RollEntry = { path: string; raw?: RollRaw; clean?: { path: string; date: string }; fav?: boolean; label?: string };
/* App 更新後，整個 App 資料夾的路徑會換（裡面的檔案都還在）。記住的路徑一律接到「相簿資料夾現在的位置」上 */
const KEEP_KEY = 'abai-keep-dir';
const KEEP_SEG = '/abai-camera-roll/';
let keepDirNow: string | null = (() => { try { return localStorage.getItem(KEEP_KEY); } catch { return null; } })();
export const remapKeep = (p: string) => {
  const i = p.indexOf(KEEP_SEG);
  return i < 0 || !keepDirNow ? p : keepDirNow.replace(/\/+$/, '') + p.slice(i + KEEP_SEG.length - 1);
};
/** 問原生相簿資料夾現在在哪、哪些照片檔案已經不在了（很早以前存在暫存區、被系統清掉的）。
    有變動就把手機上的清單修好、重新讀一次相簿 */
export async function refreshKeepDir(): Promise<void> {
  try {
    const img = await nativeImage();
    if (!img?.keepDir) return;
    const r = await img.keepDir();
    let changed = false;
    if (r?.path && r.path !== keepDirNow) {
      keepDirNow = r.path; changed = true;
      try { localStorage.setItem(KEEP_KEY, r.path); } catch { /* 存不了就下次再問 */ }
    }
    const stored = () => { const l = JSON.parse(localStorage.getItem(ROLL_KEY) || '[]'); return (Array.isArray(l) ? l : []) as RollEntry[]; };
    const fixed = stored().filter(e => e?.path).map(e => remapKeep(e.path));
    if (fixed.length) {
      const { missing = [] } = await img.keepDir({ paths: fixed });
      if (missing.length) {
        const gone = new Set(missing);
        /* 清單重新讀一次再改：等原生回答的這段時間可能又拍了新的 */
        localStorage.setItem(ROLL_KEY, JSON.stringify(stored().filter(e => e?.path && !gone.has(remapKeep(e.path)))));
        changed = true;
      }
    }
    if (changed) reloadCamRoll();
  } catch { /* 問不到就照舊 */ }
}
/** 重新從手機上的清單讀一次（路徑換過了） */
function reloadCamRoll() {
  camRoll.photos = [];
  camRoll.rawOf.clear(); camRoll.rawShots = new Set(); camRoll.dateOf.clear();
  camRoll.favorites = new Set(); camRoll.labels.clear();
  camRoll.thumbs = {};
  camRoll.loaded = false;
  loadCamRoll();
  version++;
  listeners.forEach(cb => cb());
}
export function loadCamRoll() {
  if (camRoll.loaded) return;
  camRoll.loaded = true;
  try {
    const list = JSON.parse(localStorage.getItem(ROLL_KEY) || '[]') as RollEntry[];
    if (!Array.isArray(list)) return;
    for (const e0 of list) {
      if (!e0?.path) continue;
      const e: RollEntry = { ...e0, path: remapKeep(e0.path),
        raw: e0.raw?.path ? { ...e0.raw, path: remapKeep(e0.raw.path), look: e0.raw.look?.match ? { ...e0.raw.look, match: remapKeep(e0.raw.look.match) } : e0.raw.look } : e0.raw,
        clean: e0.clean?.path ? { ...e0.clean, path: remapKeep(e0.clean.path) } : e0.clean };
      const url = fileSrc(e.path); rememberNativePath(url, e.path);
      camRoll.photos.push(url);
      if (e.raw?.path) { camRoll.rawOf.set(url, e.raw); camRoll.rawShots.add(url); }
      if (e.clean?.path) { const cu = fileSrc(e.clean.path); rememberNativePath(cu, e.clean.path); camRoll.dateOf.set(url, { clean: cu, date: e.clean.date }); }
      if (e.fav) camRoll.favorites.add(url);
      if (e.label) camRoll.labels.set(url, e.label);
    }
  } catch { /* 讀不到就從空的開始 */ }
}
function saveCamRoll() {
  try {
    const list: RollEntry[] = [];
    for (const url of camRoll.photos) {
      const path = nativePathOf(url);
      if (!path) continue;   // 不是原生檔案的（網頁相機拍的）存不住，只留在這一次
      const d = camRoll.dateOf.get(url), cleanPath = d ? nativePathOf(d.clean) : undefined;
      list.push({ path, raw: camRoll.rawOf.get(url), clean: d && cleanPath ? { path: cleanPath, date: d.date } : undefined,
        fav: camRoll.favorites.has(url) || undefined, label: camRoll.labels.get(url) });
    }
    localStorage.setItem(ROLL_KEY, JSON.stringify(list));
  } catch { /* 存不了就算了 */ }
}

/** 這張不要了（刪掉、或換成編輯完的）：跟它有關的記錄一起清掉。files：連檔案一起刪 */
export function forgetShot(url: string, files: boolean) {
  const raw = camRoll.rawOf.get(url), d = camRoll.dateOf.get(url);
  if (files) {
    const paths = [nativePathOf(url), raw?.path, raw?.look?.match, d ? nativePathOf(d.clean) : undefined];
    void nativeImage().then(n => paths.forEach(p => { if (p) void n?.remove({ path: p }).catch(() => {}); }));
    camRoll.labels.delete(url);
    if (camRoll.favorites.has(url)) { const n = new Set(camRoll.favorites); n.delete(url); camRoll.favorites = n; }
  }
  if (camRoll.rawOf.delete(url)) { const n = new Set(camRoll.rawShots); n.delete(url); camRoll.rawShots = n; }
  camRoll.dateOf.delete(url);
  for (const u of [d?.clean, url]) if (u && camRoll.owned.delete(u)) URL.revokeObjectURL(u);
}

/* ── 縮圖：每張照片都有 thumbs[網址]。缺的一張一張補（原生縮，網頁不用解全尺寸），相機頁開著的時候才做 ── */
let thumbBusy = false;
export function fillThumbs() {
  const keep = new Set(camRoll.photos);
  const stale = Object.keys(camRoll.thumbs).filter(k => !keep.has(k));
  if (stale.length) {
    stale.forEach(k => { if (camRoll.thumbs[k] !== k) URL.revokeObjectURL(camRoll.thumbs[k]); });
    camRoll.thumbs = Object.fromEntries(Object.entries(camRoll.thumbs).filter(([k]) => keep.has(k)));
  }
  if (thumbBusy) return;
  const next = camRoll.photos.find(p => !camRoll.thumbs[p]);
  if (!next) return;
  thumbBusy = true;
  void (async () => {
    const path = nativePathOf(next);
    return (path ? (await nativeDownsample(path, THUMB_EDGE))?.url : undefined) ?? await thumbFromUrlWeb(next);
  })().catch(() => null).then(url => {
    thumbBusy = false;
    setThumb(next, url ?? next);   // 失敗時把照片本身記成縮圖，才不會一直重試
  });
}
/** 縮圖不存進手機（下次開 App 重新做），只通知畫面 */
export function setThumb(photo: string, thumb: string) {
  camRoll.thumbs = { ...camRoll.thumbs, [photo]: thumb };
  version++;
  listeners.forEach(cb => cb());
}
