import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const load = async file => { const r = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: 'esm', write: false, logLevel: 'silent' }); return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64')); };
const L = await load('../utils/objectLift.ts');
const page = { cw: 1000, ch: 800 }, obj = o => ({ id: 'a', type: 'shape', kind: 'star', x: 100, y: 100, w: 200, h: 100, rot: 0, ...o });

test('哪些物件可以自己一個圖層', () => {
  const glass = k => k === 'mask-frost', video = e => e === 'v', a = obj({}), b = obj({ id: 'b' });
  assert.equal(L.liftBlock(a, [a, b], glass, video), '');
  assert.match(L.liftBlock(obj({ kind: 'mask-frost' }), [a], glass, video), /玻璃/);
  const above = obj({ id: 'm', kind: 'mask-frost' });
  assert.match(L.liftBlock(a, [a, above], glass, video), /上面有/);
  assert.equal(L.liftBlock(a, [above, a], glass, video), '');   // 玻璃在下面：不看上面的東西，沒關係
  assert.match(L.liftBlock(obj({ below: true }), [a], glass, video), /圖案底下/);
  assert.match(L.liftBlock(a, [a, obj({ id: 'v', img: 'v' })], glass, video), /影片/);
});
test('縮放範圍：照片不小於畫布的 1/25、去背圖不超出畫布、已經超過的不強迫改回來', () => {
  const photo = obj({ type: 'image', w: 400, h: 400 }), r = L.pinchRange(photo, page, false);
  assert.ok(Math.abs((400 * r.min) ** 2 - 1000 * 800 / 25) < 1e-6);
  assert.equal(L.pinchRange(photo, page, true).max, 2);
  assert.equal(L.pinchRange(obj({ type: 'image', w: 1200, h: 1200 }), page, true).max < 1, true);
  const text = obj({ type: 'text', size: 20, w: 1500, h: 50 }), t = L.pinchRange(text, page, false);
  assert.equal(t.min, 1); assert.equal(t.max, 1);
  assert.deepEqual(L.pinchRange(obj({}), page, false), { min: .15, max: 8 });
  /* 本來就比下限小的貼圖：手指一碰不能突然變大 */
  for (const alpha of [false, true]) assert.equal(L.pinchRange(obj({ type: 'image', w: 20, h: 20 }), page, alpha).min, 1);
});
test('縮放後中心不動；文字照放手後會量到的框', () => {
  const s = obj({ size: 0 }), n = L.pinchResult(s, 1.5, 30, () => null);
  assert.deepEqual([n.x + n.w / 2, n.y + n.h / 2, n.w, n.h, n.rot], [200, 150, 300, 150, 30]);
  const t = obj({ type: 'text', size: 40 }), m = L.pinchResult(t, 2, 0, o => ({ w: o.size * 4 + 16, h: o.size * 1.2 + 16 }));
  assert.equal(m.size, 80); assert.equal(m.textStretchBaseW, 336); assert.equal(m.w, 336); assert.equal(m.x + m.w / 2, 200);
});
test('物件的圖一定包得住整個物件（轉角度、超出頁面也是）', () => {
  for (const rot of [0, 17, 45, 90, 133]) for (const x of [-150, 100, 950]) { const o = obj({ x, rot }), k = 1.6, w = L.liftWindow(o, k, false), r = rot * Math.PI / 180;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const px = ((o.x + 100) + a * 100 * Math.cos(r) - b * 50 * Math.sin(r)) * k, py = ((o.y + 50) + a * 100 * Math.sin(r) + b * 50 * Math.cos(r)) * k;
      assert.ok(px > w.x + 20 && px < w.x + w.w - 20 && py > w.y + 20 && py < w.y + w.h - 20); } }
});
test('只有位置、大小、角度變了，內容鑰匙不變；顏色變了就變', () => {
  const a = obj({}), same = JSON.stringify(L.withoutPose(a));
  assert.equal(JSON.stringify(L.withoutPose({ ...a, x: 5, w: 9, h: 9, rot: 40 })), same);
  assert.notEqual(JSON.stringify(L.withoutPose({ ...a, color: '#fff' })), same);
  assert.ok(L.sameShape(L.poseOf(a), L.poseOf({ ...a, x: 9 })) && !L.samePose(L.poseOf(a), L.poseOf({ ...a, x: 9 })) && !L.sameShape(L.poseOf(a), L.poseOf({ ...a, rot: 1 })));
});
test('畫光時橫直倍率校正成完全相等（WebKit 差千分之一線條就沒有光），真的壓扁的不動', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../utils/stableText.ts', import.meta.url), 'utf8');
  const code = src.slice(src.indexOf('export const evenScale'), src.indexOf('\n};', src.indexOf('export const evenScale')) + 3).replace(/\(m: \{[^)]*\}\)/, '(m)');
  const { evenScale } = await import('data:text/javascript,' + encodeURIComponent(code));
  const m = evenScale({ a: .8908, b: .4536, c: -.4539, d: .8902, e: 12, f: 34 }); assert.equal(m.a, m.d); assert.equal(m.b, -m.c); assert.equal(m.e, 12); assert.ok(Math.abs(m.a - .8905) < 1e-9);
  const f = evenScale({ a: -1, b: 0, c: 0, d: 1.0004, e: 0, f: 0 }); assert.equal(f.a, -f.d);
  const wide = { a: 2, b: 0, c: 0, d: 1, e: 0, f: 0 }; assert.equal(evenScale(wide), wide);
});
