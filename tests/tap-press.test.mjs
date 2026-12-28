import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformWithEsbuild } from 'vite';
const load = async p => import('data:text/javascript;base64,' + Buffer.from((await transformWithEsbuild(readFileSync(new URL('../' + p, import.meta.url), 'utf8'), p, { loader: 'ts' })).code).toString('base64'));
const { TapPress } = await load('utils/tapPress.ts');
const run = (moves, ms, fingers = 1) => { const p = new TapPress(); p.down(100, 100, 1000); if (fingers > 1) p.down(200, 100, 1010, 2); for (const [x, y] of moves) p.move(x, y); p.up(1000 + ms); return p; };
test('選著東西時：快速點一下才算點；長按、拖動、拖出去又拖回來、兩指都不算', () => {
  assert.equal(run([[103, 102]], 120).isTap(true, 0), true);
  assert.equal(run([], 600).isTap(true, 0), false);
  assert.equal(run([[112, 100]], 100).isTap(true, 0), false);
  assert.equal(run([[160, 100], [101, 100]], 200).isTap(true, 0), false);
  assert.equal(run([], 100, 2).isTap(true, 0), false);
});
test('什麼都沒選時：按久一點還是可以選到東西', () => { assert.equal(run([[104, 100]], 900).isTap(false, 0), true); });
test('同一下的 pointerdown 和 touchstart 只算一次；還沒按過時照一般點擊', () => {
  const p = new TapPress(); assert.equal(p.isTap(true, 5), true);
  p.down(10, 10, 1000); p.move(60, 10); p.down(60, 10, 1003); p.up(1100); assert.equal(p.isTap(true, 0), false);
});
