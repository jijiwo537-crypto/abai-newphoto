/* 點陣文字：每個點放在哪裡（純計算，畫面、放大、光暈、存檔、手指畫點全部用這一份）。
   點的排法照參考網站實際顯示的樣子量出來：一個字寬 1、高 1.532；點是方的，邊長 0.19 個字寬。
   點會「幾個一組」排（數量）：組內靠近、組與組之間空多一點（網站是橫向 2 個一組、直向 4 個一組）；
   組內：組間的距離比固定（橫向 9.5:14、直向 8:12，都是從網站量的），平均點距不變。
   間距（使用者 12/31）：點跟點之間「空隙」的倍率。1＝原本、0＝點貼著點、3＝三倍；點的大小不變，整張跟著變寬變高。 */
export const CH = 1.532, DOT = 0.19;
const RX = 9.5 / 14, RY = 8 / 12;
/** 平均點距（字寬）：橫向一個字 2 點、直向一個字高 4 點 */
const PITCH_X = 0.5, PITCH_Y = CH / 4;
export const SPACE_MAX = 3;
/** 一個方向上每個點的中心位置（以字寬／字高為單位）。n＝點數、cells＝格數、per＝每格幾點、g＝幾點一組、phase＝分組起點、dot＝點的邊長、v＝空隙倍率。
    span＝這個方向總共多寬（v＝1 時剛好是 cells） */
const axis = (n: number, cells: number, per: number, g: number, r: number, phase: number, dot: number, v: number) => {
  const p = 1 / per, sIn = g * p / (g - 1 + 1 / r), extra = sIn / r - sIn, pos = new Float64Array(n), step = g > 1 ? sIn : p;
  for (let i = 0; i < n; i++) pos[i] = i * sIn + Math.floor((i + phase) / g) * extra - Math.floor(phase / g) * extra;
  const last = n > 1 ? pos[n - 1] : 0;
  if (v !== 1) for (let i = 0; i < n; i++) pos[i] = i * dot + v * (pos[i] - i * dot);
  const span = v === 1 ? cells : cells + (n > 1 ? pos[n - 1] : 0) - last, off = (span - (n > 1 ? pos[n - 1] : 0)) / 2;
  for (let i = 0; i < n; i++) pos[i] += off;
  return { pos, span, minStep: v === 1 ? step : dot + v * (step - dot) };
};
/* 橫向的組以「字和字的交界」為中心（網站 2 個一組時是相鄰兩個字的欄靠在一起）；直向的組對齊每個字。
   pitch＝平均點距（字寬）；筆刷半徑以兩個方向的幾何平均當一格 */
export const layoutFor = (W: number, H: number, gx: number, gy: number, vx = 1, vy = 1) => {
  const px = DOT + vx * (PITCH_X - DOT), py = DOT + vy * (PITCH_Y - DOT);
  return {
    x: axis(W, W / 2, 2, gx, RX, Math.floor(gx / 2), DOT, vx),
    y: axis(H, H / 4, 4, gy, RY, 0, DOT / CH, vy),
    pitchX: px, pitchY: py, pitch: Math.sqrt(px * py),
  };
};
export type Layout = ReturnType<typeof layoutFor>;
/** 手指位置（字寬／字高為單位）→ 連續的點座標（點中心在 i＋0.5），點距不平均也對得準 */
export const toAxis = (u: number, pos: Float64Array) => {
  const n = pos.length; if (n < 2) return 0.5;
  let lo = 0, hi = n - 1;
  if (u <= pos[0]) return 0.5 + (u - pos[0]) / (pos[1] - pos[0]);
  if (u >= pos[n - 1]) return n - 0.5 + (u - pos[n - 1]) / (pos[n - 1] - pos[n - 2]);
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pos[m] <= u) lo = m; else hi = m; }
  return lo + 0.5 + (u - pos[lo]) / (pos[hi] - pos[lo]);
};
