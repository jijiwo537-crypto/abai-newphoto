import test from 'node:test';
import assert from 'node:assert/strict';
import { photoSeamSpans, photoSeamEdges } from '../utils/photoSeams.ts';
const p = (id, x, y, width, height, more = {}) => ({ id, x, y, width, height, scale: 1, ...more });
test('左右貼齊：只有下面那張補，而且補右邊', () => {
  const m = photoSeamSpans([p('a', 0, 0, 100, 100), p('b', 100, 0, 100, 100)]);
  assert.deepEqual([...m.keys()], ['a']); assert.deepEqual(m.get('a'), [{ side: 1, from: 0, to: 1, gap: 0 }]);
});
test('差零點幾也算貼住，而且記下差多少；差超過一個螢幕像素就不補', () => {
  const m = photoSeamSpans([p('b', 100.25, 0, 100, 100), p('a', 0, 0, 100, 100)]).get('b');
  assert.equal(m[0].side, 0); assert.ok(Math.abs(m[0].gap - .25) < 1e-9);
  assert.equal(photoSeamSpans([p('a', 0, 0, 100, 100), p('b', 101, 0, 100, 100)]).size, 0);
});
test('只補真的貼住的那一段（下面那張比較長）', () => {
  const [s] = photoSeamSpans([p('a', 0, 0, 100, 200), p('b', 100, 50, 100, 100)]).get('a');
  assert.deepEqual([s.from, s.to], [.25, .75]);
});
test('旋轉、圓角、半透明、羽化的不補', () => {
  for (const o of [{ rotation: 3 }, { imgRadius: 5 }, { opacity: 80 }, { feather: 4 }]) assert.equal(photoSeamSpans([p('a', 0, 0, 100, 100, o), p('b', 100, 0, 100, 100)]).size, 0);
});
test('存檔貼頁面邊緣的那幾邊照舊，不會因為照片相貼就整邊補', () => {
  const page = { width: 200, height: 100, count: 1 };
  assert.deepEqual(photoSeamEdges([p('a', 0, 0, 100, 100), p('b', 100, 0, 100, 100)], page, false).get('a'), [true, false, true, true]);
});
