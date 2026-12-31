import { slideBack,revealBack} from '../utils/pageTransition';
import { dropImgOnUnmount } from '../utils/imgRelease';
import {LiveRange} from './LiveRange';
import {isHomeScreenWebApp,isNative} from '../utils/native';
import { safeImage, MOBILE_MAX_PIXELS } from '../utils/exportLimits';
import {ZoomStage} from './ZoomStage';
import React,{useState,useRef,useEffect,useLayoutEffect,useCallback} from 'react';
import {ASCII_DEFAULTS} from '../utils/asciiRenderer';
import {ASCII_PRESETS,withAsciiPreset,withAsciiCoverage,withAsciiMetric} from '../utils/asciiControls';
import {SVGContext,paintAsciiViewport,paintAsciiExport,releaseArtSampling,hasArtSubject,setArtSubject} from '../utils/artVector';
import {selectNatively,selectFailText} from '../utils/subjectSelect';
import {MATERIALS} from '../utils/artMaterials';
import {trackingDefaults,renderTracking,invalidateTracking,redistributeRegions,trackingChainAngle} from '../utils/artTracking';
import {ArtColorControls} from './ArtColorControls';
import {paintTrackingMaterials} from '../utils/artTrackingGpu';
import {processImageFile} from '../utils/imageLoader';
import {HeldBusy,afterBusyPainted} from './BusyLayer';
import {SaveButton} from './SaveButton';
import {ExportActionLift} from './ExportActionLift';
import {canExportHeic,exportHeic} from '../utils/heicExport';
import {KeyboardSafeInput} from './KeyboardSafeInput';
import {useHint,HintPill} from './HintPill';
import {ChevronLeft,ImagePlus,Undo2,Redo2,MoreHorizontal} from 'lucide-react';
import {openGlassMenu} from '../utils/nativeGlass';
import './ArtStudio.css';

type EffectId='ascii'|'tracking';
const EFFECTS=[{id:'ascii' as const,name:'ASCII'},{id:'tracking' as const,name:'視覺追蹤'}];

function useArtCanvas() {
 const ref = useRef<HTMLCanvasElement | null>(null);
 const attach = useCallback((canvas: HTMLCanvasElement | null) => {
  ref.current = canvas;
  if (!canvas) return;
  return () => {
   canvas.width = canvas.height = 0;
   ref.current = null;
  };
 }, []);
 return [ref, attach] as const;
}

