/* 動畫頁右下角的「隨機圖案」按鈕和播放列（播放、重播、循環間隔）：一起升、一起降，兩個之間的距離從頭到尾都一樣。
   12/29 使用者：進入動畫頁時按鈕上升得比播放列慢、離開時播放列直接消失。以前是兩套動畫（0.42 秒的位移、0.24 秒的淡入），開始時間也不同。
   現在是同一個高度值、同一段時間、同一條曲線（跟預覽畫面移動的那一條一樣），中途反悔就從目前的高度接著走 */
export const LIFT_RISE = 76, LIFT_MS = 420, LIFT_EASE = 'cubic-bezier(0.42, 0, 0.58, 1)';
/** cubic-bezier(0.42, 0, 0.58, 1) 在時間 t（0～1）的值 */
export const liftCurve = (t: number) => {
  if (t <= 0) return 0; if (t >= 1) return 1;
  let u = t;
  for (let i = 0; i < 8; i++) { const x = 3 * (1 - u) * (1 - u) * u * .42 + 3 * (1 - u) * u * u * .58 + u * u * u - t, d = 3 * (1 - u) * (1 - u) * .42 + 6 * (1 - u) * u * .16 + 3 * u * u * .42; if (Math.abs(d) < 1e-6) break; u = Math.min(1, Math.max(0, u - x / d)); }
  return 3 * (1 - u) * u * u + u * u * u;
};
type Held = { el: HTMLElement; base: number; anim: Animation | null };
export class MotionLift {
  private held = new Map<string, Held>();
  private from = 0; private to = 0; private t0 = -Infinity;
  /** 現在升了幾點（0＝在下面、LIFT_RISE＝動畫頁的高度） */
  height(at = performance.now()) { return this.from + (this.to - this.from) * liftCurve((at - this.t0) / LIFT_MS); }
  get up() { return this.to > 0; }
  /** 元素掛上、拿掉。base＝高度 0 時往下移幾點；動畫走到一半才掛上來的，接在同一個進度 */
  hold(key: string, el: HTMLElement | null, base: number) {
    const was = this.held.get(key); if (was?.el === el) return;
    was?.anim?.cancel(); this.held.delete(key); if (!el) return;
    const h: Held = { el, base, anim: null }; this.held.set(key, h); this.play(h, performance.now());
  }
  /** 升或降。late＝照片已經先走了幾毫秒（從原生的通知傳到這裡的時間），按鈕補上同樣的進度。回傳走完的時間（毫秒）；已經在那裡就回 0 */
  go(up: boolean, late = 0): number {
    const to = up ? LIFT_RISE : 0; if (to === this.to) return 0;
    const now = performance.now(); this.from = this.height(now); this.to = to; this.t0 = now - Math.max(0, Math.min(80, late));
    for (const h of this.held.values()) this.play(h, now);
    return this.t0 + LIFT_MS - now;
  }
  private play(h: Held, now: number) {
    const at = (v: number) => `translateY(${h.base - v}px)`, gone = now - this.t0;
    h.anim?.cancel(); h.anim = null; h.el.style.transform = at(this.to);
    if (gone >= LIFT_MS || this.from === this.to || typeof h.el.animate !== 'function') return;
    const a = h.anim = h.el.animate([{ transform: at(this.from) }, { transform: at(this.to) }], { duration: LIFT_MS, easing: LIFT_EASE });
    if (gone > 0) a.currentTime = gone;
  }
}
