import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
test('F20 用修過亮部的那一份色表，而且網址換過（不會拿到舊的暫存）',()=>{
 assert.equal(createHash('md5').update(read('public/luts/f21.webp')).digest('hex'),'18b29e9601468995cd007042d0f596dd');
 assert.match(String(read('App.tsx')),/name: 'F20', url: '\.\/luts\/f21\.webp\?v=3'/);
});
test('編輯裡的人像、仿色縮放：後面的東西一起藏、兩個分頁不搶同一份',()=>{
 const t=String(read('utils/toolZoom.ts')),e=String(read('components/ImageEditor.tsx'));
 assert.match(t,/hideUnder\(l\)/);assert.match(t,/!this\.live && owner === this\) void this\.api\.sync/);assert.match(t,/this\.seq = \+\+seqN/);assert.match(t,/this\.gen = \+\+genN/);
 assert.match(e,/dispatchEvent\(new Event\(TOOL_ZOOM_SHOWN\)\)/);
});
test('構圖用過的原圖、相簿縮圖用完就放掉',()=>{
 for(const p of ['components/GridLayoutTool.tsx','components/CollageTool.tsx'])assert.match(String(read(p)),/im instanceof HTMLImageElement \? \(\) => im\.removeAttribute\('src'\)/);
 assert.match(String(read('utils/nativeGallery.ts')),/registerTrim\('gallery-thumbs', \(\) => dropThumbs\(0\)\)/);
});
test('構圖：底圖、中間那張、螢幕上那張都會還；照片沒準備好不切進去',()=>{
 const c=String(read('components/ComposeStudio.tsx')),e=String(read('components/ImageEditor.tsx')),u=String(read('utils/compose.ts'));
 assert.match(c,/if \(baseAlive\.current !== mine\) mine\.width = mine\.height = 0/);assert.match(c,/if \(seen && !seen\.isConnected\) seen\.width/);
 assert.match(u,/if \(out !== staged\) staged\.width = staged\.height = 0/);
 assert.match(e,/if \(plain && isDirtyRef\.current\) paintNowRef\.current\(\)/);assert.match(e,/照片還沒出來，等一下/);
});
test('仿色兩種方案上限都是 150、各記各的強度',()=>{
 const m=String(read('components/ColorMatchStudio.tsx'));assert.match(m,/STRENGTH_MAX = 150/);assert.match(m,/strengths\[picked\]/);
});
test('原生玻璃按鈕：系統分頁列掛在自己的畫面控制器底下（掛錯層會當掉）',()=>{
 const o=String(read('ios/App/App/ABAIOverButtons.swift'));assert.match(o,/hostView === web \|\| web\.isDescendant\(of: hostView\)/);assert.match(o,/if isStrip, let hostView = host\.viewIfLoaded \{ hostView\.addSubview\(box\) \}/);
});
test('濾鏡、特效卡片：整張只裁一次、曲率連續的圓角；一次選多張不放構圖；離開構圖先收原生按鈕',()=>{
 const c=String(read('styles.css'));assert.match(c,/\.look-card \{ clip-path: path\("M9\.172 0L/);
 for(const p of ['components/GridLayoutTool.tsx','components/ImageEditor.tsx'])assert.doesNotMatch(String(read(p)),/h-\[76px\] rounded-lg/);
 assert.match(String(read('components/CollageTool.tsx')),/hideCompose=\{allEditing\}/);
 assert.match(String(read('utils/nativeOver.ts')),/useLayoutEffect\(\(\) => \{ gone\.current\(\); \}\)/);
 assert.match(c,/\.studio-wait :is\(\[data-beauty-controls\]/);
 assert.match(String(read('components/ColorMatchStudio.tsx')),/data-match-hist/);
});
