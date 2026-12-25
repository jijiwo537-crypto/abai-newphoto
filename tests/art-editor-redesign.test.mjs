import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trackingDefaults} from '../utils/artTracking.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('outline and material selection use arrays without a none button',()=>{
 const s=read('components/ArtStudio.tsx');
 assert.deepEqual(trackingDefaults.shapes,['circle']);assert.deepEqual(trackingDefaults.materials,[]);
 assert.match(s,/value==='none'\?\[\]/);assert.match(s,/s\[key\]\.includes\(value\)/);
 assert.match(s,/\['circle','圓形'\],\['square','方形'\]/);assert.match(s,/\['star','星星'\]/);
 assert.doesNotMatch(s,/\[\['none','無'\],\.\.\.MATERIALS\]/);
 assert.doesNotMatch(s,/菱形|放射|materialStrength|材質強度/);
 assert.match(s,/exportHeic/);assert.match(s,/image\/jpeg/);assert.match(s,/image\/png/);
});
test('存檔跟預覽用同一支畫字的程式，不會有第二套字形',()=>{
 const ui=read('components/ArtStudio.tsx'),s=read('utils/artVector.ts');
 assert.match(ui,/if\(effect==='ascii'\)paintAsciiExport\(ctx,c\.width,c\.height,image\.current!,settings\)/);
 const body=s.slice(s.indexOf('export function paintAsciiExport'));
 assert.match(body,/paintAsciiViewport\(ink,mask,source,o,\{left:0,top:0,width,height\},/);assert.match(body,/releaseColorGlyphs\(colored\)/);
 assert.doesNotMatch(s,/asciiVector|clipPath/);
});
test('存檔一段一段畫：剛好蓋滿整張、不重疊、每段上下都多留字高',async()=>{
 const {paintAsciiExport}=await import('../utils/artVector.ts');const old=globalThis.document,seen=[],copies=[];
 const g=()=>new Proxy({},{get:(t,k)=>k==='getImageData'?()=>({data:new Uint8ClampedArray(96*200*4).fill(255)}):k==='measureText'?()=>({width:5}):k in t?t[k]:()=>{},set:(t,k,v)=>{t[k]=v;return true;}});
 globalThis.document={createElement:()=>({width:0,height:0,style:{},getContext:type=>type==='2d'?g():null})};
 try{paintAsciiExport({drawImage:(...a)=>copies.push(a.slice(1))},3200,2000,{width:1600,height:1000},{columns:96,characters:'@#',low:0,metric:0,color:false,glow:0});}finally{globalThis.document=old;}
 let y=0;for(const [,sy,w,h,,dy,dw,dh] of copies){assert.equal(dy,y);assert.equal(w,3200);assert.equal(dw,3200);assert.equal(h,dh);assert.ok(sy>=3200/96*1.3);y+=dh;}
 assert.equal(y,2000);
});
test('字形圖有上限：一般倍率用顯示卡，密度低又放很大就只畫看得到的字',async()=>{
 const {atlasFits,ATLAS_MAX_PIXELS}=await import('../utils/artGlyphGpu.ts');const at=(cols,zoom,count)=>{const cw=366*3*zoom/cols;return atlasFits(count,cw*1.3,1,cw,cw/.6);};
 assert.ok(ATLAS_MAX_PIXELS*4<=4e6);for(const cols of [24,96,180])assert.ok(at(cols,1,10));
 assert.equal(at(24,8,10),false);assert.equal(at(24,8,48),false);assert.equal(at(96,8,48),false);
 const s=read('utils/artVector.ts');assert.match(s,/lines\[row\]\.cells\[col\]/);assert.match(s,/single=\(last-first\)\*\(right-left\)<=600/);
});
test('preview uses screen-density font outlines with no release-quality switching',()=>{
 const s=read('utils/artVector.ts'),gpu=read('utils/artGlyphGpu.ts'),css=read('components/ArtStudio.css');
 assert.match(s,/viewport.width\*dpr/);assert.match(s,/viewport.height\*dpr/);assert.match(s,/paintColorGlyphs/);
 assert.doesNotMatch(gpu,/texImage2D[^\n]*,mask\)/);assert.match(gpu,/gl\.DYNAMIC_DRAW/);
 assert.match(css,/left:50%;transform:translateX\(-50%\)/);assert.match(css,/height:46px;padding:4px 16px 0/);
 const ui=read('components/ArtStudio.tsx');assert.ok(ui.indexOf('<nav aria-label="藝術工具">')<ui.indexOf("<div className={'art-controls'"),'creative-style tabs precede parameters');
});
