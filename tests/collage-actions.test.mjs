import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async f => {
  const out = await build({ entryPoints: [new URL(f, import.meta.url).pathname], bundle: true, format: 'esm', write: false, platform: 'node', logLevel: 'silent',
    plugins: [{ name: 'stub', setup(b) {
      b.onResolve({ filter: /^@capacitor\/|\?url$/ }, a => ({ path: a.path, namespace: 'stub' }));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const Capacitor={isNativePlatform:()=>false,getPlatform:()=>"web"};export const registerPlugin=()=>({});export default "";', loader: 'js' }));
    } }] });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
};
const { switchLayout } = await load('../utils/collageActions.ts');
const { randomHoles } = await load('../utils/collageHoleGen.ts');
const base = { canvasRatio: '4:5', canvasRatioBeforeFull: null, holeCount: 8, holeSize: 40, maskScale: 0.5, fullCount: 8, otherCount: 8 };

test('排版：切到滿版記下原比例、改 3:4；切回來還原', () => {
  const a = switchLayout({ ...base, layout: 'mask-bottom', target: 'image-full' });
  assert.equal(a.layout, 'image-full'); assert.equal(a.canvasRatio, '3:4'); assert.equal(a.canvasRatioBeforeFull, '4:5');
  const b = switchLayout({ ...base, ...a, target: 'mask-left' });
  assert.equal(b.canvasRatio, '4:5'); assert.equal(b.canvasRatioBeforeFull, null);
});
test('排版：進出四周包圍，比例與大小來回不累加', () => {
  const a = switchLayout({ ...base, layout: 'mask-bottom', target: 'mask-around' });
  assert.equal(a.holeSize, 50); assert.notEqual(a.maskScale, 0.5);
  const b = switchLayout({ ...base, ...a, target: 'mask-top' });
  assert.equal(b.holeSize, 40); assert.equal(b.maskScale, 0.5);
});
test('排版：點目前的排版什麼都不改', () => {
  const r = switchLayout({ ...base, layout: 'mask-left', target: 'mask-left' });
  assert.equal(r.unchanged, true); assert.equal(r.regenerate, null);
});
test('灑圖案：固定亂數結果固定、最多 30 顆、滿版全部在底圖', () => {
  const seed = () => { let x = 42; return () => (x = (x * 16807) % 2147483647) / 2147483647; };
  const inp = { imageState: { baseW: 1080, baseH: 810, globalScale: 1 }, holeSize: 40, layout: 'image-full', maskScale: 0.5, canvasRatio: '3:4', count: 99 };
  const a = randomHoles(inp, seed()), b = randomHoles(inp, seed());
  assert.equal(a.length, 30); assert.deepEqual(a, b);
  assert.ok(a.every(h => h.side === 'image' && h.canvasX === undefined));
});
