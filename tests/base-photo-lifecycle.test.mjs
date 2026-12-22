import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const code=ts.transpileModule(read('../utils/photoPreviewResolution.ts'),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {photoPreviewCapacity}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('occupancy edits retain pixel density without per-frame capacity changes',()=>{
 let cap=0;
 for(const screen of [800,2100,1900,950,2099,900]){const next=photoPreviewCapacity(screen,cap,4096);assert.ok(next>=screen);assert.ok(next>=cap);cap=next;}
 assert.equal(cap,2304);
 assert.equal(photoPreviewCapacity(8000,cap,4096),4096);
 assert.equal(photoPreviewCapacity(900,0,1200),1200);
 const collage=readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8');
 // 放手後把整張換成預先畫好的圖塊：12/22 拿掉（縮放不再重畫畫布，換圖塊只會讓文字、毛玻璃位移不到一個像素）
 assert.doesNotMatch(collage,/StableSceneTiles|stableScene/);
 assert.match(collage,/release.current=holdPhotoInteraction\(\)/);
});
test('effects preflight uses the real persistent surface and shares captured endpoints',()=>{
 const collage=readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8'),fx=read('../utils/photoFx.ts');
 assert.match(fx,/warmFx\(id,retained.surface\)/);
 assert.match(collage,/await awaitPhotoIdle\(\);if\(cancelled\)return/);
 assert.match(collage,/scene:\{black:scenes\[1\],white:scenes\[2\],placements\}/);
 assert.match(collage,/input:resident\?\.input\|\|regionSpatialInput.current/);
});
test('tab changes retain one bounded warm pipeline and snapshots keep geometry pixels',()=>{
 const collage=readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8'),gl=read('../utils/glEffects.ts');
 assert.match(collage,/snapshot.width=cached.cv.width;snapshot.height=cached.cv.height/);
 assert.match(collage,/releasePhotoFxSurface\(surface\)/);
 assert.match(collage,/regionColour.current\?\.hide\(\)/);
 assert.match(collage,/if\(resident\?\.shown\)resident.shown.style.display='none'/);
 assert.match(collage,/regionStaticSnapshot.current=\{cv:snapshot\}/);
 assert.match(collage,/const releaseRegionPresentation = \(\) => \{\s*regionColour.current\?\.dispose\(\)/);
 assert.match(collage,/useEffect\(\(\) => \(\) => releaseRegionPresentation\(\), \[\]\)/);
 assert.match(collage,/ImageAdjustPanel, FX_PARAM_DEFAULTS/);
 assert.match(read('../utils/fxParamDefaults.ts'),/export const FX_PARAM_DEFAULTS/); // 預設值已移到獨立檔案
 assert.match(collage,/regionSpatialActive.current=activeTab!=='motion'/);
 assert.match(collage,/regionColourActive.current=activeTab!=='motion'/);
 assert.match(gl,/disposeFxSurface\(canvas:HTMLCanvasElement\)[\s\S]*?surfaces.delete\(canvas\)[\s\S]*?releaseSharedGl\(gl\)/);
});
test('returning camera controls has stable thermostat geometry without entry translation',()=>{
 const ui=read('../components/CameraInterface.tsx');
 const row=ui.slice(ui.indexOf('<div data-camera-main-row'),ui.indexOf("activeControl === 'filters' ?",ui.indexOf('<div data-camera-main-row')));
 assert.doesNotMatch(row,/animate-in/);assert.match(row,/aria-label="色溫".*w-\[52px\] h-\[52px\]/);
});
test('continuous geometry gestures release native effect pools without waiting for idle',()=>{
 const collage=readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8');
 const start=collage.indexOf('if(regionPhoto&&isMain&&reuse&&base!==reuse');
 assert.ok(start>=0);
 const block=collage.slice(start,collage.indexOf('objFxCache.current.set(o.id',start));
 assert.ok(block.indexOf('drawImage(base,0,0)')<block.indexOf('compactPhotoFxSurface(reuse)'));
 assert.match(block,/releasePhotoFxReadbacks\(srcEl\)/);
 assert.match(collage,/regionSpatialActive.current=activeTab!=='motion'&&activeTab!=='setting'/);
});
test('cached thumbnails paint in layout phase before idle or stagger and evict individually',()=>{
 const panel=read('../components/GridLayoutTool.tsx');
 const card=panel.slice(panel.indexOf('const CardThumb:'),panel.indexOf('const previewImgCache'));
 assert.match(card,/useLayoutEffect/);assert.ok(card.indexOf('if(cached){copy(cached)')<card.indexOf('await queueCardThumb('));
 assert.doesNotMatch(card,/cardThumbCache.clear/);assert.match(panel,/const oldKey=cardThumbCache.keys\(\).next\(\).value!/);assert.match(panel,/cardThumbCache.delete\(oldKey\)/);
});
test('camera effect cards stay symmetric while close control matches exposure',()=>{
 const ui=read('../components/CameraInterface.tsx');
 const row=ui.slice(ui.indexOf('<div data-camera-effects-row'),ui.indexOf(') : (',ui.indexOf('<div data-camera-effects-row')));
 assert.match(row,/justify-center/);assert.match(row,/right-5 top-1\/2/);assert.match(row,/name="expand_more"/);assert.doesNotMatch(row,/name="arrow_back"/);
 const home=read('../components/HomePage.tsx');assert.doesNotMatch(home,/探索影像的另一種可能/);
});
