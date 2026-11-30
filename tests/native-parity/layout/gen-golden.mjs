/* 創意拼圖版面的標準答案：直接跑 App 的 utils/creativePhotoLayout（不需要瀏覽器）。
   輸出 OUT/layout.json：每個張數 × 每個版面 × 幾種畫布比例的格子、各排列方式、裁切、點陣邊界、點擊判斷。 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const tmp = path.join(root, '.qa-tmp', 'layoutbundle-test.mjs');
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [path.join(root, 'utils/creativePhotoLayout.ts'), path.join(root, 'utils/scenePixelGrid.ts'), path.join(root, 'utils/collageGeometry.ts'), '--bundle', '--format=esm', '--platform=browser', `--outdir=${path.join(root, '.qa-tmp', 'layoutbundle')}`, '--log-level=error']);
const L = await import(pathToFileURL(path.join(root, '.qa-tmp/layoutbundle/creativePhotoLayout.js')).href);
const G = await import(pathToFileURL(path.join(root, '.qa-tmp/layoutbundle/scenePixelGrid.js')).href);
const CG = await import(pathToFileURL(path.join(root, '.qa-tmp/layoutbundle/collageGeometry.js')).href);
const OUT = process.env.OUT || path.join(root, 'tests/native-parity/layout/out');
fs.mkdirSync(OUT, { recursive: true });
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const sizes = [[1, 1], [1080, 1350], [1350, 1080], [2048, 2048], [777.5, 1234.25]];
const rects = [];
for (let n = 1; n <= 10; n++) {
  const ts = L.photoTemplates(n);
  for (let t = 0; t < ts.length; t++) for (const [w, h] of sizes) {
    const region = { photos: Array.from({ length: n }, () => ({ src: 'x', width: 1, height: 1 })), arrangement: 'grid', landscape: false, templateIndex: t };
    rects.push({ n, t, w, h, out: L.regionRects(region, w, h) });
  }
}
for (let n = 1; n <= 9; n++) for (const a of ['grid', 'horizontal', 'vertical', 'feature'])
  rects.push({ n, arrangement: a, w: 1, h: 1, out: L.regionRects({ photos: Array.from({ length: n }, () => ({ src: 'x', width: 1, height: 1 })), arrangement: a, landscape: false }) });
const crops = [];
for (let i = 0; i < 400; i++) {
  const photo = { src: 'x', width: Math.round(500 + rnd() * 7000), height: Math.round(500 + rnd() * 7000), zoom: i % 5 ? 1 + rnd() * 9 - 1 : undefined, offsetX: i % 3 ? rnd() * 2 - 1 : undefined, offsetY: i % 4 ? rnd() * 2 - 1 : undefined };
  const w = 50 + rnd() * 2000, h = 50 + rnd() * 2000;
  crops.push({ photo, w, h, out: L.photoCrop(photo, w, h) });
}
const edges = []; for (let i = 0; i < 400; i++) { const e = rnd() * 4000 - 100, s = rnd() * 4, t = rnd() * 50 - 25; edges.push({ e, s, t, out: G.scenePixelEdge(e, s, t) }); }
edges.push(...[0.5, 1.5, -0.5, 2.4999999, 2.5, 3.5].map(e => ({ e, s: 1, t: 0, out: G.scenePixelEdge(e) })));
const hits = []; for (let i = 0; i < 300; i++) { const n = 2 + (i % 9), ts = L.photoTemplates(n), t = i % ts.length; const r = L.regionRects({ photos: Array.from({ length: n }, () => ({ src: 'x', width: 1, height: 1 })), arrangement: 'grid', templateIndex: t }, 1080, 1350); const x = rnd() * 1.1 - 0.05, y = rnd() * 1.1 - 0.05; hits.push({ n, t, x, y, out: L.photoRegionHit(r, x, y) }); }
/* 小數一律寫成字串：iOS 的 JSONSerialization 讀某些小數不保證取到最接近的值（差最後一位），Swift 端用 Double(String) 才精確 */
const geo = [];
for (const layout of ['mask-bottom', 'mask-top', 'mask-left', 'mask-right', 'mask-around', 'image-full'])
  for (const ratio of [undefined, '1:1', '3:4', '4:3', '9:16', '16:9', '4:5'])
    for (let k = 0; k < 6; k++) { const bw = Math.round(300 + rnd() * 5000), bh = Math.round(300 + rnd() * 5000), ms = k === 0 ? 0.5 : k === 1 ? 0.6 : rnd() * 1.3; geo.push({ layout, ratio: ratio ?? null, bw, bh, ms, out: CG.layoutGeometry(layout, bw, bh, ms, ratio) }); }
const masks = [];
for (let i = 0; i < 200; i++) { const t = i % 4 === 0 ? null : { x: rnd() * 500 - 250, y: rnd() * 500 - 250, w: 300 + rnd() * 3000, h: 300 + rnd() * 3000, frameW: 200 + rnd() * 2000, frameH: 200 + rnd() * 2000 }; const iw = 200 + rnd() * 5000, ih = 200 + rnd() * 5000, fw = 100 + rnd() * 3000, fh = 100 + rnd() * 3000; masks.push({ t, iw, ih, fw, fh, out: CG.resolveMaskPhotoTransform(t, iw, ih, fw, fh) }); }
fs.writeFileSync(path.join(OUT, 'layout.json'), JSON.stringify({ rects, crops, edges, hits, geo, masks }, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? String(v) : v));
console.log(`版面標準答案：格子 ${rects.length} 組、裁切 ${crops.length}、邊界 ${edges.length}、點擊 ${hits.length} → ${OUT}`);
