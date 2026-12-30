import fs from 'node:fs';import ts from 'typescript';
/* 產生「畫布真正畫在哪裡」的檢查頁：各種小數位置、放大矩陣，用 App 真正的 screenRectOf 算出答案，再由 canvas-snap.swift 量截圖。跑法：bash tests/webkit/canvas-snap.sh */
const src=fs.readFileSync(new URL('../../utils/nativeEditPreview.ts',import.meta.url),'utf8'),a=src.indexOf('export function screenRectOf'),b=src.indexOf('\n}',a)+2;if(a<0)throw new Error('找不到 screenRectOf');
const fn=ts.transpileModule(src.slice(a,b).replace('export ',''),{compilerOptions:{target:'ES2022'}}).outputText;
fs.writeFileSync(process.argv[2],`<!doctype html><meta name=viewport content="width=device-width"><body style="margin:0;background:#000"><script>${fn}
window.R=[];let y0=4;const F=[0,.1,.25,1/3,.4,.5,.6,2/3,.75,.9];
for(const [k,tx,ty] of [[1,0,0],[1,0,0],[1.37,-7.3,3.2],[2.2,-31.41,-12.2],[.86,5.3,7.9],[3,-20,-10]]){
 const wrap=document.createElement('div');wrap.style.cssText='position:absolute;left:0;top:'+y0+'px;width:420px;height:40px;transform-origin:0 0;transform:translate('+tx+'px,'+ty+'px) scale('+k+')';document.body.append(wrap);
 F.forEach((f,i)=>{const c=document.createElement('canvas');c.width=60;c.height=40;c.style.cssText='position:absolute;display:block;left:'+(12+i*(k>2.5?13:k>2?18:k>1?28:40)+f)+'px;top:'+(6+f)+'px;width:'+(k>2.5?8:k>2?11:18+(i%3)*.5)+'px;height:'+(14+(i%2)*.5)+'px';wrap.append(c);
  const g=c.getContext('2d',{willReadFrequently:true});g.fillStyle='#fff';g.fillRect(0,0,60,40);
  const b=wrap.getBoundingClientRect(),q=screenRectOf(c.getBoundingClientRect(),{left:b.left,top:b.top,k,tx,ty},1),r=c.getBoundingClientRect();R.push({k,f,x:q.left,y:q.top,w:q.width,h:q.height,rx:r.left,ry:r.top})});
 y0+=k>2.5?70:k>2?62:52}
</script>`);
