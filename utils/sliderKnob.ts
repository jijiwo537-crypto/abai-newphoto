/* 滑桿按住時的那顆鈕：App 裡由原生畫（ABAISliderKnob，會拉長、回彈，一直是白的），網頁自己那顆先藏起來，放手彈完再換回來。
   網頁做不出 120 格的彈性，所以只有「按著」這一段交給原生；平常的滑桿照樣是網頁的，版面、捲動完全不受影響。
   ‧ data-held="native"＝原生已經接手（styles.css 把網頁那顆藏起來）；data-held="1"＝沒有原生（電腦），用網頁的樣子
   ‧ 換手的兩頭，兩顆長得一樣、疊在同一個位置，所以看不出來 */
import { isNative } from './isNative';
import { nativeGlass } from './nativeGlass';

type Knob = NonNullable<NonNullable<Awaited<ReturnType<typeof nativeGlass>>>['sliderKnob']>;
let send: Knob | null = null;
export async function warmSliderKnob() {
  if (send || !isNative()) return;
  try { const p = await nativeGlass(), f = p?.sliderKnob; if (f && ((await f({ phase: 'warm' })) as any)?.shown) send = o => f(o); } catch { /* 舊版 App：用網頁的樣子 */ }
}

const thumbW = (el: HTMLInputElement) => parseFloat(getComputedStyle(el).getPropertyValue('--thumb-w')) || 13.5;
/** 鈕的中心在網頁的哪裡（跟瀏覽器畫的同一個算法） */
export const knobCentre = (el: HTMLInputElement) => {
  const r = el.getBoundingClientRect(), t = thumbW(el);
  const min = el.min === '' ? 0 : +el.min, max = el.max === '' ? 100 : +el.max, f = max > min ? Math.min(1, Math.max(0, (+el.value - min) / (max - min))) : 0;
  return { x: r.left + t / 2 + f * (r.width - t), y: r.top + r.height / 2, there: r.width > 0 && el.isConnected };
};

let now: { el: HTMLInputElement; x: number; y: number } | null = null;
const follow = (me: NonNullable<typeof now>) => {
  if (now !== me || !send) return;
  const c = knobCentre(me.el);
  if (!c.there) { drop(me); return; }
  if (Math.abs(c.x - me.x) > .02 || Math.abs(c.y - me.y) > .02) { me.x = c.x; me.y = c.y; void send({ phase: 'move', x: c.x, y: c.y }); }
  requestAnimationFrame(() => follow(me));
};
const drop = (me: NonNullable<typeof now>) => { delete me.el.dataset.held; if (now === me) { now = null; void send?.({ phase: 'hide' }); } };

export function holdKnob(el: HTMLInputElement) {
  if (now && now.el !== el) delete now.el.dataset.held;
  if (!send) { el.dataset.held = '1'; return; }
  const c = knobCentre(el), me = now = { el, x: c.x, y: c.y };
  void send({ phase: 'down', x: c.x, y: c.y, w: thumbW(el) }).then(r => { if (now === me && (r as any)?.shown) el.dataset.held = 'native'; }, () => drop(me));
  requestAnimationFrame(() => follow(me));
}
export function releaseKnob(el: HTMLInputElement) {
  const me = now;
  if (!send || !me || me.el !== el) { delete el.dataset.held; return; }
  void send({ phase: 'up' }).then(() => {
    if (now !== me) return;
    delete el.dataset.held;   // 網頁那顆先出現，畫好了原生那顆才收
    setTimeout(() => drop(me), 60);
  }, () => drop(me));
}

/** 沒有包在 .slider-wrap 裡的滑桿（手指直接按在上面的）也要有 */
export function watchBareSliders() {
  let el: HTMLInputElement | null = null;
  const up = () => { if (el) { const e = el; el = null; releaseKnob(e); } };
  document.addEventListener('pointerdown', e => {
    const t = e.target;
    if (e.isTrusted && t instanceof HTMLInputElement && t.type === 'range' && !t.disabled && !t.closest('.slider-wrap')) { el = t; holdKnob(t); }
  }, true);
  for (const n of ['pointerup', 'touchend', 'touchcancel']) window.addEventListener(n, up, true);
}
