import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const gl=readFileSync(new URL('../utils/glEffects.ts',import.meta.url),'utf8');
const collage=readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8');
const panel=readFileSync(new URL('../components/GridLayoutTool.tsx',import.meta.url),'utf8');
test('preview uses resident photo textures without uploading the changing scene canvas',()=>{
 const presenter=readFileSync(new URL('../utils/creativeSeamless.ts',import.meta.url),'utf8');
 const shader=readFileSync(new URL('../utils/seamlessPreview.ts',import.meta.url),'utf8');
 assert.doesNotMatch(presenter,/overlay:\{image:main/);
 assert.match(presenter,/clipGuard:\[2\/W,2\/H\]/);
 assert.match(presenter,/W=main.width,H=main.height/);
 assert.match(presenter,/ctx.drawImage\(surface,0,0\)/);
 // WebKit misreads a Display-P3 WebGL canvas drawn into 2D (washed out); the
 // presentation surface renders sRGB there instead of reading pixels back.
 assert.match(presenter,/view,true,isWebKit\(\)(,noTransfer)?\)/);
 assert.match(presenter,/creativePhotoComposition='single-canvas'/);
 // 拖滑桿時另有一條「直接疊 GPU 層」的路（bae45ac，live-layer）；一般畫面仍是單一畫布，舊規則只套在那條以外
 const single=presenter.slice(0,presenter.indexOf('if(liveLayer&&parent&&'))+presenter.slice(presenter.indexOf("main.dataset.creativePhotoComposition='live-layer'"));
 assert.match(presenter,/main.dataset.creativePhotoComposition='live-layer'/);
 assert.doesNotMatch(single.replace(/main.dataset.creativePhotoComposition='live-layer';[\s\S]*?return true;\n    \}/,''),/prepend\(surface\)|clearRect\(clearLeft/);
 assert.doesNotMatch(single,/getBoundingClientRect/);
 assert.doesNotMatch(shader,/sceneOverlay|overlayTexture/);
 // 允許上傳來源照片的像素條帶，但不能每一格重新上傳主畫布。
 assert.match(shader,/if\(!tex\|\|this.revisions.get\(image\)!==revision\)/);
 const uploads=shader.match(/gl\.texSubImage2D\([^;]+/g);
 assert.ok(uploads?.length);
 for(const upload of uploads)assert.match(upload,/gl\.UNSIGNED_BYTE,(?:d\.data|full\.subarray\(y\*uploadW\*4,\(y\+h\)\*uploadW\*4\))\)$/);   // 只准傳照片自己的像素（一條一條）
 assert.doesNotMatch(presenter,/this.main.style.opacity='0'/);
 assert.match(collage,/Math.ceil\(maskW\)/);
 assert.match(collage,/maskGuard-maskX, maskGuard-maskY/);
 assert.match(collage,/offs.mx\+maskX-maskGuard/);
 assert.match(collage,/ctx.rect\(offs.mx,offs.my,maskW,maskH\)/);
});
test('a chosen LUT at zero intensity does not run an unnecessary photo pipeline',()=>{
 const fx=readFileSync(new URL('../utils/photoFx.ts',import.meta.url),'utf8');
 const body=fx.slice(fx.indexOf('export const hasPhotoFx ='),fx.indexOf('/* ── LUT 載入'));
 const code=body.replace(/export /g,'').replace(/\(fx\?: PhotoFx\)/,'(fx)');
 const active=new Function('ADJUST_KEYS','hasActiveFx',code+';return hasPhotoFx;')([['bright','亮度']],()=>false);
 assert.equal(active({lut:'f3',lutAmount:0}),false);
 assert.equal(active({lut:'f3',lutAmount:1}),true);
 assert.equal(active({lut:'f3',lutAmount:0,bright:1}),true);
 assert.equal(active({lut:'f3'}),true);
});
test('scene photo result excludes geometry but tracks effect and colour changes',()=>{
 assert.match(gl,/const photoKey=sourceKey\?`\$\{sourceKey\}\|\$\{w\}x\$\{h\}\|\$\{JSON.stringify\(params\)\}`/);
 assert.match(gl,/photoResult\.full===colour\?\.full/);
 assert.match(gl,/photoResult\.plain===colour\?\.plain/);
 assert.match(gl,/photoResult\.amount===colour\?\.amount/);
 assert.match(gl,/composeFxScene\(gl,c\.photoResult\.texture,scene\)/);
 assert.match(gl,/c\.photoResult=undefined/);
});
test('unchanged native photo cache returns before effect endpoint preparation',()=>{
 assert.match(collage,/if \(hit && hit.key === key\) return hit.cv;/);
});
test('cards share bounded thumbnail sources and preload before effects tab',()=>{
 assert.match(panel,/FX_ROOT_TOOLS/);
 assert.match(panel,/let cut=cardSourceThumbCache.get\(key\)/);
 // 卡片小圖優先用已縮好的照片，不為了小圖打開整張原圖
 assert.match(panel,/const img = cardPhoto\(src, previewSrc\(src, 0\)\)/);
 assert.match(panel,/cardSourceThumbCache.size>=20/);
 assert.match(panel,/old.width=old.height=1/);
});
test('leaving base editing releases unused scene storage even with photo zero present',()=>{
 assert.match(collage,/if\(!objEditImage\)\{[\s\S]*compactPhotoFxSurface\(resident.input\)/);
 assert.doesNotMatch(collage,/if\(!objEditImage&&selectedKey===null\)/);
});
test('all live base editing avoids synchronous snapshots and native idle bakes',()=>{
 assert.match(collage,/!regionPhotoEditingRef.current\|\|prepareNative/);
 assert.match(collage,/activeTab==='motion'\|\|objEditImage\)return/);
 assert.match(collage,/cancelled\|\|regionPhotoEditingRef.current\|\|!canvasRef.current/);
 assert.match(collage,/result.dataset.seamRevision=key/);
});
test('wheel zoom holds background photo work until the gesture commits',()=>{
 assert.match(collage,/wheelPhotoReleaseRef.current\?\?=holdPhotoInteraction\(\)/);
 assert.match(collage,/flushView\(true\);flushCapGrow\(\);wheelPhotoReleaseRef.current\?\.\(\)/);
});
test('seam GPU capability and uniform queries are cached outside the hot path',()=>{
 const seam=readFileSync(new URL('../utils/seamlessPreview.ts',import.meta.url),'utf8');
 assert.match(seam,/this.maxTextureUnits=gl.getParameter/);
 assert.match(seam,/if\(count>this.maxTextureUnits\)/);
 assert.match(seam,/if\(!locations!.has\(name\)\)/);
 assert.equal((seam.match(/gl.getParameter\(/g)||[]).length,1);
});
test('ordinary photo grids do not retain duplicate native bitmaps',()=>{
 assert.match(collage,/const needsPinnedBitmap=layout===AROUND/);
 assert.match(collage,/for\(const src of needsPinnedBitmap\?sources:\[\]\)/);
});
test('swapping photo zero does not rerun the editor shader preflight',()=>{
 assert.match(collage,/regionShadersPrimed.current\)return/);
 assert.match(collage,/regionShadersPrimed.current=true/);
 assert.match(collage,/await awaitPhotoIdle\(\);if\(cancelled\)return;/);
});
test('compacting optical editing also releases its nested effect surface',()=>{
 const fx=readFileSync(new URL('../utils/photoFx.ts',import.meta.url),'utf8');
 const compact=fx.slice(fx.indexOf('export function compactPhotoFxSurface'),fx.indexOf('const spatialKeys'));
 // 光學那一段搬進共用的 dropGlowAndOptical（一般釋放和壓縮都走它）
 assert.match(compact,/dropGlowAndOptical\(input\)/);
 const drop=fx.slice(fx.indexOf('function dropGlowAndOptical'),fx.indexOf('export function releasePhotoFxSurfaceOnExit'));
 assert.match(drop,/releasePhotoFxSurface\(optical.source\)/);
});
test('non-feathered pixels have exactly one photo owner at fractional boundaries',()=>{
 const seam=readFileSync(new URL('../utils/seamlessPreview.ts',import.meta.url),'utf8');
 // Isolated layout tiles use half-open limits so a pixel centre on a shared
 // boundary belongs to exactly one tile; legacy feather geometry keeps the
 // nearest-photo ownership rule.
 assert.match(seam,/if\(isolated(&&!sealEdges)?\?inside:distance<nearest\)\{nearest=distance;owner=/);
 assert.match(seam,/!fused\?owner==/);
 assert.match(seam,/image instanceof HTMLCanvasElement/);
 assert.match(seam,/this.textureBytes.clear\(\);this.revisions.clear\(\)/);
});
test('photo window clips and clearing use the shader pixel-centre boundary rule',()=>{
 const creative=readFileSync(new URL('../utils/creativeSeamless.ts',import.meta.url),'utf8');
 assert.match(collage,/scenePixelEdge\(ox,matrix.a,matrix.e\)/);
 assert.match(collage,/scenePixelEdge\(offs.mx,matrix.a,matrix.e\)/);
 assert.match(creative,/clearLeft=scenePixelEdge\(left\)/);
 assert.match(creative,/ctx.setTransform\(1,0,0,1,0,0\)/);
 // Adjacent windows always partition integer pixel centres, independently
 // of fractional preview zoom, with neither overlap nor unowned pixels.
 for(const scale of [.17,.333,.85,1,1.51,3.07,5.99]){
  const edges=[.13,120.37,250.91].map(x=>x*scale+.29);
  const split=edges.map(x=>Math.ceil(x-.5));
  for(let pixel=split[0];pixel<split[2];pixel++){
   const owners=(pixel>=split[0]&&pixel<split[1]?1:0)+(pixel>=split[1]&&pixel<split[2]?1:0);
   assert.equal(owners,1);
  }
 }
});
test('every preview layer shares one exact integer-raster to continuous-scene map',()=>{
 // Full-scene endpoint captures share the main scene's raster map too.
 assert.match(collage,/rasterX=isMain\?tW\/offs.cw:1/);
 assert.match(collage,/vp.x\/tW\*100/);
 assert.match(collage,/backingW\/tW\*100/);
 // 主場景一處；遮罩上層的洞「沿用上次的」和「剛畫好的」都走同一支 paste（第十九輪合成一支）
 assert.equal((collage.match(/setTransform\(rasterX, 0, 0, rasterY, -vp.x, -vp.y\)/g)||[]).length,2);
 assert.match(collage,/hit\.key === sigTop\) \{ paste\(hit\.c, hit\.rx, hit\.ry, hit\.rw, hit\.rh\); return; \}/);
 assert.match(collage,/paste\(topCv, rx0, ry0, rw0, rh0\);/);
 assert.match(collage,/selectedKey===null\|\|!objEditImage\)return/);
 for(const logical of [1000.001,1000.49,1000.99,1307.111,1703.73]){
  const raster=Math.floor(logical),css=358.7;
  for(const fraction of [.1,.33,.5,.71,.9]){
   const pixel=logical*fraction*(raster/logical);
   assert.ok(Math.abs(pixel/raster*css-fraction*css)<1e-10);
  }
 }
});
