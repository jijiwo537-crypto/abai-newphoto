import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('選中物件的震動是中等力道，不會又變回感覺不到的輕震', () => {
  assert.match(read('utils/haptics.ts'), /select[\s\S]{0,400}style:\s*'medium',\s*intensity:\s*0\.7/);
});
test('欄位玻璃：網頁的形狀跟交給原生的是同一組數字，原生靠多出來的高度認出那一塊', () => {
  const css = read('components/CrosspageChrome.css'), ts = read('utils/crosspageGlass.ts');
  assert.match(ts, /inset: 8, top: 34, bottom: 0, below: 40/); assert.match(ts, /CROSS_GLASS_EXTRA = 37/);
  assert.match(css, /--cross-glass-inset:8px/); assert.match(css, /--cross-glass-bottom:-40px;--cross-glass-r:34px;/); assert.match(css, /\.cross-glass>div\{width:100%;height:calc\(100% \+ 37px\)\}/);
});
test('欄位只有上面兩個角是圓的：兩側直直往下伸到螢幕外，下面不往內收', () => {
  const css = read('components/CrosspageChrome.css');
  assert.match(css, /border-radius:var\(--cross-glass-r\) var\(--cross-glass-r\) 0 0;/); assert.match(css, /round var\(--cross-glass-r\) var\(--cross-glass-r\) 0 0\)/);
  assert.doesNotMatch(css, /--cross-glass-rb/);
});
test('欄位本身沒有底色、裁切、遮罩、透明度：任何一個都會讓玻璃透不到後面的預覽', () => {
  const css = read('components/CrosspageChrome.css'), last = css.slice(css.indexOf('/* v20'));
  assert.match(last, /\.cross-footer\{overflow:visible\}/);
  assert.match(last, /data-cross-photo-panel=true\]\{margin-inline:0;border:0;background:none;border-radius:0;box-shadow:none\}/);
});
