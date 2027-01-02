import fs from 'node:fs';import {fileURLToPath} from 'node:url';import {build} from 'esbuild';
/* 產生選取框像素檢查頁。跑法：bash tests/webkit/selection-frame.sh */
const out=process.argv[2];
const js=(await build({entryPoints:[fileURLToPath(new URL('../../utils/selectionFrame.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'neutral'})).outputFiles[0].text.replace(/export \{[\s\S]*?\};/,'');
fs.writeFileSync(out,`<!doctype html><meta name=viewport content="width=device-width"><body style="margin:0;background:#000"><script>${js}
window.R=[];const N='http://www.w3.org/2000/svg';
const mk=(kind,i,x,y,w,h,z)=>{const host=document.createElement('div');host.style.cssText='position:absolute;left:0;top:0;zoom:'+z;const s=document.createElementNS(N,'svg'),r=document.createElementNS(N,'rect');s.append(r);host.append(s);document.body.append(host);r.setAttribute('fill','none');r.setAttribute('stroke','#fff');
 s.style.cssText='position:absolute;overflow:visible;left:calc('+x/z+'px );top:calc('+y/z+'px );width:'+w/z+'px;height:'+h/z+'px';
 r.style.strokeWidth=(1/z)+'px';r.dataset.frameW=w/z;r.dataset.frameH=h/z;
 if(kind==='old'){r.setAttribute('width','100%');r.setAttribute('height','100%');r.style.strokeWidth=(.9/z)+'px';}
 if(kind==='crisp'){r.setAttribute('width','100%');r.setAttribute('height','100%');r.setAttribute('shape-rendering','crispEdges');}
 if(kind==='round'){r.setAttribute('width','100%');r.setAttribute('height','100%');r.setAttribute('rx',6/z);snapFrame(r);}
 if(kind==='view'){s.setAttribute('viewBox','0 0 '+w*3.7+' '+h*3.7);s.setAttribute('preserveAspectRatio','none');for(const [k,v] of [['x',0],['y',0],['width',w*3.7],['height',h*3.7]])r.setAttribute(k,v);r.style.strokeWidth='1px';r.setAttribute('vector-effect','non-scaling-stroke');if(z!==1)host.style.zoom=1,s.style.left=x+'px',s.style.top=y+'px',s.style.width=w+'px',s.style.height=h+'px';snapFrame(r);}
 if(kind==='round'||kind==='view');
 R.push({kind,x,y,w,h,z});};
/* 創意／簡易拼圖的真實結構（components/CollageTool.tsx 的 placeFrame、sizeChrome）：照片那層固定 1 倍版面、用矩陣縮放位移；選取框在旁邊那層，位置大小都用排版。
   chrome＝停著、live＝縮放途中直接改大小再 refitFrames */
const chrome=(kind,x,y,W,H,k,tx,ty)=>{const el=(p,css)=>{const e=document.createElement('div');e.style.cssText=css;p.append(e);return e;};
 const st=el(document.body,'position:absolute;left:'+x+'px;top:'+y+'px;width:110px;height:40px'),par=el(st,'width:100%;height:100%;display:flex;align-items:center;justify-content:center;transform:translate('+tx+'px,'+ty+'px)');
 const fr=el(par,'position:relative;flex-shrink:0;width:'+W+'px;height:'+H+'px;transform-origin:top left;transform:translate('+W*(1-k)/2+'px,'+H*(1-k)/2+'px) scale('+k+')'),cv=document.createElement('canvas');cv.width=W*2;cv.height=H*2;cv.style.cssText='position:relative;z-index:1;width:100%;height:100%';cv.getContext('2d').clearRect(0,0,9,9);fr.append(cv);
 const k0=kind==='live'?1.2:k,ch=el(st,'position:absolute;z-index:0;line-height:0'),size=(q,X,Y)=>Object.assign(ch.style,{width:W*q+'px',height:H*q+'px',left:'calc(50% + '+(X-W*q/2)+'px)',top:'calc(50% + '+(Y-H*q/2)+'px)'});size(k0,kind==='live'?3.3:tx,kind==='live'?-1.7:ty);
 const s=document.createElementNS(N,'svg'),r=document.createElementNS(N,'rect'),vw=W*2.71,vh=H*2.71;s.append(r);ch.append(s);s.setAttribute('viewBox','0 0 '+vw+' '+vh);s.setAttribute('preserveAspectRatio','none');s.style.cssText='position:absolute;inset:0;width:100%;height:100%;overflow:visible;z-index:6';
 for(const [q,v] of [['x',0],['y',0],['width',vw],['height',vh]])r.setAttribute(q,v);r.setAttribute('fill','none');r.setAttribute('stroke','#fff');r.style.strokeWidth='1px';r.setAttribute('vector-effect','non-scaling-stroke');r.dataset.frameSnap='on';snapFrame(r);
 if(kind==='live'){size(k,tx,ty);refitFrames(ch);}
 const b=ch.getBoundingClientRect();R.push({kind,x:b.left,y:b.top,w:b.width,h:b.height,z:k});};
[1,1.37,2.4,.863,3.1,1.8,5.2].forEach((k,i)=>{const w=86/k+i*.137,h=30/k+i*.093;chrome('chrome',8,14+i*46,w,h,k,i*.71-2,i*.37-1);chrome('live',8,346+i*46,w,h,k,i*.53-1.4,i*.61-2);});
let n=0;['old','view','round'].forEach((k,c)=>{for(let i=0;i<14;i++){const z=[1,1.37,2.2,.613][i%4];mk(k,i,140+c*92+i*.171,8+i*46+i*.237,70+i*.313,30+i*.129,z);}});
</script>`);
