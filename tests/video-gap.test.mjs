import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* 聲音先開始、畫面晚一點的影片：空檔裡系統給的是全黑的一格（12/26 使用者回報）。
   第一格、存檔讀格、循環檔、HDR 預覽檔四個地方都要避開；少一處，那裡就會黑 */
const src = readFileSync(new URL('../ios/App/App/VideoWriterPlugin.swift', import.meta.url), 'utf8');
const body = (from, to) => { const i = src.indexOf(from); assert.ok(i > 0, from); return src.slice(i, src.indexOf(to, i + from.length)); };
test('第一格從真正有畫面的時間開始讀', () => assert.match(body('func firstFrame(', 'private static func needsPreviewCopy'), /restart\(at: fr\.gaps\.first\)/));
test('存影片每一格都避開空檔', () => assert.match(body('func frame(at wanted', '@objc'), /let t = gaps\.held\(wanted\)/));
test('循環檔把空檔補成旁邊那一格；沒有空檔的影片走原本的路', () => {
  const s = body('func loopFile(', '// MARK: 編輯時影片的聲音');
  assert.match(s, /Gaps\(v\)\.empty\.isEmpty/); assert.match(s, /insertFilled\(v, into: t/); assert.match(s, /scaleTimeRange\(/);
});
test('HDR 預覽檔不寫空檔裡的黑畫面，開頭先放第一格', () => {
  const s = body('func previewCopy(', 'func loopFile(');
  assert.match(s, /if gaps\.inside\(pts\) \{ return true \}/); assert.match(s, /CMSampleBufferCreateCopyWithNewTiming/);
});
test('停著跳時間點：跳好之後還要再拿幾次畫面（不能把舊的那一格記成新的）', () => {
  const v = readFileSync(new URL('../utils/videoSource.ts', import.meta.url), 'utf8');
  assert.match(v, /seekedAt\.set\(el, performance\.now\(\)\)/); assert.match(v, /setRawTime\(el, at \+ \.001\)/); assert.match(v, /\(n \* 10 \+ settling\(x\)\) \* 1e7/);
});
