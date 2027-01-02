/* 12/29 使用者：照片外面不要有淡淡的陰影，所有地方都一樣。
   放照片的框（data-export-media、拖曳中的縮圖、拿起的整頁）都不准有陰影；按鈕、把手、選單的陰影不算 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('放照片、成品的框沒有陰影', () => {
  let seen = 0;
  for (const f of readdirSync(new URL('../components/', import.meta.url)).filter(f => f.endsWith('.tsx'))) for (const [i, l] of read(`components/${f}`).split('\n').entries()) if (l.includes('data-export-media')) {
    seen++; assert.doesNotMatch(l, /(^|[^-])shadow-(sm|md|lg|xl|2xl|\[)|drop-shadow/, `${f}:${i + 1}`);
  }
  assert.ok(seen >= 4, `只找到 ${seen} 個放照片的框`);
});
test('裁切、拖曳中的照片、拿起的整頁也沒有', () => {
  assert.doesNotMatch(read('components/ColorMatchStudio.tsx'), /overflow-hidden rounded-sm shadow/);
  const grid = read('components/GridLayoutTool.tsx');
  assert.doesNotMatch(grid, /container\.style\.boxShadow/); assert.doesNotMatch(grid, /boxShadow: lifted/);
  assert.doesNotMatch(read('ios/App/App/SwapThumbPlugin.swift'), /shadowOpacity/);
});
