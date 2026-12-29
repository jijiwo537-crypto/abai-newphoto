/* 跨頁拼圖切換比例的動畫：拆成的圖層第一格＝切換前的畫面、最後一格＝切換後的畫面、途中不露縫（cross-ratio.cjs 會跑每一種作品） */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../styles.css';
import { GridLayoutTool } from '../../../components/GridLayoutTool';
import { paintCross, CROSS_RIDE_MS, type CrossNode } from '../../../utils/crossRatio';
const name = new URLSearchParams(location.search).get('case') || 'photos', W = 300, H = 400;
const pic = (i: number, w = 1200, h = 1600) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, d = g.createLinearGradient(0, 0, w, h); d.addColorStop(0, ['#ba4c38', '#3870ba', '#389e70', '#a07c2c'][i % 4]); d.addColorStop(1, ['#4c2018', '#183050', '#0c4030', '#403010'][i % 4]); g.fillStyle = d; g.fillRect(0, 0, w, h); g.strokeStyle = '#ddd'; g.lineWidth = 14; for (let x = 0; x < w; x += 150) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } g.beginPath(); g.arc(w / 2, h / 2, w / 4, 0, 7); g.fillStyle = '#eee'; g.fill(); return c.toDataURL('image/png'); };
const cell = (i: number, more = {}) => ({ id: `c${i}`, url: pic(i), zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, naturalWidth: 1200, naturalHeight: 1600, ...more });
const float = (id: string, x: number, y: number, w: number, h: number, more = {}) => ({ id, src: pic(id.charCodeAt(0)), x, y, width: w, height: h, scale: 1, rotation: 0, opacity: 100, naturalWidth: 1200, naturalHeight: 1600, ...more });
const lay = (images: any[], templateIndex: number, more: any = {}) => ({ id: 'L', images, templateIndex, t: { x: 0, y: 0, scale: 1 }, gap: 0, radius: 0, z: 0, ...more });
const page = (id: string, bgColor: string, layouts: any[] = [], more = {}) => ({ id, bgColor, layouts, ...more });
const M = '#ff00ff', cases: Record<string, any> = {
  photos: { pages: [page('p1', '#f4efe6'), page('p2', '#20343c')], floatingImages: [float('a', 0, 0, 150, 200), float('b', 150, 0, 150, 200), float('c', 230, 230, 140, 120, { rotation: 17 }), { id: 't', src: '', text: '比例 Aa', x: 40, y: 150, width: 160, height: 50, scale: 1, rotation: 0, opacity: 100, color: '#ffffff' }, { id: 's', src: '', x: 330, y: 40, width: 80, height: 80, scale: 1, rotation: 0, opacity: 100, shape: 'star', shapeFilled: true, color: '#ffcc33' }] },
  /* 有造型的照片是畫布元素：電腦版 Chrome 會把它的框取到整數點（iPhone 是取到螢幕像素），所以只比框剛好是整數的那幾個比例 */
  styled: { pages: [page('p1', '#f4efe6'), page('p2', '#20343c')], floatingImages: [float('a', 0, 0, 150, 200), float('d', 30, 240, 120, 120, { imgShadow: 60, imgRadius: 20 }), float('e', 330, 60, 150, 200, { imgStrokeWidth: 6, imgStrokeColor: '#ffffff' })] },
  full: { full: true, pages: [page('p1', M, [lay([cell(0), cell(1), cell(2)], 0)])] },
  gap: { pages: [page('p1', '#f4efe6', [lay([cell(0), cell(1), cell(2)], 0, { gap: 10, radius: 14 })]), page('p2', '#20343c')] },
  turned: { pages: [page('p1', '#f4efe6', [lay([cell(0), cell(1, { rotation: 90, zoom: 1.4 }), cell(2, { rotation: 23, offsetX: .1, zoom: 1.5 })], 0, { gap: 10, radius: 14, t: { x: 10, y: -20, scale: .7, rot: 12 } })])] },
  empty: { pages: [page('p1', '#f4efe6', [lay([cell(0, { url: '' }), cell(1, { url: '' }), cell(2, { url: '' })], 0)])] },
  emptygap: { pages: [page('p1', '#f4efe6', [lay([cell(0, { url: '' }), cell(1), cell(2, { url: '' })], 0, { gap: 12, radius: 8 })])] },
  seamless: { full: true, pages: [page('p1', M, [lay([cell(0), cell(1), cell(2)], 0, { seamless: true, seamlessAmount: 60, gap: 6 })])] },
  dots: { pages: [page('p1', '#d2e8e1', [], { pattern: { type: 'dot', size: 60, gap: 10, color: '#ffffff', squash: 50 } }), page('p2', '#e8d2d8', [], { pattern: { type: 'heart', size: 60, gap: 10, color: '#ffffff', squash: 50 } })], floatingImages: [float('a', 60, 90, 150, 200)] },
  stripes: { pages: [page('p1', '#d2e8e1', [], { pattern: { type: 'stripe', stripeN: 12, stripeA: '#88bbcc', stripeB: '#ffffff', stripeDir: 'v' } })], floatingImages: [float('a', 60, 90, 150, 200)] },
};
const c = cases[name]; (window as any).__abaiQAFiles = () => [];
createRoot(document.getElementById('root')!).render(<GridLayoutTool onHome={() => {}} initialState={{ coordinateVersion: 2, pageWidth: W, selectedRatio: '3:4', isLandscape: false, floatingImages: [], ...c } as any} />);
const w = window as any; let seen: any = null;
w.__abaiCrossRidePeek = (v: any) => { const s = document.createElement('canvas'); if (v.sheet) { s.width = v.sheet.canvas.width; s.height = v.sheet.canvas.height; s.getContext('2d')!.drawImage(v.sheet.canvas, 0, 0); } seen = { ...v, sheet: { canvas: s, at: v.sheet?.at ?? [] } }; };
/* 假裝有原生：只回答「好了」。圖檔送不出去也沒關係，看的是拆出來的圖層 */
w.__crossReady = () => { const s = w.__abaiLayoutQA?.stage?.(); if (!s) return false; s.api = { ride: async (o: any) => ({ ok: true, ms: CROSS_RIDE_MS }), page: async () => ({ ok: true }), keep: async () => {}, lift: async () => ({ ok: false }), drop: async () => {}, stats: async () => ({}), watch: async () => {} }; return true; };
w.__crossSeen = () => seen && { a: seen.a, b: seen.b, sheet: [seen.sheet.canvas.width, seen.sheet.canvas.height] };
w.__crossWhy = () => w.__abaiCrossRideWhy; w.__crossClear = () => { seen = null; };
w.__crossFrame = (e: number) => { const D = devicePixelRatio, k = document.createElement('canvas'); k.width = Math.round(seen.b.w * D); k.height = Math.round(seen.b.h * D); const g = k.getContext('2d')!; g.fillStyle = '#070707'; g.fillRect(0, 0, k.width, k.height); paintCross(g, seen.plan.nodes as CrossNode[], e, D, seen.sheet); return k; };
const load = async (u: string) => { const i = new Image(); i.src = u; await i.decode(); return i; };
/** 跟真的截圖比（只比頁面那一塊）；差很多的點、連成一塊的地方 */
w.__crossCompare = async (shot: string, e: number) => {
  const stage = seen.stage as number[];
  const D = devicePixelRatio, k = w.__crossFrame(e) as HTMLCanvasElement, im = await load(shot), c = document.createElement('canvas'); c.width = k.width; c.height = k.height; const g = c.getContext('2d')!; g.drawImage(im, stage[0] * D, stage[1] * D, c.width, c.height, 0, 0, c.width, c.height);
  const s = e ? seen.b.strip : seen.a.strip, x0 = Math.max(0, Math.round(s[0] * D)), y0 = Math.max(0, Math.round(s[1] * D)), x1 = Math.min(c.width, Math.round((s[0] + s[2]) * D)), y1 = Math.min(c.height, Math.round((s[1] + s[3]) * D)), ww = x1 - x0, hh = y1 - y0;
  const p = g.getImageData(x0, y0, ww, hh).data, q = k.getContext('2d')!.getImageData(x0, y0, ww, hh).data, bad = new Uint8Array(ww * hh); let far = 0;
  for (let i = 0; i < bad.length; i++) { const v = Math.max(Math.abs(p[i * 4] - q[i * 4]), Math.abs(p[i * 4 + 1] - q[i * 4 + 1]), Math.abs(p[i * 4 + 2] - q[i * 4 + 2])); if (v > 40) { bad[i] = 1; far++; } }
  let blocks = 0, at = ''; for (let y = 0; y + 6 <= hh; y += 6) for (let x = 0; x + 6 <= ww; x += 6) { let n = 0; for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) n += bad[(y + j) * ww + x + i]; if (n > 20) { blocks++; at ||= `${((x + x0) / D).toFixed(0)},${((y + y0) / D).toFixed(0)}`; } }
  return { far: +(far / bad.length * 100).toFixed(2), blocks, at, mine: k.toDataURL(), real: c.toDataURL() };
};
/** 照片鋪滿的作品：途中任何一格都不能看到洋紅色的頁面底 */
w.__crossGaps = () => { let bad = 0; const where: string[] = []; if (!c.full) return { bad, where }; const D = devicePixelRatio;
  for (let i = 0; i <= 24; i++) { const e = 1 - Math.pow(1 - i / 24, 3), k = w.__crossFrame(e) as HTMLCanvasElement, d = k.getContext('2d')!.getImageData(0, 0, k.width, k.height).data; let n = 0, at = 0; const mix = (p: number[], q: number[]) => p.map((v, m) => (v + (q[m] - v) * e) * D), t = mix(seen.a.things[0].place, seen.b.things[0].place), s = mix(seen.a.strip, seen.b.strip), on = (m: number) => { const f = (o: any) => Math.abs(m < 2 ? o.things[0].place[m] - o.strip[m] : o.things[0].place[m - 2] + o.things[0].place[m] - o.strip[m - 2] - o.strip[m]) < .5; return f(seen.a) && f(seen.b); };
    /* 佈局自己的範圍裡（貼著頁面邊的那幾邊連最外一排也算，其他邊讓一個半像素） */ const L = t[0] + (on(0) ? .5 : 1.5), T = t[1] + (on(1) ? .5 : 1.5), R = t[0] + t[2] - (on(2) ? .5 : 1.5), B = t[1] + t[3] - (on(3) ? .5 : 1.5); void s;
    for (let j = 0; j < d.length; j += 4) { const px = j / 4 % k.width, py = Math.floor(j / 4 / k.width); if (px < L || px + 1 > R || py < T || py + 1 > B) continue; if (d[j] - d[j + 1] > 60 && d[j + 2] - d[j + 1] > 60 && d[j] > 90) { n++; at = j / 4; } } if (n > 4) { bad++; if (where.length < 3) where.push(`${i}:${n} 點 ${(at % k.width / D).toFixed(1)},${(Math.floor(at / k.width) / D).toFixed(1)}`); } k.width = 1; } return { bad, where }; };
