/* 手勢規則的標準答案：網頁那份（utils/objectSnap、dragSnap、dragSpeed、pinchTransform）跑固定亂數，原生照同樣的輸入算，逐筆比對。
   用法：OUT=資料夾 node tests/native-parity/gesture/gen-golden.mjs */
import { build } from 'esbuild';
import fs from 'node:fs';
const out = process.env.OUT || 'tests/native-parity/gesture/out'; fs.mkdirSync(out, { recursive: true });
const r = await build({ stdin: { contents: "export * from './utils/objectSnap'; export { DragSpeed } from './utils/dragSpeed'; export { pinchRotation } from './utils/pinchTransform'; export { gripCorner, gripSide } from './utils/objectGrip';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, format: 'esm', write: false, platform: 'neutral' });
const m = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
let seed = 20261228; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = (a, b) => a + rnd() * (b - a), many = (n, f) => Array.from({ length: Math.floor(R(0, n + 1)) }, f);
const lines = () => { const cw = Math.round(R(600, 2400)), ch = Math.round(R(600, 2400)); return { cw, ch, xs: many(8, () => R(-100, cw + 100)), ys: many(8, () => R(-100, ch + 100)), seamXs: rnd() < .5 ? [cw / 2] : [], seamYs: rnd() < .5 ? [ch * .4] : [], midXs: many(2, () => R(0, cw)), midYs: many(2, () => R(0, ch)) }; };
const ext = () => { const w = R(20, 900), h = R(20, 900), dx = R(-15, 15), dy = R(-15, 15); return { l: dx - w / 2, r: dx + w / 2, t: dy - h / 2, b: dy + h / 2 }; };
/* 拖動：一連串小步（貼住、放開、換線的記憶才測得到），一半的起點故意放在線旁邊 */
const drags = Array.from({ length: 400 }, () => {
  const o = lines(), e = ext(), reach = R(.75, 16), edgeOnly = rnd() < .15; let held = null;
  let x = rnd() < .5 ? o.cw / 2 + R(-20, 20) : o.cw - e.r + R(-20, 20), y = rnd() < .5 ? -e.t + R(-20, 20) : R(0, o.ch);
  const steps = Array.from({ length: 40 }, () => { x += R(-6, 6); y += R(-6, 6); const s = m.snapMove(o, x, y, e, reach, held, edgeOnly); held = s.hold; return { x, y, ox: s.x, oy: s.y, g: s.guides }; });
  return { o, e, reach, edgeOnly, steps };
});
const scales = Array.from({ length: 6000 }, () => { const o = lines(), e = ext(), cx = R(0, o.cw), cy = R(0, o.ch), per = R(.2, 6), xs = [0, o.cw, ...o.xs], ys = [0, o.ch, ...o.ys];
  const near = rnd() < .7 ? (o.cw - cx) / e.r + R(-.03, .03) : R(.1, 6); return { k: near, cx, cy, e, xs, ys, per, out: m.snapScale(near, cx, cy, e, xs, ys, per) }; });
const turns = Array.from({ length: 6000 }, () => { const base = rnd() < .4 ? Math.round(R(0, 4)) * 90 : R(-200, 400), travel = R(-400, 400); return { base, travel, out: m.pinchRotation(base, travel) }; });
const speeds = Array.from({ length: 200 }, () => { const s = new m.DragSpeed(), two = rnd() < .5; let t = R(0, 1000), v = R(0, 900), p = [{ id: 1, x: 100, y: 100 }, ...(two ? [{ id: 2, x: 200, y: 200 }] : [])];
  return Array.from({ length: 80 }, () => { const dt = R(4, 20); t += dt; if (rnd() < .06) v = R(0, 900); p = p.map(q => ({ ...q, x: q.x + v * dt / 1000 * (q.id === 1 ? 1 : .3), y: q.y + R(-.3, .3) })); return { t, p: p.map(q => [q.x, q.y]), fast: s.add(t, p) }; }); });
/* 拉角落、拉四邊：一半的手指故意落在會貼到線的地方 */
const grips = Array.from({ length: 12000 }, (_, i) => { const o = lines(), xs = [0, o.cw, ...o.xs], ys = [0, o.ch, ...o.ys], a = R(0, 6.3), len = R(40, 900), reach = R(1, 14), snap = rnd() < .85;
  const g = i % 2 ? { kind: 'corner', px: R(0, o.cw), py: R(0, o.ch), kx: Math.cos(a) * len, ky: Math.sin(a) * len, d0: rnd() < .2 ? R(20, 600) : 0, kMin: R(.05, .8), kMax: R(1, 6), xs, ys, reach }
    : { kind: 'side', side: 'trbl'[Math.floor(R(0, 4))], cx: R(0, o.cw), cy: R(0, o.ch), w: R(30, 900), h: R(30, 900), rot: rnd() < .5 ? 0 : R(-180, 180), min: R(10, 60), cell: rnd() < .15 ? R(8, 60) : 0, square: rnd() < .1, fx: R(0, o.cw), fy: R(0, o.ch), xs, ys, reach };
  /* 看得見的範圍比外框小（愛心、六角形、套了形狀的照片）：留白跟著拉長 */
  if (i % 2 === 0 && rnd() < .5) Object.assign(g, rnd() < .25 ? { round: R(30, 500) } : { near: R(-6, 60), far: R(-6, 60), lean: R(-.05, .4), out: R(-.05, .4) });
  const x = i % 2 ? (rnd() < .5 ? xs[1] : g.px + g.kx) + R(-20, 20) : g.fx + R(-300, 300), y = i % 2 ? g.py + g.ky + R(-20, 20) : g.fy + R(-300, 300); const run = () => i % 2 ? m.gripCorner(g, x, y, snap) : m.gripSide(g, x, y, snap);
  if (rnd() < .6) { const q = i % 2 ? m.gripCorner(g, x, y, false) : m.gripSide(g, x, y, false), off = () => R(-1.4, 1.4) * reach; xs.push((i % 2 ? g.px + q.k * g.kx : q.cx + (g.side === 'l' ? -1 : 1) * q.w / 2) + off()); ys.push((i % 2 ? g.py + q.k * g.ky : q.cy + (g.side === 't' ? -1 : 1) * q.h / 2) + off()); }
  return { g, x, y, snap, out: run() }; });
if (grips.filter(c => c.out.guides.length).length < 800) throw Error('拉把手的亂數沒有涵蓋到吸附');
fs.writeFileSync(`${out}/gesture.json`, JSON.stringify({ drags, scales, turns, speeds, grips }));
const snapped = drags.flatMap(d => d.steps).filter(s => s.g.length).length;
if (snapped < 1000 || scales.filter(s => s.out.guides.length).length < 1000 || !speeds.flat().some(s => s.fast)) throw Error('亂數沒有涵蓋到吸附或快速移動');
console.log(`手勢標準答案：拖動 ${drags.length * 40} 步（吸附 ${snapped}）、縮放 ${scales.length}、旋轉 ${turns.length}、速度 ${speeds.length * 80}`);
