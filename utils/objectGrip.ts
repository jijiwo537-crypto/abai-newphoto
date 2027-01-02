/* 拉四個角（等比縮放，對角不動）、拉四邊（擠壓，對邊不動）。單位都是作品座標、物件「現在看到的大小」（已乘倍率）。
   原生那份是 ABAIObjectGesture.corner／side，tests/native-parity/gesture 逐筆比對 */
export type GripGuide = { x: number } | { y: number };
export interface CornerGrip { kind: 'corner'; /** 不動的那個角 */ px: number; py: number; /** 不動的角 → 拉的角（1 倍時） */ kx: number; ky: number; /** >0：看手指離支點多遠（佈局）；0：投影到對角線（照片） */ d0: number; kMin: number; kMax: number; xs: number[]; ys: number[]; reach: number }
/** 看得見的範圍離外框多遠（愛心、六角形…外框裡有留白，留白也會跟著拉長）。不動的是「看得見的對邊」，手指拉的是「看得見的這一邊」。
    near／far＝起手時對邊、拉的這邊的留白；lean／out＝外框每長 1，兩邊的留白各多長多少；round＞0＝看得見的是置中的正方形（套了形狀的照片），邊長不超過它 */
export interface SideInk { near?: number; far?: number; lean?: number; out?: number; round?: number }
export interface SideGrip extends SideInk { kind: 'side'; side: 't' | 'r' | 'b' | 'l'; cx: number; cy: number; w: number; h: number; rot: number; /** 最小的寬／高 */ min: number; /** 一格一格跳的圖形：一格多大（0＝不跳） */ cell: number; /** 寬高要一樣（完整同心圓） */ square: boolean; fx: number; fy: number; xs: number[]; ys: number[]; reach: number }
export type Grip = CornerGrip | SideGrip;

export function gripCorner(g: CornerGrip, x: number, y: number, snap: boolean): { k: number; guides: GripGuide[] } {
  const vx = x - g.px, vy = y - g.py, len2 = g.kx * g.kx + g.ky * g.ky, clamp = (v: number) => Math.max(g.kMin, Math.min(g.kMax, v));
  if (len2 <= 0) return { k: 1, guides: [] };
  if (g.d0 > 0) return { k: clamp(Math.hypot(vx, vy) / g.d0), guides: [] };
  const k = clamp((vx * g.kx + vy * g.ky) / len2); if (!snap) return { k, guides: [] };
  const best = (lines: number[], p: number, d: number): { k: number; at: number } | null => { let hit: { k: number; at: number } | null = null, near = g.reach; if (Math.abs(d) <= 1e-5) return null; for (const v of lines) { const off = Math.abs(p + k * d - v), s = (v - p) / d; if (off < near && s > 0) { near = off; hit = { k: s, at: v }; } } return hit; };
  /* 兩個方向都貼得到：取大的（蓋滿），取小的會在另一邊留一條縫 */
  const a = best(g.xs, g.px, g.kx), b = best(g.ys, g.py, g.ky); if (!a && !b) return { k, guides: [] };
  return a && (!b || a.k >= b.k) ? { k: clamp(a.k), guides: [{ x: a.at }] } : { k: clamp(b!.k), guides: [{ y: b!.at }] };
}

export function gripSide(g: SideGrip, x: number, y: number, snap: boolean): { cx: number; cy: number; w: number; h: number; guides: GripGuide[] } {
  const r = g.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), dx = x - g.fx, dy = y - g.fy, wide = g.side === 'l' || g.side === 'r', dir = g.side === 'r' || g.side === 'b' ? 1 : -1, from = wide ? g.w : g.h;
  const near0 = g.near ?? 0, far0 = g.far ?? 0, lean = g.lean ?? 0, out = g.out ?? 0, round = g.round ?? 0, gain = round > 0 ? 1 : 1 / Math.max(.3, 1 - lean - out);
  const blank = (q: number, b: number, k: number) => round > 0 ? Math.max(0, (q - round) / 2) : b + k * (q - from);
  const at = (q0: number) => { const q = Math.max(g.min, g.cell > 0 ? Math.max(g.cell, Math.round(q0 / g.cell) * g.cell) : q0), move = ((q - from) / 2 - blank(q, near0, lean) + blank(from, near0, lean)) * dir; return wide ? { w: q, h: g.square ? q : g.h, cx: g.cx + move * c, cy: g.cy + move * s } : { w: g.square ? q : g.w, h: q, cx: g.cx - move * s, cy: g.cy + move * c }; };
  const now = at(from + dir * (wide ? dx * c + dy * s : -dx * s + dy * c) * gain); if (!snap || g.cell > 0) return { ...now, guides: [] };
  const box = (o: typeof now) => { const q = wide ? o.w : o.h, n = blank(q, near0, lean), f = blank(q, far0, out), off = (n - f) / 2 * dir, w = wide ? q - n - f : o.w, h = wide ? o.h : q - n - f, X = o.cx + (wide ? off * c : -off * s), Y = o.cy + (wide ? off * s : off * c), hw = (w * Math.abs(c) + h * Math.abs(s)) / 2, hh = (w * Math.abs(s) + h * Math.abs(c)) / 2; return [X - hw, X + hw, Y - hh, Y + hh]; };
  /* 被拉的那一邊動得最多：讓它剛好貼在線上，對邊不動 */
  const q = wide ? now.w : now.h, b0 = box(now), b1 = box(at(q + 1)); let e = -1, most = 1e-5; for (let i = 0; i < 4; i++) { const d = Math.abs(b1[i] - b0[i]); if (d > most + 1e-9) { most = d; e = i; } }
  if (e < 0) return { ...now, guides: [] };
  let line = NaN, near = g.reach; for (const v of e < 2 ? g.xs : g.ys) { const d = Math.abs(v - b0[e]); if (d < near) { near = d; line = v; } }
  if (Number.isNaN(line)) return { ...now, guides: [] };
  const to = q + (line - b0[e]) / (b1[e] - b0[e]); return to < g.min ? { ...now, guides: [] } : { ...at(to), guides: [e < 2 ? { x: line } : { y: line }] };
}

/** 量看得見的範圍：現在量一次、拉長一倍再量一次，就知道留白是固定寬還是跟著長。ink 回傳相對外框左上角的範圍 */
export function sideInk(side: SideGrip['side'], w: number, h: number, ink: (w: number, h: number) => { x: number; y: number; w: number; h: number } | null): SideInk {
  const wide = side === 'l' || side === 'r', first = side === 'r' || side === 'b', from = wide ? w : h;
  const look = (q: number) => { const i = wide ? ink(q, h) : ink(w, q); if (!i) return null; const lo = wide ? i.x : i.y, hi = q - lo - (wide ? i.w : i.h); return first ? [lo, hi] : [hi, lo]; };
  try {
    const a = look(from), b = look(from * 2); if (!a || !b || ![...a, ...b].every(Number.isFinite)) return {};
    const slope = (i: number) => { const v = (b[i] - a[i]) / from; return Math.abs(v) < .004 ? 0 : Math.max(-.45, Math.min(.45, v)); };
    return { near: a[0], far: a[1], lean: slope(0), out: slope(1) };
  } catch { return {}; }
}

/* 一次只做一件事：第一根手指已經在做別的（拖、捏），後來的手指落在把手上不可以又開始拉 */
export const lateFinger = (e: { pointerType: string; isPrimary: boolean }) => e.pointerType === 'touch' && !e.isPrimary;
export const HANDLE = '[data-stretch-handle], .cursor-nwse-resize, .cursor-nesw-resize';
