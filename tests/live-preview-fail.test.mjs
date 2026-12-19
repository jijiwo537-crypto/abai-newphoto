/* R16：跨頁影片預覽連續合成失敗。直接執行 GridLayoutTool 裡真正的那段迴圈（取原文、去型別），用合成的成功／失敗序列驗：
   單次失敗會恢復、連敗停止空轉並通知、停止兩次只釋放一次 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../components/GridLayoutTool.tsx', import.meta.url), 'utf8');
const a = src.indexOf('let alive = true, busy = false, raf = 0, fails = 0;'); const b = src.indexOf('return page;', a);
assert.ok(a > 0 && b > a);
const body = transformSync('type LivePage = { canvas: any; stop: () => void; failed?: boolean; onFail?: () => void } | null;\n' + src.slice(a, b) + 'return page;', { loader: 'ts' }).code;
async function run(seq, stopTwice = false) {
  const q = []; let disposed = 0, calls = 0, i = 0;
  const env = { rc: { width: 1, height: 1 }, sources: { dispose: () => disposed++ }, running: 0,
    composite: () => { calls++; const ok = seq[Math.min(i++, seq.length - 1)]; return ok ? Promise.resolve() : Promise.reject(new Error('x')); },
    window: {}, requestAnimationFrame: f => { q.push(f); return q.length; }, cancelAnimationFrame: () => { q.length = 0; }, performance };
  const page = new Function(...Object.keys(env), 'let running_ = 0;' + body.replace(/running\+\+/, 'running_++').replace(/--running/, '--running_'))(...Object.values(env));
  let failCalls = 0; page.onFail = () => failCalls++;
  for (let n = 0; n < 40 && q.length; n++) { const f = q.shift(); f(); await new Promise(r => setTimeout(r, 0)); }
  page.stop(); if (stopTwice) page.stop();
  return { calls, disposed, failCalls, failed: !!page.failed };
}
test('單次失敗：之後恢復繼續播', async () => {
  const r = await run([true, false, true]);
  assert.equal(r.failed, false); assert.equal(r.failCalls, 0); assert.ok(r.calls > 10);
});
test('連續 12 次拒絕：第 3 次就停、通知一次、不再呼叫', async () => {
  const r = await run(Array(12).fill(false));
  assert.equal(r.failed, true); assert.equal(r.failCalls, 1); assert.equal(r.calls, 3); assert.equal(r.disposed, 1);
});
test('失敗停下後再連續停止兩次：資源只釋放一次', async () => {
  const r = await run(Array(12).fill(false), true);
  assert.equal(r.disposed, 1);
});
test('正常播放再停止兩次：只釋放一次', async () => {
  const r = await run([true], true);
  assert.equal(r.disposed, 1); assert.equal(r.failed, false);
});
