import {waitForSeamTexture,seamTextureReady,drawSeamShared,releaseSeamShared} from '../../utils/seamlessPreview';
import {setPreviewZoom,subscribePreviewCopies,ensurePreviewCopy,forgetPreviewCopies,previewSrc} from '../../utils/previewCopies';

async function check(){
  const canvas=document.createElement('canvas');
  canvas.width=1600;canvas.height=1200;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#00ff00';ctx.fillRect(0,0,1600,1200);
  const image=new Image();image.src=canvas.toDataURL();
  await image.decode();
  let zooms=0;
  const stop=subscribePreviewCopies(()=>zooms++);
  for(const z of [1.02,1.04,1.04,1.06])setPreviewZoom(z);
  stop();
  const old=ensurePreviewCopy(image.src);
  forgetPreviewCopies();
  await old;
  const closed=previewSrc(image.src,300)===image.src;

  // 同一張照片被兩個目標使用，取消第一個不得中斷第二個。
  let cancelled=0;
  for(let i=0;i<12;i++){
    const token=new AbortController();
    const warming=waitForSeamTexture(image,0,1,token.signal);
    token.abort();
    if(!await warming&&!seamTextureReady(image))cancelled++;
  }
  const a=new AbortController(),b=new AbortController();
  const one=waitForSeamTexture(image,0,1,a.signal),two=waitForSeamTexture(image,0,1,b.signal);
  a.abort();
  const shared=!(await one)&&await two&&seamTextureReady(image);
  const out=document.createElement('canvas');out.width=40;out.height=30;
  const drawn=drawSeamShared(out,[{url:'',zoom:1,offsetX:0,offsetY:0,rotation:0}],
    [{x:0,y:0,w:1,h:1}],[{image,width:1600,height:1200}],-1,
    {width:40,height:30,xx:1,xy:0,x0:0,yx:0,yy:1,y0:0,isolated:true});
  // 先以同一目標色域的 2D 畫布作參照，避免把 P3 位元組直接當成 sRGB。
  const ref=document.createElement('canvas');
  const g=out.getContext('2d')!,space=g.getContextAttributes().colorSpace;
  const expected=ref.getContext('2d',{colorSpace:space})!;
  expected.drawImage(image,0,0);
  const sample=g.getImageData(20,15,1,1,{colorSpace:space}).data;
  const reference=expected.getImageData(0,0,1,1,{colorSpace:space}).data;
  const green=sample[3]===255&&sample.every((v,i)=>Math.abs(v-reference[i])<=1);
  if(!green)throw Error('colour '+sample+' expected '+reference);
  releaseSeamShared(out);
  return {zooms,closed,cancelled,shared,drawn,green};
}
void check().then((window as any).report);
