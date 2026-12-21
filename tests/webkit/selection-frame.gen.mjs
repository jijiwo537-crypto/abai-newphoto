import fs from 'node:fs';import ts from 'typescript';
/* 產生選取框像素檢查頁。跑法：bash tests/webkit/selection-frame.sh */
const out=process.argv[2];
const js=ts.transpileModule(fs.readFileSync(new URL('../../utils/selectionFrame.ts',import.meta.url),'utf8'),{compilerOptions:{module:'ESNext',target:'ES2022'}}).outputText.replace(/export const/g,'const');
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
let n=0;['old','view','round'].forEach((k,c)=>{for(let i=0;i<14;i++){const z=[1,1.37,2.2,.613][i%4];mk(k,i,10+c*130+i*.171,8+i*46+i*.237,90+i*.313,30+i*.129,z);}});
</script>`);
