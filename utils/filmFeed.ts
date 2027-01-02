/* 跨頁拼圖：影片現在這一格該畫多大、交給誰。
 *
 * 1/2 使用者：影片縮很小會糊、有鋸齒。原因：<video> 直接交給系統合成，1080p 縮到一百多點只用相鄰四點算一次，其他像素全部漏掉。
 * 所以每一格先用 Lanczos 縮到「螢幕上真正的像素」再顯示（見 videoFrameGL）。
 * 縮放整個預覽時畫面由原生顯示（ABAICrossStage），同一格也送一份過去，影片就不用停。 */
export type FilmFrame = { w: number; h: number; px: Uint8Array | Uint8ClampedArray; /** 最下面那列在前 */ flip: boolean };
type Sink = (f: FilmFrame) => void;
/** 影片元件的一個 CSS 點，在整排頁面裡是幾個點（物件自己的縮放、裁切的放大） */
const local = new WeakMap<HTMLVideoElement, number>();
export const setFilmScale = (el: HTMLVideoElement, k: number) => { local.set(el, k); };
const sinks = new Map<HTMLVideoElement, Sink>(), again = new WeakMap<HTMLVideoElement, () => void>();
/** 原生正在縮放：現在放到幾倍（0＝沒有，照網頁的倍率） */
let held = 0;
export const holdFilmZoom = (z: number) => { held = z; };
/** 整排頁面現在縮放到幾倍 */
let page = 1;
export const setFilmPage = (k: number) => { if (k > 0) page = k; };
export const filmPage = () => page;
/** 有人要這支影片的每一格：馬上先給一格 */
export const feedFilm = (el: HTMLVideoElement, to: Sink | null) => { if (to) { sinks.set(el, to); again.get(el)?.(); } else sinks.delete(el); };
export const filmSink = (el: HTMLVideoElement) => sinks.get(el);
/** 登記「照現在的大小再給一格」；回傳取消登記（只取消自己的：同一支影片可能剛換成另一種畫法，不能把新的也刪掉） */
export const onFilmAgain = (el: HTMLVideoElement, go: () => void) => { again.set(el, go); return () => { if (again.get(el) === go) again.delete(el); }; };

/** 比螢幕多一點點：影片的邊常常落在半個像素上，剛好一比一的話系統合成時會再軟一次 */
export const FILM_OVER = 1.35;
/** w×h（CSS 點）的影片該畫成幾個像素：螢幕上的大小 × 1.35，但不超過影片自己的像素（多的只是放大，沒有更清楚） */
export const filmPixels = (w: number, h: number, scale: number, zoom: number, dpr: number, vw: number, vh: number) => {
  const px = w * scale * zoom * dpr * FILM_OVER, py = h * scale * zoom * dpr * FILM_OVER, k = Math.min(1, Math.max(vw / Math.max(1, px), vh / Math.max(1, py)));
  return { w: Math.max(2, Math.round(px * k)), h: Math.max(2, Math.round(py * k)), over: Math.max(1, FILM_OVER * k) };
};
const LIVE_MOST = 2_100_000;
export const filmSize = (el: HTMLVideoElement, w: number, h: number) => {
  const q = filmPixels(w, h, local.get(el) ?? 1, held || page, Math.min(3, window.devicePixelRatio || 1), el.videoWidth || 4096, el.videoHeight || 4096), k = held ? Math.min(1, Math.sqrt(LIVE_MOST / (q.w * q.h))) : 1;   // 每一格都要搬給原生：最多 1080p 那麼多點
  return k < 1 ? { w: Math.max(2, Math.round(q.w * k)), h: Math.max(2, Math.round(q.h * k)), over: Math.max(1, q.over * k) } : q;
};
/** 有濾鏡的影片：畫布原本照固定倍率開，縮很小時系統要再縮很多倍。這裡算出「螢幕需要的」；
 *  分段（每段 12%），縮放途中不會每一格都重開顯示卡的暫存 */
