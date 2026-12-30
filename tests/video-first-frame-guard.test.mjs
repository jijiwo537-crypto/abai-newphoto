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
  const f = new Function('performance', 'setTimeout', 'clearTimeout', 'shows', js)({ now: () => now }, (fn, ms) => { q.push([now + ms, fn]); return q.length - 1; }, i => { q[i][1] = null; }, () => el.readyState >= 2 && now >= darkFor);
  let got = null; f(el, max, () => now < dropAt, w => { got = w; });
  for (let i = 0; i < q.length && i < 500; i++) { now = Math.max(now, q[i][0]); q[i][1]?.(); }
  return got;
};
test('連續看到兩次有畫面就換，不多等', async () => assert.ok(await run({ darkFor: 0, max: 8000 }) <= 150));
test('還是黑的就先不換，等到不黑才換', async () => { const w = await run({ darkFor: 2000, max: 8000 }); assert.ok(w >= 2000 && w <= 2350, String(w)); });
test('一直是黑的：等到上限就放行，不會永遠卡住', async () => { const w = await run({ darkFor: 1e9, max: 3000 }); assert.ok(w >= 3000 && w <= 3200, String(w)); });
test('資料還沒到也不換', async () => assert.ok(await run({ darkFor: 0, max: 1000, ready: 1 }) >= 1000));
test('等的時候影片被刪掉：不再動它', async () => assert.equal(await run({ darkFor: 5000, max: 8000, dropAt: 1000 }), null));
test('有「真的有畫面」的通知時，不拿播放時間當成有畫面', () => assert.match(src, /currentTime > \.25 && !\(el as any\)\.requestVideoFrameCallback/));
test('原生第一格：沒有畫面的記號要跳過、讀不到改請系統給縮圖', () => {
  const s = fs.readFileSync(new URL('../ios/App/App/VideoWriterPlugin.swift', import.meta.url), 'utf8'), f = s.slice(s.indexOf('func firstFrame'), s.indexOf('needsPreviewCopy(_ t'));
  assert.match(f, /while pb == nil/); assert.match(f, /AVAssetImageGenerator/); assert.match(f, /appliesPreferredTrackTransform = true/);
});
test('檢查跟真正畫上去走同一條（顯示卡那條黑、2D 有畫面時也要擋住）', () => {
  const f = src.slice(src.indexOf('const shows ='), src.indexOf('const whenVisible =')); assert.match(f, /drawVideoCell\(el, cv, g/); assert.match(f, /distrustGl\(el\)/);
});
test('播放器中途沒資料：交出上一格，不去畫 <video>', () => assert.match(src, /if \(!ov && \(el\.readyState < 2 \|\| hopping\.has\(el\)\)\) \{ const last = frameCache\.get\(el\); if \(last && last\.tok !== -1/));
/* 取 syncSound 真正的原文跑：什麼時候才能出聲 */
const c = src.indexOf('const syncSound ='), d = src.indexOf('\n};\n', c) + 3, sjs = transformSync(src.slice(c, d) + '\nreturn syncSound;', { loader: 'ts' }).code;
const speaks = ({ still = false, hold = false, covered = 0, ready = 4 }) => {
  const el = { paused: false, seeking: false, readyState: ready }, s = { key: 'k', id: 1, told: false, at: 0 };
  const f = new Function('sounds', 'audioSuspended', 'later', 'waiting', 'audible', 'document', 'performance', 'soundApi', 'rawTime', sjs)(new Map([[el, s]]), covered, new Map(hold ? [[el, 1]] : []), new Map(still ? [[el, null]] : []), new Map([['k', el]]), { hidden: false }, { now: () => 5000 }, async () => null, () => 0);
  f(el); return s.told;
};
test('聲音：畫面動了才出聲；還在用第一格頂著、還在轉檔、載入動畫還蓋著都不出聲', () => {
  assert.equal(speaks({}), true); assert.equal(speaks({ still: true }), false); assert.equal(speaks({ hold: true }), false); assert.equal(speaks({ covered: 1 }), false);
});
test('載入動畫蓋著時關掉影片聲音，收掉才打開', () => { const a = fs.readFileSync(new URL('../App.tsx', import.meta.url), 'utf8'); assert.match(a, /const importCovered = creativeImporting \|\| isImporting;\n  useEffect\(\(\) => \{ if \(!importCovered\) return; suspendPreviewAudio\(\); return \(\) => resumePreviewAudio\(\); \}, \[importCovered\]\);/); });
