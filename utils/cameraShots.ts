/* 按快門與後製排隊的接線（流程在 utils/shotLine，原生端在 ios/App/App/NativeCameraPlugin.swift）。
 * 放在模組層級：離開相機頁之後照樣做完，照片收進相機相簿（utils/cameraRoll）和手機相簿。 */
import { fileSrc, rememberNativePath } from './nativeBridge';
import { nativeCamera, type PendingShot } from './nativeCamera';
import { nativeImage } from './nativeImage';
import { nativePhotos } from './nativePhotos';
import { stabilityLog } from './stability';
import { THUMB_EDGE } from './photoThumbs';
import { camRoll, changeRoll, loadCamRoll, refreshKeepDir, remapKeep } from './cameraRoll';
import { createShotLine, type FinishedShot, type ShotNote, type ShotPlan, type ShotTools } from './shotLine';

export type { ShotPlan } from './shotLine';

const NOTES_KEY = 'abai-camera-shots-v1';
const readNotes = (): Record<string, ShotNote> => { try { return JSON.parse(localStorage.getItem(NOTES_KEY) || '{}') || {}; } catch { return {}; } };
const writeNotes = (n: Record<string, ShotNote>) => {
  try { if (Object.keys(n).length) localStorage.setItem(NOTES_KEY, JSON.stringify(n)); else localStorage.removeItem(NOTES_KEY); } catch { /* 存不了就只留在這一次 */ }
};

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** 小圖先解碼好再換上去，畫面才不會空一格（在背景時 decode 永遠不會回來，最多等 0.4 秒） */
const preload = async (path: string) => {
  const im = new Image(); im.src = fileSrc(path);
  await Promise.race([im.decode().catch(() => {}), sleep(400)]);
};
const inFront = () => new Promise<void>(resolve => {
  if (document.visibilityState === 'visible') { resolve(); return; }
  const on = () => { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', on); resolve(); } };
  document.addEventListener('visibilitychange', on);
});
/** 沖一張 1200 萬像素的 RAW 最多吃幾百 MB。別的工具正在吃記憶體時等一下再做（最多等 10 秒，照片本來就保管好了） */
const ROOM = 600 * 1024 * 1024;
const roomy = async () => {
  const img = await nativeImage();
  for (let i = 0; i < 20 && img; i++) {
    const m = await img.memory().catch(() => null);
    if (!m || !(m.available > 0) || m.available > ROOM) return;
    await sleep(500);
  }
};

/** 原生的沖洗、套濾鏡、收檔（專業測試也用這一份，只是相簿換成假的） */
export async function shotTools(): Promise<ShotTools | null> {
  const cam = await nativeCamera(), img = await nativeImage();
  if (!cam?.develop || !cam.pendingShots || !cam.shotDone || !img?.persist) return null;
  return {
    develop: o => cam.develop!(o), pendingShots: () => cam.pendingShots!(), shotDone: o => cam.shotDone!(o),
    render: o => img.render(o), persist: o => img.persist!(o), remove: o => img.remove(o),
    exists: async path => !(await img.keepDir?.({ paths: [remapKeep(path)] }))?.missing?.length,
  };
}

/** 收進相機相簿：最新的在最前面。
 *  路徑一律接到相簿資料夾現在的位置（App 更新後整個資料夾會搬家，上次記下的路徑是舊的） */
function addToRoll(done: FinishedShot): string {
  loadCamRoll();
  const f: FinishedShot = { ...done, path: remapKeep(done.path), clean: done.clean && { ...done.clean, path: remapKeep(done.clean.path) },
    raw: done.raw && { ...done.raw, path: remapKeep(done.raw.path), look: { ...done.raw.look, ...(done.raw.look.match ? { match: remapKeep(done.raw.look.match) } : {}) } } };
  const url = fileSrc(f.path);
  if (camRoll.photos.includes(url)) return url;
  rememberNativePath(url, f.path);
  changeRoll(() => {
    if (f.clean) { const cu = fileSrc(f.clean.path); rememberNativePath(cu, f.clean.path); camRoll.dateOf.set(url, { clean: cu, date: f.clean.date }); }
    if (f.raw) { camRoll.rawOf.set(url, f.raw); camRoll.rawShots = new Set(camRoll.rawShots).add(url); }
    if (f.label) camRoll.labels.set(url, f.label);
    if (f.thumb) camRoll.thumbs = { ...camRoll.thumbs, [url]: fileSrc(f.thumb) };
    camRoll.photos = [url, ...camRoll.photos];
  });
  return url;
}

export type ShotNews = 'plain' | 'full' | 'album' | 'album-denied';
const newsListeners = new Set<(n: ShotNews) => void>();
/** 沒有相簿權限：每次進相機只說一次，不會每拍一張都跳 */
let deniedTold = false;
/** 要告訴使用者的事（相機頁負責把它變成文字） */
export const onShotNews = (cb: (n: ShotNews) => void) => { newsListeners.add(cb); return () => { newsListeners.delete(cb); }; };

/* 專業測試拍的照片（編號 qa- 開頭）：永遠不進手機相簿；測到一半被關掉的，也不會在下次開 App 時混進使用者的相簿 */
const QA = 'qa-';
const qaAlbum = () => (globalThis as { __abaiQAAlbum?: string[] }).__abaiQAAlbum;

export const shotLine = createShotLine({
  tools: async () => {
    const t = await shotTools();
    return t && { ...t, pendingShots: async () => ({ shots: (await t.pendingShots()).shots.filter(s => !s.id.startsWith(QA)) }) };
  },
  notes: { read: readNotes, write: writeNotes },
  ready: async () => { await inFront(); await roomy(); await inFront(); },
  add: addToRoll,
  preload,
  album: async (path, id) => {
    if (id.startsWith(QA)) { qaAlbum()?.push(path); return; }
    const ph = await nativePhotos();
    if (!ph) return;
    const r = await ph.save({ path: remapKeep(path), kind: 'photo' });
    if (r && r.saved === false) throw new Error('相簿未確認儲存成功');
  },
  tell: what => void (async () => {
    if (!newsListeners.size) return;   // 不在相機頁：照片都在，回相機看得到，不打擾
    let news: ShotNews = what;
    if (what === 'album') {
      const s = await nativePhotos().then(p => p?.authorize({ level: 'addOnly' })).catch(() => null);
      if (s && /denied|restricted/.test(String(s.status))) news = 'album-denied';
    }
    if (news === 'album-denied') { if (deniedTold) return; deniedTold = true; }
    newsListeners.forEach(cb => cb(news));
  })(),
  log: stabilityLog,
  thumbEdge: THUMB_EDGE,
});

let watching = false;
/** 進相機時叫：上次沒做完的（App 被關掉、切到背景）接著做 */
export function resumeShots() {
  deniedTold = false;
  void getGear().catch(() => {});
  if (!watching) {
    watching = true;
    document.addEventListener('visibilitychange', () => {
      const hidden = document.visibilityState !== 'visible';
      shotLine.background(hidden);
      if (!hidden) void shotLine.resume().catch(() => {});
    });
  }
  void refreshKeepDir().then(() => shotLine.resume()).catch(() => {});
}

/* 先拿在手上：按快門那一刻直接叫鏡頭，中間不等任何東西（等一下就會排在網頁重畫後面，慢 10 毫秒以上） */
let gear: { cam: NonNullable<Awaited<ReturnType<typeof nativeCamera>>>; img: NonNullable<Awaited<ReturnType<typeof nativeImage>>> } | null = null;
async function getGear() {
  const cam = await nativeCamera(), img = await nativeImage();
  if (!cam || !img) throw new Error('沒有原生相機');
  return (gear = { cam, img });
}

/** 拍一張：照片檔一落地就回來，後製排隊做。busy＝相機還沒空（這一下不算） */
export async function takeShot(o: { flash: 'off' | 'on' | 'auto'; raw: boolean; turns: number; plan: ShotPlan }): Promise<'ok' | 'busy'> {
  const { cam, img } = gear ?? await getGear();
  const id = `${qaAlbum() ? QA : ''}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  /* 先叫鏡頭拍，再更新畫面、拿小圖（都不能拖慢快門）。小圖跟成品一樣的構圖：小框裁好、橫拿轉正、自拍翻正 */
  const shot = cam.capture({ flash: o.flash, raw: o.raw, turns: o.turns, opticalZoom: o.plan.optical, id, plan: JSON.stringify(o.plan) });
  shotLine.expect(id);
  let quick = '';
  void cam.snapshot({ max: 320, turns: o.turns, zoom: o.plan.look.zoom }).then(async r => { quick = r.path; await preload(r.path); shotLine.quick(id, fileSrc(r.path)); }, () => {});
  const drop = () => { if (quick) void img.remove({ path: quick }).catch(() => {}); };
  try {
    const s = await shot;
    shotLine.landed(id, s as PendingShot);
    /* 小圖用完就刪（做好之後再留一下，換上成品的那一格還在用） */
    const off = shotLine.subscribe(() => { if (!shotLine.state().items.some(i => i.id === id)) { off(); setTimeout(drop, 2000); } });
    return 'ok';
  } catch (e: any) {
    shotLine.lost(id); setTimeout(drop, 500);
    if (e?.code === 'camera_busy') return 'busy';
    throw e;
  }
}
