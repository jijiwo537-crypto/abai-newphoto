/* 影片的顏色要照存檔那一套：三種換算跟存檔第一格比，選最像的（utils/videoFrameGL.ts 的 pickWay 原文） */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformSync } from 'esbuild';
const src = fs.readFileSync(new URL('../utils/videoFrameGL.ts', import.meta.url), 'utf8'), line = src.split('\n').find(l => l.startsWith('export const pickWay'));
const pickWay = new Function(transformSync(line.replace('export ', ''), { loader: 'ts' }).code + ';return pickWay')();
test('明顯最像的那一種才用', () => { assert.equal(pickWay([.5, 7.8, 8.2]), 0); assert.equal(pickWay([8.8, .6, 16]), 1); assert.equal(pickWay([8.8, 16, .6]), 2); });
test('影片已經走了一兩格、三種都多差一點：還是選得對', () => assert.equal(pickWay([9.5, 2.1, 17]), 1));
test('分不出來（畫面太暗太白、或三種都不像）就不猜', () => { assert.equal(pickWay([.2, .3, .3]), undefined); assert.equal(pickWay([12, 20, 25]), undefined); });
