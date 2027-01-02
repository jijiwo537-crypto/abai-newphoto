import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const compiled = (await build({entryPoints:[new URL('../components/ClassicVectorScene.ts', import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'node',target:'es2022',loader:{'.jpg':'text'}})).outputFiles[0].text;
const { freshEntries } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
/* 只重畫變動部分：判斷錯了會殘留舊圖或少畫，所以每一種情況都要釘住 */
const item = (id, z, key = id, clear) => ({ id, key, entry: { z, draw() {}, ...(clear ? { clear } : {}) } });
const box = { l: 0, t: 0, r: 10, b: 10 }, at = () => box;
test('完全一樣：什麼都不用畫', () => { assert.deepEqual(freshEntries([item('a', 1)], [item('a', 1)], at), []); });
test('最上面多一個：只畫那一個', () => { const n = item('b', 2); assert.deepEqual(freshEntries([item('a', 1)], [item('a', 1), n], at), [n.entry]); });
test('移動、改樣式、換層、刪除、換順序：整張重畫', () => {
  const a = item('a', 1), b = item('b', 2);
  assert.equal(freshEntries([a, b], [item('a', 1, '移動過'), b], at), null);
  assert.equal(freshEntries([a, b], [item('a', 3), b], at), null);
  assert.equal(freshEntries([a, b], [a], at), null);
  assert.equal(freshEntries([a, b], [b, a], at), null);
});
test('加在中間：上面的東西沒蓋到才可以只補畫', () => {
  const a = item('a', 1), n = item('n', 2);
  assert.equal(freshEntries([a, item('t', 3)], [a, n, item('t', 3)], at), null);
  assert.equal(freshEntries([a, item('t', 3, 't', () => false)], [a, n, item('t', 3, 't', () => false)], at), null);
  const t = item('t', 3, 't', () => true);
  assert.deepEqual(freshEntries([a, t], [a, n, t], at), [n.entry]);
  assert.equal(freshEntries([a, t], [a, n, t], () => null), null);
});
