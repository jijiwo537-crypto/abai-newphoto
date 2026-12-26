import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withAsciiMetric,ASCII_RANGE_LOWS} from '../utils/asciiControls.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('「主體」預設整個主體都有字，舊的四格範圍設定也不會變成空值',()=>{
 assert.equal(ASCII_RANGE_LOWS[4],0);assert.equal(withAsciiMetric({metric:0,low:20,ranges:[20,20,10,20]},4).low,0);
 const back=withAsciiMetric(withAsciiMetric({metric:3,low:35,ranges:[20,20,10,20,0]},4),3);assert.equal(back.low,35);
});
test('主體辨識只有一份：遮色片和 ASCII 走同一個原生入口，離開工具就放掉',()=>{
 const ed=read('components/ImageEditor.tsx'),art=read('components/ArtStudio.tsx'),v=read('utils/artVector.ts');
 assert.match(ed,/await selectNatively\(/);assert.match(art,/await selectNatively\(/);assert.doesNotMatch(ed+art,/\.subjectMask\(/);
 assert.match(v,/sampled=null;subject=null;/);assert.match(v,/o\.metric===4&&hasArtSubject\(source\)\]/);
});
