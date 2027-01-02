import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const stub = { name: 'stub', setup(b) { b.onResolve({ filter: /native(CollageLayer|Image|Bridge)$|isNative$|^@capacitor\// }, a => ({ path: a.path, namespace: 'stub' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = new Proxy({}, { get: () => () => null });', loader: 'js' })); } };
const out = await build({ stdin: { contents: `export { groupFilms } from './utils/crossStage'; export { filmPixels, FILM_OVER } from './utils/filmFeed'; export { shrinkLod } from './utils/videoFrameGL'; export { geoReach, DEFAULT_GEO } from './utils/compose';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, write: false, format: 'esm', platform: 'neutral', plugins: [stub] });
const { groupFilms, filmPixels, FILM_OVER, shrinkLod, geoReach, DEFAULT_GEO } = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const film = (id, z, x, y, w = 100, h = 60, mixes = false) => ({ id, z, mixes, el: {}, m: [1, 0, 0, 1, x, y], w, h, alpha: 1, cut: false, box: { x, y, w, h } });

test('分開的影片各自一塊，疊到的併成一塊、由下往上排', () => {
  assert.equal(groupFilms([film('a', 1, 0, 0), film('b', 2, 200, 0)], [], 600, 800).length, 2);
  const q = groupFilms([film('b', 5, 50, 20), film('a', 1, 0, 0)], [], 600, 800);
  assert.equal(q.length, 1); assert.deepEqual(q[0].films.map(f => f.id), ['a', 'b']); assert.deepEqual(q[0].box, { x: 0, y: 0, w: 150, h: 80 }); assert.equal(q[0].mixed, false);
});
test('上面有玻璃才整塊重畫；玻璃在影片下面、或沒碰到就不用', () => {
  const glass = { x: 80, y: 0, w: 100, h: 60 };
  const on = groupFilms([film('a', 1, 0, 0)], [{ z: 2, box: glass }], 600, 800); assert.equal(on[0].mixed, true); assert.equal(on[0].box.w, 180);
  assert.equal(groupFilms([film('a', 3, 0, 0)], [{ z: 2, box: glass }], 600, 800)[0].mixed, false);
  assert.equal(groupFilms([film('a', 1, 0, 0)], [{ z: 2, box: { ...glass, x: 300 } }], 600, 800)[0].mixed, false);
});
test('整支在頁面外面的影片不送', () => { assert.equal(groupFilms([film('a', 1, 900, 0)], [], 600, 800).length, 0); });
test('影片畫布：縮小時照螢幕大小多一點點，放大時不超過原片', () => {
  const s = filmPixels(160, 90, 1, 1, 3, 1920, 1080); assert.equal(s.w, Math.round(160 * 3 * FILM_OVER)); assert.ok(Math.abs(s.over - FILM_OVER) < .01);
  const b = filmPixels(900, 506, 1, 3, 3, 1920, 1080); assert.ok(b.w <= 1921 && b.h <= 1081); assert.ok(b.over >= 1);
});
test('縮小時至少留兩倍的細節再做最後一次縮小', () => { assert.equal(shrinkLod(1), 0); for (let r = 1; r < 64; r *= 1.07) { const left = r / 2 ** shrinkLod(r); assert.ok(r < 2 ? left === r : left >= 2 - 1e-3 && left < 4 + 1e-3, `${r}`); } });
test('取影片畫格的大小：沒裁切不用放大，裁掉一半就要拿兩倍大的原圖', () => {
  const g = DEFAULT_GEO; assert.equal(geoReach(1920, 1080, g), 1);
  assert.ok(Math.abs(geoReach(1000, 1000, { ...g, crop: { x: .25, y: .25, w: .5, h: .5 } }) - 2) < .01);
});
