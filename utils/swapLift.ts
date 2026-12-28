/** 拼圖長按互換：把照片「捏起來」的小縮圖（創意拼圖、跨頁拼圖共用）。
    動作參考 SCRL：手指下由小彈出 → 左右移動微微傾斜 → 移到可以換的照片上縮小、變透明 → 放開。
    放開有兩種：沒換＝停在原地縮小淡出；換成功＝快速縮進照片，然後兩張照片一起輕輕呼吸一下。
    iPhone 上由原生畫（ios/App/App/SwapThumbPlugin.swift，手指位置也是原生自己讀，一秒 120 格）；
    原生用不了時才由網頁畫同一套動作。 */
import { isNative } from './native';
import { nativePlugin } from './nativeBridge';

export type Quad = [number, number, number, number, number, number, number, number];
export type SwapLift = { move: (x: number, y: number) => void; over: (on: boolean) => void; end: (swapped: boolean) => void };
const SIDE = 240;
let api: any = null, watching = 0, serial = 0;

/** 拼圖開著時呼叫：原生先開始看手指位置 */
export function watchSwapFinger() {
  watching++;
  if (isNative()) void nativePlugin<any>('ABAISwapThumb').then(p => { api = p; if (watching > 0) return p?.watch({ on: true }); }).catch(() => { api = null; });
  return () => { if (--watching === 0) { live?.end(false); drop(); void api?.watch({ on: false })?.catch?.(() => {}); } };
}

/* ---- 縮圖：正中間裁成正方形，每張只做一次 ---- */
type Thumb = { key: string; canvas: HTMLCanvasElement; sent: Promise<unknown> | null; id: string };
let thumb: Thumb | null = null, wait = 0;
const drop = () => { wait++; if (thumb) { thumb.canvas.width = thumb.canvas.height = 0; thumb = null; } };
const make = (key: string, img: CanvasImageSource & { naturalWidth?: number; naturalHeight?: number; width?: any; height?: any }, rotation: number) => {
  const w = img.naturalWidth || Number(img.width), h = img.naturalHeight || Number(img.height); if (!w || !h) return;
  (window as any).__abaiSwapThumbFrom = Math.max(w, h);   // 測試用：做小圖時解開的照片多大
  const c = document.createElement('canvas'); c.width = c.height = SIDE; const g = c.getContext('2d')!, d = Math.min(w, h);
  g.imageSmoothingQuality = 'high'; g.translate(SIDE / 2, SIDE / 2); g.rotate(rotation * Math.PI / 180);
  g.drawImage(img, (w - d) / 2, (h - d) / 2, d, d, -SIDE / 2, -SIDE / 2, SIDE, SIDE);
  drop(); const id = `t${++serial}`;
  thumb = { key, canvas: c, id, sent: api ? api.prepare({ id, image: c.toDataURL('image/jpeg', .9).split(',')[1] }).then(() => true, () => false) : null };
};
/** 手指按著、還沒拿起時先準備（輕點和滑動不會走到這裡：等 90 毫秒還按著才做）。回傳取消 */
export function prepareLift(name: string, src: () => string | HTMLImageElement | HTMLCanvasElement | null, rotation = 0) {
  const key = `${name}|${rotation}`, ticket = ++wait;
  if (thumb?.key === key) return () => {};
  const timer = setTimeout(() => {
    if (ticket !== wait) return;
    const s = src(); if (!s) return; if (typeof s !== 'string') { make(key, s, rotation); return; }
    const im = new Image(); im.src = s; im.decode().then(() => { if (ticket === wait || !thumb) make(key, im, rotation); im.removeAttribute('src'); }, () => {});
  }, 90);
  return () => clearTimeout(timer);
}

