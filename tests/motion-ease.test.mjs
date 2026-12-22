import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const { easeMotionFrame } = await import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(readFileSync(new URL('../utils/motionEase.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText).toString('base64'));
const GONE = { k: 0, dx: 0, dy: 0, rot: 0, a: 0 }, REST = { k: 1, dx: 0, dy: 0, rot: 0, a: 1 }, HALF = { k: .7, fx: 1, dx: .2, dy: -.3, rot: 40, a: .6 };
const seen = f => f.a * Math.abs(f.k);
test('進動畫頁：有進場的物件從靜止平順淡掉，第一格不能突然不見', () => {
  const f0 = GONE; let last = 1;
  assert.equal(seen(f0), 0);   // 動畫第 0 秒本來就還沒出場
  for (let i = 0; i <= 20; i++) { const v = seen(easeMotionFrame(f0, i / 20, false, true)); assert.ok(last - v <= .051, `第 ${i} 步掉了 ${last - v}`); last = v; }
  assert.equal(last, 0);
});
test('進動畫頁：沒有進場動畫的物件一直都在', () => {
  const f0 = REST; for (const w of [0, .3, .7, 1]) assert.ok(Math.abs(seen(easeMotionFrame(f0, w, false, false)) - 1) < .01);
});
test('離開：從動畫中途平順回到靜止，終點剛好是靜止的樣子', () => {
  const f = HALF; let last = seen(f);
  for (let i = 20; i >= 0; i--) { const v = seen(easeMotionFrame(f, i / 20, true, true)); assert.ok(Math.abs(v - last) < .12); last = v; }
  const r = easeMotionFrame(f, 0, true, true); assert.deepEqual([r.k, r.dx, r.dy, r.rot, r.a, r.fx].map(v => v + 0), [1, 0, 0, 0, 1, 1]);
});
test('離開：一筆一筆畫的進場先淡掉、再把靜止的淡進來，兩頭都接得上', () => {
  const f = { k: 1, dx: 0, dy: 0, rot: 0, a: 1, draw: .4 };
  assert.equal(easeMotionFrame(f, .999, true, true).draw, .4); const r = easeMotionFrame(f, 0, true, true); assert.equal(r.a, 1); assert.equal(r.draw, undefined);
  assert.ok(easeMotionFrame(f, .5, true, true).a < .01);
});
