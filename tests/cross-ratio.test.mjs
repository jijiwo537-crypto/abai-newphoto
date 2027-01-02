/* 跨頁拼圖切換比例的動畫：位置、半路接著走、拆不開的情況（逐像素比對在 tests/native-parity/scene/cross-ratio.cjs） */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
const out = await build({ entryPoints: ['utils/crossRatio.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', logLevel: 'error' });
const { planCross, crossNow, packCross, CROSS_RIDE_CURVE } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const paint = { part: () => true, pattern: () => true }, base = { dpr: 3, seam: 1, seamColor: '#111', paint };
const look = (w, h, more = {}) => { const x = (390 - w) / 2, y = (500 - h) / 2, s = more.shift ?? 0; return { w: 390, h: 500, strip: [x, y, w * 2, h], pages: [{ id: 'p1', color: '#fff' }, { id: 'p2', color: '#eee' }], controls: { p1: [x + w / 2, y + h + 30] },
  things: [{ id: 'f', z: 60, place: [x + 10, y + 10, w / 2, w / 2], parts: [{ id: '物:f', place: [x + 10, y + 10, w / 2, w / 2], ink: [0, 0, 1, 1] }] }, { id: 'l', z: 59, place: [x, y, w, h], parts: [{ id: '照:l:0', place: [x - 20, y, w / 2 + 40, h], ink: [0, 0, 1, 1], cell: [x, y, w / 2 - 5 + s, h], radius: 10 }, { id: '照:l:1', place: [x + w / 2 + 5, y, w / 2 - 5, h], ink: [0, 0, 1, 1], cell: [x + w / 2 + 5, y, w / 2 - 5, h], radius: 10, color: '#121212' }] }] }; };
const find = (nodes, id) => { for (const n of nodes) { if (n.id === id) return n; const k = find(n.kids ?? [], id); if (k) return k; } return null; }, same = (a, b, eps = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test('曲線跟原本一樣：1-(1-t)³', () => {
  const [x1, y1, x2, y2] = CROSS_RIDE_CURVE, B = (p, q, u) => 3 * (1 - u) ** 2 * u * p + 3 * (1 - u) * u * u * q + u ** 3; for (let i = 0; i <= 50; i++) { const u = i / 50, t = B(x1, x2, u); assert.ok(Math.abs(B(y1, y2, u) - (1 - (1 - t) ** 3)) < 1e-9); }
});
test('頭尾就是切換前、切換後的位置；由下往上的順序照原本', () => {
  const a = look(300, 400), b = look(320, 320), p = planCross(a, b, base); assert.equal(typeof p, 'object');
  const strip = find(p.nodes, '整排'); assert.ok(strip.clip && same(strip.a, a.strip) && same(strip.b, b.strip)); assert.ok(same(find(p.nodes, '頁:p2').a, [a.strip[0] + 300, a.strip[1], 300, 400]));
  assert.deepEqual(strip.kids.map(n => n.id), ['頁:p1', '頁:p2', '格:照:l:0', '格:照:l:1', '物:f']); assert.ok(same(find(p.nodes, '物:f').b, b.things[0].place)); assert.equal(find(p.nodes, '格:照:l:1').color, '#121212'); assert.equal(p.sprites.length, 2);
  assert.deepEqual(p.controls.p1, [...a.controls.p1, ...b.controls.p1]); assert.equal(p.nodes[0].shade, true); assert.ok(find(p.nodes, '線:0'));
});
test('走到一半又換：每一件都從現在的位置接著走', () => {
  const a = look(300, 400), b = look(320, 320), c = look(240, 426), p = planCross(a, b, base), now = crossNow(p.nodes, .4), q = planCross(b, c, { ...base, now });
  for (const id of ['整排', '頁:p1', '物:f', '格:照:l:0', '照:l:0', '線:0']) { const n = find(p.nodes, id), at = n.a.map((v, i) => v + (n.b[i] - v) * .4); assert.ok(same(find(q.nodes, id).a, at), id); }
});
test('拆不開就說出來，不硬做', () => {
  const a = look(300, 400), b = look(320, 320); assert.equal(typeof planCross(a, { ...b, pages: [b.pages[0]] }, base), 'string'); assert.equal(typeof planCross({ ...a, things: [a.things[0]] }, b, base), 'string');
  const g = { save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, translate() {} }, make = (width, height) => ({ width, height, getContext: () => g });
  assert.equal(typeof packCross([{ w: 5000, h: 10, draw: () => true }], make), 'string'); assert.equal(typeof packCross([{ w: 100, h: 100, draw: () => false }], make), 'string');
  const ok = packCross([{ w: 100, h: 80, draw: () => true }, { w: 60, h: 90, draw: () => true }], make); assert.equal(ok.at.length, 2); assert.deepEqual(ok.at.map(r => r.slice(2)), [[100, 80], [60, 90]]);
});
test('原生端：同一個交易開始、離開 App 或沒人收都會自己收掉、按鈕交還', () => {
  const s = readFileSync('ios/App/App/ABAICrossRide.swift', 'utf8'), stage = readFileSync('ios/App/App/ABAICrossStage.swift', 'utf8'), pbx = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8');
  assert.match(s, /aboveSubview: web/); assert.match(s, /rescued \+= 1/); assert.match(s, /pinCrossControls\(nil\)/); assert.match(stage, /CAPPluginMethod\(name: "ride"/); assert.match(stage, /self\?\.riding\.drop\(\)/); assert.equal(pbx.split('ABAICrossRide.swift in Sources').length, 3);
});
