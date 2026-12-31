/* 點陣文字的排法（utils/dotLayout.ts）：間距 1＝以前、2／3＝整張不變、組跟組拉開；手指位置換算；光暈範圍減半 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
const r = await build({ entryPoints: ['utils/dotLayout.ts'], bundle: true, format: 'esm', write: false, platform: 'neutral' });
const { layoutFor, toAxis, CH, DOT, SPACE_MAX } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
const steps = p => Array.from(p).slice(1).map((v, i) => v - p[i]);

test('間距 1：總寬高剛好是字數，數值跟改版前的公式一樣', () => {
  const L = layoutFor(120, 96, 2, 4); assert.equal(L.x.span, 60); assert.equal(L.y.span, 24); assert.ok(Math.abs(L.pitch - Math.sqrt(.5 * CH / 4)) < 1e-12);
  const old = (n, cells, per, g, q, ph) => { const p = 1 / per, s = g * p / (g - 1 + 1 / q), e = s / q - s, a = Array.from({ length: n }, (_, i) => i * s + Math.floor((i + ph) / g) * e - Math.floor(ph / g) * e), o = (cells - a[n - 1]) / 2; return a.map(v => v + o); };
  assert.deepEqual(Array.from(L.x.pos), old(120, 60, 2, 2, 9.5 / 14, 1)); assert.deepEqual(Array.from(L.y.pos), old(96, 24, 4, 4, 8 / 12, 0));
});
test('間距 v：整張大小、每一組的位置完全不動；組收緊、組跟組拉開 v 倍（相對於組的大小）', () => {
  for (const g of [1, 2, 3, 5, 8]) { const a = layoutFor(240, 240, g, g);
    for (const v of [2, SPACE_MAX]) { const b = layoutFor(240, 240, g, g, v, v); assert.ok(b.dot < a.dot);
      for (const [p, q, dot0, dot1, phase] of [[a.x, b.x, DOT, b.x.scale * DOT, Math.floor(g / 2)], [a.y, b.y, DOT / CH, b.y.scale * DOT / CH, 0]]) {
        assert.equal(q.span, p.span); const s = steps(p.pos), t = steps(q.pos), first = (g - phase) % g, mid = (z, k) => (z[k] + z[k + g - 1]) / 2;
        for (let k = first + g; k + 2 * g < 240; k += g) assert.ok(Math.abs((mid(q.pos, k) - mid(p.pos, k)) - (mid(q.pos, first + g) - mid(p.pos, first + g))) < 1e-9 && Math.abs(mid(q.pos, k) - mid(p.pos, k)) < .2, '每一組都還在原本的位置');
        const k = first + g - 1, gap0 = s[k] - dot0, gap1 = t[k] - dot1, size0 = (g > 1 ? (g - 1) * s[k + 1] : 0) + dot0, size1 = (g > 1 ? (g - 1) * t[k + 1] : 0) + dot1;
        assert.ok(Math.abs(gap1 / size1 - v * gap0 / size0) < 1e-9); if (g > 1) assert.ok(gap1 > gap0); assert.ok(Math.min(...t) > b.dot / (dot0 === DOT ? 1 : CH), '點不會疊在一起'); assert.ok(Math.abs(q.minStep - Math.min(...t)) < 1e-9); } } }
});
test('橫向、直向各調各的', () => { const a = layoutFor(80, 80, 2, 4), b = layoutFor(80, 80, 2, 4, 3, 1); assert.deepEqual(b.y.pos, a.y.pos); assert.ok(b.x.pos[1] - b.x.pos[0] > a.x.pos[1] - a.x.pos[0]); });
test('手指點在哪一顆就是哪一顆', () => { for (const v of [1, 2, 3]) { const L = layoutFor(40, 40, 3, 4, v, v); for (const p of [L.x.pos, L.y.pos]) p.forEach((u, i) => assert.equal(Math.floor(toAxis(u, p)), i)); } });
test('光暈三層大小是以前的一半；擦除不再是單獨一頁', () => {
  const s = fs.readFileSync('components/DotArtStudio.tsx', 'utf8'); assert.match(s, /GLOW_SIGMAS = \[0\.15, 0\.3, 0\.6\]/); assert.ok(!/id: 'erase'/.test(s)); assert.match(s, /erasing \? <Eraser size=\{18\} \/> : <Paintbrush size=\{18\} \/>/);
});
