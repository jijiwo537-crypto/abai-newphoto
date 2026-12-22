import type { ObjectMotionFrame } from './objectMotion';
const flat: ObjectMotionFrame = { k: 1, dx: 0, dy: 0, rot: 0, a: 1 };
/** 進出動畫頁的溶接（12/23 使用者：進出動畫頁，上方的東西會閃一下）。w：0＝靜止的樣子、1＝動畫的樣子。
    進場：第 0 秒「還沒出場」的物件從靜止淡掉，不是一格消失；沒有進場動畫的本來就從靜止開始，不用動。
    離開：從動畫中途的樣子平順回到靜止。拆成一筆一筆畫的進場沒有中間值可算 → 先淡掉、再把靜止的淡進來 */
export const easeMotionFrame = (f: ObjectMotionFrame, w: number, leaving: boolean, hasEntrance: boolean): ObjectMotionFrame => {
  if (w >= 1) return f;
  const rest = (a: number): ObjectMotionFrame => ({ ...flat, fx: 1, a });
  if (!leaving) return hasEntrance ? rest(1 - w) : f;
  const x = f as any, pieces = f.lab || x.scoreAnim !== undefined || x.scatterItem || [x.draw, x.seq, x.gridReveal].some(v => v !== undefined && v < 1);
  if (pieces) return w > .5 ? { ...f, a: f.a * (2 * w - 1), ...(x.scatterItem ? { scatterItem: (r: number, n: number, i: number) => { const q = x.scatterItem(r, n, i); return { ...q, a: q.a * (2 * w - 1) }; } } : {}) } : rest(1 - 2 * w);
  const to = (v: number, r: number) => r + (v - r) * w;
  return { ...f, k: to(f.k, 1), fx: to(f.fx ?? 1, 1), dx: f.dx * w, dy: f.dy * w, rot: to(f.rot, Math.round(f.rot / 360) * 360), a: to(f.a, 1),
    ...(f.waveMix !== undefined ? { waveMix: f.waveMix * w } : {}), ...(x.rayK !== undefined ? { rayK: to(x.rayK, 1) } : {}), ...(x.ringReveal !== undefined ? { ringReveal: to(x.ringReveal, 1) } : {}), ...(x.burst ? { burst: x.burst * w } : {}) };
};