export function ArtStudio({onClose,initialSrc=''}:{onClose:()=>void;initialSrc?:string}){
 // 離開工具：放掉取樣用的原解析度複本（見 utils/artVector 的 releaseArtSampling）
 useEffect(()=>()=>releaseArtSampling(),[]);
 const standalone=isHomeScreenWebApp();
 const root=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  // 不動 App 的 viewport 設定。
  // 編輯器用 absolute 定位才會算進 WebKit 的文件範圍（主畫面 App 的 fixed viewport 會過時），
  // 下方的控制列才看得到、點得到
  if(!isHomeScreenWebApp())return;
  const visual=window.visualViewport;
  const align=()=>{
   if(document.activeElement?.matches('input,textarea,[contenteditable=true]'))return;
   root.current?.style.setProperty('--art-native-offset',`${visual?.offsetTop||0}px`);
  };
  visual?.addEventListener('resize',align);visual?.addEventListener('scroll',align);
  align();const frame=requestAnimationFrame(align);
  return()=>{
   cancelAnimationFrame(frame);visual?.removeEventListener('resize',align);visual?.removeEventListener('scroll',align);
  };
 },[]);
 const [src,setSrc]=useState(initialSrc),[settings,setSettings]=useState(ASCII_DEFAULTS);
 const [effect,setEffect]=useState<EffectId>('ascii'),[tab,setTab]=useState('效果'),[section,setSection]=useState('偵測');
 const [tracking,setTracking]=useState(()=>({...trackingDefaults,zones:[] as {x:number;y:number}[]}));
 const {hint,busy:hintBusy,say:hintSay,clear:hintClear}=useHint(),setError=useCallback((t:string)=>{if(t)hintSay(t.replace(/^Error:\s*/,''));else hintClear();},[hintSay,hintClear]);
 const [busy,setBusy]=useState(false),[saving,setSaving]=useState(false),[compare,setCompare]=useState(false),[ready,setReady]=useState(false);
 const [placing,setPlacing]=useState(false),[sourceRevision,setSourceRevision]=useState(0);
 useEffect(()=>{
  // 只擋掉這一列邊緣的回彈。列裡面的左右滑動照舊是原生的，其他手勢都不受影響
  const rows=root.current?.querySelectorAll<HTMLElement>('.art-scroll');
  const cleanups:(()=>void)[]=[];
  rows?.forEach(row=>{
   let start:{x:number;y:number}|null=null;
   const down=(e:TouchEvent)=>{start=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;};
   const move=(e:TouchEvent)=>{if(!start||e.touches.length!==1)return;const t=e.touches[0],dx=t.clientX-start.x,dy=t.clientY-start.y,max=Math.max(0,row.scrollWidth-row.clientWidth);if((Math.abs(dx)>=Math.abs(dy)&&((row.scrollLeft<=0&&dx>0)||(row.scrollLeft>=max-1&&dx<0)))||Math.abs(dy)>Math.abs(dx)){if(e.cancelable)e.preventDefault();}start={x:t.clientX,y:t.clientY};};
   const end=()=>{start=null;};
   row.addEventListener('touchstart',down,{passive:true});row.addEventListener('touchmove',move,{passive:false});row.addEventListener('touchend',end);row.addEventListener('touchcancel',end);
   cleanups.push(()=>{row.removeEventListener('touchstart',down);row.removeEventListener('touchmove',move);row.removeEventListener('touchend',end);row.removeEventListener('touchcancel',end);});
  });
  return()=>cleanups.forEach(cleanup=>cleanup());
 },[effect,tab,section]);
 const [exportFormat,setExportFormat]=useState<'jpg'|'png'|'heic'>('png'),[formatOpen,setFormatOpen]=useState(false),[exportPreview,setExportPreview]=useState<Blob|null>(null);
 const formatMenu=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!formatOpen)return;const close=(e:PointerEvent)=>{if(!formatMenu.current?.contains(e.target as Node))setFormatOpen(false);};const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setFormatOpen(false);};document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};},[formatOpen]);
 const [asciiCanvas,attachAscii]=useArtCanvas(),[trackingCanvas,attachTracking]=useArtCanvas(),vector=useRef<SVGSVGElement>(null);
 const [trackingGpu,attachTrackingGpu]=useArtCanvas();
 const image=useRef<HTMLImageElement|null>(null),input=useRef<HTMLInputElement>(null),frame=useRef(0),importRevision=useRef(0);
 const [dimensions,setDimensions]=useState({w:600,h:800});
 const surface=useRef<HTMLDivElement>(null),preview=useRef<HTMLElement>(null);
 const placementHint=useRef<HTMLSpanElement>(null);
 const [asciiInk,attachAsciiInk]=useArtCanvas(),[colorInk,attachColorInk]=useArtCanvas(),inkMask=useRef<HTMLCanvasElement|null>(null),inkState=useRef({effect,settings,compare,ready});inkState.current={effect,settings,compare,ready};
 useEffect(()=>()=>{if(inkMask.current)inkMask.current.width=inkMask.current.height=0;inkMask.current=null;},[]);
 const syncVector=useCallback(()=>{if(!surface.current||!preview.current||!vector.current)return;const a=surface.current.getBoundingClientRect(),b=preview.current.getBoundingClientRect();Object.assign(vector.current.style,{left:`${a.left-b.left}px`,top:`${a.top-b.top}px`,width:`${a.width}px`,height:`${a.height}px`});if(placementHint.current)placementHint.current.style.top=`${Math.min(b.height-48,Math.max(18,a.top-b.top+16))}px`;const state=inkState.current;if(state.effect==='ascii'&&state.ready&&!state.compare&&asciiInk.current&&image.current){inkMask.current??=document.createElement('canvas');paintAsciiViewport(asciiInk.current,inkMask.current,image.current,state.settings,a,b,window.devicePixelRatio||1,colorInk.current);}},[]);
 useLayoutEffect(()=>{if(placing)syncVector();},[placing,syncVector]);
 useLayoutEffect(()=>{const observer=new ResizeObserver(syncVector);if(preview.current)observer.observe(preview.current);if(surface.current)observer.observe(surface.current);syncVector();return()=>observer.disconnect();},[dimensions,src,syncVector]);
 const timeline=useRef<string[]>([]),future=useRef<string[]>([]),historyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const [,refreshHistory]=useState(0);const restoring=useRef(false);
 const snapshot=JSON.stringify({effect,settings,tracking});
 const remember=()=>{if(timeline.current.at(-1)!==snapshot){timeline.current.push(snapshot);if(timeline.current.length>60)timeline.current.shift();future.current=[];refreshHistory(n=>n+1);}};
 useEffect(()=>{if(restoring.current){restoring.current=false;return;}if(!timeline.current.length)timeline.current.push(snapshot);historyTimer.current=setTimeout(remember,250);return()=>{if(historyTimer.current)clearTimeout(historyTimer.current);};},[snapshot]);
 const travel=(redo=false)=>{if(historyTimer.current)clearTimeout(historyTimer.current);if(timeline.current.at(-1)!==snapshot)remember();let next:string|undefined;if(redo){next=future.current.pop();if(next)timeline.current.push(next);}else if(timeline.current.length>1){future.current.push(timeline.current.pop()!);next=timeline.current.at(-1);}if(!next)return;restoring.current=true;const s=JSON.parse(next);if(s.effect!==effect)setTab('效果');setEffect(s.effect);setSettings(s.settings);setTracking(s.tracking);setPlacing(false);refreshHistory(n=>n+1);};
 const options=useRef(settings);options.current=settings;
 const [previewUrl,setPreviewUrl]=useState('');
 const [exportFile,setExportFile]=useState<File|null>(null),[exportUrl,setExportUrl]=useState('');
 useEffect(()=>{
  if(!exportFile || !exportPreview){setPreviewUrl('');if(!exportFile)setExportPreview(null);return;}
  const url=URL.createObjectURL(exportPreview);
  setPreviewUrl(url);
  return()=>URL.revokeObjectURL(url);
 },[exportFile,exportPreview]);
 useEffect(()=>{if(!exportFile){setExportUrl('');return;}const url=URL.createObjectURL(exportFile);setExportUrl(url);return()=>URL.revokeObjectURL(url);},[exportFile]);
 useEffect(()=>()=>{importRevision.current++;invalidateTracking();},[]);
 useEffect(()=>{
  setReady(false);if(!src||!asciiCanvas.current)return;
  let cancelled=false;const im=new Image();
  im.onload=async()=>{if(cancelled)return;
   // 手機上照片太大先縮到安全尺寸（見 utils/exportLimits）：畫布超過上限是空的、存檔會閃退
   const im2=await safeImage(im,MOBILE_MAX_PIXELS);if(cancelled){im2.removeAttribute("src");return;}try{
   const im=im2;image.current=im;invalidateTracking();setDimensions({w:im.naturalWidth,h:im.naturalHeight});
   setReady(true);
  }catch(e){setError(String(e));}};
  im.onerror=()=>{if(!cancelled)setError('照片無法讀取，請重新選擇。');};im.src=src;
  /* 12/14 實機：離開藝術效果後這張照片（1200 萬像素解碼 47MB）一直留著（回主頁後還佔），之後開 4800 萬像素就容易頂到網頁程序上限。
     換照片或離開時主動放掉解碼（src 清空），縮過的那張（safeImage 另開的）也一起放 */
  return()=>{cancelled=true;im.onload=null;im.onerror=null;const cur=image.current;image.current=null;drawn.current.source=null;
   try{im.removeAttribute('src');}catch{/* 放不掉就交給回收 */}
   if(cur&&cur!==im){try{cur.removeAttribute('src');}catch{/* 同上 */}}};
 },[src,sourceRevision]);
 /* 範圍「主體」：用 iOS 原生辨識。一打開範圍分頁就先在背景選好，按下去通常馬上就有；
    還沒好時畫面維持原本的樣子，好了才一次換過去，不會先空一下 */
 const subjectJob=useRef<{image:HTMLImageElement;run:Promise<string>}|null>(null),subjectPick=useRef(0),[subjectWait,setSubjectWait]=useState(false);
 const findSubject=useCallback((im:HTMLImageElement):Promise<string>=>{
  if(hasArtSubject(im))return Promise.resolve('');
  if(subjectJob.current?.image===im)return subjectJob.current.run;
  const run=(async()=>{try{
   const mask=await selectNatively(im.naturalWidth,im.naturalHeight,(g,w,h)=>g.drawImage(im,0,0,w,h),'subject');
   if(!mask)return '這張照片裡沒有找到明顯的主體';
   if(image.current===im)setArtSubject(im,mask);mask.close();return '';
  }catch(e){return selectFailText(e);}})();
  subjectJob.current={image:im,run};
  void run.then(()=>{if(subjectJob.current?.run===run)subjectJob.current=null;});
  return run;
 },[]);
 const pickMetric=async(metric:number)=>{
  const im=image.current,pick=++subjectPick.current;setSubjectWait(false);hintClear();
  if(metric===4&&im&&!hasArtSubject(im)){
   setSubjectWait(true);hintBusy('正在選取主體');const failed=await findSubject(im);
   if(pick!==subjectPick.current||image.current!==im)return;
   setSubjectWait(false);if(failed){setError(failed);return;}hintClear();
  }
  setSettings(s=>withAsciiMetric(s,metric));
 };
 useEffect(()=>{if(ready&&isNative()&&effect==='ascii'&&tab==='範圍'&&image.current)void findSubject(image.current);},[ready,effect,tab,sourceRevision,findSubject]);
 // 選著「主體」換了照片：新照片重新選，選不到就回到亮部
 useEffect(()=>{
  const im=image.current;subjectPick.current++;setSubjectWait(false);
  if(!ready||settings.metric!==4||!im||hasArtSubject(im))return;
  void findSubject(im).then(failed=>{if(image.current!==im)return;if(failed){setError(failed);setSettings(s=>s.metric===4?withAsciiMetric(s,0):s);}else setSettings(s=>({...s}));});
 },[ready,settings.metric,sourceRevision,findSubject]);
 const drawn=useRef({source:null as HTMLImageElement|null,raster:'',vector:''});
 const draw=useCallback((original=false)=>{
  if(!ready)return;
  const im=image.current;if(!im||!vector.current)return;
  // 顯示和匯出共用同一張原尺寸畫布。沒有顯示的後端不保留整張像素。
  const release = (canvas: HTMLCanvasElement | null) => {
   if (canvas && (canvas.width || canvas.height)) canvas.width = canvas.height = 0;
  };
  const raster = (canvas: HTMLCanvasElement) => {
   if (canvas.width !== im.naturalWidth) canvas.width = im.naturalWidth;
   if (canvas.height !== im.naturalHeight) canvas.height = im.naturalHeight;
   return canvas.getContext('2d')!;
  };
  if(drawn.current.source!==im)drawn.current={source:im,raster:'',vector:''};
 const rasterKey=JSON.stringify(original?['original',effect]:effect==='ascii'?['ascii',settings.background]:['tracking',...['materials','zones','count','size','sizeVariation','pixels','blur','seed','nodeSeed','variation','imageOpacity','detection','threshold','circles','minDistance','maxRadius','minRadius','shapes'].map(k=>tracking[k])]);
  if(drawn.current.raster!==rasterKey){
   const ascii = asciiCanvas.current!, tracking2d = trackingCanvas.current!, gpu = trackingGpu.current;
   if (effect === 'ascii') {
    release(gpu);
    release(tracking2d);
    const c = raster(ascii);
    c.fillStyle='#080808';c.fillRect(0,0,im.width,im.height);
    if(original||settings.background)c.drawImage(im,0,0);
   } else {
    release(ascii);
    // 對比沿用同一張 sRGB 紋理，只畫底圖。放手不必重建原尺寸畫布。
    const material = original
     ? { ...tracking, shapes: [], materials: [], imageOpacity: 1, background: '#080808' }
     : tracking;
    if (gpu && paintTrackingMaterials(gpu,im,material)) {
     release(tracking2d);
     gpu.style.display='block';tracking2d.style.visibility='hidden';
    } else {
     if(gpu)gpu.style.display='none';
     release(gpu);
     tracking2d.style.visibility='visible';
     const c = raster(tracking2d);
     if (original) {
      c.fillStyle='#080808';c.fillRect(0,0,im.width,im.height);c.drawImage(im,0,0);
     } else renderTracking(c,im,.6,{...tracking,rasterOnly:true});
    }
   }
   drawn.current.raster=rasterKey;
  }
  if(effect==='ascii'){if(trackingGpu.current)trackingGpu.current.style.display='none';trackingCanvas.current!.style.visibility='visible';}
  // 原圖只暫時隱藏向量層，設定和照片沒變時放手直接復用。
  vector.current.style.visibility=original?'hidden':'visible';
  const vectorKey=JSON.stringify(effect==='ascii'?['ascii',settings]:['tracking',{...tracking,opacity:1}]);
  vector.current.style.opacity=effect==='tracking'?String(tracking.opacity):'1';
  if(!original && drawn.current.vector!==vectorKey){
   if(effect==='ascii')vector.current.innerHTML='';else{const ctx=new SVGContext(vector.current);renderTracking(ctx,im,.6,{...tracking,opacity:1,vectorOnly:true});ctx.flush();}
   drawn.current.vector=vectorKey;
  }
  if(effect==='ascii')syncVector();
 },[ready,effect,settings,tracking]);
 const paintLatest=useRef({draw,compare});
 const lastEffect=useRef(effect);
 useLayoutEffect(()=>{
  // 只有一條繪製佇列：滑桿新來的值直接蓋掉還沒畫的設定，不會取消已經準備好要畫的那一格
  paintLatest.current={draw,compare};
  // 切換後端時在瀏覽器顯示前填好新畫布，避免露出空白一格。
  if(lastEffect.current!==effect){lastEffect.current=effect;draw(compare);return;}
  if(!frame.current)frame.current=requestAnimationFrame(()=>{frame.current=0;const next=paintLatest.current;next.draw(next.compare);});
 },[draw,compare,effect]);
 useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
 const updateTracking=(key:string,value:any)=>setTracking(s=>({...s,[key]:value}));
 const randomizeFeedback=(button:HTMLButtonElement)=>{
  button.getAnimations().forEach(animation=>animation.cancel());
  button.animate([{borderColor:'#ffffffb3'},{borderColor:'#ffffff16'}],{duration:260,easing:'ease-out'});
 };
 const randomizeNodes=(e:React.MouseEvent<HTMLButtonElement>)=>{
  setTracking(s=>({...s,nodeSeed:s.nodeSeed+1}));randomizeFeedback(e.currentTarget);
 };
 const randomizeMasks=(e:React.MouseEvent<HTMLButtonElement>)=>{
  setTracking(s=>redistributeRegions(s));randomizeFeedback(e.currentTarget);
 };
 const selectMany=(key:'shapes'|'materials',value:string)=>setTracking(s=>key==='shapes'&&s.shapes.length===1&&s.shapes.includes(value)?s/* 輪廓至少要留一種，最後一種按了不取消 */:({...s,[key]:value==='none'?[]:s[key].includes(value)?s[key].filter((x:string)=>x!==value):[...s[key],value],...(key==='materials'&&value!=='none'?{count:s.count===0?10:s.count}:{})}));
 /* 連續的參數（大小、粗細、虛線、霧化…）用很細的刻度：拖的時候畫面跟著一點一點變，
    不會因為範圍小（例如 2～30）而一格一格跳。數字仍照 shown 的精度顯示。 */
 const slider=(name:string,value:number,min:number,max:number,change:(v:number)=>void,step=1,unit='',shown=step)=><label className="art-range"><span>{name}<output>{shown>=1?Math.round(value):Number(value.toFixed(String(shown).split('.')[1]?.length||1))}{unit}</output></span><LiveRange ariaLabel={name} min={min} max={max} step={step} value={value} onValue={change} className="" wrapClassName="art-range-track" height={24}/></label>;
 const range=(name:string,key:'columns'|'low',min:number,max:number)=>slider(name,settings[key],min,max,v=>setSettings(s=>({...s,[key]:v,high:100})));
 // 只有「數量」這種本來就是整數的參數照整數走
 const DISCRETE=new Set(['circles','count']);
 const tr=(name:string,key:string,min:number,max:number,step=1)=>max===1?slider(name,Number(tracking[key])*100,min*100,100,v=>updateTracking(key,v/100),0.01,'',1):slider(name,Number(tracking[key]),min,max,v=>updateTracking(key,v),DISCRETE.has(key)?step:step/100,'',step);
 const binary=(name:string,on:boolean,change:(value:boolean)=>void)=><div className="art-color" role="group" aria-label={name}><span>{name}</span><div className="art-presets">{[false,true].map(value=><button key={String(value)} aria-pressed={on===value} onClick={()=>change(value)}>{value?'開啟':'關閉'}</button>)}</div></div>;
 const tt=(name:string,key:string)=>binary(name,!!tracking[key],value=>updateTracking(key,value));
 const groups=(names:string[])=><div className="art-subtabs">{names.map(name=><button key={name} aria-pressed={section===name} onClick={()=>setSection(name)}>{name}</button>)}</div>;
 const tabs=effect==='ascii'?['效果','字符','範圍','外觀']:['效果','節點','元素','遮罩'];
 /* 沒有選任何遮罩時沒有「細節」可調（分頁也藏起來）；停在細節時被清空（例如復原）就回到編輯 */
 useEffect(()=>{if(section==='細節'&&!tracking.materials.length)setSection('編輯');},[section,tracking.materials.length]);
 const selectTab=(name:string)=>{setTab(name);setPlacing(false);setSection(name==='節點'?'偵測':'編輯');};
 const save=async()=>{
  if(!ready||busy)return;setBusy(true);setSaving(true);setFormatOpen(false);let url='',heicUrl='';let exportCanvas:HTMLCanvasElement|null=null;
  try{
   /* 先讓「儲存中」轉圈畫上螢幕，再開始算（以前按下去要等整張算完才有反應，像延遲了一下） */
   await afterBusyPainted();
   if(effect==='ascii'&&settings.metric===4&&image.current){const failed=await findSubject(image.current);if(failed)throw Error(failed);}
   draw(false);const raster=(effect==='ascii'?asciiCanvas.current:trackingGpu.current?.style.display==='block'?trackingGpu.current:trackingCanvas.current)!;
   const c=document.createElement('canvas'),scale=Math.max(1,3200/Math.max(dimensions.w,dimensions.h));exportCanvas=c;c.width=Math.round(dimensions.w*scale);c.height=Math.round(dimensions.h*scale);
   const ctx=c.getContext('2d')!;ctx.drawImage(raster,0,0,c.width,c.height);
   if(effect==='ascii')paintAsciiExport(ctx,c.width,c.height,image.current!,settings);
   else{const ink=vector.current!.innerHTML;
   const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}" viewBox="0 0 ${dimensions.w} ${dimensions.h}"><g opacity="${effect==='tracking'?tracking.opacity:1}">${ink}</g></svg>`;
   url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));const overlay=new Image();try{await new Promise<void>((resolve,reject)=>{overlay.onload=()=>resolve();overlay.onerror=()=>reject(Error('向量圖層無法匯出'));overlay.src=url;});ctx.drawImage(overlay,0,0,c.width,c.height);}finally{overlay.onload=overlay.onerror=null;overlay.removeAttribute('src');}}/* 12/15 re79：向量圖層解碼成 4032×3024（47MB）畫完就放，不然回主頁後還佔著 */
   let blob:Blob|null;
   if(exportFormat==='heic'){heicUrl=await exportHeic(c);blob=await (await fetch(heicUrl)).blob();const preview=await new Promise<Blob|null>(resolve=>c.toBlob(resolve,'image/png'));
    if(!preview)throw Error('無法產生預覽，請重試');setExportPreview(preview);}
   else{blob=await new Promise<Blob|null>(resolve=>c.toBlob(resolve,exportFormat==='jpg'?'image/jpeg':'image/png',1));setExportPreview(null);}
   if(!blob)throw Error('無法儲存圖片');setExportFile(new File([blob],`${effect==='ascii'?'ABAI-ASCII':'ABAI-Vision'}.${exportFormat}`,{type:blob.type}));
  }catch(e){setError(String(e));}finally{if(exportCanvas)exportCanvas.width=exportCanvas.height=0;if(url)URL.revokeObjectURL(url);if(heicUrl)URL.revokeObjectURL(heicUrl);setBusy(false);setSaving(false);}
 };
 const placeStart=useRef<{id:number;x:number;y:number}|null>(null);
 const placeDown=(e:React.PointerEvent<HTMLCanvasElement>)=>{if(!placing)return;if(placeStart.current){placeStart.current=null;return;}placeStart.current={id:e.pointerId,x:e.clientX,y:e.clientY};};
 const placeUp=(e:React.PointerEvent<HTMLCanvasElement>)=>{
  const start=placeStart.current;placeStart.current=null;if(!placing||!start||start.id!==e.pointerId||Math.hypot(start.x-e.clientX,start.y-e.clientY)>8)return;
  const r=e.currentTarget.getBoundingClientRect();const point={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};
  setTracking(s=>({...s,zones:[...s.zones,point]}));
 };
 return <div ref={root} className={'art-studio safe-top'+(standalone?' art-contained':'')}>
  <header className="art-header"><button aria-label="返回" onClick={onClose}><ChevronLeft size={23}/></button><div className="art-history"><button aria-label="撤回" disabled={timeline.current.length<2&&timeline.current.at(-1)===snapshot} onClick={()=>travel()}><Undo2 size={18}/></button><button aria-label="重做" disabled={!future.current.length} onClick={()=>travel(true)}><Redo2 size={18}/></button></div><div className="art-save-menu" ref={formatMenu}><div className="art-save-pill"><button className="art-save" disabled={!ready} onClick={save}>儲存</button><i/><button aria-label="匯出選項" aria-expanded={formatOpen} onClick={e=>{/* App 裡跟其他工具一樣用原生液態玻璃面板；網頁版照舊打開網頁的面板 */const el=e.currentTarget;void openGlassMenu(el,[{id:'format',type:'choice',title:'匯出格式',value:exportFormat,options:[{label:'JPG',value:'jpg'},{label:'PNG',value:'png'},{label:'HEIC',value:'heic',enabled:canExportHeic()}]}],(_id,v)=>setExportFormat(v as 'jpg'|'png'|'heic')).then(ok=>{if(!ok)setFormatOpen(o=>!o);});}}><MoreHorizontal size={16}/></button></div>{formatOpen&&<div className="art-format" role="dialog" aria-label="匯出格式"><span>匯出格式</span><div>{(['jpg','png','heic'] as const).map(format=><button key={format} disabled={format==='heic'&&!canExportHeic()} aria-pressed={exportFormat===format} onClick={()=>setExportFormat(format)}>{format.toUpperCase()}</button>)}</div></div>}</div></header>
  <section ref={preview} className="art-preview">
   {src?<div className="art-zoom"><ZoomStage key={src} max={8} pad="" photo={()=>surface.current} onChange={syncVector}>
    <div ref={surface} className="art-surface" style={{aspectRatio:`${dimensions.w}/${dimensions.h}`,width:`min(calc(100cqw - 24px), calc((100cqh - 24px) * ${dimensions.w/dimensions.h}))`}}>
    <canvas ref={attachAscii} aria-label="字符藝術預覽" style={{display:effect==='ascii'?'block':'none'}}/>
    <canvas ref={attachTracking} aria-label="視覺追蹤預覽" style={{display:effect==='tracking'?'block':'none',cursor:placing?'crosshair':undefined}} onPointerDown={placeDown} onPointerUp={placeUp} onPointerCancel={()=>{placeStart.current=null;}}/>
    <canvas ref={attachTrackingGpu} className="art-material-surface" aria-label="即時遮罩預覽" style={{display:'none',cursor:placing?'crosshair':undefined}} onPointerDown={placeDown} onPointerUp={placeUp} onPointerCancel={()=>{placeStart.current=null;}}/>
    </div>
   </ZoomStage></div>:<button className="art-import" onClick={()=>input.current?.click()}><ImagePlus size={28}/>匯入照片</button>}
   <svg ref={vector} className="art-vectors" viewBox={`0 0 ${dimensions.w} ${dimensions.h}`} aria-label="向量藝術圖層"/>
   <canvas ref={attachAsciiInk} className="art-ink" aria-label="即時字符圖層" style={{display:effect==='ascii'&&!compare&&!settings.color?'block':'none'}}/>
   <canvas ref={attachColorInk} className="art-ink art-color-ink" aria-label="高清字符圖層" style={{display:effect==='ascii'&&!compare&&ready?'block':'none'}}/>
   <HintPill hint={placing?null:hint} name="art" className="art-hint" style={{top:`calc((100cqh - min(100cqh - 24px, (100cqw - 24px) * ${dimensions.h/dimensions.w})) / 2 + 16px)`}}/>
   {placing&&<span ref={placementHint} className="art-placement-hint">點擊圖片進行放置</span>}
   {src&&<button aria-label="前後對比" aria-pressed={compare} data-haptic="none" className="art-compare" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);setCompare(true);}} onPointerUp={()=>setCompare(false)} onPointerCancel={()=>setCompare(false)} onLostPointerCapture={()=>setCompare(false)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();setCompare(true);}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter')setCompare(false);}} onBlur={()=>setCompare(false)}><svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M12 6H4.5A1.5 1.5 0 0 0 3 7.5v9A1.5 1.5 0 0 0 4.5 18H12" stroke="white" strokeWidth="1.5"/><path d="M12 3v18" stroke="white" strokeWidth="1.5" strokeLinecap="round"/><path d="M12 6h7.5A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5H12" stroke="currentColor" strokeWidth="1.5"/></svg></button>}
  </section>
  <section className="art-panel" onPointerDownCapture={()=>{if(historyTimer.current)clearTimeout(historyTimer.current);remember();}}><nav aria-label="藝術工具">{tabs.map(label=><button key={label} aria-pressed={tab===label} onClick={()=>selectTab(label)}>{label}</button>)}</nav><div className={'art-controls'+(effect==='tracking'&&tab!=='效果'?' art-tracking-controls':'')}>
   {tab==='效果'&&<div className="art-effect-list art-presets">{EFFECTS.map(item=><button key={item.id} aria-pressed={effect===item.id} onClick={()=>{setEffect(item.id);setPlacing(false);}}>{item.name}</button>)}</div>}
   {effect==='ascii'&&tab==='字符'&&<><label className="art-chars">自訂字符<KeyboardSafeInput aria-label="字符序列" value={settings.characters} maxLength={48} onChange={e=>setSettings(s=>({...s,characters:e.target.value}))}/></label><div className="art-presets art-character-presets">{ASCII_PRESETS.map(x=><button key={x} aria-pressed={settings.characters===x} onClick={()=>setSettings(s=>withAsciiPreset(s,x))}>{x}</button>)}</div>{range('密度','columns',24,180)}</>}
   {effect==='ascii'&&tab==='範圍'&&<><div className="art-presets">{[['亮部',0],['暗部',3],...(isNative()?[['主體',4]]:[]),['邊緣',1],['色彩',2]].map(([x,metric])=><button key={x} aria-pressed={settings.metric===metric} aria-busy={metric===4&&subjectWait} onClick={()=>void pickMetric(Number(metric))}>{x}</button>)}</div>{slider('範圍',100-settings.low,0,100,v=>setSettings(s=>withAsciiCoverage(s,v)),1,'%')}</>}
   {effect==='ascii'&&tab==='外觀'&&<><div className="art-color"><span>字符顏色</span><div className="art-presets"><button aria-pressed={settings.color} onClick={()=>setSettings(s=>({...s,color:true}))}>原色</button><button aria-pressed={!settings.color} onClick={()=>setSettings(s=>({...s,color:false}))}>白色</button></div></div>{binary('保留底圖',settings.background,value=>setSettings(s=>({...s,background:value})))}{binary('發光',!!settings.glow,value=>setSettings(s=>({...s,glow:value?50:0})))}</>}
   {effect==='tracking'&&tab==='節點'&&<>{groups(['偵測','輪廓','連線','顏色'])}
    {section==='顏色'&&<ArtColorControls value={tracking.palette} onChange={color=>updateTracking('palette',color)}/>}
    {section==='偵測'&&<><div className="art-presets">{[['combined','綜合'],['bright','亮部'],['dark','暗部'],['contrast','邊緣']].map(([key,name])=><button key={key} aria-pressed={tracking.detection===key} onClick={()=>updateTracking('detection',key)}>{name}</button>)}</div><div className="art-detail-ranges">{tr('範圍','threshold',0,80)}{tr('數量','circles',5,150)}</div><div className="art-presets"><button onClick={randomizeNodes}>隨機分佈</button></div></>}
    {section==='輪廓'&&<><div className="art-presets art-scroll">{[['circle','圓形'],['square','方形'],['spark','星芒'],['star','星星'],['bracket','聚焦'],['selection','選中框'],['cross','交叉框']].map(([key,name])=><button key={key} aria-pressed={tracking.shapes.includes(key)} onClick={()=>selectMany('shapes',key)}>{name}</button>)}</div><div className="art-detail-ranges">{tr('大小','maxRadius',10,100)}{tr('變化','variation',0,100)}{tr('粗細','stroke',.3,3,.1)}{tr('間距','minDistance',10,100)}</div></>}
    {section==='連線'&&<><div className="art-presets art-scroll">{[['none','無'],['tree','標準'],['network','鄰近']].map(([key,name])=><button key={key} aria-pressed={tracking.linkMode===key} onClick={()=>updateTracking('linkMode',key)}>{name}</button>)}</div>{tracking.linkMode!=='none'&&<div className="art-detail-ranges">{tracking.linkMode!=='tree'&&tr('距離','links',0,400)}{tr('粗細','lineWeight',.2,2,.1)}</div>}</>}
   </>}
   {effect==='tracking'&&tab==='元素'&&<>
    <div className="art-element-stack">
     <section aria-label="取景框設定">{tt('取景框','frame')}<fieldset disabled={!tracking.frame} className="art-detail-ranges art-element-ranges" aria-label="取景框調整">{tr('大小','frameSize',10,100)}{tr('虛線','dash',2,30)}</fieldset></section>
     <section aria-label="圓圈設定">{tt('圓圈','chain')}<fieldset disabled={!tracking.chain} className="art-detail-ranges art-element-ranges" aria-label="圓圈調整">{tr('大小','baseRadius',30,400)}{slider('角度',Math.round(trackingChainAngle(tracking,dimensions.w,dimensions.h)),0,180,v=>updateTracking('angle',v))}</fieldset></section>
    </div>
   </>}
   {effect==='tracking'&&tab==='遮罩'&&<><div className="art-mask-toolbar">{groups(tracking.materials.length?['編輯','細節']:['編輯'])}<button className="art-mask-random" onClick={randomizeMasks}>隨機分佈</button></div>
    {section==='編輯'&&<><div className="art-presets" role="group" aria-label="遮罩材質">{MATERIALS.map(([key,name])=><button key={key} aria-pressed={tracking.materials.includes(key)} onClick={()=>selectMany('materials',key)}>{name}</button>)}</div>{tr('數量','count',0,30)}<div className="art-detail-ranges">{tr('大小','size',20,400)}{tr('變化','sizeVariation',0,100)}</div></>}
    {section==='細節'&&tracking.materials.length>0&&<><div className="art-detail-ranges">{tracking.materials.includes('mosaic')&&tr('馬賽克','pixels',2,60)}{tracking.materials.includes('glass')&&tr('霧化','blur',0,60)}</div>{tt('框線','zoneStroke')}</>}
   </>}
  </div></section>
  <input hidden ref={input} type="file" accept="image/*" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;const revision=++importRevision.current;setBusy(true);setReady(false);setError('');setCompare(false);try{const next=(isNative()?await import('../utils/nativeImage').then(m=>m.nativeImportCapped(f,MOBILE_MAX_PIXELS)).catch(()=>null):null)??await processImageFile(f);if(revision===importRevision.current){setSrc(next);setSourceRevision(revision);setTracking(s=>({...s,zones:[]}));}}catch(err){if(revision===importRevision.current)setError(String(err));}finally{if(revision===importRevision.current)setBusy(false);}}}/>
  {saving&&<HeldBusy label="儲存中"/>}
  {exportFile&&<div data-export-screen className="art-export" role="dialog" aria-modal="true" aria-label="儲存預覽"><ExportActionLift/><header><button aria-label="返回主頁" onClick={onClose}><ChevronLeft size={22}/></button></header><div data-export-media className="art-export-image">{(exportPreview?previewUrl:exportUrl)&&<img ref={dropImgOnUnmount} className="allow-callout" src={exportPreview?previewUrl:exportUrl} alt="匯出預覽"/>}</div><footer data-export-actions>{exportUrl&&<SaveButton urls={[exportUrl]}/>}<div><button onClick={()=>void revealBack(()=>setExportFile(null))}>繼續編輯</button><button onClick={()=>{setExportFile(null);input.current?.click();}}>修下一張</button></div></footer></div>}
 </div>;
}
