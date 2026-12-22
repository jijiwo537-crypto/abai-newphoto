import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const load = async name => import('data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source(name), { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText).toString('base64'));

/* 假的時鐘：blockedUntil 之前主執行緒卡住，到期的計時要等卡完才輪得到 */
function clock() {
  let now = 0, next = 1; const jobs = new Map();
  globalThis.window = { setTimeout: (fn, ms) => { jobs.set(next, { at: now + ms, fn }); return next++; } };
  const real = performance.now; performance.now = () => now;
  return {
    clear: id => jobs.delete(id), get now() { return now; }, restore() { performance.now = real; delete globalThis.window; },
    /** 走到 t；block＝這段時間主執行緒卡住（到期的計時在 t 才跑） */
    to(t, block = false) {
      for (;;) {
        const due = [...jobs].filter(([, j]) => j.at <= t).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        now = block ? t : Math.max(now, due[1].at); jobs.delete(due[0]); due[1].fn();
        if (block) break;
      }
      now = t;
    },
  };
}

test('長按計時：準時就照原本的時間成立，只成立一次', async () => {
  const { holdTimeout } = await load('utils/holdTimer.ts'), c = clock(); let fired = [], id = 0;
  try {
    holdTimeout(304, () => fired.push(c.now), n => { id = n; });
    c.to(300); assert.deepEqual(fired, []); c.to(2000); assert.deepEqual(fired, [304]); assert.ok(id > 0);
  } finally { c.restore(); }
});

test('長按計時：主執行緒卡住才輪到時先等兩格，排著的移動可以取消它', async () => {
  const { holdTimeout } = await load('utils/holdTimer.ts');
  { const c = clock(); let fired = 0, id = 0;
    try { holdTimeout(304, () => fired++, n => { id = n; }); c.to(750, true); assert.equal(fired, 0, '晚到不能馬上當成長按'); c.clear(id); c.to(3000); assert.equal(fired, 0, '移動取消後不會再成立'); } finally { c.restore(); } }
  { const c = clock(); let fired = [], id = 0;
    try { holdTimeout(304, () => fired.push(c.now), n => { id = n; }); c.to(750, true); c.to(3000); assert.deepEqual(fired, [784], '手指真的沒動：兩格後照樣成立'); assert.ok(id > 0); } finally { c.restore(); } }
});

test('長按計時：一直很卡也不會永遠不成立（只讓一次）', async () => {
  const { holdTimeout } = await load('utils/holdTimer.ts'), c = clock(); let fired = 0;
  try { holdTimeout(304, () => fired++, () => {}); c.to(500, true); assert.equal(fired, 0); c.to(1000, true); assert.equal(fired, 1); } finally { c.restore(); }
});

test('兩個拼圖工具拿起照片都走同一個長按計時', () => {
  const creative = source('components/CollageTool.tsx'), grid = source('components/GridLayoutTool.tsx');
  assert.match(creative, /holdTimeout\(PHOTO_SWAP_HOLD_MS,/);
  assert.equal(grid.match(/holdTimeout\(LONG_PRESS_MS,/g)?.length, 2);
  assert.doesNotMatch(grid, /\}, LONG_PRESS_MS\)/); assert.doesNotMatch(creative, /\},PHOTO_SWAP_HOLD_MS\)/);
});
