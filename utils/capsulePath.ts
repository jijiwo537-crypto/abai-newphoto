/** 膠囊外形（曲率連續）：直邊進圓頭時曲率是慢慢長出來的，不是一條直線直接接半圓 ——
 *  細白框上那個接點看起來像一個折角（使用者 1/1：「有奇怪的轉折」）。做法跟蘋果的連續圓角同一類。
 *  w、h 是整顆的大小；inset 是框線中心往內縮多少（線寬的一半），四邊一定一樣 */
export function capsulePath(w: number, h: number, inset = 0): string {
  const H = h - inset * 2, r = H / 2, L = inset, T = inset, R = w - inset, B = h - inset, room = (R - L) / 2;
  let deg = 22, a = corner(r, deg);
  while (a.p3 > room && deg > 0) { deg -= 1; a = corner(r, deg); }   // 很短的按鈕（1:1）：過渡段縮短，不會兩頭打架
  const f = (v: number) => String(Math.round(v * 1e3) / 1e3);
  const pt = (x: number, y: number) => `${f(x)} ${f(y)}`;
  return `M${pt(L + a.p3, T)}L${pt(R - a.p3, T)}C${pt(R - a.p2, T)} ${pt(R - a.p1, T)} ${pt(R - a.qx, T + a.qy)}`
    + `A${f(r)} ${f(r)} 0 0 1 ${pt(R - a.qx, B - a.qy)}C${pt(R - a.p1, B)} ${pt(R - a.p2, B)} ${pt(R - a.p3, B)}`
    + `L${pt(L + a.p3, B)}C${pt(L + a.p2, B)} ${pt(L + a.p1, B)} ${pt(L + a.qx, B - a.qy)}`
    + `A${f(r)} ${f(r)} 0 0 1 ${pt(L + a.qx, T + a.qy)}C${pt(L + a.p1, T)} ${pt(L + a.p2, T)} ${pt(L + a.p3, T)}Z`;
}
/** 圓弧停在離頂點 deg 度的地方，改用一段曲線接到直邊：接圓弧那頭曲率＝1/r，接直邊那頭＝0 */
function corner(r: number, deg: number) {
  if (deg <= 0) return { qx: r, qy: 0, p1: r, p2: r, p3: r };
  const b = deg * Math.PI / 180, d = r * Math.tan(b / 2), m = 1.5 * d * d / (r * Math.sin(b)), qx = r - r * Math.sin(b), p1 = qx + d * Math.cos(b);
  return { qx, qy: r - r * Math.cos(b), p1, p2: p1 + m, p3: p1 + m * 3 };
}