export const filmFxSize = (el: HTMLVideoElement, cw: number, ch: number, most: number) => {
  const need = (local.get(el) ?? 1) * (held || page) * Math.min(3, window.devicePixelRatio || 1) * FILM_OVER, k = need >= most ? 1 : Math.pow(1.12, Math.ceil(Math.log(Math.max(.01, need / most)) / Math.log(1.12)));
  const real = most * Math.min(1, k); return { w: Math.max(2, Math.round(cw * real)), h: Math.max(2, Math.round(ch * real)), over: Math.max(1, real / (need / FILM_OVER)) };
};
/** 停著的影片照現在的大小重畫一次 */
export const refilm = (el: HTMLVideoElement) => again.get(el)?.();

// ── 縮放整個預覽時，把影片的每一格交給原生（ABAICrossStage.swift 的 ABAILiveFilms）──
const LIVE = 'abai-io://local/live';
type LiveItem = { id: string; el: HTMLVideoElement };
/** 測試用：送了幾格、丟了幾格、送一格最久幾毫秒 */
export const filmStats = { sent: 0, skipped: 0, failed: 0, slowest: 0, mixed: 0 };
/** films：一支一支送；mixed：底下的影片有玻璃、混合模式蓋著，整塊照原樣重畫再送。
 *  first＝每一塊都先送到一格了（原生要有第一格才能接手）。一塊同時只送一格，來不及就跳過中間的，不會越積越多 */
export function startFilmFeed(zoom: number, films: LiveItem[], mixed: { id: string; els: HTMLVideoElement[]; draw: (zoom: number) => FilmFrame | null }[]) {
  let on = true, z = zoom; held = zoom; const wait = new Set([...films.map(f => f.id), ...mixed.map(m => m.id)]), busy = new Set<string>(), next = new Map<string, () => FilmFrame | null>(), painted = new Map<HTMLVideoElement, number>();
  let done: (ok: boolean) => void = () => {}; const first = new Promise<boolean>(r => { done = r; }); if (!wait.size) done(true); const late = window.setTimeout(() => done(false), 400);
  const send = async (id: string, get: () => FilmFrame | null) => {
    if (!on) return; if (busy.has(id)) { if (next.has(id)) filmStats.skipped++; next.set(id, get); return; }
    busy.add(id);
    try {
      const f = get(); if (!f) return; const t0 = performance.now();
      const r = await fetch(`${LIVE}?id=${encodeURIComponent(id)}&w=${f.w}&h=${f.h}&flip=${f.flip ? 1 : 0}`, { method: 'POST', body: f.px as any }), got = r.ok ? await r.json() : null;
      if (!got?.ok) { filmStats.failed++; return; } filmStats.sent++; filmStats.slowest = Math.max(filmStats.slowest, performance.now() - t0);
      if (on && got.z > 0) held = z = got.z; if (wait.delete(id) && !wait.size) done(true);
    } catch { filmStats.failed++; } finally { busy.delete(id); const n = next.get(id); next.delete(id); if (n && on) void send(id, n); }
  };
  const all = new Set<HTMLVideoElement>();
  for (const f of films) { all.add(f.el); feedFilm(f.el, frame => { painted.set(f.el, z); void send(f.id, () => frame); }); }
  for (const m of mixed) for (const el of m.els) { all.add(el); feedFilm(el, () => { painted.set(el, z); void send(m.id, () => { filmStats.mixed++; return m.draw(z); }); }); }
  /* 停著的影片沒有下一格：倍率變了就照新的大小再給一次 */
  const timer = window.setInterval(() => { for (const el of all) if (el.paused && Math.abs((painted.get(el) ?? 0) / z - 1) > .08) refilm(el); }, 120);
  return { first, stop() { if (!on) return; on = false; clearInterval(timer); clearTimeout(late); done(false); for (const el of all) feedFilm(el, null); next.clear(); held = 0; for (const el of all) if (el.paused) refilm(el); } };
}
export type FilmFeed = ReturnType<typeof startFilmFeed>;
