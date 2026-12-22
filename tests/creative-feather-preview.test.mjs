import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('creative feather input retains original physical-pixel quality without readback or asynchronous replacement',()=>{
 const s=read('utils/creativeFeatherSurface.ts'),a=read('utils/creativeSeamless.ts');
 assert.doesNotMatch(s,/getImageData|putImageData|toDataURL|readPixels|setTimeout|requestAnimationFrame/);
 assert.match(s,/const m=ctx.getTransform\(\)/);assert.match(s,/decoded.get\(p.src\)/);assert.match(s,/imageSmoothingQuality='high'/);
 assert.match(s,/cell.key!==cropKey\|\|cell.image!==image/);
 assert.match(s,/if\(nativeBytes>maxBytes\)/);
 assert.match(s,/maxBytes=448\*1024\*1024/);
 assert.match(s,/if\(!scene\)\{this.clearNative\(\)/);
 const fallback=readFileSync(new URL('../utils/creativeViewportFeatherSurface.ts',import.meta.url),'utf8');
 assert.match(fallback,/resident<=64\*1024\*1024/);
 assert.match(fallback,/if\(hx.height!==1\)hx.height=1/);
 assert.match(a,/if\(preview\)[\s\S]*?this.interactive.paint/);
 const c=readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8');assert.match(c,/regionPaintRef.current=\(\)=>/);assert.match(c,/const photoRegion=photoRegionRef.current/);
 assert.match(c,/const finishRegionEdit=\(\)=>[\s\S]*?setPhotoRegion\(photoRegionRef.current\)/);
 assert.match(c,/<RegionLiveRange/);
 const range=read('components/RegionLiveRange.tsx');
 assert.match(range,/onPointerUp=\{finish\} onPointerCancel=\{finish\}/);
});
test('pinch only moves one matrix: no repaint, no relayout, held and released are the same state',()=>{
 const c=readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8');
 assert.match(c,/liveViewPaintRef.current = baseCss && imageState/);
 // 縮放只寫一個矩陣；一張圖模式在任何重畫之前就 return（唯一例外：剛從局部畫布換過來，先補畫整張一次）
 const live=c.slice(c.indexOf('liveViewPaintRef.current = baseCss && imageState'));
 const fit=live.slice(live.indexOf('if(fitDensity()){'),live.indexOf('let camOk='));
 assert.match(fit,/placeFrame\(next,true\);pinchCamRef\.current=\{k:1\};L\?\.track\(\);[\s\S]*return;\s*\}\s*$/);
 assert.equal((fit.match(/renderToCanvasRef\.current\(/g)||[]).length,1);
 assert.match(c,/translate\(\$\{baseCss\.w \* \(1 - k\) \/ 2\}px, \$\{baseCss\.h \* \(1 - k\) \/ 2\}px\) scale\(\$\{k\}\)/);
 assert.match(c,/const scale=fitScale\(baseCss.w,cs.w,fitDensity\(\)\?1:viewT.k\)/);
 assert.match(c,/renderToCanvasRef.current\(canvas,scale\)/);
 assert.match(c,/const handlePointerUp[\s\S]*?flushView\(true\)/);
 assert.match(c,/committedViewRef.current !== viewT/);
});
