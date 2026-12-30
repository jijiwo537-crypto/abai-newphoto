import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('接回跨頁拼圖：兩條路都先做好小副本才放上畫面', () => {
  const s = read('components/GridLayoutTool.tsx');
  assert.equal(s.match(/await restorePhotos\(restored\);\s+if \(!alive\) return;[\s\S]{0,120}?setPages\(restored\.pages\)/g)?.length, 2);
});
test('一次最多做兩張、一張失敗不擋整份、同一張只做一次', async () => {
  const src = read('utils/previewCopies.ts');
  const body = /export async function ensurePreviewCopies\(urls: \(string \| undefined\)\[\]\): Promise<void> \{([\s\S]*?)\n\}/.exec(src)[1]
    .replace('(u): u is string', '(u)').replace(/as string/g, '');
  let live = 0, most = 0; const seen = [];
  const one = async u => { seen.push(u); live++; most = Math.max(most, live); await new Promise(r => setTimeout(r, 3)); live--; if (u === 'b') throw Error('壞掉'); };
  const run = new Function('ensurePreviewCopy', 'urls', 'setTimeout', `return (async () => {${body}})()`);
  await run(one, ['a', 'b', undefined, 'a', 'c', 'd', 'e'], (f, ms) => { const t = setTimeout(f, ms); t.unref(); return t; });
  assert.deepEqual(seen.sort(), ['a', 'b', 'c', 'd', 'e']); assert.equal(most, 2);
});
