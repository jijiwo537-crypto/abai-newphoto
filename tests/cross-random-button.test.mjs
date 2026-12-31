import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('跨頁拼圖的隨機排列：框跟動畫頁沒選中的按鈕一樣亮',()=>{
 const css=read('components/CrosspageChrome.css'),btn=read('utils/scoreFeedback.ts'),panel=read('components/layoutPanels.tsx');
 const motion=css.match(/data-cross-tab=motion\][^{]*button\[class\*="border-white\/10"\]\{border-color:(rgba\([^)]*\))/)[1];
 assert.ok(btn.match(/CROSS_RANDOM_BTN = '([^']*)'/)[1].includes(`border-[${motion}]`));
 assert.doesNotMatch(panel,/SCORE_RANDOM_BTN/);assert.equal(panel.split('className={CROSS_RANDOM_BTN}').length,3);
});
test('導入相簿：編輯／拼圖／批量編輯下面有一條跟上面同樣的分割線',()=>{const g=read('components/NativeGallery.tsx');assert.match(g,/modes && ok && <div aria-hidden="true" data-pick-line className="absolute inset-x-0 bottom-0 border-t-\[0\.5px\] border-white\/15/);});

test('多選相簿：已勾選的按下去不再變暗、勾勾沒有影子（導入相簿和相機相簿同一種）',()=>{
 const g=read('components/NativeGallery.tsx'),c=read('components/GalleryOverlay.tsx');
 assert.match(g,/\.abg-cell:not\(\.sel\):not\(\[data-was="1"\]\):active img\.on \{ filter: brightness/);assert.equal((g.match(/abg-cell[^\n]*:active/g)||[]).length,1);
 assert.match(g,/onPointerDown=\{e => \{ e\.currentTarget\.dataset\.was = sel/);
 for(const s of [g,c])assert.doesNotMatch(s.match(/\.chk \{[^}]*\}/)[0],/shadow/);
});

test('進編輯的人像、仿色：帶濾鏡的那一層不會被「撐滿」規則拉變形；參考圖按下去不縮放；濾鏡、特效的框是 1.35',()=>{
 assert.match(read('components/studioAlign.ts'),/\.studio-fit > div > canvas:not\(\[data-studio-look\]\)/);
 const m=read('components/ColorMatchStudio.tsx'),row=m.slice(m.indexOf('<div data-cm-refs'),m.indexOf('ref={refInputRef} type="file"'));assert.doesNotMatch(row,/active:scale/);
 const css=read('styles.css'),ring=css.slice(css.indexOf(':has(> div > [data-sel-ring="wide"])::after'));assert.match(ring.slice(0,900),/stroke-width=%221\.85%22/);
});
