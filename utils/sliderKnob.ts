/* 滑桿按住時的那顆鈕：App 裡由原生畫（ABAISliderKnob，會拉長、回彈，一直是白的），網頁自己那顆先藏起來，放手彈完再換回來。
   網頁做不出 120 格的彈性，所以只有「按著」這一段交給原生；平常的滑桿照樣是網頁的，版面、捲動完全不受影響。
   ‧ data-held="native"＝原生已經接手（styles.css 把網頁那顆藏起來）；data-held="1"＝沒有原生（電腦），用網頁的樣子
   ‧ 換手的兩頭，兩顆長得一樣、疊在同一個位置，所以看不出來
   ‧ 原生那顆疊在所有網頁畫面上面，所以它的滑桿一旦看不到了（換頁、被別的畫面蓋住、捲出去、App 切到背景）就一定要當場收掉，
     不然會變成一顆孤零零的白點留在別的頁面上（1/1 人像頁）。誤判也沒關係：收掉後就是網頁自己那顆，長得一樣 */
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

/** 這根滑桿現在真的看得到嗎：沒有被藏起來，鈕的中心點下去碰得到的是滑桿（或裝著它的那一塊），不是蓋在上面的別的畫面 */
export const knobSeen = (el: HTMLInputElement, x: number, y: number) => {
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return false;
  const v = (el as any).checkVisibility; if (typeof v === 'function' && !v.call(el, { opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })) return false;
  const hit = document.elementFromPoint(x, y);
  return !!hit && (hit === el || hit.contains(el) || !!hit.closest('.slider-wrap'));   // 兩根靠很近時，碰到的會是隔壁那根的透明觸控區
};
let now: { el: HTMLInputElement; x: number; y: number; at: number; seen: number; up?: boolean } | null = null;
const follow = (me: NonNullable<typeof now>) => {
  if (now !== me || !send) return;
  const c = knobCentre(me.el);
  const t = performance.now();
  if (!c.there || document.hidden) { drop(me); return; }
  if (t - me.seen > 90) { me.seen = t; if (!knobSeen(me.el, c.x, c.y)) { drop(me); return; } }
  if (Math.abs(c.x - me.x) > .02 || Math.abs(c.y - me.y) > .02) { me.x = c.x; me.y = c.y; void send({ phase: 'move', x: c.x, y: c.y }); }
  requestAnimationFrame(() => follow(me));
};
const drop = (me: NonNullable<typeof now>) => {
  if (now === me) { delete me.el.dataset.held; now = null; void send?.({ phase: 'hide' }); }
  else if (now?.el !== me.el) delete me.el.dataset.held;   // 同一根馬上又被按住：那是新的那一次在管，不能把它藏好的網頁白點又叫出來
};
/** 單獨一根新手指按下去，代表之前那根早就不在了（放手的通知沒送到）：舊的一定是殘留 */
export const dropStaleKnob = () => { if (now && !now.up && performance.now() - now.at > 120) drop(now); };

export function holdKnob(el: HTMLInputElement) {
  if (now && now.el !== el) delete now.el.dataset.held;
  if (!send) { el.dataset.held = '1'; return; }
  const c = knobCentre(el), t = performance.now(), me = now = { el, x: c.x, y: c.y, at: t, seen: t };
  void send({ phase: 'down', x: c.x, y: c.y, w: thumbW(el) }).then(r => { if (now === me && (r as any)?.shown) el.dataset.held = 'native'; }, () => drop(me));
  requestAnimationFrame(() => follow(me));
}
export function releaseKnob(el: HTMLInputElement) {
  const me = now;
  if (!send || !me || me.el !== el) { delete el.dataset.held; return; }
  me.up = true;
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
    if (e.isTrusted && e.isPrimary) dropStaleKnob();
    if (e.isTrusted && t instanceof HTMLInputElement && t.type === 'range' && !t.disabled && !t.closest('.slider-wrap')) { el = t; holdKnob(t); }
  }, true);
  for (const n of ['pointerup', 'touchend', 'touchcancel']) window.addEventListener(n, up, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { el = null; if (now) drop(now); } });
}
