/* 編輯、美顏、仿色、藝術、點陣五頁共用的照片縮放手感（utils/photoZoom.ts）與點陣放大時的畫法（utils/dotZoomGL.ts） */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
const load = async f => { const r = await build({ entryPoints: [f], bundle: true, format: 'esm', write: false, platform: 'neutral' }); return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64')); };
const { PhotoZoom } = await load('utils/photoZoom.ts'), { dotAxis } = await load('utils/dotZoomGL.ts');
const make = () => { const z = new PhotoZoom(); z.box = { w: 390, h: 520, pw: 358, ph: 477, ox: 0, oy: -6 }; return z; };
const run = z => { let n = 0; while (z.step(1 / 120)) if (++n > 2000) throw Error('停不下來'); return n; };
const pinch = (z, a, b, n = 20) => { let t = 1; z.fingers([a[0], a[1]], t); for (let i = 1; i <= n; i++) { t += 1 / 60; z.move([0, 1].map(j => ({ x: a[j].x + (b[j].x - a[j].x) * i / n, y: a[j].y + (b[j].y - a[j].y) * i / n })), t); } z.fingers([], t + .01); };

test('縮小過頭有阻力，放手一定彈回剛好放滿、正中央', () => {
  const z = make(); let low = 9; const a = [{ x: -150, y: 0 }, { x: 150, y: 0 }], b = [{ x: -10, y: 40 }, { x: 10, y: 40 }];
  z.fingers(a, 1); for (let i = 1; i <= 30; i++) { z.move([0, 1].map(j => ({ x: a[j].x + (b[j].x - a[j].x) * i / 30, y: 40 * i / 30 })), 1 + i / 60); low = Math.min(low, z.cam.k); }
  assert.ok(low >= .65 && low < .75, `最小 ${low}`);
  z.fingers([], 2); assert.ok(run(z) < 90); assert.deepEqual(z.cam, { k: 1, tx: 0, ty: 0 });
});
test('兩指中間那一點跟著手指；照片的邊當下就不離開舞台', () => {
  const z = make(), a = [{ x: -40, y: 60 }, { x: 40, y: 100 }]; z.fingers(a, 1); const q = { x: 0, y: 80 }; let free = 0;
  for (let i = 1; i < 90; i++) { const m = { x: i / 3, y: 80 - i / 3 }, d = 1 + i / 30; z.move([{ x: m.x - 40 * d, y: m.y - 20 * d }, { x: m.x + 40 * d, y: m.y + 20 * d }], 1 + i / 60); const c = z.cam, l = z.legal(c);
    assert.ok(Math.abs(l.tx - c.tx) < 1e-9 && Math.abs(l.ty - c.ty) < 1e-9, '途中就在合法位置'); if (Math.hypot(c.tx + q.x * c.k - m.x, c.ty + q.y * c.k - m.y) < 1e-9) free++; }
  assert.ok(free > 45, `跟著手指的格數 ${free}`);
});
test('放手就停：拖動、兩指放大後放開，照片一點都不再動', () => {
  const z = make(); let t = 1; const a = [{ x: -40, y: 0 }, { x: 40, y: 0 }]; z.fingers(a, t); for (let i = 1; i <= 20; i++) { t += 1 / 120; z.move([{ x: -40 - i * 5, y: 0 }, { x: 40 + i * 5, y: 0 }], t); }
  const c0 = z.cam; z.fingers([a[0]], t); z.move([{ x: a[0].x + 3, y: 2 }], t + .01); assert.deepEqual(z.cam, c0, '先放一根、另一根微微抖動不會帶走照片'); z.fingers([], t + .02); assert.equal(z.busy, false); assert.deepEqual(z.cam, c0);
  z.fingers([{ x: 0, y: 0 }], t += 1); for (let i = 1; i <= 20; i++) { t += 1 / 120; z.move([{ x: i * 4, y: i * 3 }], t); } const c1 = z.cam; assert.ok(c1.tx - c0.tx > 60); z.fingers([], t); assert.equal(z.busy, false); assert.deepEqual(z.cam, c1);
});
test('拉過邊才彈回，0.4 秒內停好', () => { const z = make(); z.set({ k: 2, tx: 0, ty: 0 }); let t = 1; z.fingers([{ x: 0, y: 0 }], t); for (let i = 1; i <= 60; i++) { t += 1 / 120; z.move([{ x: i * 10, y: 0 }], t); } z.fingers([], t); assert.equal(z.busy, true); assert.ok(run(z) <= 48); assert.deepEqual(z.cam, z.legal(z.cam)); });
test('放大後放手：照片的邊不會離開舞台；超過上限會回到上限', () => {
  const z = make(); pinch(z, [{ x: 100, y: 200 }, { x: 110, y: 200 }], [{ x: -150, y: 0 }, { x: 180, y: 0 }]); assert.ok(z.cam.k > 5); run(z);
  assert.equal(z.cam.k, 5); const l = z.legal(z.cam); assert.ok(Math.abs(l.tx - z.cam.tx) < 1e-9 && Math.abs(l.ty - z.cam.ty) < 1e-9);
});
test('連點兩下不會放大；藝術效果放大後點兩下回原本大小', () => {
  const tap = (z, t) => { z.fingers([{ x: 50, y: 50 }], t); z.fingers([], t + .05); };
  for (const reset of [false, true]) {
    const z = make(); z.tapReset = reset; tap(z, 1); tap(z, 1.2); assert.equal(z.busy, false); assert.equal(z.cam.k, 1);
    z.set({ k: 2, tx: 0, ty: 0 }); tap(z, 3); tap(z, 3.2); run(z); assert.equal(z.cam.k, reset ? 1 : 2);
  }
});
test('沒放大時單指拖不會動照片', () => { const z = make(); z.fingers([{ x: 0, y: 0 }], 1); z.move([{ x: 80, y: 0 }], 1.1); z.fingers([], 1.2); assert.deepEqual(z.cam, { k: 1, tx: 0, ty: 0 }); });
test('原生那一份的常數跟網頁相同', () => {
  const s = fs.readFileSync('ios/App/App/ABAIPhotoZoom.swift', 'utf8'), t = fs.readFileSync('utils/photoZoom.ts', 'utf8');
  for (const v of ['26', '6']) assert.ok(s.includes(v) && t.includes(v));
});
test('點陣放大：每個像素被點蓋住的面積加起來＝點的大小', () => {
  const n = 200, out = new Float32Array(n * 4), at = i => 10.3 + i * 7.77, h = 1.9; dotAxis(out, n, 20, at, h); const sum = new Array(20).fill(0);
  for (let p = 0; p < n; p++) { sum[out[p * 4]] += out[p * 4 + 1]; if (out[p * 4 + 3]) sum[out[p * 4 + 2]] += out[p * 4 + 3]; }
  sum.forEach((v, i) => assert.ok(Math.abs(v - 2 * h) < 1e-4, `${i} ${v}`));
});
test('五頁都用同一套縮放，沒有各自一套', () => {
  for (const [f, w] of [['ImageEditor', 'ZoomStage'], ['ArtStudio', 'ZoomStage'], ['BeautyStudio', 'ZoomDriver'], ['ColorMatchStudio', 'ZoomDriver'], ['DotArtStudio', 'ZoomDriver']]) {
    const s = fs.readFileSync(`components/${f}.tsx`, 'utf8'); assert.ok(s.includes(w), f); assert.ok(!/from ['"]react-zoom-pan-pinch/.test(s), f);
  }
});
