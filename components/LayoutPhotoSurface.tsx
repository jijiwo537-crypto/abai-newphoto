import {onScreenRevive} from '../utils/screenRevive';
import React,{useLayoutEffect,useEffect,useRef} from 'react';
import {applyPhotoFx,hasPhotoFx,releasePhotoFxSurface,settlePhotoFx,getLoadedLut,type PhotoFx} from '../utils/photoFx';
import {LayoutPhotoJobs,prepareLayoutPhoto} from '../utils/layoutPhotoJobs';
import {awaitPhotoIdle} from '../utils/photoInteractionIdle';
import {subscribeCellPhoto,subscribeCellPrime,isEditingCell,subscribeEditingCell} from '../utils/liveCellPhoto';
import {resolveSeamSurface} from '../utils/seamlessSurfaceGeometry';
import {drawSeamShared,drawSeamStrips,SEAM_STRIP_PIXELS,releaseSeamShared,drawSeamPreview,seamTextureEpoch,waitForSeamTexture,seamSharedPartial,seamSharedIncomplete,seamPhotosDrawable,type SeamTexture} from '../utils/seamlessPreview';
import {previews as seamlessPreviews} from './SeamlessLayout';
import {drawCoveredPhoto} from '../utils/coveredPhoto';
import {get2dWide} from '../utils/colorSpace';
import {seamGeometry,seamImageTransform} from '../utils/seamGeometry';
import {cellPhotoPlacement,CELL_COVER_BLEED} from '../utils/layoutCellPhoto';
import {sharpNeed,previewPhotoCount,markPreviewMove,previewSrc,previewZoom,usePreviewCopies,whenPreviewStill} from '../utils/previewCopies';

/* 拖融合程度滑桿的那幾格：共用的 GPU 畫面每格都要複製進這個佈局的 2D 畫布（iOS 上是一次
   同步讀回）。拖曳中改成整個編輯器共用的一張 WebGL 畫布直接疊在原位顯示，同一組像素；
   放開後回到原本那條路，這張就收掉。同一時間只會有一個佈局在拖。 */
let liveSeam:HTMLCanvasElement|null=null;
const surfaceTokens=new WeakMap<object,number>();let surfaceSerial=0;
const surfaceToken=(o:object)=>{let t=surfaceTokens.get(o);if(!t)surfaceTokens.set(o,t=++surfaceSerial);return t;};
const dropLiveSeam=(owner?:HTMLCanvasElement|null)=>{if(liveSeam&&(!owner||liveSeam.previousSibling===owner)){liveSeam.remove();}};
type Cell={id:string;url:string;naturalWidth?:number;naturalHeight?:number;zoom:number;offsetX:number;offsetY:number;rotation:number;opacity?:number;imgRadius?:number;fx?:PhotoFx};
type Rect={x:number;y:number;w:number;h:number};
type Resource={url:string;src0?:string;image:HTMLImageElement;input:HTMLCanvasElement;key:string;output:CanvasImageSource|null;
  /** 按住滑桿時用的編輯器大小代理（跟首頁編輯器的預覽一樣大） */
  preview?:HTMLCanvasElement;previewKey?:string;previewOutput?:HTMLCanvasElement|null;jobs:LayoutPhotoJobs;bakeFailures?:number;primed?:boolean};
// 首頁編輯器用 1800px 預覽。用一樣的大小，每格滑桿就跟照片原始尺寸（手機上 1200 萬像素以上）無關
const LIVE_PREVIEW=1800;
/** 每個佈局畫布（含畫面外多畫的那一圈）最多幾個實體像素 */
const OVERSCAN_PIXELS=5_000_000;
/** 手勢中補畫的那一張（盡量是整個佈局）最多幾個實體像素；不夠就降一點解析度，停下來再畫清楚 */
const GESTURE_PIXELS=6_000_000;
/** 原生移動格子裡的照片時，一個佈局怎麼拆（單位：佈局自己的座標） */
export type CellGeom={/** 佈局畫的大小 */lw:number;lh:number;/** 這一格的中心 */x:number;y:number;/** 位移 1 是多遠 */ow:number;oh:number;/** 照片一定要蓋滿的範圍 */fw:number;fh:number;/** 照片現在蓋到多大（照格子的方向） */pw:number;ph:number;
  /** 照片中心、沒轉時的寬高、角度（度） */cx:number;cy:number;w:number;h:number;angle:number};
export type LayoutPieces={geom(i:number):CellGeom|string;/** 每一格真正露出來的框（佈局座標）、圓角；空格也有 */frame?(i:number):{x:number;y:number;w:number;h:number;r:number}|null;/** 上次畫的時候佈局多大 */size?():[number,number]|null;/** toPx：佈局座標 → 這張圖的像素 */paint(i:number,side:'below'|'object'|'mask'|'all',toPx:DOMMatrix,W:number,H:number):HTMLCanvasElement|null;/** 整個佈局照任何大小直接從照片畫一張（unit：佈局的 0～1 → 這張圖的像素）。正在調特效、照片還沒好時回 null */whole?(unit:DOMMatrix,W:number,H:number):HTMLCanvasElement|null;/** 照片有透明的地方：下面不能留著它原來的樣子 */clear(i:number):boolean;/** 現在的內容已經畫在畫面上了 */ready():boolean};
/** 照片有沒有透明的地方（縮成 64 點看一次，記住） */
const holes=new WeakMap<object,boolean>();
export const seeThrough=(im:CanvasImageSource)=>{
  let v=holes.get(im);if(v!==undefined)return v;const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d',{willReadFrequently:true})!;v=false;
  try{g.drawImage(im,0,0,64,64);const a=g.getImageData(0,0,64,64).data;for(let i=3;i<a.length;i+=4)if(a[i]<250){v=true;break;}}catch{v=true;}
  c.width=c.height=1;holes.set(im,v);return v;
};
export const layoutPieces=new Map<string,LayoutPieces>();
/** 間距／圓角滑桿拖動中：直接把值交給這個佈局重畫（不經過 React，整個編輯器不必每一格重新渲染）。
 *  傳的是佈局本身的值（還沒乘佈局縮放），null＝放開、回到 props。 */
export const layoutGeomPreviews=new Map<string,(g:{gap?:number;radius?:number}|null)=>void>();
/* 底圖（整個佈局一張、跟著佈局一起縮放、不因視角重畫）：所有佈局共用的總像素預算。
   一個佈局最多 6.6M（佈局三個以上平分 12M，跟以前一樣；每張 2D 畫布 4 bytes/px）。iOS Safari 所有畫布加起來有記憶體上限，
   超過時畫布會默默畫不出來（整個佈局消失），所以底圖夠用時，上面那張清晰畫布的點陣也會釋放掉。 */
const BASE_PIXELS=6_600_000,BASE_TOTAL=12_000_000;
/* 底圖的密度（12/24 用數值模擬對過實機與電腦的量測）：系統把畫布縮放顯示時是雙線性取樣，
   點陣只比螢幕密 1.05～1.2 倍會糊成 76～84%（這就是「按著比放手糊」和靜止時偏軟），1.4～2 倍才有 90～100%；
   剛好 1 倍或 2 倍而且對齊螢幕像素＝跟直接畫一樣清楚。
   所以底圖只畫「螢幕的 1 倍或 2 倍、對齊螢幕像素」。
   手勢中（12/24 實機）：補畫一次要卡 45ms，而且補的那張密度落在 1.05～1.3 倍，停手那一刻只有 76% 清楚，
   還不如 2 倍底圖直接縮放（1.4 倍時 92%）→ 手指在動時，現有的那張只要不低於螢幕的 0.9 倍就不補畫；
   停手 0.16 秒（按著停住也算）再照實際倍率畫到最清楚。
   12/24 晚：0.9 時整頁放大 2 倍會補畫兩次（各 420 萬像素、各掉一格），第二次補完停手那一刻仍是 77%；
   0.75 只補一次，停手時那張的密度落在螢幕的 1 倍附近，沒有比較糊 */
const MOTION_CLEAR=.75;
/* 第六十輪：放大中補畫的那張改成分條畫（見 seamlessPreview 的 drawSeamStrips）—— 一口氣畫 420 萬像素，實機上手指底下會停 74～78 毫秒。
   畫好要八、九格，所以密度掉到 0.9 倍就先開始（這時還看不出軟），畫好那一刻才整張換上；
   換上之後，底圖要真的有 1 倍才換回底圖，手指在門檻附近來回時才不會一直重畫 */
const STRIP_EARLY=.9;
/* 12/26 第六十二輪試過底圖剩 1.2 倍就先準備清楚那張：手機真螢幕上停手前就換上了，剛停手照樣 87%（換上那張停手時密度約 1.2 倍，一樣軟），撤掉 */
/** 清晰那張在手勢中補畫一次：密度最多多給 1.8 倍、最多這麼多像素（少一點，補的那一格才不頓） */
const GESTURE_SHARP=1.8,ZOOM_PIXELS=4_200_000;
/** 底圖四邊固定往外多畫的量（佈局單位）：縮到 0.33 倍仍有 2 個螢幕點，裁切線只需要半個 */
const BASE_GROW=6;
/** 背後正在分條畫的一張：key＝畫的是什麼、照哪個位置畫 */
type Behind={key:string;stop:()=>void};
const retire=(c:HTMLCanvasElement)=>{releaseSeamShared(c);c.style.display='none';c.style.visibility='';c.width=c.height=1;for(const k of ['seamPainted','edges','clip'])delete c.dataset[k];};
/** 在 back 分條畫，好了叫 ready；畫不成（貼圖還沒好、GPU 掉了）叫 failed */
const paintBehind=(slot:{current:Behind|null},back:HTMLCanvasElement,key:string,start:(done:(ok:boolean)=>void)=>()=>void,ready:()=>void,failed:()=>void)=>{
  slot.current?.stop();
  const job:Behind={key,stop:()=>{cancel();slot.current=null;retire(back);}};slot.current=job;
  const cancel=start(ok=>{if(slot.current!==job)return;slot.current=null;if(ok)ready();else{retire(back);failed();}});
};
type EdgeState={l:boolean;t:boolean;r:boolean;b:boolean}|undefined;
/** 底圖在畫布裡的位置：佈局左上角（ox, oy）、右下角，單位是畫布像素 */
type BaseBox={x0:number;y0:number;x1:number;y1:number;w:number;h:number;d:number};
/** 底圖現在該裁在哪裡：在整條頁面最外圈的那幾邊不裁（交給頁面），貼著頁邊的多留半個螢幕像素，其他裁在佈局自己的邊上 */
const baseClip=(q:BaseBox,outer:EdgeState,onPage:EdgeState)=>{
  const side=(k:'l'|'t'|'r'|'b',edge:number,sign:number,open:number)=>
    outer?.[k]?`${open}px`:onPage?.[k]?`calc(${edge}px ${sign<0?'-':'+'} var(--preview-inverse-half, 0.5px) * ${q.d})`:`${edge}px`;
  const L=side('l',q.x0,-1,0),T=side('t',q.y0,-1,0),R=side('r',q.x1,1,q.w),B=side('b',q.y1,1,q.h);
  return `polygon(${L} ${T},${R} ${T},${R} ${B},${L} ${B})`;
};
let liveBases=0;
const previewSize=(im:HTMLImageElement)=>{const k=Math.min(1,LIVE_PREVIEW/Math.max(im.naturalWidth,im.naturalHeight));return [Math.max(1,Math.round(im.naturalWidth*k)),Math.max(1,Math.round(im.naturalHeight*k))];};
// 特效像素只取決於這一格自己的 LUT 有沒有解碼好，不受其他背景 LUT 載入讓整個編輯器版本號變動的影響
const fxKey=(fx:PhotoFx)=>JSON.stringify([fx,fx.lut?!!getLoadedLut(fx.lut):0]);
const releasePreview=(r:Resource)=>{if(!r.preview)return;releasePhotoFxSurface(r.preview);r.preview.width=r.preview.height=1;r.preview=undefined;r.previewKey=undefined;r.previewOutput=null;};
const releaseResource=(r:Resource)=>{r.image.onload=null;r.image.removeAttribute('src');r.jobs.dispose();releasePhotoFxSurface(r.input);r.input.width=r.input.height=1;if(r.preview){releasePhotoFxSurface(r.preview);r.preview.width=r.preview.height=1;}};
/**
 * 每一格都畫在同一個不變的版面平面上。選取絕不會換 SVG／HTML 幾何，相鄰的邊也不會各自合成
 */
