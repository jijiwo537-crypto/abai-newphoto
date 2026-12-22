import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUtility } from './support/load-utility.mjs';

test('背景工作依序取得空檔，長幀和觸碰重置計時，前景不必等待', async t => {
  const saved = [globalThis.window, globalThis.requestAnimationFrame];
  const { editorTurn, watchEditorTouches } = await loadUtility('editorWarmup');
  const frames = [], order = [];
  globalThis.window = new EventTarget();
  t.after(watchEditorTouches());
  t.after(() => { [globalThis.window, globalThis.requestAnimationFrame] = saved; });
  globalThis.requestAnimationFrame = cb => frames.push(cb);
  const frame = async time => {
    frames.shift()(time);
    await new Promise(r => setTimeout(r, 2));
  };
  const a = editorTurn().then(() => order.push(1));
  const b = editorTurn().then(() => order.push(2));
  let visible = false;
  const c = editorTurn(() => visible).then(() => order.push(3));
  await frame(10); await frame(27); await frame(90);
  window.dispatchEvent(new Event('pointerdown'));
  visible = true;
  await frame(107); await frame(124); await frame(141);
  assert.deepEqual(order, [3]);
  window.dispatchEvent(new Event('pointerup'));
  await frame(158); await frame(175); await frame(192);
  assert.deepEqual(order, [3, 1]);
  await frame(209); await frame(226); await frame(243);
  await Promise.all([a,b,c]);
  assert.deepEqual(order, [3, 1, 2]);
  const lowPower = editorTurn().then(() => order.push(4));
  for (let i = 1; i <= 7; i++) await frame(243 + i * 33);
  assert.deepEqual(order, [3, 1, 2, 4]);
  await lowPower;
});
