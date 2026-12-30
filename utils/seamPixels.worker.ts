/* 跨頁拼圖照片貼圖的背景執行緒：一次只做一張完整的（記憶體只有一份），
   但新來的照片先插隊做小的那張，畫面上的格子才不會空著等。算法見 seamPixels。 */
import {smallPixels,stripPixels,type PixelSpace} from './seamPixels';
type Job={id:number;bmp?:ImageBitmap;url?:string;sw:number;sh:number;small:[number,number];full:[number,number];space:PixelSpace;ready?:boolean;cancelled?:boolean;finished?:boolean};
const queue:Job[]=[];let running=false;
const post=(m:unknown,transfer:Transferable[]=[])=>(self as unknown as Worker).postMessage(m,transfer);
const finish=(j:Job)=>{if(j.finished)return;j.finished=true;j.bmp?.close();const i=queue.indexOf(j);if(i>=0)queue.splice(i,1);};
const fail=(j:Job,e:unknown)=>{if(j.finished)return;post({id:j.id,ok:false,error:String(e)});finish(j);};
function smalls(){
  for(const j of queue.slice()){
    if(j.ready||j.cancelled||!j.bmp)continue;
    try{const d=smallPixels(new OffscreenCanvas(1,1),j.bmp,j.small[0],j.small[1],j.space);j.ready=true;post({id:j.id,ok:true,small:d},[d.buffer]);}
    catch(e){fail(j,e);}
  }
}
/* 給網址的：自己讀檔、解碼（12/24 用 WebKit 量：主畫面解一張 1200 萬像素要卡 13～17ms，iPhone 更久，剛好撞上手勢就是一頓）。
   一張一張解，同時解開的原圖不會比以前多。尺寸跟原圖對不上（沒照拍攝方向轉正）就不用，交回主畫面照原本的做法 */
let loading:Promise<void>=Promise.resolve();
async function load(j:Job){
  if(j.finished||j.cancelled)return;
  try{
    const r=await fetch(j.url!);if(!r.ok&&r.status!==0)throw new Error('fetch '+r.status);
    const b=await createImageBitmap(await r.blob(),{imageOrientation:'from-image'});
    if(b.width!==j.sw||b.height!==j.sh){b.close();throw new Error('size');}
    if(j.finished)b.close();else j.bmp=b;
  }catch(e){fail(j,e);}
}
// 讓出一次：新來的照片、取消的通知才收得到
const breathe=()=>new Promise<void>(r=>setTimeout(r,0));
async function run(){
  if(running)return;running=true;
  try{
    while(queue.length){
      smalls();
      const j=queue.find(q=>q.bmp||q.cancelled);
      if(!j){await loading;continue;}   // 都還在解碼
      if(j.cancelled||!j.bmp){fail(j,'cancelled');continue;}
      const bmp=j.bmp;
      try{
        const full=await stripPixels(new OffscreenCanvas(1,1),bmp,j.sw,j.sh,j.full[0],j.full[1],j.space,async()=>{await breathe();if(j.cancelled)return false;smalls();return true;});
        if(full)post({id:j.id,ok:true,full},[full.buffer]);else post({id:j.id,ok:false,error:'cancelled'});
        finish(j);
      }catch(e){fail(j,e);}
    }
  }finally{running=false;}
}
self.onmessage=(e:MessageEvent)=>{
  if(e.data.cancel){const j=queue.find(q=>q.id===e.data.cancel);if(j)j.cancelled=true;return;}
  const j=e.data as Job;queue.push(j);
  if(!j.bmp)loading=loading.then(()=>load(j));
  void run();
};
