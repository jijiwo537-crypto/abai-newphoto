/* R32 修圖編輯器標準答案（網頁端）：修圖成品的調色像素核心（utils/photoPixelCore.processPixels，
   存檔、批量、縮圖都走這裡）對 10 組代表性調整各算一張合成測試圖，像素指紋要跟 tests/golden/editor-pixels.json 一模一樣。
   拆檔、重構前後不能差一個位元組；刻意改畫面時才用 UPDATE_GOLDEN=1 重寫，並在提交說明寫原因。
   GPU 特效（柔光、光暈、顆粒等）不在這裡：它們走 WebGL，由實機測試負責。原生照片引擎另有 tests/native-parity 比對。 */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import crypto from 'node:crypto';import esbuild from 'esbuild';
const GOLDEN='tests/golden/editor-pixels.json';
const seeded=()=>{let x=12345;return()=>((x=Math.imul(x^x>>>15,2246822507)+0x6d2b79f5|0)>>>0)/4294967296;};
const out=await esbuild.build({stdin:{contents:"export {processPixels,generateBaseCorrectionLut,sharpenDetailRows} from './photoPixelCore';export {freshGrade} from './colorGrade';",resolveDir:'utils',loader:'ts'},bundle:true,format:'esm',write:false,platform:'neutral',logLevel:'silent'});
const rnd=Math.random;Math.random=seeded();
const M=await import('data:text/javascript;base64,'+Buffer.from(out.outputFiles[0].text).toString('base64'));
Math.random=rnd;
const W=96,H=64;
// 合成測試圖：彩色漸層＋膚色區＋近黑近白＋細線（色調、飽和、銳利度都看得出差別）
const src=new Uint8ClampedArray(W*H*4);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=(y*W+x)*4;let r=x/(W-1)*255,g=y/(H-1)*255,b=(1-x/(W-1))*200+30;
 if(x>60&&y<24){r=224;g=172;b=140;} if(x<12){r=g=b=y<32?6:250;} if(y%9===0){r=g=b=255-r;} src[i]=r;src[i+1]=g;src[i+2]=b;src[i+3]=255;}
const id=Uint8Array.from({length:256},(_,i)=>i);
const sCurve=Uint8Array.from({length:256},(_,i)=>Math.round(255*(i/255<.5?2*(i/255)**2:1-2*(1-i/255)**2)));
const base={rawExposure:0,rawTemp:0,rawTint:0,rawHighlights:0,rawShadows:0,brightness:0,exposure:0,contrast:0,highlights:0,shadows:0,whites:0,blacks:0,temp:0,tint:0,sat:0,vib:0,sharpen:0,grain:0,soft:0,softThreshold:80,softRadius:100,softColor:0,lutAmount:100,vignette:0,blur:0,colorNoise:0,colorNoise2:0,
 curves:Object.fromEntries(['rgb','r','g','b'].map(k=>[k,[{x:0,y:0},{x:255,y:255}]])),hsl:Array.from({length:8},()=>({h:0,s:0,l:0})),grade:M.freshGrade(),
 maskExposure:0,maskBrightness:0,maskContrast:0,maskHighlights:0,maskWhites:0,maskBlacks:0,maskShadows:0,maskTemp:0,maskTint:0,maskSat:0,maskVib:0,maskCreated:false,maskCx:.5,maskCy:.5,maskAngle:0,maskD:.25,maskShowOverlay:true};
// 程序產生的 17³ 濾鏡表（偏暖、壓暗部），代替真的濾鏡檔
const lutSize=17,lut=new Uint8ClampedArray(lutSize**3*4);
for(let b=0;b<lutSize;b++)for(let g=0;g<lutSize;g++)for(let r=0;r<lutSize;r++){const i=((b*lutSize+g)*lutSize+r)*4,f=v=>v/(lutSize-1);lut[i]=255*Math.min(1,f(r)*1.08+.03);lut[i+1]=255*f(g)**1.1;lut[i+2]=255*f(b)*.85;lut[i+3]=255;}
const CASES={
 'identity':{},
 'exposure-contrast':{exposure:40,contrast:35,brightness:-10},
 'white-balance':{temp:45,tint:-30},
 'saturation-vibrance':{sat:-25,vib:60},
 'tone-ranges':{highlights:-60,shadows:55,whites:20,blacks:-25},
 'hsl-bands':{hsl:Array.from({length:8},(_,i)=>({h:i%2?40:-40,s:i<4?50:-50,l:i%3?20:-20}))},
 'curves':{curves:{rgb:[{x:0,y:0},{x:64,y:32},{x:192,y:224},{x:255,y:255}],r:base.curves.r,g:base.curves.g,b:base.curves.b},_curve:sCurve},
 'film-lut-60':{lutAmount:60,_lut:true},
 'sharpen':{sharpen:70},
 'everything':{exposure:15,contrast:20,temp:-20,sat:15,vib:25,highlights:-30,shadows:30,lutAmount:80,_lut:true,_curve:sCurve,sharpen:40},
};
const render=c=>{
 const p={...base,...c},bl=new Uint8Array(256);M.generateBaseCorrectionLut(p.exposure,p.contrast,p.brightness,bl);
 const cv=c._curve||id,curves={rgb:cv,r:id,g:id,b:id};
 const detail=p.sharpen?M.sharpenDetailRows(src,W,0,0,H,H):null;
 const dst=new Uint8ClampedArray(src.length);
 M.processPixels(src,dst,W,H,p,c._lut?lut:null,c._lut?lutSize:0,bl,detail,false,curves);
 return dst;
};
const hash=d=>crypto.createHash('sha256').update(d).digest('hex');
test('editor pixel core matches its golden fingerprints for every representative adjustment',()=>{
 const got={};for(const [k,c] of Object.entries(CASES))got[k]=hash(render(c));
 const vals=Object.values(got);assert.equal(new Set(vals).size,vals.length,'每組調整都要真的改到畫面（指紋不能重複）');
 assert.equal(hash(render({})),got.identity,'同一組調整連算兩次要一樣');
 if(process.env.UPDATE_GOLDEN){fs.writeFileSync(GOLDEN,JSON.stringify(got,null,1)+'\n');return;}
 const want=JSON.parse(fs.readFileSync(GOLDEN,'utf8'));
 for(const k of Object.keys(CASES))assert.equal(got[k],want[k],`修圖標準答案不同：${k}`);
});
