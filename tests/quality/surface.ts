import React from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {LayoutPhotoSurface} from '../../components/LayoutPhotoSurface';
import {ensurePreviewCopy,forgetPreviewCopies,previewSrc} from '../../utils/previewCopies';
import {seamTextureReady} from '../../utils/seamlessPreview';

const sleep=(ms:number)=>new Promise<void>(done=>setTimeout(done,ms));
const until=async(check:()=>boolean)=>{
  for(let i=0;i<150;i++){if(check())return;await sleep(20);}
  throw Error('timeout '+check.toString());
};

async function check(){
  // 離屏 WKWebView 可能停掉動畫回呼。保留非同步排程。
  window.requestAnimationFrame=fn=>window.setTimeout(()=>fn(performance.now()),12);
  window.cancelAnimationFrame=n=>clearTimeout(n);
  const src=document.createElement('canvas');
  src.width=1600;src.height=1200;
  const ctx=src.getContext('2d')!;
  ctx.fillStyle='#00ff00';ctx.fillRect(0,0,1600,1200);
  const url=src.toDataURL();
  await ensurePreviewCopy(url);
  if(previewSrc(url,100)===url)throw Error('missing preview');
  await until(()=>previewSrc(url,4000)===url);
  const host=document.body.appendChild(document.createElement('div'));
  const root=createRoot(host);
  const draw=(zoom:number)=>flushSync(()=>root.render(React.createElement(LayoutPhotoSurface,{
    cells:[{id:'one',url,naturalWidth:1600,naturalHeight:1200,offsetX:0,offsetY:0,rotation:0,zoom}],
    rects:[{x:0,y:0,w:1,h:1}],width:200,height:150,gap:0,radius:0,revision:0,
  })));
  const green=()=>{
    const cv=Array.from(host.querySelectorAll('canvas')).reverse().find(c=>
      c.style.display==='block'&&c.style.visibility!=='hidden'&&c.width>1);
    if(!cv)return false;
    const rgb=cv.getContext('2d')!.getImageData(cv.width>>1,cv.height>>1,1,1,{colorSpace:'srgb'}).data;
    return rgb[0]<10&&rgb[1]>=250&&rgb[2]<10&&rgb[3]===255;
  };
  const decode=HTMLImageElement.prototype.decode;
  let attempts=0;
  let candidate:HTMLImageElement|undefined;
  try{
    draw(1);await until(green);
    HTMLImageElement.prototype.decode=function(){
      if(this.src===url){
        if(++attempts===1){this.removeAttribute('src');return Promise.reject(Error('test decode'));}
        candidate=this;
      }
      return decode.call(this);
    };
    draw(10);await until(()=>attempts===1);await sleep(100);
    const preserved=green();
    draw(10);await until(()=>!!candidate&&seamTextureReady(candidate));
    await sleep(100);
    return {preserved,recovered:green(),retried:attempts>=2};
  }finally{
    HTMLImageElement.prototype.decode=decode;
    root.unmount();forgetPreviewCopies();
  }
}
void check().then((window as any).report);
