/* R32 第三步：從 GridLayoutTool 抽出的羽化模糊（utils/featherBlur.ts）。指紋取自搬家前的原程式輸出。 */
import test from 'node:test';import assert from 'node:assert/strict';import crypto from 'node:crypto';import esbuild from 'esbuild';
const out=await esbuild.build({entryPoints:['utils/featherBlur.ts'],bundle:true,format:'esm',write:false,logLevel:'silent'});
const M=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
test('feather blur, triple-box kernel and float box blur are byte-identical to the pre-extraction layout code',()=>{
 const h=crypto.createHash('sha256');
 for(const r of [0.7,1,2.5,6,13.3])h.update(Buffer.from(M.tripleBoxKernel(r).buffer));
 for(const [w,hh,r] of [[40,30,1],[64,64,2.4],[90,50,7],[33,77,4.5]]){
  const d=new Uint8ClampedArray(w*hh*4);for(let y=0;y<hh;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,inside=(x-w/2)**2/(w*w/9)+(y-hh/2)**2/(hh*hh/9)<1||(x>w*.7&&y<hh*.3);if(inside){d[i]=d[i+1]=d[i+2]=255;d[i+3]=x%7===0?128:255;}}
  M.featherBlurPixels({data:d},w,hh,r);h.update(d);
  const a=Float32Array.from({length:w*hh},(_,i)=>(Math.imul(i+3,2654435761)>>>20)/7),b=new Float32Array(a.length);M.boxBlurH(a,b,w,hh,3);M.boxBlurV(b,a,w,hh,2);h.update(Buffer.from(a.buffer));
 }
 assert.equal(h.digest('hex'),'f4b83d3529f39a3e44acd1079290c63fb93fa6a944b9e8da0c732c5f19eb09ac');
});
test('the triple-box kernel sums to one and stays symmetric for fractional radii',()=>{
 for(const r of [0.5,1.3,4]){const k=M.tripleBoxKernel(r);assert.ok(Math.abs(k.reduce((a,b)=>a+b,0)-1)<1e-5);for(let i=0;i<k.length;i++)assert.ok(Math.abs(k[i]-k[k.length-1-i])<1e-6);}
});