/**
 * fusion：無縫融合的程度（0..100），undefined 代表各格分開。兩種模式共用這一張 GPU 畫布和它常駐的貼圖，
 * 切換無縫只改著色器 uniform（不重新解碼、不重新上傳）
 */
/* 倍率正在變的時候，頁面邊常落在小數像素：頁面底色自己的抗鋸齒邊會比裁切線多露一點。貼著佈局的那幾側，底色往內縮半個螢幕像素。
   只縮底色 —— 頁面裡的東西都是絕對定位，不受 padding 影響；停下來就還原（那時四邊已經對齊像素）。 */
type Edges={l:boolean;t:boolean;r:boolean;b:boolean};
const pageEdges=new WeakMap<HTMLElement,Map<Element,Edges>>();
function thinPageEdge(root:Element,edge?:Edges){
  const page=root.closest<HTMLElement>('[data-page-id]');if(!page)return;
  let all=pageEdges.get(page);if(!all){if(!edge)return;pageEdges.set(page,all=new Map());}
  if(edge&&(edge.l||edge.t||edge.r||edge.b))all.set(root,edge);else all.delete(root);
  for(const e of all.keys())if(!e.isConnected)all.delete(e);
  const on=[...all.values()],half='var(--preview-inverse-half, 0.5px)',side=(k:keyof Edges)=>on.some(v=>v[k])?half:'0px';
  const pad=on.length?`${side('t')} ${side('r')} ${side('b')} ${side('l')}`:'';
  if((page.dataset.thin||'')===pad)return;
  page.dataset.thin=pad;page.style.padding=pad;page.style.backgroundClip=pad?'content-box':'';
}
export function LayoutPhotoSurface({cells,rects,width,height,gap:gapProp,radius:radiusProp,geomScale=1,revision,fusion,previewId,dims}:{cells:Cell[];rects:Rect[];width:number;height:number;gap:number;radius:number;
  /** 佈局縮放（props 的 gap／radius 已經乘過；滑桿直接傳來的值要乘這個） */
  geomScale?:number;revision:number;fusion?:number;previewId?:string;
  /** 每一格的亮度倍率（長按互換時被懸停的那一格 < 1）。直接在畫照片時變暗，範圍跟照片完全一致。 */
  dims?:number[]}){
  const baseRef=useRef<HTMLCanvasElement>(null);
  /* 預覽用「夠清楚就好」的那一份（見 utils/previewCopies）。換了（小副本做好、放大到要換原圖）就重畫 */
  const copiesVersion=usePreviewCopies();
  /** 底圖目前畫的是什麼：內容簽章、密度（每個佈局單位幾個像素）、對齊螢幕像素時的倍數與相位（0＝沒對齊，只當襯底） */
  const baseState=useRef<{key:string;look:string;dark:boolean;s:number;m:number;fx:number;fy:number;box:BaseBox;partial?:number}|null>(null),baseDirty=useRef(true);
  /* 第六十輪：大張的都在背後分條畫（見 drawSeamStrips），畫好那一格才換上來 → 清晰層、底圖各有兩張輪流，
     swapped／baseSwapped＝現在顯示的是第二張；strips／baseStrips＝背後正在畫的（stop＝不要了，點陣馬上放掉） */
  const refB=useRef<HTMLCanvasElement>(null),baseRefB=useRef<HTMLCanvasElement>(null),swapped=useRef(false),baseSwapped=useRef(false);
  const strips=useRef<Behind|null>(null),baseStrips=useRef<Behind|null>(null);
  /** 清晰那張畫的是哪一份內容（照片、特效、裁切、間距…）；當時有照片還沒完整上傳的話記下是第幾版（-1＝都完整） */
  const frontKey=useRef(''),frontPartial=useRef(-1);
  /** 最後一次移動、縮放的時間 */
  const movedAt=useRef(-1e9);
  const ref=useRef<HTMLCanvasElement>(null),editSurface=useRef<HTMLCanvasElement>(null),editPresentation=useRef(false),lastView=useRef(''),plane=useRef<SVGSVGElement>(null),clipHost=useRef<HTMLDivElement>(null),resources=useRef(new Map<string,Resource>()),live=useRef(new Map<string,PhotoFx>()),frame=useRef(0),drawRef=useRef<(viewOnly?:boolean,settle?:boolean)=>void>(()=>{});
  /** 上一次真的畫出來的範圍（佈局座標）與當時的倍率／旋轉：純平移時拿來判斷要不要重畫 */
  const paintedView=useRef<{fwd:number[];at:number[];gesture:boolean;headroom?:number;cover:{x0:number;y0:number;x1:number;y1:number}}|null>(null),settleTimer=useRef<ReturnType<typeof setTimeout>|0>(0),lastPaintAt=useRef(-1e9);
  /** 底圖重畫的計時：最後一次內容變動後 400ms 都沒再動才畫（拖滑桿中間停一下不會突然卡一下） */
  const baseTimer=useRef<ReturnType<typeof setTimeout>|0>(0),lastEditAt=useRef(-1e9),retries=useRef(0);
  /** 畫面上現在是哪一組照片和版型（同一組才可以在貼圖沒準備好時先留著舊畫面）；holder：等的時候佔住貼圖 */
  const shownId=useRef(''),texHolder=useRef<HTMLCanvasElement|null>(null);
  /** 畫面上還有格子是深色底（照片第一次上傳中）：好了要馬上畫，不等 */
  const darkCells=useRef(false),shownAll=useRef(''),cellsDark=()=>darkCells.current||!(shownId.current||shownAll.current);   // shownAll：有照片的格子都畫好了（空格不用等）
  useEffect(()=>()=>{if(texHolder.current){releaseSeamShared(texHolder.current);texHolder.current=null;}},[]);
  // 版面畫布是一般的 2D 點陣，由整個編輯器共用的 GPU 繪製（drawSeamShared）餵進來，
  // 所以永遠不會掉 context 或變灰
  const fusionLive=useRef(fusion),liveDrag=useRef(false);
  const geomLive=useRef<{gap?:number;radius?:number}|null>(null),geomScaleRef=useRef(geomScale);geomScaleRef.current=geomScale;
  // React 已經把放開時的值寫進 props：拖動中的暫時值就不需要了（同一次 render，不會閃回舊值）
  useLayoutEffect(()=>{geomLive.current=null;},[gapProp,radiusProp]);
  useLayoutEffect(()=>{if(!previewId)return;layoutGeomPreviews.set(previewId,g=>{geomLive.current=g?{...geomLive.current,...g}:null;drawRef.current();});return()=>{layoutGeomPreviews.delete(previewId);};},[previewId]);
  // 平面（特效編輯）畫布目前放的是什麼：它的幾何和每一格的像素
  const flatState=useRef<{geom:string;sigs:string[]}|null>(null);
  /** 拖特效時直接疊在原位的那一格 GPU 預覽（見 flat 那一段） */
  const liveCell=useRef<HTMLDivElement|null>(null);
  const dropLiveCell=()=>{const host=liveCell.current;if(!host)return;host.remove();const clip=host.firstElementChild?.firstElementChild;clip?.replaceChildren();};
  useLayoutEffect(()=>{fusionLive.current=fusion;},[fusion]);
  // 融合滑桿直接重畫 uniform，不經過 React render
  useLayoutEffect(()=>{if(!previewId||fusion===undefined)return;seamlessPreviews.set(previewId,(v,isLive)=>{fusionLive.current=v;liveDrag.current=!!isLive;drawRef.current();});return()=>{seamlessPreviews.delete(previewId);};},[previewId,fusion===undefined]);
  const schedule=()=>{if(!frame.current)frame.current=requestAnimationFrame(()=>{frame.current=0;drawRef.current();});};
  /* 照片換成更清楚的那份之後的重畫：手指還在動就等停下來；好幾張前後腳好了只畫一次（每畫一次都是好幾百萬像素） */
  const swapTimer=useRef<ReturnType<typeof setTimeout>|0>(0);
  const scheduleSwap=useRef(()=>{if(!swapTimer.current)swapTimer.current=setTimeout(()=>{swapTimer.current=0;whenPreviewStill(runSwap.current);},50);});
  const gone=useRef(false),runSwap=useRef(()=>{if(!gone.current)drawRef.current(false,true);});
  useEffect(()=>{gone.current=false;return()=>{gone.current=true;if(swapTimer.current)clearTimeout(swapTimer.current);swapTimer.current=0;};},[]);
  useEffect(()=>{liveBases++;const both=[baseRef.current,baseRefB.current];return()=>{liveBases--;if(baseTimer.current)clearTimeout(baseTimer.current);baseStrips.current?.stop();for(const b of both)if(b){releaseSeamShared(b);b.width=b.height=1;}};},[]);
  useEffect(()=>{const both=[ref.current,refB.current];return()=>{cancelAnimationFrame(frame.current);strips.current?.stop();if(settleTimer.current)clearTimeout(settleTimer.current);for(const r of resources.current.values())releaseResource(r);resources.current.clear();for(const element of both)if(element){releaseSeamShared(element);dropLiveSeam(element);element.width=element.height=1;}dropLiveCell();};},[]);
  /* 從背景回來：畫布的內容可能已經被系統收走，但「畫過了」的紀錄還在，會一直不重畫 → 紀錄全部作廢，照現在的內容重畫 */
  useEffect(()=>onScreenRevive(({lost})=>{
    strips.current?.stop();baseStrips.current?.stop();
    const b=baseState.current;if(b)baseState.current={...b,key:'',look:'',dark:true};
    baseDirty.current=true;frontKey.current='';frontPartial.current=-1;paintedView.current=null;lastView.current='';flatState.current=null;retries.current=0;
    if(lost){shownId.current='';shownAll.current='';}
    drawRef.current(false,true);
  }),[]);
  useEffect(()=>{
    // 在「同一個」transform 畫格裡重畫，不要晚一格另排 rAF。來源和特效照樣快取，縮放只是重新取樣看得到的像素
    // 縮放、移動、捲動都算「正在動」：換成更清楚那份要等停手（見 previewCopies 的 whenPreviewStill）
    const paint=()=>{markPreviewMove();movedAt.current=performance.now();drawRef.current(true);};
    window.addEventListener('abai-preview-transform',paint,true);window.addEventListener('abai-layout-visual',paint);
    // 原圖的完整解析度材質剛準備好（見 seamlessPreview 的 stripPixels）：照新的材質重畫
    // 只管自己正在用的照片：別的佈局、還在背景準備的候選圖好了不關這裡的事
    const texReady=(e:Event)=>{const im=(e as CustomEvent).detail;if(im&&![...resources.current.values()].some(r=>r.image===im||r.output===im||r.previewOutput===im))return;
      if(cellsDark())schedule();else scheduleSwap.current();};
    window.addEventListener('abai-seam-texture',texReady);
    window.addEventListener('scroll',paint,true);window.addEventListener('resize',paint);
    const observer=new ResizeObserver(()=>drawRef.current(true));if(plane.current)observer.observe(plane.current);
    return()=>{observer.disconnect();window.removeEventListener('abai-preview-transform',paint,true);window.removeEventListener('abai-layout-visual',paint);window.removeEventListener('abai-seam-texture',texReady);window.removeEventListener('scroll',paint,true);window.removeEventListener('resize',paint);};
  },[]);
  useLayoutEffect(()=>{
    const clean=cells.map(c=>subscribeCellPhoto(c.id,fx=>{live.current.set(c.id,fx);schedule();}));
    // 選中格子編輯時，趁閒置準備它的即時代理（縮小來源、上傳到「共用的」色彩 GPU）。
    // 不能替每一格建 WebGL context：太多時 iOS Safari 會把最舊的收掉，版面和無縫畫布就變成灰色
    const primes=cells.map(c=>subscribeCellPrime(c.id,()=>{void(async()=>{
      await awaitPhotoIdle();
      const r=resources.current.get(c.id),im=r?.image;if(!r||r.primed||!im?.naturalWidth||live.current.has(c.id))return;
      r.primed=true;const [pw,ph]=previewSize(im);
      applyPhotoFx(im,pw,ph,{exposure:1},{cacheSource:true});
    })();}));
    return()=>{clean.forEach(fn=>fn());primes.forEach(fn=>fn());};
  },[cells.map(c=>c.id).join('|')]);
  useLayoutEffect(()=>{live.current.clear();},[cells]);
  /** 上一次畫的時候用的參數（拆圖層用同一組，畫出來才會一樣） */
  const drawn=useRef<{key:string;cells:Cell[];clips:Rect[];sources:SeamTexture[];radii:number[];crops:{tx:number;ty:number;scale:number;angle:number}[];sealed:boolean;fused:number;width:number;height:number}|null>(null);
  useLayoutEffect(()=>{
    if(!previewId)return;
    const shot=(cs:Cell[],rs:Rect[],src:SeamTexture[],amount:number,view:NonNullable<ReturnType<typeof resolveSeamSurface>>['view'],W:number,H:number)=>{
      const c=document.createElement('canvas');c.width=W;c.height=H;const ok=drawSeamShared(c,cs,rs,src,amount,view)&&!seamSharedIncomplete();releaseSeamShared(c);if(!ok)c.width=c.height=1;return ok?c:null;
    };
    const mine:LayoutPieces={
      frame:i=>{const d=drawn.current,r=d?.clips[i];return d&&r?{x:r.x*d.width,y:r.y*d.height,w:r.w*d.width,h:r.h*d.height,r:d.radii[i]||0}:null;},
      size:()=>drawn.current&&[drawn.current.width,drawn.current.height],
      geom:i=>{
        const d=drawn.current,s=d?.sources[i],c=d?.cells[i];if(!d||!s||!c)return `照片還沒好（${!d?'佈局還沒畫過':!c?`沒有第 ${i+1} 格`:'還在載入'}）`;
        if(live.current.size||editPresentation.current&&d.fused<0)return '正在調特效';if((c.opacity??100)<100&&d.fused>=0)return '半透明';
        const turn=Math.abs(Math.sin(d.crops[i].angle))>.5,r=d.clips[i];
        if(d.fused>=0){
          const g=seamGeometry(d.clips,i,d.width,d.height,d.fused),t=seamImageTransform(c,s.width,s.height,g),co=Math.cos(t.angle),si=Math.sin(t.angle),w=s.width*t.scale,h=s.height*t.scale;
          return {lw:d.width,lh:d.height,x:t.cx,y:t.cy,ow:g.rw,oh:g.rh,fw:g.ew,fh:g.eh,pw:turn?h:w,ph:turn?w:h,cx:t.cx+t.tx*co-t.ty*si,cy:t.cy+t.tx*si+t.ty*co,w,h,angle:c.rotation||0};
        }
        const t=d.crops[i],co=Math.cos(t.angle),si=Math.sin(t.angle),x=(r.x+r.w/2)*d.width,y=(r.y+r.h/2)*d.height,w=s.width*t.scale,h=s.height*t.scale,q=cellFrame.current(i);
        return {lw:d.width,lh:d.height,x,y,ow:q[0],oh:q[1],fw:q[0],fh:q[1],pw:(turn?h:w)/CELL_COVER_BLEED,ph:(turn?w:h)/CELL_COVER_BLEED,cx:x+t.tx*co-t.ty*si,cy:y+t.tx*si+t.ty*co,w,h,angle:c.rotation||0};
      },
      paint:(i,side,m,W,H)=>{
        const d=drawn.current,s=d?.sources[i];if(!d||W<1||H<1)return null;
        if(side!=='all'){const g=mine.geom(i);if(!s||typeof g==='string')return null;
        if(side==='object'){
          /* 整張照片自己畫一張：同一支著色器、同一種取樣，只是範圍換成照片的外框 */
          const k=Math.hypot(m.a,m.b),a=Math.atan2(m.b,m.a)+g.angle*Math.PI/180,at=m.transformPoint({x:g.cx,y:g.cy}),dx=at.x-W/2,dy=at.y-H/2;
          return shot([d.cells[i]],[{x:0,y:0,w:1,h:1}],[s],-1,{width:W,height:H,xx:W,xy:0,x0:0,yx:0,yy:H,y0:0,isolated:true,sealEdges:true,radii:[0],crops:[{tx:dx*Math.cos(a)+dy*Math.sin(a),ty:-dx*Math.sin(a)+dy*Math.cos(a),scale:g.w/s.width*k,angle:a}]} as any,W,H);
        }}
        const n=m.inverse(),view={width:d.width,height:d.height,xx:n.a*W,xy:n.c*H,x0:n.e,yx:n.b*W,yy:n.d*H,y0:n.f,...(side==='all'?null:side==='mask'?{only:i}:{skip:i}),
          /* 佈局以外的地方不畫 */clip:undefined,...(d.fused>=0?{}:{isolated:true,sealEdges:d.sealed,radii:d.radii,crops:d.crops})} as any;
        const c=shot(d.cells,d.clips,d.sources,d.fused,view,W,H);if(!c)return null;
        if(side==='mask'&&d.fused<0)return c;
        const x=get2dWide(c)!;x.save();x.globalCompositeOperation='destination-in';x.setTransform(m);
        /* 佈局的邊，跟畫面同一條規則：融合時著色器用像素中心決定畫不畫（四捨五入）；其他是往外對齊到整數像素（見 ClassicVectorScene） */
        if(Math.abs(m.b)<1e-9&&m.a>0){const p=m.transformPoint({x:0,y:0}),q=m.transformPoint({x:d.width,y:d.height}),lo=d.fused>=0?Math.round:(v:number)=>Math.floor(v+1e-3),hi=d.fused>=0?Math.round:(v:number)=>Math.ceil(v-1e-3),l=lo(p.x),t=lo(p.y);x.setTransform(1,0,0,1,0,0);x.fillRect(l,t,hi(q.x)-l,hi(q.y)-t);}
        else x.fillRect(0,0,d.width,d.height);
        x.restore();return c;
      },
      whole:(u,W,H)=>{const d=drawn.current;return !d||live.current.size||editPresentation.current||!mine.ready()||d.cells.some((c,i)=>!!c.url&&!d.sources[i])?null:mine.paint(-1,'all',u.scale(1/d.width,1/d.height),W,H);},
      clear:i=>{const d=drawn.current,s=d?.sources[i];return !!d&&!!s&&(d.fused>=0||(d.cells[i].opacity??100)<100||seeThrough(s.image));},
      ready:()=>{const d=drawn.current,b=baseState.current;return !d||frontKey.current===d.key||!!b&&b.key===d.key&&!baseDirty.current;},
    };
    layoutPieces.set(previewId,mine);return()=>{if(layoutPieces.get(previewId)===mine)layoutPieces.delete(previewId);};
  },[previewId]);
  const cellFrame=useRef<(i:number)=>[number,number]>(()=>[1,1]);
  // 編輯結束（或換編輯別格）：之前延後的原尺寸成品現在排進去
  useEffect(()=>subscribeEditingCell(()=>schedule()),[]);
  useLayoutEffect(()=>{
    const active=new Set(cells.filter(c=>c.url).map(c=>c.id));
    for(const [id,r] of resources.current)if(!active.has(id)){releaseResource(r);resources.current.delete(id);}
    cells.forEach((c,i)=>{
      if(!c.url)return;
      /* 這一格的照片在畫面上實際多大（裝置像素長邊）：格子大小、照片鋪滿格子的倍率、格子裡的放大、畫面放大 */
      const rc=rects[i];
      const cw=(rc?.w||1)*width,ch=(rc?.h||1)*height,pw=c.naturalWidth||1,ph=c.naturalHeight||1;
      // 旋轉後的長寬方向與出血倍率必須跟實際裁切一致。
      const cover=cellPhotoPlacement(cw,ch,pw,ph,c).scale;
      const need=cover*Math.max(pw,ph)*Math.min(3,window.devicePixelRatio||1)*previewZoom()*1.1;
      /* 12/23：照片少的時候先準備可以再放大一倍的那份（最多到 2048）：按著放大跟放手一樣清楚，不會放手才變清楚。照片多時照舊，顧記憶體 */
      const src=previewSrc(c.url,sharpNeed(need,cells.length*Math.max(1,liveBases)<=6?Math.max(cells.length*Math.max(1,liveBases)*2,previewPhotoCount()):99));
      const old=resources.current.get(c.id);
      const makeResource=(image:HTMLImageElement):Resource=>({
        url:src,src0:c.url,image,input:document.createElement('canvas'),key:'',output:null,jobs:new LayoutPhotoJobs(),
      });
      if(old&&old.src0===c.url&&old.image.naturalWidth){
        // 候選圖失敗或被下一次縮放取代時，不動已畫好的格子。
        void old.jobs.changeSource(old.url,src,signal=>{
          const image=new Image();image.src=src;
          /* 候選圖被取消（離開頁面、被下一次取代）就立刻放掉解碼記憶體，不讓卡住的等待一直抓著它 */
          signal.addEventListener('abort',()=>{if(resources.current.get(c.id)?.image!==image){image.onload=null;image.src='';}},{once:true});
          return prepareLayoutPhoto(image,signal,async()=>{
            if(hasPhotoFx(live.current.get(c.id)||c.fx||{}))return true;
            return waitForSeamTexture(image,i,cells.length,signal);
          },()=>{
            if(resources.current.get(c.id)!==old)return;
            /* 12/23 實機：放大後照片變成深色空格。收掉舊的那份會連帶取消「正在換圖」的工作，取消時看到登記的還是舊圖，
               就把剛載好的新圖清空了 → 一定要先登記新的，再收舊的 */
            strips.current?.stop();baseStrips.current?.stop();resources.current.set(c.id,makeResource(image));releaseResource(old);scheduleSwap.current();
          });
        })?.catch(error=>console.warn('layout photo upgrade failed',error));
        return;
      }
      if(old?.url===src&&old.src0===c.url&&!old.image.complete)return;
      if(old)releaseResource(old);
      const image=new Image();image.src=src;
      void image.decode().catch(()=>{}).then(()=>{if(resources.current.get(c.id)?.image===image)schedule();});
      resources.current.set(c.id,makeResource(image));
    });
    const drawImpl=(viewOnly=false,settle=false)=>{
      const gl=geomLive.current;
      const gap=gl?.gap!==undefined?gl.gap*geomScaleRef.current:gapProp,radius=gl?.radius!==undefined?gl.radius*geomScaleRef.current:radiusProp;
      const cv=(swapped.current?refB:ref).current,back=(swapped.current?ref:refB).current,flat=editSurface.current,root=plane.current;if(!cv||!back||!flat||!root||width<=0||height<=0)return;
      const aw=Math.max(1,width-gap),ah=Math.max(1,height-gap);
      const points=Array.from<SVGCircleElement>(root.querySelectorAll<SVGCircleElement>('[data-layout-probe]')).map(n=>{const b=n.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2};});
      const bounds=root.getBoundingClientRect(),clip=root.closest('[data-grid-preview-viewport]')?.getBoundingClientRect();
      // 一律用實體螢幕密度直接從原圖畫，絕不用固定大小的中間圖再靠 CSS 拉伸。配置大小以看得到的 viewport 為限，
      // 不是可能很大的整個版面
      const dpr=devicePixelRatio||1;
      const vis={left:Math.max(0,clip?.left??0),top:Math.max(0,clip?.top??0),right:Math.min(innerWidth,clip?.right??innerWidth),bottom:Math.min(innerHeight,clip?.bottom??innerHeight)};
      /* 整個佈局在手勢中當成「一張圖片」：
         放大縮小、平移時，已經畫好的這張畫布直接跟著頁面一起縮放移動（純合成，不重畫）——
         不要每動一格都整張重畫三次、每次還要從 GPU 讀回幾百萬像素：拖起來卡，而且每一格
         重新對齊像素，佈局裡的照片看起來會抖。只有畫好的範圍蓋不住畫面時才補畫一次，
         手勢停下來（160ms 沒有新的變化）再照實際倍率畫一張最清楚的。
         平常（停著）在看得到的範圍外多畫一圈：快速滑動時剛滑進來的部分已經畫好；
         放大到頁面被切到時，瀏覽器擺放畫布的那 1px 誤差也不會露出底色。 */
      const [pa,pb,pc]=points;
      const fwd=pa&&pb&&pc?[(pb.x-pa.x)/width,(pb.y-pa.y)/width,(pc.x-pa.x)/height,(pc.y-pa.y)/height]:null;
      const painted=paintedView.current;
      const sameScale=!!fwd&&!!painted&&fwd.every((v,i)=>Math.abs(v-painted.fwd[i])<=1e-7*Math.max(1,Math.abs(v)));
      const vw=Math.max(0,vis.right-vis.left),vh=Math.max(0,vis.bottom-vis.top);
      const settleLater=()=>{if(settleTimer.current)clearTimeout(settleTimer.current);settleTimer.current=setTimeout(()=>{settleTimer.current=0;drawRef.current(false,true);},160);};
      if(settle&&strips.current){settleLater();return;}   // 停下來了，清楚的那張還差幾條：先讓它畫完換上，再照實際倍率畫
      /* 佈局貼齊（或超出）頁面邊緣的那幾邊往外多蓋（見 resolveSeamSurface 的 grow）。
         只在沒有外圈間距、沒轉角度時做：有間距時邊上本來就該露出頁面底色。
         整條頁面的最外圈（第一頁左邊、最後一頁右邊、上下）跟照片同一招：往外多蓋一大圈，
         而且這幾邊「自己不裁」，只讓整條頁面那一刀去切（同一條邊裁兩次，兩刀的抗鋸齒疊在一起，
         邊上那一排蓋不滿、頁面底色就透出來）。頁與頁中間的交界不能壓到隔壁頁，只多蓋一點點、裁在半個像素外。 */
      const pageBox=root.closest('[data-page-id]')?.getBoundingClientRect();
      const strip=root.closest('[data-page-id]')?.parentElement?.getBoundingClientRect();
      const edgeTol=1/dpr,sealed=gap<=.001&&radius<=.001;
      const axisScreen=!!(pa&&pb&&pc)&&Math.abs(pb.y-pa.y)<1e-3&&Math.abs(pc.x-pa.x)<1e-3&&pb.x>pa.x&&pc.y>pa.y;
      const outer=strip&&sealed&&axisScreen?{l:bounds.left<=strip.left+edgeTol,t:bounds.top<=strip.top+edgeTol,r:bounds.right>=strip.right-edgeTol,b:bounds.bottom>=strip.bottom-edgeTol}:undefined;
      const onPage=pageBox&&sealed&&axisScreen?{l:bounds.left<=pageBox.left+edgeTol,t:bounds.top<=pageBox.top+edgeTol,r:bounds.right>=pageBox.right-edgeTol,b:bounds.bottom>=pageBox.bottom-edgeTol}:undefined;
      const edges=JSON.stringify([outer,onPage]);
      thinPageEdge(root,root.closest<HTMLElement>('[data-strip-live="1"]')?outer:undefined);
      /* 佈局＝一張圖片：畫出來的東西永遠不能超出佈局自己的範圍。
         貼齊頁面時，那幾邊會往外多畫一圈（grow，讓頁面邊緣去切、不透白線）；這幾張畫布在手勢中常常
         「蓋得住就不重畫」，佈局一離開邊緣（例如貼滿整頁後縮小），多畫的那圈就跟著縮小露在選中框外面。
         所以每一格（不管有沒有重畫）都先更新這層裁切：現在真的貼著頁面／整條頁面邊緣的那幾邊放開（交給頁面去切），
         其他邊裁在佈局邊界外半個螢幕像素（剛好不跟內容自己的邊緣疊出一條淡線）。 */
      /* 清晰那張（和編輯時的平面那張）：跟底圖同一個做法 —— 貼邊狀態一跟畫的時候不同（貼齊後開始縮小），
         這一格就把「畫布自己身上」的裁切換成佈局本身的範圍，多畫的那一圈立刻切掉，不等重畫。
         一定要裁在畫布自己身上：Safari 會把 canvas 單獨升成圖層，外層容器的 clip-path 不一定裁得到它
         （這就是上一版在 iPhone 上沒效的原因）。重畫後會換回新的正確裁切。 */
      for(const el of [cv,flat]){
        if(el.dataset.edges===undefined)continue;
        if(el.dataset.edges===edges){if(el.style.clipPath!==el.dataset.clip)el.style.clipPath=el.dataset.clip||'';continue;}
        const mm=/matrix\(([^)]+)\)/.exec(el.style.transform||'');if(!mm)continue;
        const [a,b,c,d,e,f]=mm[1].split(',').map(Number);
        let inv:DOMMatrix;try{inv=new DOMMatrix([a,b,c,d,e,f]).inverse();}catch{continue;}
        /* 往外多留半個螢幕像素：裁在剛好的邊上，會跟內容自己的邊緣疊成兩次半透明（邊緣變軟）。
           半個螢幕像素看不出來，但不會疊兩次 */
        const scrE=fwd?Math.hypot(fwd[0],fwd[1]):(bounds.width>0?bounds.width/width:1);
        const ex=.5/Math.max(1e-6,dpr*scrE);
        const want=`polygon(${[[-ex,-ex],[width+ex,-ex],[width+ex,height+ex],[-ex,height+ex]].map(([x,y])=>`${inv.a*x+inv.c*y+inv.e}px ${inv.b*x+inv.d*y+inv.f}px`).join(',')})`;
        if(el.style.clipPath!==want)el.style.clipPath=want;
      }
      const clipBox=clipHost.current;
      if(clipBox){
        const scrNow=bounds.width>0?Math.hypot(...(fwd?[fwd[0],fwd[1]]:[bounds.width/width,0])):1;
        const half=.5/Math.max(1e-6,dpr*scrNow),OPEN=1e5;
        const side=(k:'l'|'t'|'r'|'b')=>(outer?.[k]||onPage?.[k])?-OPEN:-half;
        const want=`inset(${side('t')}px ${side('r')}px ${side('b')}px ${side('l')}px)`;
        if(clipBox.style.clipPath!==want)clipBox.style.clipPath=want;
      }
      /* 底圖：整個佈局一張，放在這個佈局自己的座標裡，跟著頁面／佈局一起被縮放移動（純合成，不重畫）。
         畫面外的部分也一直都在 —— 快速放大縮小、排頁面縮小時不會有任何一塊是空的。
         它的解析度夠用（每個佈局單位的像素 ≥ 螢幕上需要的）就只顯示它，上面那張「看得到的範圍」的
         清晰畫布整個關掉、完全不畫 —— 縮小、平移、進出排頁面都不必再每一格重畫幾百萬像素。
         放大到超過它的解析度時，才用上面那張只畫看得到的範圍補清楚。 */
      const bc=(baseSwapped.current?baseRefB:baseRef).current,bcBack=(baseSwapped.current?baseRef:baseRefB).current,bs=baseState.current;
      const scr=fwd?Math.hypot(fwd[0],fwd[1]):0,need=dpr*scr;
      /* 底圖四邊都多畫了一圈，每一格照「現在」貼不貼頁邊決定裁在哪裡：佈局放大到碰到頁邊、縮小離開頁邊，
         底圖都不必重畫（以前邊緣狀態一變就整張作廢，手勢中途要重畫好幾百萬像素，就是那一頓）。 */
      if(bc&&bs){const want=baseClip(bs.box,outer,onPage);if(bc.style.clipPath!==want)bc.style.clipPath=want;}
      /* 內容改了還沒重畫：底圖要藏起來（不然清晰那張透明的地方 —— 間距、圓角 —— 會透出舊的那張，看起來像兩張圖）。
         但一定要等清晰那張「這一格真的畫成功」才藏（見最後），兩張絕不能同時看不到。
         清晰那張已經顯示著有效的畫面時，可以馬上藏。 */
      const baseValid=!!bs&&!baseDirty.current;
      if(bc&&!baseValid&&cv.style.display==='block'&&cv.style.visibility!=='hidden'&&paintedView.current)bc.style.visibility='hidden';
      /** 佈局左上角落在螢幕像素格的哪裡（m 倍密度的格子） */
      const phase=(v:number,m:number)=>{const q=v*dpr*m;return q-Math.floor(q);};
      const near=(p:number,q:number)=>{const d=Math.abs(p-q);return Math.min(d,1-d)<.08;};
      /** 這張底圖現在是不是剛好 1 倍／2 倍、對齊螢幕像素（跟直接畫一樣清楚） */
      const aligned=(b:typeof bs)=>!!b&&b.m>0&&axisScreen&&need>0&&Math.abs(b.s/need-b.m)<=.0015*b.m&&near(phase(pa.x,b.m),b.fx)&&near(phase(pa.y,b.m),b.fy);
      /** 靜止時可以只顯示底圖：對齊的，或密很多（排頁面的小縮圖） */
      const restSharp=(b:typeof bs)=>aligned(b)||!!b&&need>0&&b.s>=need*2.002;
      const baseSharp=baseValid&&(aligned(bs)||bs!.s>=need*MOTION_CLEAR);
      let basePainted=false;
      const detailOff=()=>{
        if(bc)bc.style.visibility='';
        strips.current?.stop();cv.style.display='none';flat.style.display='none';dropLiveSeam(cv);cv.style.visibility='';dropLiveCell();
        paintedView.current=null;flatState.current=null;
        // 只顯示底圖時，清晰那兩張的點陣放掉（各可能是幾 MB 到二十幾 MB），要用時再配置
        if(cv.width>1||cv.height>1){cv.width=cv.height=1;lastView.current='';delete cv.dataset.seamPainted;}
        if(flat.width>1||flat.height>1)flat.width=flat.height=1;
        cv.removeAttribute('data-layout-photo-surface');flat.removeAttribute('data-layout-photo-surface');bc?.setAttribute('data-layout-photo-surface','');
      };
      /** 可以分條補畫的時候（手勢中、不是在拖特效或融合程度） */
      const canStrip=viewOnly&&!!fwd&&!editPresentation.current&&!liveDrag.current;
      /** 底圖還撐得住，但快不夠清楚了：先在背後把清晰那張畫起來。已經有清晰那張（或正在畫）就用到底圖真的有 1 倍 */
      const onScreen=bounds.right>vis.left&&bounds.left<vis.right&&bounds.bottom>vis.top&&bounds.top<vis.bottom;
      const soon=canStrip&&onScreen&&baseSharp&&!aligned(bs)&&bs!.s<need*(painted||strips.current?1:STRIP_EARLY)&&(!!painted||need*(bs!.m||1)>bs!.s);
      if(viewOnly&&baseSharp&&!soon&&!editPresentation.current&&!liveDrag.current){detailOff();if(!restSharp(bs))settleLater();return;}
      if(viewOnly&&!baseValid)settleLater();
      const worldBox=(corners:number[][],m:DOMMatrix)=>{const q=corners.map(([x,y])=>({x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f}));
        return {x0:Math.max(0,Math.min(...q.map(v=>v.x))),y0:Math.max(0,Math.min(...q.map(v=>v.y))),x1:Math.min(width,Math.max(...q.map(v=>v.x))),y1:Math.min(height,Math.max(...q.map(v=>v.y)))};};
      /** 看得到的範圍換算成佈局自己的座標 */
      const seen=fwd?worldBox([[vis.left,vis.top],[vis.right,vis.top],[vis.left,vis.bottom],[vis.right,vis.bottom]],new DOMMatrix([fwd[0],fwd[1],fwd[2],fwd[3],pa.x,pa.y]).inverse()):null;
      /** 畫面上現在的東西（清晰那張、底圖）蓋得住整個看得到的範圍：可以先用著，慢慢補畫 */
      let covered=baseValid;
      if(viewOnly&&fwd&&painted){
        const n=seen!,c=painted.cover;
        /* 現在比畫好的那張「放大」了多少 → 畫好的那張剩下幾倍密度。剩太少（見 MOTION_CLEAR 的說明）
           系統縮放顯示就會糊，要補畫；縮小時密度只會變多，直接沿用。 */
        const mag=Math.hypot(fwd[0],fwd[1])/Math.max(1e-9,Math.hypot(painted.fwd[0],painted.fwd[1])),head=painted.headroom||1;
        /* 提早補畫：不是等看得到的範圍「已經」超出畫好的那張（那一格邊上就是白的）才畫，
           而是快要碰到時（還差一成）就先補 —— 剛滑進畫面的部分一出現就已經畫好了。 */
        const lead=mag>1.0005?.02:.1;   // 放大時看得到的範圍只會變小，不必提早那麼多
        const ex=(n.x1-n.x0)*lead,ey=(n.y1-n.y0)*lead;
        const need={x0:Math.max(0,n.x0-ex),y0:Math.max(0,n.y0-ey),x1:Math.min(width,n.x1+ex),y1:Math.min(height,n.y1+ey)};
        /* 底圖有效時，清晰那張蓋不到的地方底下一直有底圖（不會空白），縮小時清晰那張只是變小、仍然清楚：
           手勢中只有「放大到超過清晰那張的解析度」才需要重畫。 */
        const baseUnder=baseValid;
        covered=baseUnder||need.x0>=c.x0-1e-6&&need.y0>=c.y0-1e-6&&need.x1<=c.x1+1e-6&&need.y1<=c.y1+1e-6;
        if(covered&&(sameScale||head/mag>=(canStrip?STRIP_EARLY:MOTION_CLEAR))){
          // 畫好的那張還蓋得住、也夠清楚：手勢中不重畫。倍率變了停下來再照實際倍率畫一張
          if(!sameScale||painted.gesture)settleLater();
          return;
        }
      }
      if(canStrip&&strips.current&&covered){settleLater();return;}   // 新的那張正在一條一條畫
      if(settleTimer.current){clearTimeout(settleTimer.current);settleTimer.current=0;}
      /* 手勢中真的要補畫（畫好的範圍蓋不住了）：盡量一次畫整個佈局，之後整段手勢都不必再畫。 */
      /* 停著時只有底圖（清晰那張已經放掉）：拿底圖畫的倍率當「手勢開始前」，第一格就直接多給密度，不要先照原樣畫一張、下一格再畫一張 */
      const baseMoved=!painted&&!!bs&&need>0&&Math.abs(need*(bs.m||1)/bs.s-1)>5e-4;
      const gesture=viewOnly&&!!fwd&&(painted?!sameScale:baseMoved);
      let density=dpr,area={left:vis.left,top:vis.top,right:vis.right,bottom:vis.bottom},mx=8,my=8;
      let headroom=1,settleAfterPaint=false,growing=false;
      const liveEdit=!gesture&&!settle&&(performance.now()-lastPaintAt.current<250||!viewOnly&&(!!painted||!!bs));
      if(gesture){
        const zoomingIn=growing=painted?Math.hypot(fwd![0],fwd![1])>Math.hypot(painted.fwd[0],painted.fwd[1])*1.0005:need*(bs!.m||1)>bs!.s;
        if(zoomingIn){
          /* 正在放大：只畫佈局看得到的那一塊，密度多給（預算內最多 1.8 倍）——
             接下來再放大一段，系統縮放這張都還夠清楚，不必每一格重畫
             （每重畫一次都要把整張從共用的 GPU 畫面抄過來，iPhone 上很貴）。 */
          // 四周再多半成（手勢中邊放大邊移動，剛移進來的地方已經畫好；再外面底下有底圖）
          const sw=Math.max(1,Math.min(vis.right,bounds.right)-Math.max(vis.left,bounds.left)),sh=Math.max(1,Math.min(vis.bottom,bounds.bottom)-Math.max(vis.top,bounds.top));
          // 底下沒有底圖可墊時要多畫一點，不然下一格看得到的範圍又超出去、每一格都重畫
          const more=baseValid?.05:.14,most=baseValid?24:90;mx=Math.min(vw*more,most);my=Math.min(vh*more,most);
          headroom=Math.max(1,Math.min(GESTURE_SHARP,Math.sqrt(ZOOM_PIXELS/((sw+2*mx)*(sh+2*my)*dpr*dpr))));
          density=dpr*headroom;
        }else{
          /* 縮小或平移到畫好的範圍外：一律照螢幕密度（清楚）。整個佈局畫得下就一次畫完，
             接下來整段手勢都蓋得住；畫不下就畫看得到的那塊再往外多一大圈（最多 2.5 倍），
             要再縮小 2.5 倍才需要補下一次。 */
          const whole=bounds.width*bounds.height*dpr*dpr;
          // 整個佈局：範圍要留出貼齊頁面那幾邊往外多蓋的量（grow），不然多蓋的那一圈被這裡切掉，邊上又會透出底色
          if(whole>0&&whole<=GESTURE_PIXELS){area={left:bounds.left,top:bounds.top,right:bounds.right,bottom:bounds.bottom};mx=my=6;}
          else{const g=vw*vh>0?Math.max(1,Math.min(2.5,Math.sqrt(GESTURE_PIXELS/(vw*vh*dpr*dpr)))):1;mx=Math.max(8,vw*(g-1)/2);my=Math.max(8,vh*(g-1)/2);}
        }
        // 「停下來再畫清楚」的計時要從這次畫完才開始算（見最後），不然畫得久一點計時就先到了
        settleAfterPaint=true;
      }else if(liveEdit){
        /* 內容連續在變（拖照片、在格子裡縮放照片、拖滑桿）：每一格都得重畫，只畫看得到的
           那一塊加一小圈，停下來再補完整的那圈 —— 不然每一格都要多畫三倍的像素。 */
        settleLater();
      }else{
        const g=vw*vh>0?Math.max(1,Math.min(1.8,Math.sqrt(OVERSCAN_PIXELS/(vw*vh*dpr*dpr)))):1;
        mx=Math.max(8,vw*(g-1)/2);my=Math.max(8,vh*(g-1)/2);
      }
      lastPaintAt.current=performance.now();
      const G=4,g1=1.5;
      const grow=onPage?{l:outer?.l?G:onPage.l?g1:0,t:outer?.t?G:onPage.t?g1:0,r:outer?.r?G:onPage.r?g1:0,b:outer?.b?G:onPage.b?g1:0,open:outer}:undefined;
      const surface=resolveSeamSurface(points,width,height,width,height,bounds,{left:area.left-mx,top:area.top-my,right:area.right+mx,bottom:area.bottom+my},density,grow);
      if(surface&&fwd){
        const [ia,ib,ic,id,ie,iff]=surface.rasterView;const sw=surface.width,sh=surface.height;
        const cs=[[0,0],[sw,0],[0,sh],[sw,sh]].map(([x,y])=>({x:ia*x+ic*y+ie,y:ib*x+id*y+iff}));
        paintedView.current={fwd,at:[pa.x,pa.y],gesture,headroom,cover:{x0:Math.min(...cs.map(q=>q.x)),y0:Math.min(...cs.map(q=>q.y)),x1:Math.max(...cs.map(q=>q.x)),y1:Math.max(...cs.map(q=>q.y))}};
      }else paintedView.current=null;
      if(surface){
        const viewKey=JSON.stringify(surface.rasterView);
        if(lastView.current!==viewKey){editPresentation.current=false;lastView.current=viewKey;}
      }
      const sources:SeamTexture[]=[],clips:Rect[]=[],radii:number[]=[],crops:{tx:number;ty:number;scale:number;angle:number}[]=[],contents:string[]=[],looks:string[]=[],previewCells:number[]=[];
      // GPU 路線是一張不透明的點陣：相鄰格子共用精確的浮點邊，每個取樣點都有歸屬（sealEdges），
      // 瀏覽器重新取樣這張畫布時格子之間不可能裂開。只有下面的 2D 特效畫布會各自對每個裁切反鋸齒，
      // 需要次像素重疊；有真正的間距或圓角時不重疊
      const noVisibleGutter=gap<=.001&&radius<=.001&&cells.every(c=>!(c.imgRadius||0));
      rects.forEach((r,i)=>{
        const c=cells[i];if(!c)return;
        const x=gap+r.x*aw,y=gap+r.y*ah,cw=Math.max(0,r.w*aw-gap),ch=Math.max(0,r.h*ah-gap);
        const resource=c.url?resources.current.get(c.id):undefined,im=resource?.image;
        clips.push({x:x/width,y:y/height,w:cw/width,h:ch/height});
        if(!im?.naturalWidth){sources.push(null);radii.push(radius);crops.push({tx:0,ty:0,scale:1,angle:0});contents.push('empty');looks.push('empty');return;}
        const liveFx=live.current.get(c.id),fx=liveFx||c.fx||{},key=fxKey(fx),r0=resource!;
        r0.jobs.select(key,!!liveFx);
        const bake=()=>{
          r0.output=hasPhotoFx(fx)?settlePhotoFx(applyPhotoFx(im,im.naturalWidth,im.naturalHeight,fx,{cacheSource:true,gpuSurface:true,out:r0.input}),r0.input):im;
          if(r0.output instanceof HTMLCanvasElement)r0.output.dataset.seamRevision=key;
          r0.key=key;r0.bakeFailures=0;
        };
        let shown:CanvasImageSource|null=null;
        if(liveFx&&hasPhotoFx(fx)){
          // 按住滑桿時：畫編輯器大小的代理，絕不畫原圖像素
          if(r0.previewKey!==key){
            // 同一時間最多一張即時特效畫布（多一個 GPU context）
            for(const other of resources.current.values())if(other!==r0)releasePreview(other);
            r0.preview??=document.createElement('canvas');const [pw,ph]=previewSize(im);
            r0.previewOutput=applyPhotoFx(im,pw,ph,fx,{cacheSource:true,gpuSurface:true,out:r0.preview});
            r0.previewOutput.dataset.seamRevision=key;r0.previewKey=key;
          }
          editPresentation.current=true;shown=r0.previewOutput!;
        }else if(r0.key!==key){
          if(hasPhotoFx(fx)&&r0.previewKey===key&&r0.previewOutput){
            // 剛放開：畫面上維持同一份代理，原解析度的像素等編輯器閒置時再做完，不在 pointerup 時做
            editPresentation.current=true;shown=r0.previewOutput;
            if(!isEditingCell(c.id))void r0.jobs.afterIdle(key,awaitPhotoIdle,()=>{
              if(resources.current.get(c.id)!==r0||live.current.has(c.id)||isEditingCell(c.id))return;
              bake();schedule();
            }).catch(error=>{
              console.warn('layout photo settle failed',error);
              r0.bakeFailures=(r0.bakeFailures||0)+1;
              if(resources.current.get(c.id)===r0&&r0.bakeFailures<=2)schedule();
            });
          }else{
            if(hasPhotoFx(fx))editPresentation.current=true;
            bake();
          }
        }
        const source=shown||resource!.output!,iw=(source as any).naturalWidth||(source as any).width,ih=(source as any).naturalHeight||(source as any).height;
        // 跟其他所有預覽路線和存檔共用（同一套構圖規則）
        const {scale,dx,dy,angle}=cellPhotoPlacement(r.w*aw,r.h*ah,iw,ih,c);
        const cr=c.imgRadius?Math.min(cw,ch)*Math.min(.5,Math.max(0,c.imgRadius/100)):Math.min(radius,cw/2,ch/2);
        sources.push({image:source,width:iw,height:ih});radii.push(cr);
        contents.push(`${surfaceToken(source)}|${shown?r0.previewKey:source===im?'image':r0.key}`);
        looks.push(`${c.url}|${shown?`p:${r0.previewKey}`:source===im?'image':r0.key}|${(dx/(r.w*aw)).toFixed(5)},${(dy/(r.h*ah)).toFixed(5)},${(iw*scale/(r.w*aw)).toFixed(4)},${angle.toFixed(5)}`);
        if(shown)previewCells.push(i);
        crops.push({tx:dx*Math.cos(angle)+dy*Math.sin(angle),ty:-dx*Math.sin(angle)+dy*Math.cos(angle),scale,angle});
      });
      const fused=fusionLive.current!==undefined;
      const contentId=JSON.stringify([width,height,gap,radius,rects,cells.map(c=>c.url)]);
      const visible=(cv.style.display==='block'&&cv.dataset.seamPainted==='1'&&cv.style.visibility!=='hidden')||(!!bc&&!!baseState.current&&bc.style.display==='block'&&bc.style.visibility!=='hidden');
      /** 照片的貼圖還不能畫、畫面上已經有同一組照片 → 這次不要動任何畫布，等貼圖好了（abai-seam-texture）再畫 */
      const waitTex=!(editPresentation.current&&!fused)&&!(baseValid&&restSharp(bs))&&visible&&shownId.current===contentId&&!seamPhotosDrawable(texHolder.current??=document.createElement('canvas'),sources);
      if(!waitTex&&texHolder.current){const h=texHolder.current;texHolder.current=null;requestAnimationFrame(()=>requestAnimationFrame(()=>releaseSeamShared(h)));}   // 等這次畫好、換它佔著才放手
      if(waitTex){
        paintedView.current=painted;lastView.current='';if(!viewOnly)baseDirty.current=true;
        if(settleTimer.current)clearTimeout(settleTimer.current);settleTimer.current=setTimeout(()=>{settleTimer.current=0;drawRef.current(false,true);},500);
        return;
      }
      const key=JSON.stringify([width,height,gap,radius,rects,crops,radii,contents,dims||[],fused?fusionLive.current:-1,cells.map(c=>c.opacity??100),noVisibleGutter]);
      drawn.current={key,cells,clips,sources,radii,crops,sealed:noVisibleGutter,fused:fused?fusionLive.current!:-1,width,height};cellFrame.current=i=>[rects[i].w*aw,rects[i].h*ah];
      const BIG=SEAM_STRIP_PIXELS*2,allIn=sources.every(s=>!!s),filled=sources.every((v,i)=>!!v||!cells[i]?.url),paintedUrls=cells.map(c=>c.url).join('|'),film=(ev:string,px:number,sig='')=>{const fl=(globalThis as any).__abaiFilmLog;if(fl)fl.push({t:performance.now(),ev,px,sig});};
      /** 分條畫的參數（跟一口氣畫的那條完全一樣） */
      const inStrips=(target:HTMLCanvasElement,W:number,H:number,view:NonNullable<typeof surface>['view'],first:boolean)=>(done:(ok:boolean)=>void)=>
        drawSeamStrips(target,W,H,cells,clips,sources,fused?fusionLive.current!:-1,{...view,dims,...(fused?{}:{isolated:true,sealEdges:noVisibleGutter,radii,crops})},done,first);
      /** 清晰那張在背後一格畫一條，畫好那一刻整張換上（同一格裡換，不會閃）；這段時間現在這張（或底圖）照樣頂著 */
      const detailBehind=()=>{
        const next=paintedView.current,q=surface!,W=q.pixelWidth,H=q.pixelHeight,since=performance.now();paintedView.current=painted;
        paintBehind(strips,back,key,inStrips(back,W,H,q.view,true),()=>{
          Object.assign(back.style,{width:`${q.raster.width}px`,height:`${q.raster.height}px`,transform:`matrix(${q.raster.transform.join(',')})`,clipPath:`polygon(${q.raster.clip})`,visibility:'',display:'block'});
          back.dataset.edges=edges;back.dataset.clip=back.style.clipPath;
          dropLiveSeam(cv);retire(cv);flat.style.display='none';
          for(const c of [cv,flat,bc])c?.removeAttribute('data-layout-photo-surface');back.setAttribute('data-layout-photo-surface','');
          swapped.current=!swapped.current;paintedView.current=next;frontKey.current=key;frontPartial.current=seamSharedPartial()?seamTextureEpoch():-1;if(filled)shownAll.current=paintedUrls;if(allIn)shownId.current=contentId;
          film('swap',W*H,`${W}x${H} hr${headroom.toFixed(2)}`);
          if(viewOnly||movedAt.current>since)drawRef.current(true);   // 同一格：照手指現在的位置更新裁切，順便看這張還夠不夠清楚
        },settleLater);
      };
      if(canStrip&&growing&&covered&&surface&&!editPresentation.current&&surface.pixelWidth*surface.pixelHeight>BIG){detailBehind();settleLater();return;}
      /** frontOk：清晰那張正顯示著、畫的就是現在的內容、也蓋得住看得到的範圍 → 底圖可以慢慢在背後畫。
          frontExact：連位置、倍率都一樣，不用重畫；frontFull：周圍多畫的那一圈也夠大。baseComing：底圖馬上會換成對齊的 */
      let frontOk=false,frontExact=false,frontFull=false,baseComing=false;
      /* 底圖：內容（照片、特效成品、裁切、融合程度、變暗）或邊緣狀態變了才重畫。
         正在連續編輯（拖滑桿、拖照片、拖融合程度）時先不畫，只標記過期，停下來（settle）再畫一次。 */
      if(bc&&!viewOnly){
        /* 看起來是不是同一張（同一張照片、同一個構圖，只是換成更清楚的那份）：舊的底圖照樣能用，停下來再換成清楚的。
           以前當成內容變了、整張藏起來，那段時間縮放每一格都要重畫好幾百萬像素（12/24） */
        const look=JSON.stringify([width,height,gap,radius,rects,radii,looks,dims||[],fused?fusionLive.current:-1,cells.map(c=>c.opacity??100),noVisibleGutter]);
        if(!settle)lastEditAt.current=performance.now();
        const baseLater=()=>{if(baseTimer.current)clearTimeout(baseTimer.current);baseTimer.current=setTimeout(()=>{baseTimer.current=0;drawRef.current(false,true);},400);};
        /* 底圖畫的時候有照片還只是深色底／小材質（背景上傳中）：那些貼圖好了要重畫一次。
           其他照片（例如別的佈局、放大時換的另一份解析度）上傳好不關它的事，不能因此把它當成過期藏起來。 */
        const partialStale=bs?.partial!==undefined&&bs.partial!==seamTextureEpoch();
        /* 密度：螢幕的 2 倍（預算不夠就 1 倍），對齊螢幕像素；連 1 倍都畫不下（放很大）就用預算內最高的，只當襯底，
           清楚的由上面那張只畫看得到的範圍。單邊不超過 4096（GPU 上限）。 */
        const gu=sealed?BASE_GROW:0,ew=width+2*gu,eh=height+2*gu;
        const most=Math.max(.05,Math.min(Math.sqrt(Math.min(BASE_PIXELS,BASE_TOTAL/Math.max(1,liveBases))/(ew*eh)),4090/ew,4090/eh));
        const wantM=axisScreen&&need>0&&Math.abs(fwd![0]-fwd![3])<=1e-4*need?(most>=need*2?2:most>=need?1:0):0;
        if(painted&&seen&&frontKey.current===key&&cv.style.display==='block'&&cv.style.visibility!=='hidden'&&cv.dataset.seamPainted==='1'&&!editPresentation.current&&!liveDrag.current){
          const c=painted.cover,holds=(q:typeof c,m:number)=>q.x0>=c.x0-m&&q.y0>=c.y0-m&&q.x1<=c.x1+m&&q.y1<=c.y1+m;frontOk=holds(seen,1e-6);
          frontExact=frontOk&&sameScale&&!painted.gesture&&Math.abs(pa.x-painted.at[0])*dpr<.02&&Math.abs(pa.y-painted.at[1])*dpr<.02&&cv.dataset.edges===edges&&(frontPartial.current<0||frontPartial.current===seamTextureEpoch());
          frontFull=frontExact&&!!paintedView.current&&holds(paintedView.current.cover,.5/Math.max(1e-6,need));
        }
        if(strips.current&&strips.current.key!==key)strips.current.stop();   // 內容變了：背後畫到一半的那張作廢
        /* 清晰那張頂著的時候底圖是在背後分條畫的，不會卡住手指：停下來就開始，不用再多等 */
        const busy=!settle||performance.now()-lastEditAt.current<(frontOk?120:350)||live.current.size>0||liveDrag.current;
        const same=!!bs&&bs.key===key&&!partialStale,usable=same||!!bs&&bs.look===look&&!bs.dark;
        // 內容一樣：已經對齊、或本來就只當襯底而且夠密，就不用重畫
        const keep=same&&(restSharp(bs)||(wantM?false:bs!.s>=Math.min(most,need||most)*.95));
        if(usable)baseDirty.current=false;
        if(baseStrips.current&&(keep||!baseStrips.current.key.startsWith(key)))baseStrips.current.stop();   // 背後那張畫的是舊的內容，或根本不用換了
        if(keep){/* 沒事 */}
        else if(busy){
          /* 內容變了：舊的底圖立刻藏起來（這一格由清晰那張顯示新的內容），底圖等真的停下來才畫 ——
             不在拖滑桿、拖照片的任何一格裡多畫一張整個佈局的大圖。只是沒對齊的話底圖還是對的，留著當襯底。 */
          if(!usable)baseDirty.current=true;
          baseLater();baseComing=wantM>0&&frontExact;   // 現在這張已經是最清楚的，等底圖換上就好
        }
        else{
          const d=wantM?need*wantM:Math.min(most,need?need*2:most),fx=wantM?phase(pa.x,wantM):0,fy=wantM?phase(pa.y,wantM):0;
          const pts=[{x:fx,y:fy},{x:fx+width*d,y:fy},{x:fx,y:fy+height*d}];
          const bsurf=resolveSeamSurface(pts,width,height,width,height,{left:fx,top:fy,right:fx+width*d,bottom:fy+height*d},{left:-1e7,top:-1e7,right:1e7,bottom:1e7},1,
            gu?{l:gu*d,t:gu*d,r:gu*d,b:gu*d}:undefined);
          if(bsurf){
            const left=Math.floor(fx-gu*d),top=Math.floor(fy-gu*d);
            const box:BaseBox={x0:fx-left,y0:fy-top,x1:fx+width*d-left,y1:fy+height*d-top,w:bsurf.width,h:bsurf.height,d};
            const style={width:`${bsurf.width}px`,height:`${bsurf.height}px`,transform:`matrix(${bsurf.transform.join(',')})`,clipPath:baseClip(box,outer,onPage)};
            if((usable||frontOk)&&bcBack&&bsurf.pixelWidth*bsurf.pixelHeight>BIG){
              /* 畫面上已經有對的東西（舊底圖或清晰那張）：新的底圖在背後一條一條畫，好了才換上 */
              const jobKey=`${key}|${d},${fx},${fy}`;baseComing=wantM>0;
              if(baseStrips.current?.key!==jobKey)paintBehind(baseStrips,bcBack,jobKey,inStrips(bcBack,bsurf.pixelWidth,bsurf.pixelHeight,bsurf.view,false),()=>{
                Object.assign(bcBack.style,style,{visibility:'',display:'block'});
                if(bc.hasAttribute('data-layout-photo-surface')){bc.removeAttribute('data-layout-photo-surface');bcBack.setAttribute('data-layout-photo-surface','');}
                const px=bcBack.width*bcBack.height;retire(bc);baseSwapped.current=!baseSwapped.current;darkCells.current=false;
                baseState.current={key,look,dark:false,s:d,m:wantM,fx,fy,box,partial:seamSharedPartial()?seamTextureEpoch():undefined};baseDirty.current=false;if(filled)shownAll.current=paintedUrls;if(allIn)shownId.current=contentId;
                film('baseSwap',px);drawRef.current(true);   // 對齊的話清晰那張就收掉；沒對齊就當襯底
              },baseLater);
            }else{
            baseStrips.current?.stop();
            // 尺寸要變時先記下：畫失敗的話這張的像素已被清空，要當成沒有底圖
            const resized=bc.width!==bsurf.pixelWidth||bc.height!==bsurf.pixelHeight;
            (bsurf.view as {dims?:number[]}).dims=dims;
            if(resized){bc.width=bsurf.pixelWidth;bc.height=bsurf.pixelHeight;delete bc.dataset.seamPainted;}
            const ok=fused?drawSeamShared(bc,cells,clips,sources,fusionLive.current!,bsurf.view)
              :drawSeamShared(bc,cells,clips,sources,-1,{...bsurf.view,isolated:true,sealEdges:noVisibleGutter,radii,crops});
            if(ok){
              Object.assign(bc.style,style);bc.style.display='block';
              darkCells.current=seamSharedIncomplete();
              baseState.current={key,look,dark:darkCells.current,s:d,m:wantM,fx,fy,box,partial:seamSharedPartial()?seamTextureEpoch():undefined};baseDirty.current=false;basePainted=true;if(filled&&!seamSharedIncomplete())shownAll.current=paintedUrls;if(!sources.some(s=>!s)&&!seamSharedIncomplete())shownId.current=contentId;
              film('base',bc.width*bc.height);
              if((import.meta as any).env?.DEV)bc.dataset.paintCount=String(Number(bc.dataset.paintCount||0)+1);
            }else{
              // 沒畫成：尺寸沒變的話原本的像素還在，照舊；尺寸變了就當作沒有底圖。等一下再試
              if(resized){baseState.current=null;bc.style.display='none';}
              baseDirty.current=resized||!usable;baseLater();
            }
            }
          }
        }
      }
      const bsNow=baseState.current;
      const baseOnly=!!bsNow&&!baseDirty.current&&restSharp(bsNow)&&!editPresentation.current&&!(fused&&liveDrag.current);
      if(baseOnly||!surface){
        detailOff();
        if(!surface)bc?.removeAttribute('data-layout-photo-surface');
        if(!basePainted&&(baseDirty.current||!bsNow))settleLater();
        return;
      }
      if(!viewOnly&&!editPresentation.current&&!liveDrag.current&&(frontOk||!!bsNow&&!baseDirty.current&&!bsNow.dark)){
        /* 底圖馬上會換成對齊的（換上就是最清楚的），或現在這張已經是最清楚的：不用再畫一次 */
        if(baseComing||frontFull){paintedView.current=painted;return;}
        /* 畫面上的內容是對的，只是還能更清楚：不在這一格畫，停下來再補 */
        if(!settle||strips.current){paintedView.current=painted;settleLater();return;}
        if(surface.pixelWidth*surface.pixelHeight>BIG){detailBehind();return;}
      }
      strips.current?.stop();   // 這次要當場整張畫：背後那張用不到了
      cv.style.display='block';
      // 長按互換時要變暗的格子跟著這一次的畫面參數一起交給著色器（見 seamlessPreview 的 dim）
      (surface.view as {dims?:number[]}).dims=dims;
      const W=surface.pixelWidth,H=surface.pixelHeight;
      let detailOk=true;const detailResized=cv.width!==W||cv.height!==H;
      if(cv.width!==W)cv.width=W;if(cv.height!==H)cv.height=H;
      if(detailResized)delete cv.dataset.seamPainted;
      const place=surface.raster;cv.style.width=`${place.width}px`;cv.style.height=`${place.height}px`;
      cv.style.transform=`matrix(${place.transform.join(',')})`;cv.style.clipPath=`polygon(${place.clip})`;
      // 記下這張是在哪一種「貼邊狀態」下畫的、當時的裁切（見下面 boxClipIfEdgesChanged）
      cv.dataset.edges=edges;cv.dataset.clip=cv.style.clipPath;
      if(editPresentation.current&&!fused){
        // WebKit 可以直接把原圖大小的特效畫布裁進實體像素的 2D 畫布。
        // 每格滑桿都把好幾百萬像素的暫存重新上傳到第二個 GL context 會慢很多。這不是比較差的草稿：
        // 兩條路線都用同樣的螢幕密度取樣原圖，放開時保留這些像素
        const resized=flat.width!==W||flat.height!==H;
        if(flat.width!==W)flat.width=W;if(flat.height!==H)flat.height=H;
        flat.style.width=cv.style.width;flat.style.height=cv.style.height;flat.style.transform=cv.style.transform;flat.style.clipPath=cv.style.clipPath;
        flat.dataset.edges=cv.dataset.edges;flat.dataset.clip=cv.dataset.clip;
        const v=surface.view,m=new DOMMatrix([v.xx/W,v.yx/W,v.xy/H,v.yy/H,v.x0,v.y0]).inverse();
        // 蓋住 2D 畫布半個像素的範圍、在共用邊上裁掉反鋸齒：每個裁切跟鄰居重疊約 1 個點陣像素
        const bleedX=noVisibleGutter?(Math.abs(v.xx/W)+Math.abs(v.xy/H))*1.25:0;
        const bleedY=noVisibleGutter?(Math.abs(v.yx/W)+Math.abs(v.yy/H))*1.25:0;
        const cellBox=(i:number)=>{
          // 用版面矩形，不是正規化的裁切：那些已經乘上整個寬度，會讓每一格都偏一個間距
          const r=rects[i];
          const x0=gap+r.x*aw,y0=gap+r.y*ah,w0=Math.max(0,r.w*aw-gap),h0=Math.max(0,r.h*ah-gap);
          const leftBleed=noVisibleGutter&&r.x>1e-6?bleedX:0,rightBleed=noVisibleGutter&&r.x+r.w<1-1e-6?bleedX:0;
          const topBleed=noVisibleGutter&&r.y>1e-6?bleedY:0,bottomBleed=noVisibleGutter&&r.y+r.h<1-1e-6?bleedY:0;
          return {x0,y0,w0,h0,x:x0-leftBleed,y:y0-topBleed,cw:w0+leftBleed+rightBleed,ch:h0+topBleed+bottomBleed};
        };
        /* 拖特效滑桿時只有正在編輯的那一格在變：其他格子的像素原封不動留在畫布上，
           只把那一格（含與鄰格重疊的那一圈）所在的整數像素方塊清掉、照原本的順序與參數把
           所有格子在這個方塊裡重畫一次（鄰格只會畫到重疊的那一兩個像素）。不必每一格都把
           每張原圖重新縮放一次；放開時畫面不重畫，所以放開那一格就是拖曳中最後一格。 */
        /* 正在拖特效的那一格（顯示的是編輯尺寸的 GPU 預覽）：跟主頁編輯一樣，那張 GPU 畫布
           直接疊在原位顯示（同一個裁切、旋轉、圓角、透明度），2D 這張不再每一格把它
           複製進來 —— iPhone 上那一下是整張從 GPU 讀回，是拖滑桿最主要的成本。
           放開後一樣疊著那一張（拖曳中最後一格＝放開那一格），閒下來算好原圖尺寸
           的成品才換回這張 2D 畫布。 */
        const overlayIdx=previewCells.length===1&&sources[previewCells[0]]?.image instanceof HTMLCanvasElement?previewCells[0]:-1;
        if(overlayIdx>=0)contents[overlayIdx]='overlay';
        const geom=JSON.stringify([W,H,v,gap,radius,noVisibleGutter,rects,crops,radii,sources.map((t,i)=>i===overlayIdx?'overlay':t&&[t.width,t.height]),cells.map(c=>[c.opacity??100])]);
        const prev=flatState.current,sigs=contents.map((c,i)=>c+'|d'+(dims?.[i]??1));
        let region:{l:number;t:number;r:number;b:number}|null={l:0,t:0,r:W,b:H};
        if(!resized&&prev&&prev.geom===geom&&prev.sigs.length===sigs.length){
          region=null;
          sigs.forEach((sig,i)=>{
            if(sig===prev.sigs[i])return;
            const {x,y,cw,ch}=cellBox(i);
            for(const [px,py] of [[x,y],[x+cw,y],[x,y+ch],[x+cw,y+ch]]){
              const q=m.transformPoint({x:px,y:py});
              region=region?{l:Math.min(region.l,q.x),t:Math.min(region.t,q.y),r:Math.max(region.r,q.x),b:Math.max(region.b,q.y)}:{l:q.x,t:q.y,r:q.x,b:q.y};
            }
          });
          if(region){const R=region as {l:number;t:number;r:number;b:number};region={l:Math.max(0,Math.floor(R.l)-2),t:Math.max(0,Math.floor(R.t)-2),r:Math.min(W,Math.ceil(R.r)+2),b:Math.min(H,Math.ceil(R.b)+2)};}
        }
        flatState.current={geom,sigs};
        if(region&&region.r>region.l&&region.b>region.t){
        const g=get2dWide(flat)!;g.save();g.setTransform(1,0,0,1,0,0);
        const full=region.l===0&&region.t===0&&region.r===W&&region.b===H;
        if(!full){g.beginPath();g.rect(region.l,region.t,region.r-region.l,region.b-region.t);g.clip();}
        g.clearRect(region.l,region.t,region.r-region.l,region.b-region.t);g.setTransform(m);g.imageSmoothingQuality='high';
        clips.forEach((_,i)=>{
          const source=sources[i],crop=crops[i],c=cells[i];
          const {x0,y0,w0,h0,x,y,cw,ch}=cellBox(i);
          if(i===overlayIdx)return;
          if(!source){g.fillStyle='#121212';g.fillRect(x,y,cw,ch);return;}
          // 裁切的光學中心維持在沒出血的格子上，重疊才不會移動照片的構圖
          const cx=x0+w0/2+crop.tx*Math.cos(crop.angle)-crop.ty*Math.sin(crop.angle),cy=y0+h0/2+crop.tx*Math.sin(crop.angle)+crop.ty*Math.cos(crop.angle);
          const {image,width:iw,height:ih}=source;
          g.save();g.globalAlpha=(c.opacity??100)/100;
          if(radii[i]>0||crop.angle){g.beginPath();g.roundRect(x,y,cw,ch,radii[i]);g.clip();g.translate(cx,cy);g.rotate(crop.angle);g.drawImage(image,-iw*crop.scale/2,-ih*crop.scale/2,iw*crop.scale,ih*crop.scale);}
          else drawCoveredPhoto(g,image,(x-cx)/crop.scale+iw/2,(y-cy)/crop.scale+ih/2,cw/crop.scale,ch/crop.scale,x,y,cw,ch);
          g.restore();
          // 被懸停的那一格：同一個裁切範圍裡蓋一層黑（source-atop＝只蓋在剛畫上去的像素上）
          const dm=dims?.[i]??1;
          if(dm<1){g.save();g.globalCompositeOperation='source-atop';g.fillStyle=`rgba(0,0,0,${1-dm})`;g.beginPath();if(radii[i]>0)g.roundRect(x,y,cw,ch,radii[i]);else g.rect(x,y,cw,ch);g.fill();g.restore();}
        });
        g.restore();
        }
        if(overlayIdx>=0){
          const i=overlayIdx,source=sources[i]!,crop=crops[i],{x0,y0,w0,h0,x,y,cw,ch}=cellBox(i);
          const cx=x0+w0/2+crop.tx*Math.cos(crop.angle)-crop.ty*Math.sin(crop.angle),cy=y0+h0/2+crop.tx*Math.sin(crop.angle)+crop.ty*Math.cos(crop.angle);
          const host=liveCell.current||(liveCell.current=document.createElement('div'));
          if(host.previousSibling!==flat)flat.after(host);
          // 同一個外框（尺寸、transform、clip-path）；裡面用「版面座標 → 這個外框」的矩陣擺放
          Object.assign(host.style,{position:'absolute',left:'0',top:'0',transformOrigin:'0 0',pointerEvents:'none',zIndex:'0',display:'block',overflow:'visible',
            width:flat.style.width,height:flat.style.height,transform:flat.style.transform,clipPath:flat.style.clipPath});
          const sx=parseFloat(flat.style.width)/W,sy=parseFloat(flat.style.height)/H;
          let plane=host.firstElementChild as HTMLDivElement|null;
          if(!plane){plane=document.createElement('div');host.appendChild(plane);plane.appendChild(document.createElement('div'));}
          Object.assign(plane.style,{position:'absolute',left:'0',top:'0',width:`${width}px`,height:`${height}px`,transformOrigin:'0 0',
            transform:`matrix(${sx*m.a},${sy*m.b},${sx*m.c},${sy*m.d},${sx*m.e},${sy*m.f})`});
          const clip=plane.firstElementChild as HTMLDivElement;
          Object.assign(clip.style,{position:'absolute',left:`${x}px`,top:`${y}px`,width:`${cw}px`,height:`${ch}px`,overflow:'hidden',
            borderRadius:`${radii[i]||0}px`,opacity:String((cells[i].opacity??100)/100)});
          const image=source.image as HTMLCanvasElement;
          if(image.parentElement!==clip||clip.childNodes.length!==1)clip.replaceChildren(image);
          const dw=source.width*crop.scale,dh=source.height*crop.scale;
          Object.assign(image.style,{position:'absolute',display:'block',pointerEvents:'none',left:`${cx-x-dw/2}px`,top:`${cy-y-dh/2}px`,
            width:`${dw}px`,height:`${dh}px`,transformOrigin:'50% 50%',transform:crop.angle?`rotate(${crop.angle}rad)`:'none'});
        }else dropLiveCell();
      }else{
        dropLiveCell();
        flatState.current=null;
        // 只改幾何的畫格只改 GPU uniform，絕不重跑特效
        let direct=false;
        if(fused&&liveDrag.current&&cv.parentElement){
          try{
            const layer=liveSeam||(liveSeam=document.createElement('canvas'));
            if(layer.width!==W)layer.width=W;if(layer.height!==H)layer.height=H;
            Object.assign(layer.style,{position:'absolute',left:'0',top:'0',transformOrigin:'0 0',pointerEvents:'none',zIndex:'0',display:'block',
              width:cv.style.width,height:cv.style.height,transform:cv.style.transform,clipPath:cv.style.clipPath});
            if(layer.previousSibling!==cv)cv.after(layer);
            drawSeamPreview(layer,cells,clips,sources,fusionLive.current!,surface.view,true,true,true);
            cv.style.visibility='hidden';direct=true;
          }catch{dropLiveSeam(cv);}
        }
        if(!direct){dropLiveSeam(cv);cv.style.visibility='';}
        if(direct){/* 這一格由上面那層顯示 */}
        else if(fused)drawSeamShared(cv,cells,clips,sources,fusionLive.current!,surface.view)||(detailOk=false);
        else drawSeamShared(cv,cells,clips,sources,-1,{...surface.view,isolated:true,sealEdges:noVisibleGutter,radii,crops})||(detailOk=false);
        // 沒畫成而且這張剛換過尺寸（像素已經被清空）：這張先不要顯示，讓底圖頂著
        if(!detailOk&&detailResized)cv.style.visibility='hidden';
      }
      const flatShown=editPresentation.current&&!fused;
      flat.style.display=flatShown?'block':'none';cv.style.display=flatShown?'none':'block';
      flat.toggleAttribute('data-layout-photo-surface',flatShown);cv.toggleAttribute('data-layout-photo-surface',!flatShown);bc?.removeAttribute('data-layout-photo-surface');
      const shown=flatShown?flat:cv;
      if(import.meta.env.DEV){shown.dataset.paintCount=String(Number(shown.dataset.paintCount||0)+1);shown.dataset.rasterView=JSON.stringify(surface.rasterView);shown.dataset.sourceKeys=JSON.stringify([...resources.current.values()].map(r=>r.key));}
      if(settleAfterPaint||(!basePainted&&baseDirty.current))settleLater();
      // 清晰那張這一格畫成功，過期的底圖才藏；沒畫成就讓底圖（就算舊一點）繼續顯示，下一格再試
      if(bc){const b=baseState.current,stale=!b||baseDirty.current;bc.style.visibility=detailOk&&stale?'hidden':'';}
      /* 12/15 re79：佈局放大中有一格最上面那張照片邊緣露出底下的顏色 → 逐格錄影時記下每次真的重畫（時間、尺寸、是不是手勢中、底圖藏了沒、畫成功沒） */
      {const fl=(globalThis as any).__abaiFilmLog;if(fl)fl.push({t:performance.now(),ev:'lay',ms:performance.now()-lastPaintAt.current,px:cv.width*cv.height,sig:`${viewOnly?'v':''}${gesture?'g':''} ${cv.width}x${cv.height} hr${headroom.toFixed(2)} ok${+detailOk} rs${+detailResized} base${bc?bc.style.visibility||'shown':'-'}`});}
      if(detailOk){darkCells.current=seamSharedIncomplete();frontKey.current=flatShown||darkCells.current?'':key;frontPartial.current=seamSharedPartial()?seamTextureEpoch():-1;}
      if(detailOk&&filled&&!seamSharedIncomplete())shownAll.current=paintedUrls;if(detailOk&&!sources.some(s=>!s)&&!seamSharedIncomplete())shownId.current=contentId;
      if(!detailOk&&retries.current++<5)schedule();else if(detailOk)retries.current=0;
    };
    // 任何一格出錯（例如畫布記憶體不夠）都不能讓佈局整個不見：底圖留著，下一格再試
    drawRef.current=(viewOnly=false,settle=false)=>{
      try{drawImpl(viewOnly,settle);if(clipHost.current){clipHost.current.dataset.photosReady=String(!cellsDark());clipHost.current.dataset.painted=shownAll.current;}}
      catch(e){const b=(baseSwapped.current?baseRefB:baseRef).current;if(b&&baseState.current)b.style.visibility='';console.warn('layout paint failed',e);if(retries.current++<5)schedule();}
    };
    drawRef.current();
  },[cells,rects,width,height,gapProp,radiusProp,revision,fusion,(dims||[]).join(','),copiesVersion]);
  return <div ref={clipHost} data-layout-photo-clip style={{position:'absolute',left:0,top:0,width:`${width}px`,height:`${height}px`,pointerEvents:'none',zIndex:0}}><svg ref={plane} data-layout-photo-plane viewBox={`0 0 ${width} ${height}`} width={width} height={height} preserveAspectRatio="none" aria-hidden style={{position:'absolute',left:0,top:0,pointerEvents:'none',zIndex:0,overflow:'hidden'}}><g opacity={0}><circle data-layout-probe cx={0} cy={0} r={.005}/><circle data-layout-probe cx={width} cy={0} r={.005}/><circle data-layout-probe cx={0} cy={height} r={.005}/></g></svg><canvas ref={baseRef} data-layout-base style={{position:'absolute',left:0,top:0,transformOrigin:'0 0',pointerEvents:'none',zIndex:0,display:'none'}}/><canvas ref={baseRefB} data-layout-base width={1} height={1} style={{position:'absolute',left:0,top:0,transformOrigin:'0 0',pointerEvents:'none',zIndex:0,display:'none'}}/><canvas ref={ref} data-layout-photo-surface style={{position:'absolute',left:0,top:0,transformOrigin:'0 0',pointerEvents:'none',zIndex:0}}/><canvas ref={refB} width={1} height={1} style={{position:'absolute',left:0,top:0,transformOrigin:'0 0',pointerEvents:'none',zIndex:0,display:'none'}}/><canvas ref={editSurface} style={{position:'absolute',left:0,top:0,transformOrigin:'0 0',pointerEvents:'none',zIndex:0,display:'none'}}/></div>;
}
