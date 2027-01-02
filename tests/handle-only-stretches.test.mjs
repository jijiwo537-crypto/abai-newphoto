/* 拉四邊的長條只擠壓、不移動：看得見的對邊釘住。真的在手機上拉在 utils/nativeQACrosspage 的 crossHandleOnly */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
const r = await build({ entryPoints: ['utils/objectGrip.ts'], bundle: true, write: false, format: 'esm', logLevel: 'error' });
const { gripSide, sideInk, lateFinger } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
const base = { kind: 'side', cx: 200, cy: 150, w: 120, h: 90, rot: 0, min: 10, cell: 0, square: false, fx: 0, fy: 0, xs: [], ys: [], reach: 4 };
/* 看得見的對邊、拉的那邊在哪（沿著拉的方向） */
const edges = (g, o, ink) => { const a = g.rot * Math.PI / 180, wide = 'lr'.includes(g.side), d = 'rb'.includes(g.side) ? 1 : -1, u = wide ? [Math.cos(a), Math.sin(a)] : [-Math.sin(a), Math.cos(a)], i = ink(o.w, o.h), q = wide ? o.w : o.h, lo = (wide ? i.x : i.y) - q / 2, hi = lo + (wide ? i.w : i.h), at = v => (o.cx * u[0] + o.cy * u[1] + v); return d > 0 ? [at(lo), at(hi)] : [at(hi), at(lo)]; };
const looks = { '照片': (w, h) => ({ x: 0, y: 0, w, h }), '經典愛心': (w, h) => ({ x: w * .1324, y: h * .2362, w: w * .7352, h: h * .7138 }), '六角形': (w, h) => ({ x: w * .067, y: 0, w: w * .866, h }), '描邊固定粗': (w, h) => ({ x: -5, y: -5, w: w + 10, h: h + 10 }) };
test('四邊、各種外形、各種角度：對邊一動也不動，拉的那邊剛好跟著手指', () => {
  for (const [name, ink] of Object.entries(looks)) for (const side of 'trbl') for (const rot of [0, 33, -120]) for (const pull of [-25, 18, 60]) {
    const g = { ...base, side, rot, ...sideInk(side, base.w, base.h, ink) }, a = rot * Math.PI / 180, s = 'rb'.includes(side) ? 1 : -1, u = 'lr'.includes(side) ? [Math.cos(a), Math.sin(a)] : [-Math.sin(a), Math.cos(a)];
    const was = edges(g, g, ink), now = edges(g, gripSide(g, u[0] * pull * s, u[1] * pull * s, false), ink);
    assert.ok(Math.abs(now[0] - was[0]) < .02, `${name} ${side} ${rot}：對邊動了 ${now[0] - was[0]}`); assert.ok(Math.abs(now[1] - was[1] - pull * s) < .02, `${name} ${side} ${rot}：拉的那邊沒跟手`);
  }
});
test('套了形狀的照片：看得見的正方形不會只移動不變形', () => {
  for (const side of 'rl') { const g = { ...base, side, w: 200, h: 90, round: 90 }, ink = (w, h) => { const s = Math.min(w, h); return { x: (w - s) / 2, y: (h - s) / 2, w: s, h: s }; }, was = edges(g, g, ink); for (const x of [-150, -80, 40]) assert.ok(Math.abs(edges(g, gripSide(g, x, 0, false), ink)[0] - was[0]) < .001); }
});
test('對齊線比的是看得見的那一邊，貼上去時對邊不動', () => {
  const ink = looks['經典愛心'], g = { ...base, side: 'r', xs: [300], ...sideInk('r', 120, 90, ink) }, was = edges(g, g, ink), d = 300 - was[1] - 2, o = gripSide(g, d, 0, true), now = edges(g, o, ink);
  assert.equal(o.guides.length, 1); assert.ok(Math.abs(now[1] - 300) < .001); assert.ok(Math.abs(now[0] - was[0]) < .001);
});
test('兩種拼圖的網頁那段都用同一支算式，沒有各算各的', () => {
  for (const f of ['components/GridLayoutTool.tsx', 'components/CollageTool.tsx']) { const s = readFileSync(f, 'utf8'); assert.match(s, /gripSide\(/); assert.doesNotMatch(s, /const geometryAt/); assert.ok(s.match(/lateFinger\(e\)/g).length >= 1); }
  assert.match(readFileSync('components/GridLayoutTool.tsx', 'utf8'), /else if \(onHandle\.current\) return;/); assert.match(readFileSync('components/CollageTool.tsx', 'utf8'), /if \(objStretchRef\.current\) \{ e\.stopPropagation\(\); return; \}/);
  assert.ok(lateFinger({ pointerType: 'touch', isPrimary: false })); assert.ok(!lateFinger({ pointerType: 'touch', isPrimary: true })); assert.ok(!lateFinger({ pointerType: 'mouse', isPrimary: false }));
});
