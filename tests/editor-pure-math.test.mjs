/* R32 第三步：從 ImageEditor 抽出的純計算（utils/curveLut.ts、utils/boxBlur.ts）。
   指紋是「搬出去之前」原程式對同一批輸入的輸出，搬家後逐位元組相同才算數；之後改到演算法就會在這裡發現。 */
import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';import esbuild from 'esbuild';
const load=async f=>{const out=await esbuild.build({entryPoints:[f],bundle:true,format:'esm',write:false,logLevel:'silent'});return import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));};
const C=await load('utils/curveLut.ts'),B=await load('utils/boxBlur.ts');
test('curve tables and box blur are byte-identical to the pre-extraction editor code',()=>{
 const h=crypto.createHash('sha256');
 for(const pts of [[{x:0,y:0},{x:255,y:255}],[{x:0,y:20},{x:255,y:230}],[{x:0,y:0},{x:64,y:32},{x:192,y:224},{x:255,y:255}],[{x:255,y:0},{x:0,y:255},{x:128,y:200}],[{x:10,y:0},{x:60,y:250},{x:120,y:10},{x:250,y:255}]])h.update(C.generateCurveLut(pts));
 for(const [w,hh,r] of [[37,23,1],[64,48,3],[50,80,7.6],[20,20,0.5]]){const d=new Uint8ClampedArray(w*hh*4).map((_,i)=>(Math.imul(i+7,2654435761)>>>9)&255);B.fastBlur({data:d},w,hh,r,null);h.update(d);}
 assert.equal(h.digest('hex'),'a84d1183e60e6dec53392b131bd7f095f6f006c0b5a526913553bdbfb1d6c76b');
});
test('curve spline endpoints and shared scratch buffer behave as before',()=>{
 assert.deepEqual([...C.generateCurveLut([{x:0,y:0},{x:255,y:255}])],Array.from({length:256},(_,i)=>i));
 assert.equal(C.getSplineY(-5,[{x:10,y:40},{x:200,y:90}]),40);
 const d=new Uint8ClampedArray(16*16*4).fill(77),shared=new Uint8ClampedArray(d.length+8),img={data:d};
 assert.equal(B.fastBlur(img,16,16,3,shared),img);assert.ok(d.every(v=>v===77),'均勻畫面模糊後不變');
});
