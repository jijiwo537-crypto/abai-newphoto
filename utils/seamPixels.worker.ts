/* 跨頁拼圖照片貼圖的背景執行緒：一次只做一張完整的（記憶體只有一份），
   但新來的照片先插隊做小的那張，畫面上的格子才不會空著等。算法見 seamPixels。 */
import {smallPixels,stripPixels,type PixelSpace} from './seamPixels';
type Job={id:number;bmp:ImageBitmap;sw:number;sh:number;small:[number,number];full:[number,number];space:PixelSpace;ready?:boolean;cancelled?:boolean;finished?:boolean};
const queue:Job[]=[];let running=false;
const post=(m:unknown,transfer:Transferable[]=[])=>(self as unknown as Worker).postMessage(m,transfer);
const finish=(j:Job)=>{if(j.finished)return;j.finished=true;j.bmp.close();const i=queue.indexOf(j);if(i>=0)queue.splice(i,1);};
const fail=(j:Job,e:unknown)=>{if(j.finished)return;post({id:j.id,ok:false,error:String(e)});finish(j);};
function smalls(){
  for(const j of queue.slice()){
    if(j.ready||j.cancelled)continue;
    try{const d=smallPixels(new OffscreenCanvas(1,1),j.bmp,j.small[0],j.small[1],j.space);j.ready=true;post({id:j.id,ok:true,small:d},[d.buffer]);}
    catch(e){fail(j,e);}
  }
}
// 讓出一次：新來的照片、取消的通知才收得到
const breathe=()=>new Promise<void>(r=>setTimeout(r,0));
async function run(){
  if(running)return;running=true;
  try{
    while(queue.length){
      smalls();
      const j=queue[0];if(!j)break;
      if(j.cancelled){fail(j,'cancelled');continue;}
      try{
        const full=await stripPixels(new OffscreenCanvas(1,1),j.bmp,j.sw,j.sh,j.full[0],j.full[1],j.space,async()=>{await breathe();if(j.cancelled)return false;smalls();return true;});
        if(full)post({id:j.id,ok:true,full},[full.buffer]);else post({id:j.id,ok:false,error:'cancelled'});
        finish(j);
      }catch(e){fail(j,e);}
    }
  }finally{running=false;}
}
self.onmessage=(e:MessageEvent)=>{
  if(e.data.cancel){const j=queue.find(q=>q.id===e.data.cancel);if(j)j.cancelled=true;return;}
  queue.push(e.data as Job);void run();
};
