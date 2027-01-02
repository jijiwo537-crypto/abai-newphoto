/* 點陣文字：每個點放在哪裡（純計算，畫面、放大、光暈、存檔、手指畫點全部用這一份）。
   點的排法照參考網站實際顯示的樣子量出來：一個字寬 1、高 1.532；點是方的，邊長 0.19 個字寬。
   點會「幾個一組」排（數量）：組內靠近、組與組之間空多一點（網站是橫向 2 個一組、直向 4 個一組）；
   組內：組間的距離比固定（橫向 9.5:14、直向 8:12，都是從網站量的），平均點距不變。
   間距（使用者 12/31 更正）：整張的大小、照片內容、點的數量都不動，只重新排：每一組收緊、點跟著等比縮小，把空間讓給組跟組之間。
   v＝「組跟組的空隙：一組的大小」是原本的幾倍；1＝原本。 */
export const CH = 1.532, DOT = 0.19;
const RX = 9.5 / 14, RY = 8 / 12;
/** 平均點距（字寬）：橫向一個字 2 點、直向一個字高 4 點 */
const PITCH_X = 0.5, PITCH_Y = CH / 4;
export const SPACE_MIN = 1, SPACE_MAX = 3;
/** 一個方向上每個點的中心位置（以字寬／字高為單位）。n＝點數、cells＝格數（＝總寬，不隨間距變）、per＝每格幾點、g＝幾點一組、phase＝分組起點、dot＝點的邊長、v＝間距。
    scale＝組和點縮成幾倍 */
const axis = (n: number, cells: number, per: number, g: number, r: number, phase: number, dot: number, v: number) => {
  const p = 1 / per, whole = g * p, s0 = whole / (g - 1 + 1 / r), scale = v === 1 ? 1 : whole / (whole + (v - 1) * (s0 / r - dot));
  const sIn = s0 * scale, extra = v === 1 ? s0 / r - s0 : whole - g * sIn, pos = new Float64Array(n);
  for (let i = 0; i < n; i++) pos[i] = i * sIn + Math.floor((i + phase) / g) * extra - Math.floor(phase / g) * extra;
  const off = (cells - (n > 1 ? pos[n - 1] : 0)) / 2;
  for (let i = 0; i < n; i++) pos[i] += off;
  return { pos, span: cells, minStep: g > 1 ? sIn : p, scale };
};
/* 橫向的組以「字和字的交界」為中心（網站 2 個一組時是相鄰兩個字的欄靠在一起）；直向的組對齊每個字。
   pitch＝平均點距（字寬）；筆刷半徑以兩個方向的幾何平均當一格 */
export const layoutFor = (W: number, H: number, gx: number, gy: number, vx = 1, vy = 1) => {
  const x = axis(W, W / 2, 2, gx, RX, Math.floor(gx / 2), DOT, vx), y = axis(H, H / 4, 4, gy, RY, 0, DOT / CH, vy);
  /* dot＝點的邊長（字寬）：點永遠是方的，兩個方向取縮得比較多的那個，才不會疊在一起 */
  return { x, y, dot: DOT * Math.min(x.scale, y.scale), pitchX: PITCH_X, pitchY: PITCH_Y, pitch: Math.sqrt(PITCH_X * PITCH_Y) };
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
