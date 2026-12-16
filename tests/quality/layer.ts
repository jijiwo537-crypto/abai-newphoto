import {NativeCollageLayer} from '../../utils/nativeCollageLayer';

const tick=()=>new Promise<void>(done=>setTimeout(done,0));
// 離屏 WKWebView 可能停掉 rAF。測試明確推進一格，與原生回報的時序分開控制。
const frames=new Map<number,FrameRequestCallback>();
let id=0;
window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
window.cancelAnimationFrame=n=>{frames.delete(n);};
const frame=()=>{for(const [n,fn] of [...frames])if(frames.delete(n))fn(performance.now());};
async function check(){
  const g=globalThis as any;
  const canvas=document.createElement('canvas');
  document.body.appendChild(canvas);
  let resume!:()=>void, ready=0, reads=0, x=0;
  canvas.getBoundingClientRect=()=>{reads++;return new DOMRect(x,0,100,100);};
  const block=new Promise<void>(done=>{resume=done;});
  const updates:number[]=[];
  const listeners=new Map<Function,string>();
  const emit=(generation:number)=>listeners.forEach((name,fn)=>{if(name==='drawn')fn({generation});});
  const api={
    async available(){return {available:true};},
    async addListener(name:string,fn:Function){
      listeners.set(fn,name);
      return {remove(){listeners.delete(fn);}};
    },
    show:async()=>{}, hide:async()=>{}, animate:async()=>{},
    update:async(data:{generation:number})=>{updates.push(data.generation);},
  };
  const open=async(bridge:typeof api)=>{
    const layer=new NativeCollageLayer(()=>null,()=>ready++,async()=>bridge);
    layer.begin(canvas,true);layer.end(canvas);
    await tick();
    return layer;
  };
  const paint=(layer:NativeCollageLayer)=>{layer.begin(canvas,true);layer.end(canvas);};
  const slow=await open({...api,show:()=>block});
  paint(slow);paint(slow);
  await slow.hide();
  resume();await tick();
  const lateUpdates=updates.length;
  slow.dispose();
  const prev=await open(api);
  paint(prev);await tick();
  const old=updates.at(-1)!;
  prev.dispose();await tick();
  const next=await open(api);
  ready=0;updates.length=0;
  g.__abaiViewMoving=()=>true;
  paint(next);await frame();await tick();
  const firstGesture=updates.length===1;
  g.__abaiViewMoving=()=>false;
  if(!firstGesture){paint(next);await tick();}
  emit(old);
  const staleReady=ready;
  emit(updates.at(-1)!);
  const liveReady=ready-staleReady;
  x=5;reads=0;next.track();
  const measured=reads;
  next.dispose();await tick();
  let release!:()=>void;
  const wait=new Promise<void>(done=>{release=done;});
  const late=await open({...api,async addListener(name,fn){await wait;return api.addListener(name,fn);}});
  late.dispose();release();await tick();
  return {lateUpdates,staleReady,liveReady,listeners:listeners.size,hooks:!!g.__abaiLayerResend,firstGesture,reads:measured};
}
void check().then((window as any).report);
