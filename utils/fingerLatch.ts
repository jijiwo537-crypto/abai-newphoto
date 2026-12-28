/** 拖動、縮放、旋轉時一秒跟手 120 次（ios/App/App/FingerLatchPlugin.swift）。
    網頁照舊每一格算好位置、吸附、震動；每算一次就告訴原生「這一格用的是哪個手指位置、哪些方向可以繼續跟」，
    原生在兩格之間照最新的手指位置把同一個圖層補過去。電腦上或接不上時什麼都不做，就是原本的樣子。 */
import { isNative } from './native';
import { nativePlugin } from './nativeBridge';

export type LatchFree = { x?: boolean; y?: boolean; s?: boolean; r?: boolean };
type Port = { postMessage(o: unknown): void };
let api: any = null, watching = 0;
const port = (): Port | null => (window as any).webkit?.messageHandlers?.abaiLatch ?? null;

/** 拼圖開著時呼叫：原生先開始看手指（手指按下去才裝就收不到了） */
export function watchLatchFinger() {
  watching++;
  if (isNative()) void nativePlugin<any>('ABAIFingerLatch').then(p => { api = p; if (watching > 0) return p?.watch({ on: true }); }).catch(() => { api = null; });
  return () => { if (--watching === 0) { live?.stop(); void api?.watch({ on: false })?.catch?.(() => {}); } };
}

const BOX = 4;
/** 看不見的記號：原生靠它的高度比例認出是哪一個，寬度比例讀出是第幾格 */
const makeMark = (id: number) => {
  const m = document.createElement('div'), c = document.createElement('div');
  m.dataset.latch = String(id); m.setAttribute('aria-hidden', 'true');
  m.style.cssText = `position:absolute;left:0;top:0;width:${BOX}px;height:${BOX}px;overflow:scroll;pointer-events:none;scrollbar-width:none;contain:strict;`;
  c.style.cssText = `width:${BOX * 2}px;height:${BOX * (600 + 10 * id)}px;pointer-events:none;`;
  m.append(c); return m;
};

export type Latch = {
  /** 這一格畫的位置用的是哪些手指、哪些方向還能跟；center＝縮放旋轉的中心（螢幕座標）。要在改位置的同一格呼叫 */
  shot(pts: { x: number; y: number }[], free: LatchFree, center?: { x: number; y: number }): void;
  /** 放手：最後的位置已經寫進畫面（同一格）。記號留到原生收好才拿掉 */
  end(): void;
  stop(): void;
};
let live: Latch | null = null, serial = 0;
/** 開始跟手。els＝要一起動的元素（各自要能自己成一個圖層） */
export function beginLatch(els: HTMLElement[]): Latch | null {
  const p = port(); if (!p || !api || !els.length) return null;
  live?.stop();
  const ids = els.map(() => (serial = (serial + 1) % 40)), marks = els.map((el, i) => { const m = makeMark(ids[i]); el.append(m); return m; }), before = els.map(el => el.style.willChange);
  els.forEach(el => { el.style.willChange = 'transform'; });
  let seq = 0, over = false;
  const step = () => { seq = (seq + 1) % 64; marks.forEach(m => { (m.firstElementChild as HTMLElement).style.width = `${BOX * (2 + seq)}px`; }); return seq; };
  const clean = () => { marks.forEach(m => m.remove()); els.forEach((el, i) => { if (el.style.willChange === 'transform') el.style.willChange = before[i]; }); if (live === latch) live = null; };
  const latch: Latch = {
    shot(pts, free, center) { if (over) return; p.postMessage({ op: 'shot', seq: step(), pts: pts.map(q => [q.x, q.y]), x: !!free.x, y: !!free.y, s: !!free.s, r: !!free.r, cx: center?.x ?? 0, cy: center?.y ?? 0, end: false }); },
    end() { if (over) return; over = true; p.postMessage({ op: 'shot', seq: step(), pts: [], x: false, y: false, s: false, r: false, cx: 0, cy: 0, end: true }); setTimeout(clean, 450); },
    stop() { if (!over) p.postMessage({ op: 'stop' }); over = true; clean(); },
  };
  p.postMessage({ op: 'begin', ids }); live = latch; return latch;
}
/** 測試用 */
export const latchApi = () => api;
