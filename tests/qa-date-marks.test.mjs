/* 右下角日期的判定：有印就抓得到、沒印就不能過；整張成品偏暗一點也不受影響（以前比角落平均亮度會誤判） */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const s = fs.readFileSync(new URL('../utils/nativeQAVideoGrab.ts', import.meta.url), 'utf8'), i = s.indexOf('export const dateMarks');
const marks = new Function(transformSync(s.slice(i, s.indexOf('\n};', i) + 3).replace('export ', ''), { loader: 'ts' }).code + ';return dateMarks;')();
const W = 640, H = 480;
const rig = (date, shift) => { let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647, a = new Float32Array(W * H * 4), b = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (y * W + x) * 4, base = 60 + x / 8; b[p] = base; a[p] = base + shift + (rnd() - .5) * 16; if (date && y > 440 && y < 456 && x > 500 && x < 600 && (x >> 2) % 3 === 0) a[p] += 70; }
  return marks(a, b, W, H); };
const pass = m => m.right >= 10 && m.right >= 3 * (m.left + 1);
test('有日期就抓得到，整張偏暗 2 階也一樣', () => { assert.ok(pass(rig(true, 0))); assert.ok(pass(rig(true, -2))); });
test('沒有日期就不過，整張偏亮 5 階也一樣', () => { assert.ok(!pass(rig(false, 0))); assert.ok(!pass(rig(false, 5))); });
