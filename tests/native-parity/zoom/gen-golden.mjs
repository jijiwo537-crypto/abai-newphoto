/* 照片縮放手感的標準答案：網頁 utils/photoZoom.ts 跑固定亂數的手指，原生 ABAIPhotoZoom.swift 照同樣的輸入走，逐格比對。
   用法：OUT=資料夾 node tests/native-parity/zoom/gen-golden.mjs */
import { build } from 'esbuild';
import fs from 'node:fs';
const out = process.env.OUT || 'tests/native-parity/zoom/out'; fs.mkdirSync(out, { recursive: true });
const r = await build({ stdin: { contents: "export * from './utils/photoZoom'", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, platform: 'neutral' });
const m = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
let seed = 1228; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = (a, b) => a + rnd() * (b - a), seen = {}; let min = 9;
const runs = Array.from({ length: 300 }, () => {
  const w = R(300, 440), h = R(300, 620), a = R(.4, 2.4), f = Math.min((w - 32) / a, h - 32), box = { w, h, pw: f * a, ph: f, ox: R(-4, 4), oy: R(-40, 4) }, z = new m.PhotoZoom(); z.box = box; z.max = 5;
  let t = 1, p = []; const steps = [];
  const put = (op, dt = 0) => { if (op === 'f') z.fingers(p, t); else if (op === 'm') z.move(p, t); else z.step(dt); seen[z.mode] = (seen[z.mode] || 0) + 1; min = Math.min(min, z.cam.k); steps.push({ op, t, dt, p: p.map(q => [q.x, q.y]), k: z.cam.k, tx: z.cam.tx, ty: z.cam.ty, mode: z.mode }); };
  for (let g = 0; g < 8; g++) {
    const kind = Math.floor(R(0, 4)), v = { x: R(-900, 900), y: R(-900, 900) }, s = R(-900, 900);
    if (kind === 3) { const q = { x: R(-w / 3, w / 3), y: R(-h / 3, h / 3) }; for (let i = 0; i < 2; i++) { p = [q]; put('f'); t += .06; p = []; put('f'); t += .1; } }
    else {
      p = [{ x: R(-w / 3, w / 3), y: R(-h / 3, h / 3) }]; put('f');
      if (kind !== 1) { t += .01; p = [...p, { x: R(-w / 3, w / 3), y: R(-h / 3, h / 3) }]; put('f'); }
      for (let i = 0, n = Math.floor(R(3, 40)); i < n; i++) { t += 1 / 120; const d = [1, -1]; p = p.map((q, j) => ({ x: q.x + (v.x * .4 + s * d[j] * .7) / 120, y: q.y + (v.y * .4 + s * d[j] * .7) / 120 })); put('m'); }
      if (p.length > 1 && rnd() < .5) { p = [p[0]]; put('f'); for (let i = 0; i < 12; i++) { t += 1 / 120; p = [{ x: p[0].x + v.x / 120, y: p[0].y + v.y / 120 }]; put('m'); } }
      if (rnd() < .2) t += .1;
      p = []; put('f');
    }
    for (let i = 0, n = Math.floor(R(2, 90)); i < n; i++) { const dt = rnd() < .8 ? 1 / 120 : R(.004, .04); t += dt; put('s', dt); }
  }
  return { box, steps };
});
for (const k of ['idle', 'pinch', 'wait', 'pan', 'settle', 'fling']) if (!(seen[k] > 200)) throw Error(`亂數沒有涵蓋到 ${k}`);
fs.writeFileSync(`${out}/zoom.json`, JSON.stringify(runs));
console.log(`縮放標準答案：${runs.flatMap(r => r.steps).length} 格`, seen, `最小倍率 ${min.toFixed(2)}`);
