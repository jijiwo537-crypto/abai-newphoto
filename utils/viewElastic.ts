/* 兩指縮放整張拼圖的彈性：拉過頭有阻力、放手彈回。
   跟原生 NativeCollageLayerPlugin 的 rubberK／rubber／endFit 同一組數字（tests/view-elastic.test.mjs 會對），
   原生接手勢和網頁接手勢（影片底、原生還沒就緒）手感才會一樣。 */
export type View = { k: number; tx: number; ty: number };

/** 倍率：小於 1 倍、大於上限時只跟一部分 */
export const rubberK = (raw: number, max: number) => raw < 1 ? 1 - (1 - raw) * .35 : raw > max ? max + (raw - max) * .25 : raw;
/** 平移：超過範圍 l 之後只跟一部分 */
export const rubber = (v: number, l: number) => v > l ? l + (v - l) * .35 : v < -l ? -l + (v + l) * .35 : v;
/** 倍率 k 時最多能平移多少（每一邊） */
export const panLimit = (k: number, w: number, h: number) => ({ x: Math.max(0, (Math.max(k, 1) - 1) * w / 2), y: Math.max(0, (Math.max(k, 1) - 1) * h / 2) });

/** 放手後要彈回哪裡：以兩指最後的中點為中心回到合法倍率，再把平移夾回範圍 */
export const settleTarget = (v: View, mid: { x: number; y: number }, max: number, w: number, h: number): View => {
  const k = Math.min(Math.max(v.k, 1), max), l = panLimit(k, w, h);
  const at = (m: number, t: number, lim: number) => { const q = Math.max(-lim, Math.min(lim, m - (m - t) / v.k * k)); return q === 0 ? 0 : q; };
  return { k, tx: at(mid.x, v.tx, l.x), ty: at(mid.y, v.ty, l.y) };
};
export const SETTLE_MS = 320;
/** 彈回途中第 ms 毫秒在哪（先快後慢） */
export const settleAt = (from: View, to: View, ms: number): View => {
  const u = Math.min(1, Math.max(0, ms / SETTLE_MS)), e = 1 - (1 - u) ** 3;
  return u >= 1 ? to : { k: from.k + (to.k - from.k) * e, tx: from.tx + (to.tx - from.tx) * e, ty: from.ty + (to.ty - from.ty) * e };
};
export const settled = (a: View, b: View) => Math.abs(a.k - b.k) < .0005 && Math.abs(a.tx - b.tx) < .25 && Math.abs(a.ty - b.ty) < .25;
