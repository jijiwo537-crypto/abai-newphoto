/* 12/21 第三輪：修圖預覽拖滑桿中的色表改交給背景執行緒（utils/colourBake.worker.ts）烤。
   背景那顆＝processPixels 直接寫 RGBA 長條；主執行緒那顆＝bakeColorLut（先打成 RGB）再 bakedToTexture。
   兩顆要逐位元一樣（原生不管拿到哪一顆，畫面都一樣）。抖色表用固定種子。 */
import test from 'node:test';import assert from 'node:assert/strict';import esbuild from 'esbuild';
const seeded=()=>{let x=777;return()=>((x=Math.imul(x^x>>>15,2246822507)+0x6d2b79f5|0)>>>0)/4294967296;};
const code=`export { processPixels, generateBaseCorrectionLut } from './photoPixelCore';export { bakeColorLut, bakedToTexture, makeIdentityGrid } from './lutBake';export { DEFAULT_PARAMS } from './editorParams';`;
/* 預設參數那支會帶進原生橋接與圖檔：測試只要純計算，換成空殼 */
const stub={name:'stub',setup(b){b.onResolve({filter:/^@capacitor\/|\?url$|\.(jpg|png)$/},a=>({path:a.path,namespace:'stub'}));b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export default "";export const Capacitor={isNativePlatform:()=>false,getPlatform:()=>"web"};export const registerPlugin=()=>({});',loader:'js'}));}};
const rnd=Math.random;Math.random=seeded();
let M;try{const out=await esbuild.build({stdin:{contents:code,resolveDir:'utils',sourcefile:'parity.ts',loader:'ts'},bundle:true,format:'esm',write:false,platform:'neutral',logLevel:'silent',plugins:[stub]});
  M=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));}finally{Math.random=rnd;}
const {processPixels,generateBaseCorrectionLut,bakeColorLut,bakedToTexture,makeIdentityGrid,DEFAULT_PARAMS}=M;
const id=Uint8Array.from({length:256},(_,i)=>i),curves={rgb:id,r:id,g:id,b:id};
const film=(()=>{const n=17,d=new Uint8ClampedArray(n*n*n*4);for(let b=0,i=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++,i+=4){d[i]=Math.min(255,r*16+20);d[i+1]=g*15;d[i+2]=255-b*14;d[i+3]=255;}return {data:d,size:n};})();
const cases=[{},{highlights:40},{highlights:-70},{blacks:-60},{shadows:55},{whites:30},{contrast:-40},{brightness:25},{exposure:35},{exposure:35,contrast:30,temp:-25,sat:20},{brightness:-20,vib:40,tint:15},{lutAmount:60}];
test('背景執行緒烤的修圖色表跟主執行緒逐位元一樣',()=>{
  for(const extra of cases)for(const f of [null,film]){
    const p={...DEFAULT_PARAMS,...extra};
    /* 主執行緒（nativeEditPreview 的 bake） */
    const base=new Uint8Array(256);generateBaseCorrectionLut(p.exposure,p.contrast,p.brightness,base);
    const main=bakedToTexture(bakeColorLut((bs,bd,bw,bh)=>processPixels(bs,bd,bw,bh,p,f?.data??null,f?.size??0,base,null,false,curves),33));
    /* 背景執行緒（colourBake.worker） */
    const grid=makeIdentityGrid(33),rgba=new Uint8ClampedArray(grid.length);
    processPixels(grid,rgba,grid.length/4,1,p,f?.data??null,f?.size??0,new Uint8Array(0),null,false,curves,null,null,true);   // 第六十四輪：修圖拖動也用快算法（高光、黑色這類六分之一的計算量），要逐位元一樣

    const work=new Uint8Array(rgba.buffer);
    assert.equal(work.length,main.length);
    let diff=0;for(let i=0;i<main.length;i++)if(main[i]!==work[i])diff++;
    assert.equal(diff,0,`${JSON.stringify(extra)} film=${!!f}：差 ${diff} 個位元組`);
  }
});

/* 12/30：白平衡、曝光、色調的結果會留著給下一次用 → 接著拖別的，要跟「從頭算」逐位元一樣 */
test('沿用上一次的色調結果，跟每次從頭算逐位元一樣',async()=>{
  const grid=makeIdentityGrid(33),run=(P,p,f)=>{const o=new Uint8ClampedArray(grid.length);P(grid,o,grid.length/4,1,p,f?.data??null,f?.size??0,new Uint8Array(0),null,false,curves,null,null,true);return o;};
  const hsl=n=>DEFAULT_PARAMS.hsl.map((h,k)=>k===n?{h:20,s:-30,l:10}:h);
  const steps=[{vib:10},{vib:55},{vib:-40},{vib:55,exposure:30},{vib:20,exposure:30},{sat:40,exposure:30},{highlights:30},{hsl:hsl(2)},{hsl:hsl(5)},{temp:20,vib:5},{temp:20,vib:9},{temp:21,vib:9},{tint:-8,hsl:hsl(1)},{contrast:20,sat:-60},{contrast:20,whites:10,sat:-60},{contrast:20,blacks:10,sat:-60},{shadows:20,vib:3},{shadows:-20,vib:3},{brightness:9,vib:3}];
  const real=Math.random;
  for(const f of [null,film])for(const s of steps){
    const p={...DEFAULT_PARAMS,...s},warm=run(processPixels,p,f),again=run(processPixels,p,f);
    /* 先算一組完全不同的，留著的那份一定作廢 → 這次就是從頭算 */
    run(processPixels,{...DEFAULT_PARAMS,exposure:-77,vib:1,tint:33},null);
    const cold=run(processPixels,p,f);
    assert.deepEqual(Buffer.from(warm.buffer).equals(Buffer.from(cold.buffer)),true,JSON.stringify(s));assert.ok(Buffer.from(again.buffer).equals(Buffer.from(cold.buffer)),JSON.stringify(s));
  }
  Math.random=real;
});
