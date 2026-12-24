import { fileSrc, nativeFileOf, nativePlugin, rememberNativePath } from './nativeBridge';

/* 影片播到底轉回開頭不停頓（12/25）。
 *
 * 蘋果的網頁核心循環播放時，每次轉回開頭都要重新跳到開頭、重新解碼，畫面會停住（手機實測 134～162 毫秒，
 * 電腦 430～600 毫秒；播放中提早跳回 0 也一樣）。專業剪輯軟體是把同一段接在時間軸上很多次，播放器一路往前播，
 * 根本沒有「跳回去」。這裡也一樣：原生把原檔瞬間複製一份（系統只記「同一份資料」，幾乎不多佔空間、也不重新壓縮），
 * 只改檔頭寫成「同一段接很多次」，<video> 播那一份。
 * 對外還是原本那段影片：播放時間、長度都換算回一輪；存影片、拿第一格讀的都是原檔（網址對回原檔的路徑）。
 * 做不成（檔案太短、太長、格式不支援、舊版 App）就播原檔，跟以前一樣。 */
export interface LoopFile { url: string; path: string; period: number; times: number; length: number }
interface LoopApi { loopFile(o: { path: string }): Promise<{ path: string; period: number; times: number; length: number }> }

const made = new Map<string, { job: Promise<LoopFile | null>; users: number; bye: number }>();
const erase = (path: string) => { void import('./nativeImage').then(m => m.nativeImage()).then(n => n?.remove({ path })).catch(() => {}); };

const make = async (path: string): Promise<LoopFile | null> => {
  const api = await nativePlugin<LoopApi>('VideoWriter');
  if (!api) return null;
  let late = false;
  const job = api.loopFile({ path }).then(r => {
    if (late) { erase(r.path); return null; }
    const url = fileSrc(r.path); rememberNativePath(url, path);
    return { ...r, url };
  });
  return Promise.race([job, new Promise<null>(done => setTimeout(() => { late = true; done(null); }, 2500))]);
};

/** 要播這段影片：拿它的連續循環檔（null＝播原檔）。用完一定要 dropLoop 一次 */
export const takeLoop = (src: string): Promise<LoopFile | null> => {
  const path = nativeFileOf(src);
  if (!path) return Promise.resolve(null);
  let m = made.get(path);
  if (!m) { m = { job: make(path).catch(() => null), users: 0, bye: 0 }; made.set(path, m); }
  m.users++; clearTimeout(m.bye);
  return m.job;
};
/** 沒有人用了就刪掉那份檔案（留 20 秒：換頁、復原馬上又要用時不必重做） */
export const dropLoop = (src: string) => {
  const path = nativeFileOf(src), m = path ? made.get(path) : undefined;
  if (!path || !m || --m.users > 0) return;
  clearTimeout(m.bye);
  m.bye = window.setTimeout(() => { made.delete(path); void m.job.then(l => { if (l) erase(l.path); }); }, 20000);
};

const native = (k: 'currentTime' | 'duration') => Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, k)!;
const bound = new WeakMap<HTMLVideoElement, LoopFile>();
export const loopOf = (el: HTMLVideoElement) => bound.get(el);
/** 播放器真正走到第幾秒（接了很多次的那條時間軸，不換算） */
export const rawTime = (el: HTMLVideoElement): number => native('currentTime').get!.call(el);
export const setRawTime = (el: HTMLVideoElement, t: number) => { native('currentTime').set!.call(el, t); };
/** 這個元件播的是連續循環檔：播放時間、長度換算成原本那一段的。null＝改回一般影片 */
export const bindLoop = (el: HTMLVideoElement, loop: LoopFile | null) => {
  if (!loop) { if (bound.delete(el)) { delete (el as any).currentTime; delete (el as any).duration; } return; }
  bound.set(el, loop);
  const length = native('duration');
  Object.defineProperty(el, 'currentTime', { configurable: true, get: () => rawTime(el) % loop.period, set: (v: number) => setRawTime(el, Math.max(0, Math.min(loop.period - .001, v))) });
  Object.defineProperty(el, 'duration', { configurable: true, get: () => { const d = length.get!.call(el); return d > 0 ? loop.length : d; } });
};
