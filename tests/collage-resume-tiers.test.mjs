import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const collage = readFileSync(new URL('../components/CollageTool.tsx', import.meta.url), 'utf8');
const tiers = readFileSync(new URL('../utils/photoTiers.ts', import.meta.url), 'utf8');
test('接回草稿：物件照片走解析度分級、一次一張，不整張原圖解開', () => {
  const at = collage.indexOf('const restoreSrcs'), part = collage.slice(at, at + 2600);
  assert.ok(at > 0);
  assert.match(part, /for \(const src of restoreSrcs\.keys\(\)\)[\s\S]*await openObjectPhoto\(/);
  assert.doesNotMatch(part, /new Image\(\)/);
});
test('接回時先問出檔案類型，去背圖保留透明', () => {
  assert.match(tiers, /openObjectPhoto[\s\S]*\.blob\(\)\)\.type[\s\S]*openTiered\(src, type, initialLong\)/);
});
