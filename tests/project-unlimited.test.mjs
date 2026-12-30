import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('專案沒有數量上限，存檔、複製、首頁都不再擋', () => {
  for (const f of ['App.tsx', 'components/HomePage.tsx', 'utils/toolDraft.ts', 'utils/collageDraft.ts', 'utils/projectCapacity.ts'])
    assert.doesNotMatch(read(f), /PROJECT_LIMIT|withProjectCapacity|專案已達/, f);
});
test('離螢幕遠的封面不掛圖，但小圖留在快取', () => {
  const home = read('components/HomePage.tsx');
  assert.match(home, /\{preview && near && <img src=\{preview\}/);
  assert.match(home, /rootMargin: '100% 0px'/);
});
test('封面小圖快取夠放很多專案，沒超過時不整份翻', () => {
  const cache = read('utils/projectCoverCache.ts');
  assert.ok(+/const diskLimit = (\d+)/.exec(cache)[1] >= 400);
  assert.match(cache, /if \(count\.result <= diskLimit\) return;/);
});
