/* 跨頁拼圖的照片貼圖：原圖 → 指定大小、指定色域、預乘透明度的原始像素。
   主畫面和背景執行緒（seamPixels.worker）共用這一份，兩邊算出來逐位元組相同。 */
export type PixelSpace='srgb'|'display-p3';
export type PixelCanvas=HTMLCanvasElement|OffscreenCanvas;
type Ctx2D=CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D;
const context=(c:PixelCanvas,colorSpace:PixelSpace)=>{
  const g=(c as HTMLCanvasElement).getContext('2d',{colorSpace,willReadFrequently:true}) as Ctx2D|null;
  if(!g)throw new Error('2d');g.imageSmoothingQuality='high';return g;
};
export function premultiplyRows(data:Uint8ClampedArray){
  // 照片幾乎都不透明：先用 32 位元快速確認，有透明像素才逐點預乘
  const u32=new Uint32Array(data.buffer,data.byteOffset,data.byteLength>>2);let opaque=true;
  for(let k=0;k<u32.length;k++)if((u32[k]>>>24)!==255){opaque=false;break;}
  if(opaque)return;
  for(let k=0;k<data.length;k+=4){const a=data[k+3]/255;if(a!==1){data[k]*=a;data[k+1]*=a;data[k+2]*=a;}}
}
/** 小的那張（最長邊 1024）：一次做完，給完整解析度還沒好之前先頂著 */
export function smallPixels(c:PixelCanvas,image:CanvasImageSource,w:number,h:number,space:PixelSpace){
  c.width=w;c.height=h;
  try{const g=context(c,space);g.drawImage(image,0,0,w,h);const data=g.getImageData(0,0,w,h).data;premultiplyRows(data);return data;}
  finally{c.width=c.height=1;}
}
/** 完整的那張：每條約 40 萬像素，上下多畫幾排再只取中間，縮小取樣不會在條與條的交界留下接縫。
 *  pause：每條之間讓出（主畫面用；背景執行緒趁這時先做別張的小圖）；回傳 false＝不用做了 */
export async function stripPixels(strip:PixelCanvas,image:CanvasImageSource,sw:number,sh:number,w:number,h:number,space:PixelSpace,pause:()=>Promise<boolean>){
  const out=new Uint8Array(w*h*4),rows=Math.max(16,Math.floor(400_000/w)),pad=4;
  strip.width=w;
  try{
    // 先讓出一次：呼叫的那一格要先把（小的）材質登記好
    if(!await pause())return null;
    for(let y0=0;y0<h;y0+=rows){
      const y1=Math.min(h,y0+rows),a=Math.max(0,y0-pad),b=Math.min(h,y1+pad);
      if(strip.height!==b-a)strip.height=b-a;
      const g=context(strip,space);g.clearRect(0,0,w,b-a);
      // 輸出第 a～b 排對應原圖的 a/h～b/h：跟整張一次縮小的取樣位置相同
      g.drawImage(image,0,sh*a/h,sw,sh*(b-a)/h,0,0,w,b-a);
      const data=g.getImageData(0,y0-a,w,y1-y0).data;premultiplyRows(data);
      out.set(data,y0*w*4);
      if(!await pause())return null;
    }
    return out;
  }finally{strip.width=strip.height=1;}
}

/* ── 背景執行緒 ──
   量到的問題：放大或換版型時，每張照片換成更清楚的那一份要讀回八條左右、每條十幾毫秒，全部在主畫面做，
   剛好碰到手勢就是「縮放佈局一頓一頓」。搬到背景後，主畫面只剩最後一次上傳貼圖。 */
type Sizes={sw:number;sh:number;small:[number,number];full:[number,number];space:PixelSpace};
type Job={small:(d:Uint8ClampedArray)=>void;done:(d:Uint8Array)=>void;fail:(e:unknown)=>void;timer:ReturnType<typeof setTimeout>};
let worker:Worker|null|undefined,serial=0,idle:ReturnType<typeof setTimeout>|0=0;
const jobs=new Map<number,Job>();
export const seamPixelStats={worker:0,main:0,failed:0};
const drop=(w:Worker,error:unknown,forever:boolean)=>{
  for(const [id,j] of jobs){clearTimeout(j.timer);jobs.delete(id);j.fail(error);}
  w.terminate();if(worker===w)worker=forever?null:undefined;
};
function open():Worker|null{
  if(worker!==undefined)return worker;
  if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')return worker=null;
  try{
    const w=new Worker(new URL('./seamPixels.worker.ts',import.meta.url),{type:'module'});
    w.onmessage=e=>{
      const m=e.data as {id:number;ok:boolean;small?:Uint8ClampedArray;full?:Uint8Array;error?:string},j=jobs.get(m.id);
      if(!j)return;
      if(m.ok&&m.small){j.small(m.small);return;}
      clearTimeout(j.timer);jobs.delete(m.id);
      if(m.ok&&m.full)j.done(m.full);else j.fail(new Error(m.error||'seam pixels'));
      if(!jobs.size){if(idle)clearTimeout(idle);idle=setTimeout(()=>{idle=0;if(!jobs.size&&worker===w){w.terminate();worker=undefined;}},20000);}
    };
    // 這支開不起來（系統不支援、檔案載不到）：之後都用主畫面那條路，不再試
    w.onerror=e=>{e.preventDefault?.();seamPixelStats.failed++;drop(w,new Error('seam pixel worker'),true);};
    return worker=w;
  }catch{return worker=null;}
}
/** 在背景算好小的和完整的兩份。source 給網址＝背景自己讀檔解碼；給 ImageBitmap＝已經解好的。
 *  回傳 null＝這台不能用背景執行緒（bmp 沒有被拿走，呼叫的一方照原本的做法）。失敗會 reject（bmp 已經交出去了，要重新解碼） */
export function seamPixelsInWorker(source:ImageBitmap|string,sizes:Sizes,small:(d:Uint8ClampedArray)=>void):{done:Promise<Uint8Array>;cancel:()=>void}|null{
  const w=open();if(!w)return null;
  if(idle){clearTimeout(idle);idle=0;}
  const id=++serial;
  const done=new Promise<Uint8Array>((res,rej)=>{
    // 背景卡住（系統暫停、記憶體不夠）不能讓照片永遠停在深色格子：等太久就收掉、換主畫面做
    const timer=setTimeout(()=>{seamPixelStats.failed++;drop(w,new Error('seam pixel timeout'),false);},12000);
    jobs.set(id,{small,done:d=>{seamPixelStats.worker++;res(d);},fail:rej,timer});
    try{if(typeof source==='string')w.postMessage({id,url:source,...sizes});else w.postMessage({id,bmp:source,...sizes},[source]);}
    catch(e){clearTimeout(timer);jobs.delete(id);rej(e);}
  });
  return {done,cancel:()=>{if(jobs.has(id))w.postMessage({cancel:id});}};
}
