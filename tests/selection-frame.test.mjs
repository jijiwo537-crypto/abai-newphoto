import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
const load = async f => { const o = await build({ entryPoints: [fileURLToPath(new URL(f, import.meta.url))], bundle: true, write: false, format: 'esm', platform: 'neutral' }); return import('data:text/javascript;base64,' + Buffer.from(o.outputFiles[0].text).toString('base64')); };
const { frameDash, crispStroke, axisAligned } = await load('../utils/selectionFrame.ts');
const { scenePixelEdge } = await load('../utils/scenePixelGrid.ts');

test('虛線剛好走完一圈，左右、上下兩邊的樣式對稱', () => {
  for (const [w, h] of [[300, 200], [123.4, 77.7], [18, 400], [5, 5]]) {
    const a = frameDash(w, h).split(' ').map(Number);
    assert.ok(Math.abs(a.reduce((x, y) => x + y, 0) - 2 * (w + h)) < .05);
    const on = d => { d = (d + 2 * (w + h)) % (2 * (w + h)); let i = 0; while (i < a.length - 1 && d > a[i]) { d -= a[i++]; } return i % 2 === 0; };
    for (let t = 1; t < 40; t++) { const x = w * t / 40 + .0137, y = h * t / 40 + .0137; if (x >= w || y >= h) continue;
      assert.equal(on(x), on(w + h + (w - x)), '上邊跟下邊'); assert.equal(on(w + y), on(2 * w + h + (h - y)), '右邊跟左邊'); }
    for (const corner of [0, w, w + h, 2 * w + h]) assert.ok(on(corner + .01) && on(corner - .01), '四個角都是實線');
  }
});
test('線寬一定是整數個螢幕像素', () => {
  for (const dpr of [1, 2, 3]) for (const w of [.32, .5, .55, .75, .9, 1]) { const p = crispStroke(w, dpr) * dpr; assert.ok(Math.abs(p - Math.round(p)) < 1e-9 && p >= 1); }
  assert.ok(axisAligned(0) && axisAligned(90) && axisAligned(-180) && !axisAligned(12));
});
test('相鄰照片共用的邊在任何倍率都取到同一個像素（沒有縫、也不重疊）', () => {
  for (let k = 1; k <= 6; k += .0173) for (const n of [2, 3, 5, 7]) for (const [ox, W] of [[0, 1170], [13.5, 1053], [.25, 999.5]]) {
    let gaps = 0; for (let i = 1; i < n; i++) { const x = ox + (i - 1) / n * W, w = W / n; if (scenePixelEdge((x + w) * k) !== scenePixelEdge((ox + i / n * W) * k)) gaps++; }
    assert.equal(gaps, 0, `倍率 ${k}`);
  }
});
