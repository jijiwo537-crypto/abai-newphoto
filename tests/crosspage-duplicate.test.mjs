import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUtility } from './support/load-utility.mjs';
const { restackCopiedLayouts } = await loadUtility('crosspageDuplicate');
/* 跟 GridLayoutTool 的 layerStack 同一套排法：自由圖層 60+2i、佈局 59+2z，同 key 照陣列順序 */
const order = (floats, layouts) => [...floats.map((id, i) => ({ id, k: 60 + i * 2 })), ...layouts.map(l => ({ id: l.id, k: 59 + (l.z ?? 0) * 2 }))].sort((a, b) => a.k - b.k).map(x => x.id);
/* 複製一頁：原頁的自由圖層接在整串最後面；回傳新頁裡由下到上的順序 */
const copy = (floats, src, layouts) => {
  const idx = floats.flatMap((id, i) => src.includes(id) ? [i] : []);
  const next = restackCopiedLayouts(layouts, idx, floats.length).map(l => ({ ...l, id: l.id + "'" }));
  return order([...floats, ...src.map(id => id + "'")], next).filter(id => id.endsWith("'")).map(id => id.slice(0, -1));
};
const same = (floats, src, layouts) => assert.deepEqual(copy(floats, src, layouts), order(floats, layouts).filter(id => src.includes(id) || layouts.some(l => l.id === id)));
test('佈局蓋在照片上面：複製出來一樣蓋著', () => same(['a'], ['a'], [{ id: 'L', z: 1 }]));
test('佈局夾在兩張照片中間、前後頁也有照片', () => same(['p', 'a', 'q', 'b', 'r'], ['a', 'b'], [{ id: 'L', z: 2 }]));
test('佈局在最底下、沒有 z 的舊作品', () => same(['p', 'a'], ['a'], [{ id: 'L' }]));
test('多個佈局：陣列順序跟上下順序不同時，照上下順序', () => { same(['a', 'b'], ['a', 'b'], [{ id: 'L2', z: 2 }, { id: 'L0', z: 0 }, { id: 'L1', z: 1 }]); same(['p', 'a'], ['a'], [{ id: 'L1', z: 1 }, { id: 'L0' }]); });
test('不改到原頁的佈局', () => { const l = [{ id: 'L', z: 1 }]; restackCopiedLayouts(l, [0], 3); assert.deepEqual(l, [{ id: 'L', z: 1 }]); });
