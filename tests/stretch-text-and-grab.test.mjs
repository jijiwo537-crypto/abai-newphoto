/* 四邊擠壓的字要多細的點陣、控制點手指按得到的範圍（真的畫出來、真的點在 utils/nativeQACrosspage 的 crossGrabSharp、nativeQA 的 collageGrabSharp） */
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const load = async (code) => { const o = await build({ stdin: { contents: code, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'browser', logLevel: 'error' }); return import('data:text/javascript;base64,' + Buffer.from(o.outputFiles[0].text).toString('base64')); };
const { textLevels, fitLevels, cornerGrab, sideGrab } = await load("export {textLevels,fitLevels} from './utils/stableText';export {cornerGrab,sideGrab} from './utils/selectionFrame'");

test('沒擠壓的字：點陣解析度跟以前完全一樣', () => {
  for (const k of [.3, 1, 1.4, 3, 4.5, 9, 15.9]) for (const d of [1, 1.5]) { const old = Math.min(16, Math.max(1, 2 ** Math.ceil(Math.log2(k * d)))); if (k * d <= 16) assert.deepEqual(textLevels(k, k * 1.001 > 16 ? k : k, d), [old, old]); }
});
test('擠壓過的字：兩邊各自都不比螢幕粗、最多細兩倍', () => {
  for (const [x, y] of [[3, 27], [27, 3], [1.2, 40], [4.5, 60], [6, 7]]) { const [lx, ly] = textLevels(x, y); assert.ok(lx >= x && ly >= y, `${x},${y}`); assert.ok(lx < x * 2.05 && ly < y * 2.05); }
});
test('點陣大小有上限，只縮超過的那一邊', () => {
  assert.deepEqual(fitLevels(100, 40, 4, 32), [4, 32]);
  for (const [w, h, x, y] of [[100, 40, 64, 64], [2000, 30, 8, 64], [500, 500, 32, 4]]) { const [a, b] = fitLevels(w, h, x, y); assert.ok(w * a <= 8193 && h * b <= 8193 && w * a * h * b <= 8.001e6); }
  const [, y] = fitLevels(2000, 30, 8, 16); assert.equal(y, 16);
});
test('控制點範圍：一般大小約 36～40 點、往外多一點；小物件中間仍留得出來拖', () => {
  const c = cornerGrab(200, 200), s = sideGrab(200, 200); assert.ok(c.out + c.x >= 36 && c.out + c.x <= 44 && c.out > c.x); assert.ok(s.out + s.in >= 32 && s.out + s.in <= 40 && s.out > s.in && s.long >= 44);
  for (const e of [40, 60, 90, 150, 400]) { const a = cornerGrab(e, e), b = sideGrab(e, e); assert.ok(e - b.in * 2 >= e * .6 - 1e-6 && e - a.x * 2 >= e * .6 - 1e-6); assert.ok(b.long / 2 + a.x <= e / 2 + 1e-6, `${e}：邊和角重疊`); }
});
