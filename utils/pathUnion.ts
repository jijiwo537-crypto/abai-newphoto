/* 幾塊互相重疊的封閉路徑（只有 M／L／A／Z，例如對話框的本體＋尾巴、雲朵的很多個圓）合成「一條」外輪廓。
   填滿的樣子跟原本一樣；描線（空心）時才不會在重疊的地方畫出裡面的線。純數學，不需要畫布，網頁、原生、背景執行緒都能用 */
type Pt = [number, number];
const flatten = (d: string, step: number): Pt[] => {
  const t = d.match(/[MLAZ]|-?[\d.]+(?:e-?\d+)?/gi) || [];
  const pts: Pt[] = []; let i = 0, cx = 0, cy = 0;
  const num = () => parseFloat(t[i++]);
  const lineTo = (x: number, y: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x - cx, y - cy) / step));
    for (let k = 1; k <= n; k++) pts.push([cx + (x - cx) * k / n, cy + (y - cy) * k / n]);
    cx = x; cy = y;
  };
  while (i < t.length) {
    const c = t[i++].toUpperCase();
    if (c === 'M') { cx = num(); cy = num(); pts.push([cx, cy]); }
    else if (c === 'L') lineTo(num(), num());
    else if (c === 'A') {
      let rx = Math.abs(num()), ry = Math.abs(num()); const rot = num() * Math.PI / 180, large = num(), sweep = num(), x = num(), y = num();
      const co = Math.cos(rot), si = Math.sin(rot);
      const dx = (cx - x) / 2, dy = (cy - y) / 2, x1 = co * dx + si * dy, y1 = -si * dx + co * dy;
      const lam = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
      const sg = large === sweep ? -1 : 1;
      const f = sg * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1 || 1)));
      const cxp = f * rx * y1 / ry, cyp = -f * ry * x1 / rx;
      const ecx = co * cxp - si * cyp + (cx + x) / 2, ecy = si * cxp + co * cyp + (cy + y) / 2;
      const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      const th1 = ang(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry);
      let dth = ang((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry);
      if (!sweep && dth > 0) dth -= Math.PI * 2; else if (sweep && dth < 0) dth += Math.PI * 2;
      const n = Math.max(4, Math.ceil(Math.abs(dth) * Math.max(rx, ry) / step));
      for (let k = 1; k <= n; k++) { const a = th1 + dth * k / n, ex = rx * Math.cos(a), ey = ry * Math.sin(a); pts.push([ecx + co * ex - si * ey, ecy + si * ex + co * ey]); }
      cx = x; cy = y;
    } else if (c === 'Z' && pts.length) lineTo(pts[0][0], pts[0][1]);
  }
  // 去掉跟前一點重疊的點；確保頭尾相接
  const out: Pt[] = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9) out.push(p); }
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  return out;
};
const insidePoly = (poly: Pt[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const cache = new Map<string, string>();
const f = (n: number) => String(Math.round(n * 1000) / 1000);

export function unionOutlineD(d: string, w: number, h: number): string {
  const subs = d.split(/(?=M)/).map(v => v.trim()).filter(Boolean);
  if (subs.length < 2) return d;
  const hit = cache.get(d); if (hit) return hit;
  const step = Math.max(0.25, Math.max(w, h) / 600);
  const polys = subs.map(s => flatten(s, step)).filter(p => p.length >= 3);
  /* 每一塊只留「不在其他塊裡面」的那幾段邊（交界點用二分法找準），再把這些段頭尾接成封閉的外輪廓 */
  const pieces: Pt[][] = [];
  polys.forEach((poly, i) => {
    const inside = (x: number, y: number) => polys.some((p, j) => j !== i && insidePoly(p, x, y));
    const n = poly.length, ins = poly.map(([x, y]) => inside(x, y));
    if (!ins.some(Boolean)) { pieces.push([...poly, poly[0]]); return; }
    if (ins.every(Boolean)) return;
    const cross = (a: Pt, b: Pt, aIn: boolean): Pt => {
      let lo = 0, hi = 1;
      for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (inside(a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m) === aIn) lo = m; else hi = m; }
      const m = (lo + hi) / 2; return [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m];
    };
    const s0 = ins.findIndex(Boolean); let cur: Pt[] | null = null;
    for (let k = 1; k <= n; k++) {
      const ia = (s0 + k - 1) % n, ib = (s0 + k) % n, a = poly[ia], b = poly[ib];
      if (ins[ia] && !ins[ib]) cur = [cross(a, b, true), b];
      else if (!ins[ia] && !ins[ib] && cur) cur.push(b);
      else if (!ins[ia] && ins[ib] && cur) { cur.push(cross(a, b, false)); pieces.push(cur); cur = null; }
    }
  });
  // 接起來：每段的尾巴找最近的另一段開頭
  const tol = step * 4, used = new Array(pieces.length).fill(false), loops: Pt[][] = [];
  for (let s = 0; s < pieces.length; s++) {
    if (used[s]) continue;
    used[s] = true; const loop = [...pieces[s]];
    for (;;) {
      const e = loop[loop.length - 1];
      if (loop.length > 2 && Math.hypot(e[0] - loop[0][0], e[1] - loop[0][1]) < tol) break;
      let best = -1, bd = Infinity;
      pieces.forEach((p, k) => { if (used[k]) return; const dd = Math.hypot(p[0][0] - e[0], p[0][1] - e[1]); if (dd < bd) { bd = dd; best = k; } });
      if (best < 0 || bd > tol) break;
      used[best] = true; loop.push(...pieces[best].slice(1));
    }
    loops.push(loop);
  }
  const out = loops.map(l => `M ${l.map(p => `${f(p[0])} ${f(p[1])}`).join(' L ')} Z`).join(' ');
  if (cache.size > 300) cache.clear();
  cache.set(d, out);
  return out;
}
