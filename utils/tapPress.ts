/* 這一下是「點」還是「按著／拖著」。
 * 只看放手和按下的距離不夠：拖出去又拖回來、按著不放，都會被當成點一下，選中的東西就莫名其妙被取消。
 * 這裡從按下那一刻一路記到放手：最遠到過哪裡、按了多久、有沒有第二根手指。 */
/** 手指本身的晃動（跟 iPhone 系統的點擊容許範圍一樣） */
export const TAP_SLOP = 10;
/** 已經選中東西時，按超過這麼久就不算點（比長按的 304 毫秒略長，正常點一下都在 0.2 秒內） */
export const TAP_MS = 350;
export class TapPress {
  private x = 0; private y = 0; private began = 0; private ended = 0; private far = 0; private many = false; private live = false;
  down(x: number, y: number, t: number, fingers = 1) {
    if (fingers > 1) { this.many = true; return; }
    if (this.live && t - this.began < 40) return;   // 同一下的 pointerdown 和 touchstart
    this.x = x; this.y = y; this.began = t; this.ended = 0; this.far = 0; this.many = false; this.live = true;
  }
  move(x: number, y: number) { if (this.live) this.far = Math.max(this.far, Math.hypot(x - this.x, y - this.y)); }
  up(t: number) { if (this.live) { this.live = false; this.ended = t; } }
  /** selected＝按下時已經選著東西：那就只有很快的一下才算點 */
  isTap(selected: boolean, now: number) {
    if (!this.began) return true;
    return !this.many && this.far < TAP_SLOP && (!selected || (this.ended || now) - this.began < TAP_MS);
  }
}
export const press = new TapPress();
export function watchPress(): () => void {
  const o = { capture: true, passive: true } as const, on: [string, (e: any) => void][] = [
    ['pointerdown', e => press.down(e.clientX, e.clientY, e.timeStamp, e.isPrimary === false ? 2 : 1)],
    ['pointermove', e => { if (e.isPrimary !== false) press.move(e.clientX, e.clientY); }],
    ['pointerup', e => { if (e.isPrimary !== false) press.up(e.timeStamp); }],
    ['touchstart', e => press.down(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp, e.touches.length)],
    ['touchmove', e => press.move(e.touches[0].clientX, e.touches[0].clientY)],
    ['touchend', e => { if (!e.touches.length) press.up(e.timeStamp); }],
  ];
  for (const [n, f] of on) window.addEventListener(n, f, o);
  return () => { for (const [n, f] of on) window.removeEventListener(n, f, o); };
}
