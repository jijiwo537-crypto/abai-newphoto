/* 12/26 第六十四輪：大照片先用工作圖頂著時，尺寸一律用原圖的；不知道就不預先掛人像／仿色 */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import esbuild from 'esbuild';
const out=await esbuild.build({entryPoints:['utils/photoDims.ts'],bundle:true,format:'esm',write:false});
const {photoDims,dimsText,studioWarmOk}=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
const small={naturalWidth:2048,naturalHeight:1536},big={naturalWidth:4032,naturalHeight:3024};
test('工作圖：顯示原圖尺寸，1200 萬像素不預先掛',()=>{const d=photoDims(small,true,{w:4032,h:3024});assert.equal(dimsText(d),'4032×3024');assert.equal(studioWarmOk(dimsText(d)),false);});
test('工作圖但還不知道原圖多大：先不顯示、也不預先掛',()=>{assert.equal(photoDims(small,true,undefined),null);assert.equal(studioWarmOk('-'),false);});
test('不是工作圖：照它自己的尺寸；小照片照常預先掛',()=>{assert.equal(studioWarmOk(dimsText(photoDims(small,false,null))),true);assert.equal(studioWarmOk(dimsText(photoDims(big,false,null))),false);});
test('編輯器只從同一個地方設尺寸',()=>{const s=fs.readFileSync('components/ImageEditor.tsx','utf8');assert.equal(s.match(/setImageDimensions\(/g).length,1);assert.ok(s.includes('if (!studioWarmOk(imageDimensions)) return;'));});