/* ---- 網頁自己畫的那一份（原生用不了時） ---- */
const spring = (v: number) => { const s = { v, t: v, d: 0, step(dt: number, response: number, damping: number) { const w = 2 * Math.PI / response, n = Math.max(1, Math.ceil(dt * 480)), h = dt / n; for (let i = 0; i < n; i++) { s.d += (w * w * (s.t - s.v) - 2 * damping * w * s.d) * h; s.v += s.d * h; } } }; return s; };
function webLift(x: number, y: number, size: number, canvas: HTMLCanvasElement | null): SwapLift {
  const el = document.createElement('div'); el.dataset.swapLift = '1';
  el.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;border:2px solid #fff;border-radius:8px;overflow:hidden;pointer-events:none;z-index:9999;box-shadow:0 5px 18px rgba(0,0,0,.34);will-change:transform,opacity;opacity:0`;
  if (canvas) { const c = document.createElement('canvas'); c.width = c.height = SIDE; c.style.cssText = 'width:100%;height:100%;display:block'; c.getContext('2d')!.drawImage(canvas, 0, 0); el.append(c); }
  document.body.append(el);
  const scale = spring(.5), alpha = spring(0), tilt = spring(0); scale.t = alpha.t = 1;
  let last = performance.now(), px = x, speed = 0, raf = 0, end: { swap: boolean; t: number; s: number; a: number } | null = null;
  const frame = (now: number) => {
    const dt = Math.min(.05, Math.max(.001, (now - last) / 1000)); last = now;
    if (end) { const p = Math.min(1, (now - end.t) / (end.swap ? 90 : 140)), e = 1 - (1 - p) ** 3; scale.v = end.s * (1 - (end.swap ? .45 : .3) * e); alpha.v = end.a * (1 - e); if (p >= 1) { el.remove(); return; } }
    else { speed += ((x - px) / dt - speed) * Math.min(1, dt * 14); px = x; tilt.t = Math.max(-.11, Math.min(.11, speed * .00018)); scale.step(dt, .3, .68); alpha.step(dt, .16, 1); }
    tilt.step(dt, .32, .8); el.style.opacity = String(Math.max(0, Math.min(1, alpha.v))); el.style.transform = `translate3d(${x}px,${y}px,0) rotate(${tilt.v}rad) scale(${scale.v})`;
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame); void raf;
  return { move: (a, b) => { x = a; y = b; }, over: on => { scale.t = on ? .9 : 1; alpha.t = on ? .8 : 1; }, end: swap => { el.dataset.ending = '1'; end ??= { swap, t: performance.now(), s: scale.v, a: alpha.v }; } };
}

let live: SwapLift | null = null;
/** 給測試看：現在有沒有拿著、是誰畫的 */
const mark = (v: unknown) => { (window as any).__abaiSwapLift = v; };
/** 拿起來。name、rotation 跟 prepareLift 給的一樣 */
export function liftPhoto(o: { x: number; y: number; size?: number; name: string; rotation?: number }): SwapLift {
  live?.end(false);
  const size = o.size ?? 80, key = `${o.name}|${o.rotation ?? 0}`;
  let { x, y } = o, over = false, done: { swap: boolean } | null = null, web: SwapLift | null = null, tracked = false, native = false;
  const t = thumb?.key === key ? thumb : null, info = { by: 'none', over: false, done: null as null | boolean };
  const useWeb = () => { if (web || done) return; web = webLift(x, y, size, t?.canvas ?? null); web.over(over); info.by = 'web'; };
  if (api && t?.sent) void t.sent.then((ok: any) => { if (!ok) throw 0; if (done) return null; return api.begin({ id: t.id, x, y, size }); }).then((r: any) => { if (!r) return; native = true; tracked = !!r.tracked; info.by = tracked ? 'native' : 'native-js'; if (over) void api.over({ on: true }); if (done) void api.end({ swap: done.swap }); }).catch(useWeb);
  else if (t) useWeb();
  else { /* 照片還沒解好（按得剛剛好、又是很大的照片）：好了就補上 */ let n = 0; const later = () => { if (done || n++ > 60) return; if (thumb?.key === key) { const f = liftPhoto({ ...o, x, y }); f.over(over); Object.assign(handle, f); } else requestAnimationFrame(later); }; requestAnimationFrame(later); }
  const handle: SwapLift = {
    move: (a, b) => { x = a; y = b; web?.move(a, b); if (native && !tracked) api.move({ x: a, y: b }); },
    over: on => { if (on === over) return; over = on; info.over = on; web?.over(on); if (native) api.over({ on }); },
    end: swap => { if (done) return; done = { swap }; info.done = swap; web?.end(swap); if (native) void api.end({ swap }); if (live === handle) live = null; },
  };
  live = handle; mark(info); return handle;
}

/** 換好的照片一起輕輕呼吸一下。等新的畫面真的上螢幕才開始（ready 先成立，再等三格） */
export async function breatheSwapped(o: { quads: () => Quad[]; holes?: () => Quad[]; clip: () => DOMRect | null; ready?: () => boolean }) {
  if (!api) return 0;
  const frame = () => new Promise<void>(r => requestAnimationFrame(() => r())), t0 = performance.now();
  await frame(); while (o.ready && !o.ready() && performance.now() - t0 < 500) await frame();
  if (o.ready && !o.ready()) return 0;   // 新照片還沒畫好就不做，免得把舊畫面拿來動
  await frame(); await frame(); await frame();
  const c = o.clip(), quads = o.quads(); if (!c || !quads.length) return 0;
  const r = await api.breathe({ quads, holes: o.holes?.() ?? [], clip: [c.left, c.top, c.width, c.height] }).catch(() => null);
  (window as any).__abaiBreathed = { at: performance.now(), shown: r?.shown ?? 0 }; return r?.shown ?? 0;
}
/** 中心、寬高、角度 → 四個角 */
export function quadOf(cx: number, cy: number, w: number, h: number, deg = 0): Quad {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([i, j]) => [cx + i * w / 2 * c - j * h / 2 * s, cy + i * w / 2 * s + j * h / 2 * c]) as unknown as Quad;
}
