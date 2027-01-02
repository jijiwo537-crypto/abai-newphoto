import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { guideBeside } from '../utils/seamGuide.ts';
import { layoutGeometry, collageSizeOf, canvasRatioValue } from '../utils/collageGeometry.ts';
test('對齊線碰到分割線：完全不重疊、放在物件那一邊；不在分割線上就不動', () => {
  const seams = [300, 600], seam = 4 / 3, line = 1.6, gap = 1 / 3;
  for (const [center, side] of [[200, -1], [299, -1], [420, 1]]) {
    const at = guideBeside(300.2, seams, center, seam, line, gap);
    assert.equal(Math.sign(at - 300), side); assert.ok(Math.abs(at - 300) - line / 2 >= seam / 2 + gap - 1e-9 && Math.abs(at - 300) < 3);
  }
  for (const center of [300, 300.5, 299.6]) assert.equal(guideBeside(300.2, seams, center, seam, line, gap), 300, '中心對齊分割線：虛線在分割線正中間');
  assert.equal(guideBeside(150, seams, 10, seam, line, gap), 150); assert.equal(guideBeside(302, seams, 10, seam, line, gap), 302);
});
test('原生的算式跟網頁一樣', () => {
  const s = fs.readFileSync('ios/App/App/ABAIObjectLift.swift', 'utf8');
  assert.ok(s.includes('s + (center > s + near ? 1 : center < s - near ? -1 : 0) * (seam / 2 + gap + line / 2)')); assert.ok(fs.readFileSync('utils/seamGuide.ts', 'utf8').includes('s + (center > s + near ? 1 : center < s - near ? -1 : 0) * (seam / 2 + gap + line / 2)'));
});
test('切換比例的途中：每一格的框都是連續的，頭尾跟原本的比例一樣', () => {
  for (const layout of ['mask-left', 'mask-right', 'mask-top', 'mask-bottom', 'mask-around', 'image-full']) for (const [a, b] of [['1:1', '9:16'], ['16:9', '3:4'], ['4:5', '5:4']]) {
    const A = canvasRatioValue(a), B = canvasRatioValue(b); let last = null, most = 0, all = 0;
    for (let i = 0; i <= 200; i++) { const g = layoutGeometry(layout, 1200, 900, .4, A + (B - A) * i / 200); if (last) { most = Math.max(most, Math.abs(g.iw / g.cw - last.iw / last.cw), Math.abs(g.ch - last.ch), Math.abs(g.cw - last.cw)); } last = g; all = Math.max(all, g.cw, g.ch); }
    assert.ok(most < all * .03, `${layout} ${a}→${b} ${most}`);
    assert.deepEqual(layoutGeometry(layout, 1200, 900, .4, A), layoutGeometry(layout, 1200, 900, .4, a)); assert.deepEqual(collageSizeOf(layout, 1200, 900, .4, B), collageSizeOf(layout, 1200, 900, .4, b));
  }
});
