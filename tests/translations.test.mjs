import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
/* 12/9 多語言：每一條都有簡中／日／韓／英，而且 {0}{1}… 佔位符一個都不能少（少了會把數字吃掉） */
const cat = JSON.parse(fs.readFileSync(new URL('../utils/translations.json', import.meta.url), 'utf8'));
const marks = s => (s.match(/\{\d+\}/g) || []).sort().join(',');
test('翻譯完整、佔位符一致', () => {
  for (const [zh, row] of Object.entries(cat)) for (const lang of ['zh-Hans', 'ja', 'ko', 'en']) {
    assert.ok(row[lang] && row[lang].trim(), `${zh} 缺 ${lang}`);
    assert.equal(marks(row[lang]), marks(zh), `${zh} 的 ${lang} 佔位符不一致`);
  }
});
