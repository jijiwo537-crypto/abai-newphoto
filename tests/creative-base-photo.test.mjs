import {readFileSync} from 'node:fs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const s=readFileSync(new URL('../components/CollageTool.tsx',import.meta.url),'utf8');
test('only centre photo painting requests swap dimming',()=>{
 assert.match(s,/allowDim = false/);assert.match(s,/isMain && allowDim && hover\?\.kind==='region'/);
 assert.match(s,/offs\.ix, offs\.iy, iw, ih, kIn, true/);
});
test('swap pixels move with their photo cache and bypass editing overlays',()=>{
 assert.match(s,/cache.set\(b.kind==='region'\?`region-fx-\$\{b.index\}@\$\{pa.src\}`:b.id,va\)/);
 assert.match(s,/cache.set\(a.kind==='region'\?`region-fx-\$\{a.index\}@\$\{pb.src\}`:a.id,vb\)/);
 assert.match(s,/!regionHold.current\?\.active&&!swapPaintForced.current/);
 assert.match(s,/try\{regionPaintRef.current\(\);\}finally\{swapPaintForced.current=false;\}/);
 assert.match(s,/photoGestureRelease.current\?\?=holdPhotoInteraction\(\)/);
});
test('base selected frame is a vector overlay, never baked into the zoomed canvas or a DOM border',()=>{
 const cell=s.slice(s.indexOf('return <div key={i} data-photo-cell'),s.indexOf('return <div key={i} data-photo-cell')+500);
 assert.doesNotMatch(cell,/border:/);assert.match(s,/data-region-selection-frame/);
 assert.doesNotMatch(s,/regionAllRef\.current && index === null/);
});
test('base photos edit through the same image panel without shapes',()=>{
 assert.match(s,/hideShape=\{regionEditing \|\| allEditing \|\| baseVideoEditing\}/);assert.match(s,/const photoRegion=photoRegionRef\.current;[\s\S]*?const regionForPaint = photoRegion \? \{\.\.\.photoRegion,photos:photoRegion\.photos\.map/);
 assert.match(s,/region-fx-\$\{i\}@\$\{p\.src\}/);
 assert.match(s,/region-processed-\$\{i\}@\$\{p\.src\}/);
 assert.match(s,/width:\(processed as any\)\.naturalWidth \|\| \(processed as any\)\.width/);
});
test('base-photo composition persists back to the region and offscreen renders exclude its frame',()=>{
 assert.match(s,/regionIndex >= 0 \? photoRegionRef\.current\?\.photos\[regionIndex\]/);
 assert.match(s,/src:newSrc,origSrc:srcUrl,geo:st\.geo,width:el\.naturalWidth,height:el\.naturalHeight/);
 assert.match(s,/selectedRegionPhoto !== null \? photoRegion\.multi : !simple && regionAll\) && activeTab !== 'motion' && !composeState/);
});
test('single imported base image shares the editor and rendered adjusted source',()=>{
 assert.match(s,/selectedRegionPhoto \?\? \(baseSelected \? 0 : null\)/);
 assert.match(s,/regionForPaint\?\.photos.length === 1/);
 assert.match(s,/i===liveEditIdx \? \{\.\.\.p,\.\.\.d\}/);
});
test('selected base frame retains full stroke on all four clipped edges',()=>{
 assert.match(s,/inset=\.5\*css/);
 assert.match(s,/x=\{x0\+inset\} y=\{y0\+inset\} width=\{Math\.max\(0,x1-x0-2\*inset\)\} height=\{Math\.max\(0,y1-y0-2\*inset\)\}/);
});
test('base effects reuse full quality buffers and feather caches track revisions',()=>{
 assert.match(s,/isVid \|\| o\.id\?\.startsWith\('region-fx-'\)/);
 assert.match(s,/region-processed-.*JSON\.stringify\(p.fx\)/);
 assert.match(s,/fxCanvasOf\(\{\.\.\.p,id:`region-fx-\$\{i\}@\$\{p.src\}`,img:original\}, isMain/);
 assert.match(s,/const live = isMain && !regionPhoto/);
});
