/** 手指移動得快的時候不吸附、不亮對齊線、不震動；慢下來或停住才吸（使用者 12/28，參考 SCRL）。
    跨頁、創意拼圖共用：拖動、兩指縮放、拉角、擠壓都看同一個判斷。

    速度用「螢幕上的點／秒」量，跟預覽放大多少無關；取最近 70 毫秒的平均，單一格的雜訊不會讓它閃來閃去。
    進入與離開用不同的門檻，速度剛好在邊緣時不會一下吸一下放。 */
export const FAST_ON = 480;
export const FAST_OFF = 260;
export const SPEED_WINDOW = 70;
/** 手指停住（完全沒有新的事件）多久後當成慢下來 */
export const STILL_AFTER = 90;

type Point = { id: number; x: number; y: number };
export class DragSpeed {
  private log: { t: number; pts: Point[] }[] = [];
  fast = false;
  reset() { this.log = []; this.fast = false; }
  add(t: number, pts: Point[]) {
    const last = this.log[this.log.length - 1];
    // 手指數變了：前後不能比
    if (last && (last.pts.length !== pts.length || last.pts.some((p, i) => p.id !== pts[i].id))) this.log = [];
    if (last && t < last.t) this.log = [];
    this.log.push({ t, pts });
    while (this.log.length > 2 && t - this.log[1].t >= SPEED_WINDOW) this.log.shift();
    const from = this.log[0], dt = t - from.t;
    if (dt < 12) return this.fast;   // 剛開始，還量不出來
    let v = 0; pts.forEach((p, i) => { v = Math.max(v, Math.hypot(p.x - from.pts[i].x, p.y - from.pts[i].y) / dt * 1000); });
    this.fast = v > (this.fast ? FAST_OFF : FAST_ON);
    return this.fast;
  }
}

const speed = new DragSpeed();
let timer: ReturnType<typeof setTimeout> | 0 = 0, asked = false, resending = false, users = 0;
const stop = () => { if (timer) clearTimeout(timer); timer = 0; };
const again = (e: Event) => {
  const o = { bubbles: true, cancelable: true, composed: true };
  if (e.type === 'touchmove') { const t = e as TouchEvent; return new TouchEvent('touchmove', { ...o, touches: [...t.touches], targetTouches: [...t.targetTouches], changedTouches: [...t.changedTouches] }); }
  const p = e as PointerEvent;
  return new PointerEvent('pointermove', { ...o, pointerId: p.pointerId, pointerType: p.pointerType, isPrimary: p.isPrimary, clientX: p.clientX, clientY: p.clientY, screenX: p.screenX, screenY: p.screenY, button: p.button, buttons: p.buttons, pressure: p.pressure, width: p.width, height: p.height });
};
/* 手指停住就不會再有事件：把最後的位置再送一次，讓正在拖的東西這時候吸過去 */
const settle = (e: Event, target: EventTarget | null) => {
  timer = 0; speed.reset(); if (!asked) return; asked = false;
  if (!target || !(target as Node).isConnected) return;
  resending = true; try { target.dispatchEvent(again(e)); } catch { /* 這台不能自己建立觸控事件：下一次手指移動時就會吸 */ } finally { resending = false; }
};
const pointers = new Map<number, Point>();
const onDown = (e: Event) => { stop(); asked = false; speed.reset(); if (e.type === 'pointerdown') { const p = e as PointerEvent; if (p.isPrimary) pointers.clear(); pointers.set(p.pointerId, { id: p.pointerId, x: p.clientX, y: p.clientY }); } };
const onUp = (e: Event) => { stop(); asked = false; if (e.type.startsWith('pointer')) pointers.delete((e as PointerEvent).pointerId); };
let touchAt = -1e9;
const onMove = (e: Event) => {
  if (resending) return;
  /* iPhone 每次移動會同時送 pointermove 和 touchmove；兩種都有時只用觸控的，不會重複算 */
  let pts: Point[];
  if (e.type === 'touchmove') { touchAt = performance.now(); pts = [...(e as TouchEvent).touches].map(t => ({ id: t.identifier, x: t.clientX, y: t.clientY })); }
  else { const p = e as PointerEvent; if (!pointers.has(p.pointerId)) return; pointers.set(p.pointerId, { id: p.pointerId, x: p.clientX, y: p.clientY });
    if (performance.now() - touchAt < 60) { if (asked && timer) last = { e, target: e.target }; return; }
    pts = [...pointers.values()]; }
  speed.add(e.timeStamp || performance.now(), pts.sort((a, b) => a.id - b.id));
  last = { e, target: e.target }; stop(); timer = setTimeout(() => settle(last!.e, last!.target), STILL_AFTER);
};
let last: { e: Event; target: EventTarget | null } | null = null;
const KINDS: [string, (e: Event) => void][] = [['pointerdown', onDown], ['touchstart', onDown], ['pointermove', onMove], ['touchmove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['touchend', onUp], ['touchcancel', onUp]];
/** 拼圖開著的時候才聽（只看、不攔） */
export function watchDragSpeed() {
  if (users++ === 0) for (const [k, f] of KINDS) window.addEventListener(k, f, { capture: true, passive: true });
  return () => { if (--users === 0) { stop(); pointers.clear(); speed.reset(); for (const [k, f] of KINDS) window.removeEventListener(k, f, { capture: true } as EventListenerOptions); } };
}
/** 手指正在快速移動：這一格不要吸附、不要亮線 */
export function movingFast() { if (speed.fast) asked = true; return speed.fast; }
