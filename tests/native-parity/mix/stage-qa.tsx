/* 真的跨頁拼圖作品：選中的東西拆成「下面、本身、上面每一層」交給原生合成，要跟網頁移動完之後的樣子一樣（run.cjs 會跑） */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../styles.css';
import { GridLayoutTool } from '../../../components/GridLayoutTool';
const pic = (i: number, w = 900, h = 1200) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!, d = g.createLinearGradient(0, 0, w, h); d.addColorStop(0, ['#ba4c38', '#3870ba', '#389e70', '#a07c2c'][i % 4]); d.addColorStop(1, ['#f0c8a0', '#183050', '#d0f0c0', '#403010'][i % 4]); g.fillStyle = d; g.fillRect(0, 0, w, h); g.strokeStyle = '#ddd'; g.lineWidth = 14; for (let x = 0; x < w; x += 110) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 60, h); g.stroke(); } g.beginPath(); g.arc(w / 2, h / 2, w / 4, 0, 7); g.fillStyle = i % 2 ? '#222' : '#eee'; g.fill(); return c.toDataURL('image/png'); };
const photo = (id: string, n: number, x: number, y: number, w: number, h: number, more = {}) => ({ id, src: pic(n), x, y, width: w, height: h, scale: 1, rotation: 0, opacity: 100, naturalWidth: 900, naturalHeight: 1200, ...more });
const glass = (id: string, shape: string, x: number, y: number, w: number, h: number, more = {}) => ({ id, src: '', shape, shapeFilled: true, color: '#fff', x, y, width: w, height: h, scale: 1, rotation: 0, opacity: 100, ...more });
const word = (id: string, x: number, y: number) => ({ id, src: '', text: '玻璃 Aa', x, y, width: 150, height: 50, scale: 1, rotation: 0, opacity: 100, color: '#ffffff' });
const cell = (i: number) => ({ id: `c${i}`, url: pic(i), zoom: 1.3, offsetX: 0, offsetY: 0, rotation: 0, naturalWidth: 900, naturalHeight: 1200 });
const lay = { id: 'L', images: [cell(0), cell(1), cell(2)], templateIndex: 0, t: { x: 0, y: 0, scale: .8 }, gap: 8, radius: 12, z: 1 };
const page = (id: string, bgColor: string, layouts: any[] = []) => ({ id, bgColor, layouts }), two = [page('p1', '#f4efe6'), page('p2', '#20343c')], under = [photo('a', 0, 10, 20, 170, 230), photo('b', 1, 130, 190, 160, 190)];
/* pick 要選誰；at 點哪裡（整排頁面的座標）；cell 選佈局裡第幾格 */
const cases: Record<string, any> = {
  '拖毛玻璃，上面有字': { pages: two, floatingImages: [...under, glass('X', 'mask-frost', 60, 120, 170, 160), word('t', 90, 170)], pick: 'X', at: [75, 140], pinch: [1.18, 14] },
  '拖馬賽克': { pages: two, floatingImages: [...under, glass('X', 'mask-mosaic', 60, 120, 170, 150, { maskCells: 13 })], pick: 'X', at: [140, 200], pinch: [.8, 0] },
  '拖半透明玻璃磚，跨到下一頁': { pages: two, floatingImages: [...under, glass('X', 'mask-bricks', 200, 120, 170, 150, { opacity: 70, rotation: 9 })], pick: 'X', at: [250, 200], pinch: [1.1, 20] },
  '拖負片，上面還有毛玻璃': { pages: two, floatingImages: [...under, glass('X', 'mask-negative', 60, 120, 170, 150), glass('g', 'mask-frost', 130, 210, 120, 120)], pick: 'X', at: [80, 150], pinch: [1.1, -8] },
  '拖色彩增值照片（帶影子），上面有馬賽克': { pages: two, floatingImages: [...under, photo('X', 2, 70, 90, 150, 170, { imgBlend: 'multiply', imgShadow: 60 }), glass('g', 'mask-mosaic', 150, 170, 120, 120), word('t', 40, 300)], pick: 'X', at: [90, 130] },
  '拖半透明覆蓋照片': { pages: two, floatingImages: [...under, photo('X', 3, 70, 90, 150, 170, { imgBlend: 'overlay', opacity: 60, imgRadius: 20 })], pick: 'X', at: [120, 130] },
  '拖普通照片，上面有毛玻璃、混合照片、字': { pages: two, floatingImages: [photo('X', 0, 30, 60, 170, 200), glass('g', 'mask-frost', 120, 150, 130, 130), photo('m', 1, 150, 40, 110, 130, { imgBlend: 'difference' }), word('t', 60, 290)], pick: 'X', at: [60, 100] },
  '拖佈局，上面有毛玻璃': { pages: [page('p1', '#f4efe6', [lay]), two[1]], floatingImages: [photo('a', 0, 10, 20, 100, 130), glass('g', 'mask-frost', 100, 120, 130, 130)], pick: 'L', at: [60, 320], still: true },
  '格子裡的照片，上面有玻璃磚': { pages: [page('p1', '#f4efe6', [lay]), two[1]], floatingImages: [photo('a', 0, 10, 20, 100, 130), glass('g', 'mask-bricks', 100, 120, 130, 130)], pick: 'L', cell: 0, at: [60, 320], still: true },
};
const name = new URLSearchParams(location.search).get('case') || Object.keys(cases)[0], c = cases[name], w = window as any; w.__abaiQAFiles = () => []; w.__names = Object.keys(cases);
if (c) createRoot(document.getElementById('root')!).render(<GridLayoutTool onHome={() => {}} initialState={{ coordinateVersion: 2, pageWidth: 300, selectedRatio: '3:4', isLandscape: false, ...c } as any} />);
const b64 = (k: HTMLCanvasElement) => { const d = k.getContext('2d')!.getImageData(0, 0, k.width, k.height).data; let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); return btoa(s); };
w.__ready = () => !!w.__abaiLayoutQA?.stage?.() && !!document.querySelector('[data-page-id]');
w.__spot = () => { const r = document.querySelector('[data-page-id]')!.getBoundingClientRect(), k = r.width / w.__abaiLayoutQA.previewW, q = w.__abaiLayoutQA.previewW / 300; return [r.left + c.at[0] * k * q, r.top + c.at[1] * k * q]; };
w.__cell = () => { if (c.cell !== undefined) w.__abaiLayoutQA.selectCell(c.pick, c.cell); };
w.__why = () => { const v = w.__abaiLayoutQA.stage().host.lift(); return typeof v === 'string' ? v : v.id === c.pick || c.cell !== undefined && v.id.startsWith('cell|') ? '' : `選到 ${v.id}`; };
w.__run = async () => {
  const st = w.__abaiLayoutQA.stage(), host = st.host, v = host.lift(), D = devicePixelRatio, s = v.k * D, q = st.region(v, D, st.skirt(v, D)), o = v.config, out: any[] = [], [X, Y, W, H] = q.px;
  const layers = st.stack(v, q, s); if (typeof layers === 'string') return [{ name, error: layers }];
  const raw = (k: HTMLCanvasElement, at: number[], blend = 'normal') => ({ raw: b64(k), w: k.width, h: k.height, at, blend }), part = (side: string) => host.part(v.id, side, q.x, q.y, q.w, q.h, s) as HTMLCanvasElement;
  const below = raw(part('below'), [0, 0, W, H]), up = layers.map((l: any) => l.canvas ? raw(l.canvas, l.at, l.blend) : l), full = () => { const k = host.capture(q.x, q.y, q.w, q.h, s) as HTMLCanvasElement; return b64(k); };
  const a = { x: o.cx - o.w / 2, y: o.cy - o.h / 2 }, pad = Math.ceil(Math.max(o.w, o.h) * s * .8 + 30), bx = Math.floor(a.x * s - pad), by = Math.floor(a.y * s - pad), bw = Math.ceil(o.w * s + pad * 2), bh = Math.ceil(o.h * s + pad * 2);
  const mine = v.mix.glass ? null : host.part(v.id, 'object', bx / s, by / s, bw / s, bh / s, s), mask = o.cell ? raw(part('mask'), [0, 0, W, H]) : undefined, me = (cx: number, cy: number, w2: number, h2: number, rot: number) => v.mix.glass ? { glass: v.mix.glass, pose: [cx * s - X, cy * s - Y, w2 * s, h2 * s, rot] } : { ...raw(mine, [bx - X + Math.round((cx - o.cx) * s), by - Y + Math.round((cy - o.cy) * s), bw, bh], v.mix.blend), mask };
  const put = (n: string, m: any) => out.push({ name: `${name}（${n}）`, W, H, items: [below, m, ...up], want: full() });
  put('原位', me(o.cx, o.cy, o.w, o.h, o.rot)); if (c.still) return out;
  const wait = () => new Promise(r => setTimeout(r, 700)), now = () => { const f = w.__abaiLayoutQA.floats().find((z: any) => z.id === c.pick); return me(f.x + f.width / 2, f.y + f.height / 2, f.width * f.scale, f.height * f.scale, f.rotation); };
  host.dropped({ mode: 'drag', cx: o.cx + 41 / s, cy: o.cy + 77 / s, k: 1, rot: o.rot, w: o.w, h: o.h }, v.id); await wait(); put('移動後', now());
  if (c.pinch) { const f = w.__abaiLayoutQA.floats().find((z: any) => z.id === c.pick); host.dropped({ mode: 'pinch', cx: f.x + f.width / 2, cy: f.y + f.height / 2, k: c.pinch[0], rot: o.rot + c.pinch[1], w: o.w * c.pinch[0], h: o.h * c.pinch[0] }, v.id); await wait(); put('縮放旋轉後', now()); }
  return out;
};
