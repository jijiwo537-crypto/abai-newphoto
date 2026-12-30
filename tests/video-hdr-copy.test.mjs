/* HDR 影片：先掛原檔停在第一格，預覽檔轉好才換過去播。取 utils/videoSource.ts 真正的 holdUntil 原文，用假的影片元件驗每一種先後順序 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../utils/videoSource.ts', import.meta.url), 'utf8');
const a = src.indexOf('const holdUntil ='), b = src.indexOf('\n};\n', a) + 3;
assert.ok(a > 0 && b > a);
const js = transformSync(src.slice(a, b) + '\nreturn holdUntil;', { loader: 'ts' }).code;
const names = ['later', 'videoSwap', 'bindLoop', 'dropLoop', 'loopOf', 'sounds', 'dropSound', 'openSound', 'whenFirstFrame', 'markPreviewCopy'];
class FakeVideo {
  constructor() { this.src = 'original'; this.autoplay = true; this.on = {}; this.stopped = true; this.plays = 0; }
  get paused() { return this.stopped; }
  play() { this.stopped = false; this.plays++; return Promise.resolve(); }
  pause() { this.stopped = true; }
  addEventListener(k, f) { this.on[k] = f; }
}
const rig = () => {
  const bound = new Map(), marks = [], dropped = [], first = [], later = new Map(), videoSwap = new Map(); let finish;
  const env = { later, videoSwap, bindLoop: (el, l) => { if (l) bound.set(el, l); else bound.delete(el); }, dropLoop: u => dropped.push(u), loopOf: el => bound.get(el), sounds: new Map(), dropSound() {}, openSound() {}, whenFirstFrame: (el, cb) => first.push(el.src), markPreviewCopy: (el, on) => marks.push(on) };
  const hold = new Function(...names, js)(...names.map(n => env[n])), el = new FakeVideo(), file = new Promise(r => { finish = r; });
  hold(el, 'blob:1', file, () => {});
  return { el, bound, marks, dropped, first, later, videoSwap, done: async v => { const w = videoSwap.get(el); finish(v); await w; } };
};
const LOOP = { url: 'loop', path: '/l', period: 5, times: 48, length: 5 };
test('等的時候不會真的播；轉好就換成預覽檔開始播', async () => {
  const r = rig(); await r.el.play(); assert.equal(r.el.plays, 0); assert.equal(r.el.paused, false); assert.equal(r.el.autoplay, false);
  await r.done(LOOP); assert.equal(r.el.src, 'loop'); assert.equal(r.el.plays, 1); assert.equal(r.el.paused, false); assert.equal(r.bound.get(r.el), LOOP);
  assert.deepEqual(r.first, ['loop']); assert.equal(r.later.size + r.videoSwap.size, 0); assert.deepEqual(r.dropped, []); assert.deepEqual(r.marks, [true]);
});
test('等的時候按了暫停（動畫頁）：換好之後停著，不會自己跑起來', async () => {
  const r = rig(); r.el.pause(); assert.equal(r.el.paused, true); await r.done(LOOP); assert.equal(r.el.src, 'loop'); assert.equal(r.el.plays, 0); assert.equal(r.el.autoplay, false);
});
test('等的時候影片被刪掉：不再動它', async () => {
  const r = rig(); r.later.delete(r.el); await r.done(LOOP); assert.equal(r.el.src, 'original'); assert.equal(r.bound.size, 0); assert.deepEqual(r.first, []);
});
test('轉不成：放掉、改播原檔', async () => {
  const r = rig(); await r.done(null); assert.deepEqual(r.marks, [false]); assert.equal(r.el.src, 'original'); assert.equal(r.el.plays, 1); assert.deepEqual(r.dropped, ['blob:1']);
});
test('預覽檔播不了：退回原檔，只退一次', async () => {
  const r = rig(); await r.done(LOOP); r.el.on.error(); assert.equal(r.el.src, 'original'); assert.equal(r.bound.size, 0); assert.deepEqual(r.dropped, ['blob:1']); assert.equal(r.el.plays, 2);
  r.el.on.error(); assert.deepEqual(r.dropped, ['blob:1']); assert.deepEqual(r.marks, [true, false]);   // 改播原檔就不能再用預覽檔的換算
});
test('預覽檔跟存檔用同一種讀法：像素格式、顏色設定一樣，而且不在讀的時候縮小', () => {
  const s = fs.readFileSync(new URL('../ios/App/App/VideoWriterPlugin.swift', import.meta.url), 'utf8');
  const copy = s.slice(s.indexOf('func previewCopy'), s.indexOf('writer.startSession', s.indexOf('func previewCopy'))), read = copy.match(/AVAssetReaderTrackOutput\(track: t, outputSettings: \[(.*)\]\)/)[1];
  assert.match(read, /kCVPixelFormatType_32BGRA/); assert.match(read, /AVVideoColorPropertiesKey: c709/); assert.doesNotMatch(read, /WidthKey|HeightKey/);
  assert.match(s.slice(s.indexOf('class FrameReader'), s.indexOf('func frame(at')), /kCVPixelFormatType_32BGRA/);
});

test('HDR 測項分得出「顏色錯」和「不是同一格」', () => {
  const q = fs.readFileSync(new URL('../utils/nativeQAVideoGrab.ts', import.meta.url), 'utf8'), i = q.indexOf('export const splitGap'), split = new Function(transformSync(q.slice(i, q.indexOf('\n};', i) + 3).replace('export ', ''), { loader: 'ts' }).code + ';return splitGap')();
  const base = Array.from({ length: 24 * 40 * 4 }, (_, k) => 60 + k % 80), moved = base.slice(), off = base.map(x => x + 8); for (let k = 0; k < 24 * 40 * .06; k++) for (let c = 0; c < 3; c++) moved[k * 4 + c] += 120;
  const a = split(moved, base), b = split(off, base); assert.ok(a.all > 6 && a.colour < .01); assert.ok(b.all > 7 && b.colour > 7);
});
