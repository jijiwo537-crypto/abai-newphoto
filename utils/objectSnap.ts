/** 創意拼圖物件的對齊規則（純計算）。網頁跟原生（ios/App/App/ABAIObjectGesture.swift）同一套規則，
    tests/native-parity/gesture 用隨機狀況逐筆比對兩邊，改這裡一定要一起改原生。 */
import { chooseSnap, snapCandidate, type SnapCandidate } from './dragSnap';

/** 看得見的範圍，相對於中心、已含旋轉 */
export type Extent = { l: number; r: number; t: number; b: number };
/** 可以對齊的線：其他物件的邊（xs/ys）、圖片與遮罩的交界（seam）、底圖與遮罩各自的中心（mid） */
export type SnapLines = { cw: number; ch: number; xs: number[]; ys: number[]; seamXs: number[]; seamYs: number[]; midXs: number[]; midYs: number[] };
export type Guide = { x?: number; y?: number };
export type Held = { x: string | null; y: string | null };

/** 這個位置上「現在剛好對齊」的每一條線（中線精準吸附；邊只留給次像素捨入） */
export function guidesAt(o: SnapLines, cx: number, cy: number, bw: number, bh: number, edgeOnly = false): Guide[] {
  const EPS_C = 0.75, EPS_E = 0.6, out: Guide[] = [];
  const L = cx - bw / 2, R = cx + bw / 2, T = cy - bh / 2, B = cy + bh / 2;
  const xs = [0, o.cw, ...o.seamXs, ...(edgeOnly ? [] : o.xs)], ys = [0, o.ch, ...o.seamYs, ...(edgeOnly ? [] : o.ys)];
  if (!edgeOnly && Math.abs(cx - o.cw / 2) < EPS_C) out.push({ x: o.cw / 2 });
  if (!edgeOnly && Math.abs(cy - o.ch / 2) < EPS_C) out.push({ y: o.ch / 2 });
  if (!edgeOnly) {
    for (const v of o.midXs) if (Math.abs(cx - v) < EPS_C) out.push({ x: v });
    for (const v of o.midYs) if (Math.abs(cy - v) < EPS_C) out.push({ y: v });
  }
  for (const v of xs) {
    if (Math.abs(L - v) < EPS_E || Math.abs(R - v) < EPS_E) out.push({ x: v });
    else if (!edgeOnly && o.seamXs.includes(v) && Math.abs(cx - v) < EPS_C) out.push({ x: v });
  }
  for (const v of ys) {
    if (Math.abs(T - v) < EPS_E || Math.abs(B - v) < EPS_E) out.push({ y: v });
    else if (!edgeOnly && o.seamYs.includes(v) && Math.abs(cy - v) < EPS_C) out.push({ y: v });
  }
  // 同一條線可能被多個來源推進來（例如畫布邊界剛好也是交界）
  const seen = new Set<string>();
  return out.filter(g => { const k = (g.x !== undefined ? 'x' : 'y') + Math.round((g.x !== undefined ? g.x : g.y!) * 10); if (seen.has(k)) return false; seen.add(k); return true; });
}

/** 拖動：(cx, cy) 是中心，回傳吸附後的中心。中心線只跟中心配對；取最近的一條；貼住後要拖遠一點才放開 */
export function snapMove(o: SnapLines, cx: number, cy: number, ext: Extent, reach: number, held: Held | null, edgeOnly = false) {
  const hold: Held = { x: null, y: null };
  const axis = (which: 'x' | 'y', c0: number, lo: number, hi: number, centre: number, edges: number[], seams: number[], mids: number[]) => {
    const cands: SnapCandidate[] = [], mid = c0 + (lo + hi) / 2;
    if (!edgeOnly) { cands.push(snapCandidate('c', centre, mid)); for (const v of [...seams, ...mids]) cands.push(snapCandidate('c', v, mid)); }
    for (const v of [...edges, ...seams]) cands.push(snapCandidate('a', v, c0 + lo), snapCandidate('b', v, c0 + hi));
    const pick = chooseSnap(cands, reach, held?.[which]);
    hold[which] = pick?.key ?? null;
    return pick?.d ?? 0;
  };
  const x = cx + axis('x', cx, ext.l, ext.r, o.cw / 2, [0, o.cw, ...(edgeOnly ? [] : o.xs)], o.seamXs, o.midXs);
  const y = cy + axis('y', cy, ext.t, ext.b, o.ch / 2, [0, o.ch, ...(edgeOnly ? [] : o.ys)], o.seamYs, o.midYs);
  return { x, y, hold, guides: guidesAt(o, x + (ext.l + ext.r) / 2, y + (ext.t + ext.b) / 2, ext.r - ext.l, ext.b - ext.t, edgeOnly) };
}

/** 兩指縮放：找一個倍率讓外框的某一邊剛好貼在線上（xs/ys＝畫布外緣，加上同心物件的四邊） */
export function snapScale(k: number, cx: number, cy: number, ext: Extent, xs: number[], ys: number[], perCss: number): { k: number; guides: Guide[] } {
  if (ext.r - ext.l < 1 || ext.b - ext.t < 1) return { k, guides: [] };
  const reach = Math.max(0.75, perCss * 4), eps = Math.max(0.35, perCss * 0.75);
  let best: { k: number; delta: number } | null = null;
  // 邊在 c + e×k：哪一個 k 讓這條邊剛好落在線上；一樣近時先列的優先
  const push = (c: number, v: number, e: number) => {
    if (Math.abs(e) < 1e-6) return;
    const cand = (v - c) / e, delta = Math.abs(cand - k) * Math.abs(e);
    if (cand > 0.05 && cand <= 8 && delta < reach && (!best || delta < best.delta)) best = { k: cand, delta };
  };
  for (const v of xs) { push(cx, v, ext.l); push(cx, v, ext.r); }
  for (const v of ys) { push(cy, v, ext.t); push(cy, v, ext.b); }
  if (!best) return { k, guides: [] };
  const to = (best as { k: number }).k, guides: Guide[] = [];
  for (const v of xs) if (Math.min(Math.abs(cx + ext.l * to - v), Math.abs(cx + ext.r * to - v)) < eps) guides.push({ x: v });
  for (const v of ys) if (Math.min(Math.abs(cy + ext.t * to - v), Math.abs(cy + ext.b * to - v)) < eps) guides.push({ y: v });
  return { k: to, guides };
}
