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
  await frame(510); // 清空最後一張票留下的排程
});

test('不規則慢幀能逐件預熱，逾時仍要避開手勢和同一幀才開始的觸碰', async t => {
  const saved = [globalThis.window, globalThis.requestAnimationFrame];
  const { editorTurn, watchEditorTouches } = await loadUtility('editorWarmup');
  const frames = [], order = [];
  globalThis.window = new EventTarget();
  globalThis.requestAnimationFrame = cb => frames.push(cb);
  const stop = watchEditorTouches();
  t.after(() => { stop(); [globalThis.window, globalThis.requestAnimationFrame] = saved; });
  let time = performance.now();
  const tick = ms => frames.shift()(time += ms);
  const settle = () => new Promise(resolve => setTimeout(resolve, 5));
  const a = editorTurn().then(() => order.push(1));
  const b = editorTurn().then(() => order.push(2));
  for (let i = 0; i < 120; i++) tick(25);
  await settle();
  assert.deepEqual(order, []);
  window.dispatchEvent(new Event('pointerdown'));
  for (let i = 0; i < 40; i++) tick(45);
  await settle();
  assert.deepEqual(order, []);
  window.dispatchEvent(new Event('pointerup'));
  tick(25); tick(25);
  window.dispatchEvent(new Event('pointerdown'));
  await settle();
  assert.deepEqual(order, []);
  window.dispatchEvent(new Event('pointerup'));
  tick(17); tick(33);
  await settle();
  assert.deepEqual(order, [1]);
  tick(45); tick(45);
  await settle();
  assert.deepEqual(order, [1]);
  tick(400); await settle();
  assert.deepEqual(order, [1, 2]);
  await Promise.all([a, b]);
  tick(45);
});

test('馬上要用的排到最前面，其餘照原本順序', async t => {
  const saved = [globalThis.window, globalThis.requestAnimationFrame];
  const { editorTurn, editorQueue } = await loadUtility('editorWarmup');
  const frames = [], order = [];
  globalThis.window = new EventTarget();
  globalThis.requestAnimationFrame = cb => frames.push(cb);
  t.after(() => { [globalThis.window, globalThis.requestAnimationFrame] = saved; });
  let time = performance.now();
  const jobs = [editorTurn().then(() => order.push('濾鏡')), editorTurn().then(() => order.push('特效')), editorTurn(() => false, true).then(() => order.push('遮色片'))];
  assert.equal(editorQueue().waiting, 3);
  for (let i = 0; i < 40 && order.length < 3; i++) { frames.shift()?.(time += 17); await new Promise(r => setTimeout(r, 2)); }
  assert.deepEqual(order, ['遮色片', '濾鏡', '特效']);
  await Promise.all(jobs);
  frames.shift()?.(time += 17);
});
