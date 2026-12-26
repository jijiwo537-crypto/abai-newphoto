/* 12/26 使用者：剛導入影片全黑、過幾秒才出現。取 utils/videoSource.ts 真正的 whenVisible 原文驗：黑的就不換、不黑才換、最多等多久 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../utils/videoSource.ts', import.meta.url), 'utf8');
const a = src.indexOf('const whenVisible ='), b = src.indexOf('\n};\n', a) + 3; assert.ok(a > 0 && b > a);
const js = transformSync(src.slice(a, b) + '\nreturn whenVisible;', { loader: 'ts' }).code;
const run = async ({ darkFor, max, dropAt = 1e9, ready = 4 }) => {
  let now = 0; const q = []; const el = { readyState: ready };
  const f = new Function('performance', 'setTimeout', 'clearTimeout', 'isDark', js)({ now: () => now }, (fn, ms) => { q.push([now + ms, fn]); return q.length - 1; }, i => { q[i][1] = null; }, () => now < darkFor);
  let got = null; f(el, max, () => now < dropAt, w => { got = w; });
  for (let i = 0; i < q.length && i < 500; i++) { now = Math.max(now, q[i][0]); q[i][1]?.(); }
  return got;
};
test('畫得出來就馬上換', async () => assert.equal(await run({ darkFor: 0, max: 8000 }), 0));
test('還是黑的就先不換，等到不黑才換', async () => { const w = await run({ darkFor: 2000, max: 8000 }); assert.ok(w >= 2000 && w <= 2200, String(w)); });
test('一直是黑的：等到上限就放行，不會永遠卡住', async () => { const w = await run({ darkFor: 1e9, max: 3000 }); assert.ok(w >= 3000 && w <= 3200, String(w)); });
test('資料還沒到也不換', async () => assert.ok(await run({ darkFor: 0, max: 1000, ready: 1 }) >= 1000));
test('等的時候影片被刪掉：不再動它', async () => assert.equal(await run({ darkFor: 5000, max: 8000, dropAt: 1000 }), null));
test('有「真的有畫面」的通知時，不拿播放時間當成有畫面', () => assert.match(src, /currentTime > \.25 && !\(el as any\)\.requestVideoFrameCallback/));
test('原生第一格：沒有畫面的記號要跳過、讀不到改請系統給縮圖', () => {
  const s = fs.readFileSync(new URL('../ios/App/App/VideoWriterPlugin.swift', import.meta.url), 'utf8'), f = s.slice(s.indexOf('func firstFrame'), s.indexOf('needsPreviewCopy(_ t'));
  assert.match(f, /while pb == nil/); assert.match(f, /AVAssetImageGenerator/); assert.match(f, /appliesPreferredTrackTransform = true/);
});
