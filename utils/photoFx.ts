/**
 * 經典拼圖裡的照片調整。
 *
 * 直接沿用「編輯」那一套像素管線（processPixels ＋ 同一批 LUT 濾鏡），
 * 兩邊調同一個數值就會得到同一個結果，不會有兩套色彩邏輯。
 * 這裡只取需要的部分：調節（不含曲線）＋濾鏡＋柔光＋模糊。
 */
import { retireGl } from './glRetire';
import { processPixels, generateBaseCorrectionLut } from './photoPixelCore';
import { generateCurveLut } from './curveLut';
import { fastBlur } from './boxBlur';
import { hslToRgb, generateNoisePattern } from './editorPixels';
import { DEFAULT_PARAMS, type EditorParams } from './editorParams';
import { stabilityCrumb, glLiveContexts } from './stability';
import { registerTrim } from './memoryPressure';
import { applyGlEffects, hasActiveFx, FX_DEFS, disposeFxSurface, compactFxSurface, disposeFxScene, warmFx, warmFxScene, composeFxScene, invalidateFxSurface, presentFxSource, type FxScene } from './glEffects';
import type {FxColourInput} from './fxColourInput';
import {highlightHistogram,selectHighlights,highlightWeight,luminanceBin} from './highlightSelection';
import { bakeBasicToneCube } from './photoPixelCore';
import { makeIdentityGrid, bakeColorLut, bakedToTexture } from './lutBake';
import { copyPixelDither } from './photoPixelCore';
import { LutGpu } from './lutGpu';
import { preferWebgl2, surfaceGl, isWebgl2, type GpuImage } from './fxSurfaceGl';
import { loadCachedLut, saveCachedLut } from './lutStore';
import {repairLutAtlas,needsLutAtlasRepair,LUT_ATLAS_REPAIR_REVISION} from './lutAtlasRepair';
import {HalationLayer} from './halationLayer';
import { hasGlow, glowSig, stripGlow, pickGlow, GLOW_FX_IDS } from './glowFx';

/* ── 拼圖的 GPU 顏色鏈 ────────────────────────────────────────────────
   上一版我寫壞過一次：每被呼叫一次就重新上傳整張圖、烤兩次 65³ 的表、
   還另外配置兩張畫布。拖滑桿時這支是**每一幀**都被呼叫的，
   等於每幀多背這些成本，比原本的 CPU 還慢 —— 主人回報「超級卡」就是這個。

   這一版把三件事補上：
     ① 來源貼圖依「這張圖的內容」快取，同一張只上傳一次
     ② 用 33³ 而不是 65³（烤 2.2ms vs 16ms；色差 4 vs 3 色階，肉眼都分不出）
     ③ 兩張中間畫布重用，不每幀重新配置
   顏色仍然是直接呼叫現有的 processPixels 去烤，公式一行都沒重寫。 */
let gpuInst: LutGpu | null | undefined;
const getGpu = (): LutGpu | null => {
  if (gpuInst === undefined) {
    try { gpuInst = LutGpu.create(); } catch { gpuInst = null; }
  }
  /* 掉了就把它清掉，下一次呼叫會建一個新的 —— 不能一掉就永久退回 CPU */
  if (gpuInst && gpuInst.lost) {
    gpuInst = undefined;
    return null;
  }
  return gpuInst || null;
};
/* 每個來源物件的固定編號。用 WeakMap，圖片被回收時這裡也跟著消失。 */
let srcSeq = 0;
const srcIds = new WeakMap<object, string>();
const srcToken = (o: any): string => {
  if (!o || typeof o !== 'object') return 'x';
  let id = srcIds.get(o);
  if (!id) { id = 's' + (++srcSeq); srcIds.set(o, id); }
  return id;
};
/* ── 來源像素快取 ────────────────────────────────────────────────────
   拖調整滑桿時，每動一格都要把同一張圖重新跑一次管線。變的只有「參數」，
   來源那張圖從頭到尾一模一樣 —— 不然每一格都要重做
   drawImage → getImageData → 複製一份，實測光這三步就佔掉整段拖曳
   將近四成的時間，而且每格丟掉一兩 MB 給垃圾回收。

   這裡把「畫下去、讀回來」的結果留著，同一張圖同一個尺寸就直接重用。
   processPixels 只讀來源、不改來源，算出來的像素一個位元都沒變。

   只有呼叫端明講 cacheSource 才會走這條 —— 來源如果是每次重畫的畫布，
   內容會變，那就不能快取。 */
type SrcPx = { px: Uint8ClampedArray; scratch: ImageData | null; plain: Uint8ClampedArray | null };
const srcPxCache = new Map<string, SrcPx>();
const SRC_PX_KEEP = 3;
const putSrcPx = (k: string, v: SrcPx) => {
  srcPxCache.delete(k);
  srcPxCache.set(k, v);
  while (srcPxCache.size > SRC_PX_KEEP) {
    const oldest = srcPxCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    srcPxCache.delete(oldest);
  }
};
let gpuC0: HTMLCanvasElement | null = null;
let gpuC1: HTMLCanvasElement | null = null;
const colorBakeCache = new Map<string, Uint8Array>();
const strengthPairCache=new Map<string,{full:Uint8Array;plain:Uint8Array}>();
/* 烤好的色彩表（33³，一張約 144KB）要留夠多張：拼圖裡每張照片各有自己的調整時，
   每次重畫（拖滑桿的每一格、放大縮小的每一格）每一張都要一張表。以前只留 4 張，
   第 5 張照片一來就把第 1 張的擠掉，每格重畫都在 CPU 上重烤每一張 —— 就是「單獨調過幾張之後很卡」。
   最近用過的排到最後，丟的是最久沒用的（不是最早放進來的） */
const COLOR_BAKE_MAX = 24, STRENGTH_PAIR_MAX = 24;
const lruGet = <V,>(m: Map<string, V>, k: string): V | undefined => { const v = m.get(k); if (v !== undefined) { m.delete(k); m.set(k, v); } return v; };
// 空間特效的滑桿不會改變照片的色彩結果。保留那份精確的原解析度輸入，特效的繪製目標分開：
// 絕不把上一次的特效結果當成下一格的來源
type EffectInput={key:string;source:HTMLCanvasElement;surface:HTMLCanvasElement;colourInput?:FxColourInput;rawKey?:string;viaImage?:boolean;partialColourKey?:string};
/* 記下有哪些輸出畫布開過特效管線（WeakRef，不拉住畫布）：回主頁時把「已經不在畫面上」的那些管線收掉。
   以前要等呼叫端自己收，工具離開後最後一格重畫又開了新的，就一直留到系統把 App 關掉 */
const effectInputKeys:WeakRef<HTMLCanvasElement>[]=[];const effectInputSeen=new WeakSet<HTMLCanvasElement>();
class TrackedInputs extends WeakMap<HTMLCanvasElement,EffectInput>{
  set(k:HTMLCanvasElement,v:EffectInput){if(typeof WeakRef!=='undefined'&&!effectInputSeen.has(k)){effectInputSeen.add(k);effectInputKeys.push(new WeakRef(k));if(effectInputKeys.length>512)effectInputKeys.splice(0,effectInputKeys.length-512);}return super.set(k,v);}
}
const effectInputs = new TrackedInputs();
const gpuSourceKeys=new WeakMap<LutGpu,string>();
const opticalInputs=new WeakMap<HTMLCanvasElement,{key:string;source:HTMLCanvasElement;layer:HalationLayer;canvas?:HTMLCanvasElement}>();
const opticalKeys = new Set(['soft','softThreshold','softRadius','softColor','fringeIntensity','fringeSize','fringeFeather','fringeHue','leakOpacity','leakAngle','leakHue','blur','colorNoise','vignette']);
/* 色彩階段放在特效畫布自己的 GPU context 裡：特效畫布（標記為 WebGL2）也放一個 LutGpu。
   照片的色彩結果畫在那裡當貼圖，特效直接讀：每格色彩滑桿不必把原解析度複製 GPU → 2D 畫布 → 2D 畫布 → GPU。
   烤好的表和著色器跟 gpuColorChain 一樣；底片強度的混合在著色器裡做，不用 2D 合成 */
const newSurface=()=>{const c=document.createElement('canvas');preferWebgl2(c);return c;};
/* 光學（柔光／光暈／漏光）圖層畫成的那張畫布：記下來（WeakRef，不拉住）。一般釋放只收管線、不縮它
   （呼叫端可能還在顯示），回主頁時才把不在畫面上的整張縮掉 —— 12/5 實機三張 RAW 柔光後主頁還留 7 張 1344×1792（38MB） */
const opticalCanvases:WeakRef<HTMLCanvasElement>[]=[];
const opticalSurface=()=>{const c=newSurface();if(typeof WeakRef!=='undefined'){opticalCanvases.push(new WeakRef(c));if(opticalCanvases.length>256)opticalCanvases.splice(0,opticalCanvases.length-256);}return c;};
/** 拼圖照片格共用的那一個 GPU 畫布（見 applyPhotoFxRaw 的 sharedColour） */
let sharedColourSurface:HTMLCanvasElement|null=null;
/* 記憶體修剪（回到主頁、存檔成功、系統記憶體警告）：
   ‧ 讀回 CPU 的原圖像素（srcPxCache，一張 12MP 約 48MB，最多 3 張）放掉；
   ‧ 拼圖共用 GPU 畫布上「每張照片一張常駐貼圖」（最多 10 張、一張 12MP 約 48MB）只留目前綁著的那張；
     系統喊記憶體不夠時連整個共用 context 一起還回去。
   以前這些在離開拼圖後一直留著，專業測試跑完整輪時累積到被系統關掉。之後用到會照常重讀、重傳，畫面不變 */
registerTrim('photofx-source-caches',level=>{
  srcPxCache.clear();
  releaseIdlePhotoFxWork();
  const surf=sharedColourSurface;if(!surf)return;
  const g=surfaceGpus.get(surf);
  if(level==='critical'){
    try{g?.dispose();}catch{}
    try{retireGl(surfaceGl(surf));}catch{}
    surfaceGpus.delete(surf);surf.width=surf.height=1;sharedColourSurface=null;
  }else if(g&&!g.lost)g.dropIdleKeyed();
});
/** 回到主頁時呼叫（App.tsx）：工具都已離開，把還開著的特效管線全部收掉。
    ‧ 每張輸出畫布各自的 WebGL 畫布＋原尺寸貼圖（工具離開後最後一格重畫又開了新的，就一直留著）；
    ‧ 單張調色用的那一個 GPU（自己有一張和照片一樣大的畫布）。
    只在主頁做：工具還開著時，呼叫端可能還拿著那張 GPU 畫布當畫面，不能縮。下次用到會照常重建 */
export function releaseDetachedPhotoFx(){
  for(const r of effectInputKeys.splice(0)){const c=r.deref();if(!c)continue;const rec=effectInputs.get(c);
    /* 2027/1/2：工具自己先收掉的也要取消登記，不然同一張畫布下次再用就不會被記下來，回主頁收不到（實機留 24MB） */
    if(!rec){effectInputSeen.delete(c);continue;}
    if(c.isConnected||rec.surface.isConnected){effectInputKeys.push(r);continue;}
    try{releasePhotoFxSurface(c);rec.surface.width=rec.surface.height=1;}catch{}
    effectInputSeen.delete(c);}
  if(gpuInst){try{gpuInst.dispose();}catch{}gpuInst=undefined;}
  /* 拼圖照片格共用的那張 GPU 畫布：回主頁時整個還回去（12/5 實機：原生比對、拼圖之後主頁一直留著 1536×1152 那張）。
     只在回主頁呼叫，工具都已卸載；下次用到 sharedColourSurface 會重新建 */
  for(const r of effectSurfaces.splice(0)){const c=r.deref();if(!c)continue;
    if(c.isConnected||c.width>1&&[...effectInputKeys].some(k=>{const o=k.deref();return !!o&&effectInputs.get(o)?.surface===c;})){effectSurfaces.push(r);continue;}
    if(c.width>1)try{dropEffectSurface(c);}catch{}}
  for(const r of opticalCanvases.splice(0)){const c=r.deref();if(!c||c.width<=1)continue;
    if(c.isConnected){opticalCanvases.push(r);continue;}
    try{disposeFxSurface(c);}catch{}try{retireGl(surfaceGl(c));}catch{}c.width=c.height=1;}
  const surf=sharedColourSurface;
  if(surf&&!surf.isConnected){const g=surfaceGpus.get(surf);try{g?.dispose();}catch{}try{retireGl(surfaceGl(surf));}catch{}
    surfaceGpus.delete(surf);surf.width=surf.height=1;sharedColourSurface=null;}
}
/** 呼叫端保證是「不透明的 sRGB 2D 畫布」的來源：上傳 GPU 時直接從畫布傳（GPU 對 GPU），不用 getImageData 讀回 CPU */
const directSources=new WeakSet<object>();
export function markDirectSource(canvas:HTMLCanvasElement){directSources.add(canvas);}
const surfaceGpus=new WeakMap<HTMLCanvasElement,LutGpu|null>();
/* 每張輸出畫布只配一組 GPU 表面（一個 WebGL context），建了就記下來重複用。
   顯示卡那條路這一次走不通時也照樣留著：不然下一格又建一個新的，拖滑桿時每一格都多一個
   context，iOS 的上限（約 16 個）一到，整個分頁就會被系統關掉 */
/* WebGL 環境上限（12/7 實機）：iOS 的 WebKit 同時最多 16 個 WebGL 環境。拼圖每張照片的特效各自一個、柔光類再一個，
   加上無縫、整體效果，四張照片連按特效就頂到 16，WebKit 強制收掉最舊的那個 → 網頁程序當機（原因代碼「當機」，不是記憶體）。
   要開新的特效環境、而且已經開著 10 個以上時，先收掉「超過 3 秒沒用、也不在畫面上」的照片特效管線（最久沒用的先收）。
   收掉的下次用到會照原本的方式重開（多一次著色器編譯），畫面結果不變 */
const PIPE_LIVE_CAP=10,PIPE_IDLE_MS=3000;
const pipeUse=new WeakMap<HTMLCanvasElement,number>();const pipeOuts:WeakRef<HTMLCanvasElement>[]=[];
function touchPipe(out:HTMLCanvasElement){
  if(!pipeUse.has(out)&&typeof WeakRef!=='undefined'){pipeOuts.push(new WeakRef(out));if(pipeOuts.length>256)pipeOuts.splice(0,pipeOuts.length-256);}
  pipeUse.set(out,performance.now());
}
function pipeShown(out:HTMLCanvasElement){
  const r=effectInputs.get(out),o=opticalInputs.get(out);
  return out.isConnected||!!r?.surface.isConnected||!!o?.canvas?.isConnected;
}
/* 12/7 實機修正：以前整張照片的管線都收（releasePhotoFxSurface），存檔時預覽被成品頁蓋住、超過 3 秒 → 被收掉，
   按「繼續編輯」回來時畫面還拿著那張已收掉的結果 → 局部白屏。現在只收「這張照片目前沒在用的那一套」：
   最後一次結果是柔光類圖層畫的，就收一般特效那套；反過來收柔光類那套。正在提供畫面的那一套永遠不動 */
const pipeKind=new WeakMap<HTMLCanvasElement,'optical'|'effect'>();
function trimIdlePipes(keep:HTMLCanvasElement){
  if(glLiveContexts()<PIPE_LIVE_CAP)return;
  const now=performance.now();
  const idle=pipeOuts.map(r=>r.deref()).filter((o):o is HTMLCanvasElement=>!!o&&o!==keep&&pipeKind.has(o)&&now-(pipeUse.get(o)??0)>PIPE_IDLE_MS)
    .sort((a,b)=>(pipeUse.get(a)??0)-(pipeUse.get(b)??0));
  for(const o of idle){
    if(glLiveContexts()<PIPE_LIVE_CAP)break;
    const kind=pipeKind.get(o);
    if(kind==='optical'){
      const r=effectInputs.get(o);
      if(!r||r.surface.isConnected)continue;
      stabilityCrumb(`收掉沒在用的一般特效環境（${glLiveContexts()} 個開著）`,true);
      dropEffectSurface(r.surface);r.source.width=r.source.height=1;effectInputs.delete(o);
    }else{
      const op=opticalInputs.get(o);
      if(!op||op.canvas?.isConnected)continue;
      stabilityCrumb(`收掉沒在用的柔光類環境（${glLiveContexts()} 個開著）`,true);
      op.layer.dispose();releasePhotoFxSurface(op.source);op.source.width=op.source.height=1;opticalInputs.delete(o);
    }
  }
}
/** 收掉一張特效畫布。只調色、沒開過特效的那種，disposeFxSurface 不認得：顏色的表、照片貼圖、黑白兩張場景都在它自己的環境裡，
 *  要在這裡放 —— 以前什麼都沒放，每編輯一張貼上去的照片就漏一組（1/1 回主頁後量到 311MB） */
function dropEffectSurface(surf:HTMLCanvasElement){
  const g=surfaceGpus.get(surf);surf.remove();
  if(!disposeFxSurface(surf)&&g!==undefined){try{g?.dispose();}catch{}try{const gl=surfaceGl(surf);if(gl){disposeFxScene(gl);retireGl(gl);}}catch{}surf.width=surf.height=1;}
  surfaceGpus.delete(surf);
}
/* 2027/1/2：一般特效的顯示卡畫布本身也記下來（WeakRef）。輸出畫布先被系統回收時，靠輸出畫布已經找不到它，
   照片貼圖要等下一次回收才放（實機回主頁後留 24MB）→ 回主頁時直接收 */
const effectSurfaces:WeakRef<HTMLCanvasElement>[]=[];
const effectSurface=()=>{const c=newSurface();if(typeof WeakRef!=='undefined'){effectSurfaces.push(new WeakRef(c));if(effectSurfaces.length>256)effectSurfaces.splice(0,effectSurfaces.length-256);}return c;};
function inputRecord(out:HTMLCanvasElement):EffectInput{
  let r=effectInputs.get(out);
  if(!r){trimIdlePipes(out);r={key:'',source:document.createElement('canvas'),surface:effectSurface()};effectInputs.set(out,r);}
  return r;
}
let surfacePixels:HTMLCanvasElement|null=null;
function sourcePixels(source:CanvasImageSource,w:number,h:number,key:string):Uint8ClampedArray|null{
  const hit=srcPxCache.get(key);if(hit)return hit.px;
  const c=(surfacePixels ||=document.createElement('canvas'));c.width=w;c.height=h;
  const g=c.getContext('2d',{willReadFrequently:true});if(!g)return null;
  g.clearRect(0,0,w,h);g.imageSmoothingQuality='high';g.drawImage(source,0,0,w,h);
  /* 12/8 深夜：讀回來的就是一份獨立的像素，不必再複製一份（實機 1600 萬像素一次多 66MB，剛好疊在網頁程序記憶體高峰上） */
  const px=g.getImageData(0,0,w,h).data;
  c.width=c.height=1;putSrcPx(key,{px,scratch:null,plain:null});return px;
}
let residentBakeGrid: Uint8ClampedArray | undefined;
let layoutPhotoTonePreview = false;

// The App has one editor view. Release the optimisation with the layout view,
// so other tools, exports and the site keep their current rendering path.
export function enableLayoutPhotoTonePreview() {
  layoutPhotoTonePreview = true;
  return () => { layoutPhotoTonePreview = false; };
}

type LayoutToneSample = { started: number; source: number; bake: number; submit: number; missing: boolean; basic: boolean };
type LayoutToneAudit = { forceLegacy: boolean; cache: Map<string, Uint8Array>; samples: LayoutToneSample[] };
let layoutToneAudit: LayoutToneAudit | undefined;
export function setLayoutToneAudit(audit?: LayoutToneAudit) { layoutToneAudit = audit; }

function surfaceColourImage(canvas:HTMLCanvasElement,source:CanvasImageSource,w:number,h:number,fx:PhotoFx,residentStrength:boolean,keyed=false,scissor=false,timings?: number[],renderer?: LutGpu,photoPreview=false):GpuImage|null{
  const basicPreview = photoPreview && (layoutPhotoTonePreview || layoutToneAudit) &&
    source instanceof HTMLImageElement &&
    Object.entries(fx).every(([key, value]) => {
      if (!value) return true;
      return (key === 'brightness' || key === 'exposure' || key === 'contrast')
        && typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100;
    });
  const audit = basicPreview ? layoutToneAudit : undefined;
  const useBasicCube = basicPreview && layoutPhotoTonePreview && !audit?.forceLegacy;
  const started = audit ? performance.now() : 0;
  let stamp = timings ? performance.now() : 0;
  let g=renderer ?? surfaceGpus.get(canvas);
  if(g===undefined||g?.lost){try{const gl=surfaceGl(canvas);g=isWebgl2(gl)?LutGpu.createOn(gl):null;}catch{g=null;}surfaceGpus.set(canvas,g);}
  if(!g||!g.fits(w,h)){realizeGlow(source);return null;}
  if (timings) { const now = performance.now(); timings.push(now - stamp); stamp = now; }
  try{
    const p=toParams(fx),lut=getLoadedLut(fx.lut),amount=(fx.lutAmount??100)/100;
    /* 「原圖＋光」還沒畫出來（見 glowedSource）：光在這個 context 裡從原圖算成一張貼圖，
       顏色那一段直接吃它 —— 不經過 2D 畫布，不讀回、不重傳。 */
    const pend=pendingGlows.get(source as HTMLCanvasElement);
    /* 共用的 context（keyed）只走「每張照片一張常駐貼圖」：發光那條會覆寫共用的來源貼圖，交給原本的路 */
    if(keyed&&(pend||glowedCanvases.has(source as object)))return null;
    let glowTex:WebGLTexture|null=null;
    if(pend){
      const okey=`${srcToken(pend.source)}|${w}x${h}`;
      if(gpuSourceKeys.get(g)!==okey){
        /* 呼叫端保證可以直接上傳的畫布（拼好的整張拼圖）：GPU 對 GPU，不要每一格整張 getImageData 讀回
           ——有發光類特效時以前每格都讀，無縫滑桿／放大縮小每一格都卡在這裡 */
        const direct=directSources.has(pend.source as object)&&pend.source instanceof HTMLCanvasElement&&g.setSourceImage(pend.source,w,h);
        if(direct)gpuSourceKeys.set(g,okey);
        else{const px=sourcePixels(pend.source,w,h,okey);if(px&&g.setSource(px,w,h))gpuSourceKeys.set(g,okey);}
      }
      if(gpuSourceKeys.get(g)===okey)glowTex=surfaceGlowTexture(canvas,g,pend.source,w,h,pend.fx);
      if(!glowTex)realizeGlow(source);
    }
    const key=`${srcToken(source)}|${w}x${h}`;
    if(keyed&&gpuSourceKeys.get(g)!==key){
      if(!g.useKeyedSource(key)){const px=sourcePixels(source,w,h,key);if(!px||!g.setKeyedSource(px,w,h,key,renderer ? 1 : 10))return null;}
      gpuSourceKeys.set(g,key);
    }
    if(!keyed&&!glowTex&&gpuSourceKeys.get(g)!==key){
      // 「原圖＋光」那張是我們自己畫的不透明畫布：直接上傳，不讀回像素（拖發光滑桿時每一格都換）
      const direct=(glowedCanvases.has(source as object)||directSources.has(source as object))&&g.setSourceImage(source as HTMLCanvasElement,w,h);
      if(!direct){const px=sourcePixels(source,w,h,key);if(!px||!g.setSource(px,w,h))return null;}
      gpuSourceKeys.set(g,key);}
    if (timings) { const now = performance.now(); timings.push(now - stamp); stamp = now; }
    const beforeBake = audit ? performance.now() : 0;
    let missing = false;
    let afterBake = beforeBake;
    const baseLut = new Uint8Array(useBasicCube ? 0 : 256);
    if (!useBasicCube) generateBaseCorrectionLut(p.exposure,p.contrast,p.brightness,baseLut);
    g.setFront(null);
    if(residentStrength&&lut&&p.hsl.every(b=>!b.h&&!b.s&&!b.l)){
      // 跟 gpuColorChain 常駐路線一樣的端點和權重
      const params={...p,lutAmount:100},pairKey=JSON.stringify(params)+'|'+srcToken(lut.data);
      let pair=lruGet(strengthPairCache,pairKey);
      if(!pair){
        const bake=(film:Uint8ClampedArray|null)=>bakedToTexture(bakeColorLut((a,d,ww,hh)=>processPixels(a,d,ww,hh,params,film,film?lut.size:0,baseLut,null,false,IDENTITY_CURVE_LUTS),33));
        pair={full:bake(lut.data),plain:bake(null)};strengthPairCache.set(pairKey,pair);
        while(strengthPairCache.size>STRENGTH_PAIR_MAX)strengthPairCache.delete(strengthPairCache.keys().next().value!);
      }
      if(!g.setLutMix(pair.full,pair.plain,33,amount*amount))return null;
    }else{
      const colorKey=colorKeyOf(fx);
      const bake=(film:Uint8ClampedArray|null,filmSize:number)=>{
        const bakeKey=colorKey+'|'+(film?srcToken(film):'none')+'|'+filmSize;
        const cache = audit?.cache ?? colorBakeCache;
        let texture=lruGet(cache,bakeKey);
        if(!texture){
          missing = true;
          if (useBasicCube) {
            texture = bakeBasicToneCube(p);
          } else if (renderer && !film) {
            const input = (residentBakeGrid ??= makeIdentityGrid(33));
            const rgba = new Uint8ClampedArray(input.length);
            processPixels(input, rgba, input.length / 4, 1, p, null, 0, baseLut, null, false, IDENTITY_CURVE_LUTS, null, null, true);
            texture = new Uint8Array(rgba.buffer);
          } else {
            texture=bakedToTexture(bakeColorLut((a,d,ww,hh)=>processPixels(a,d,ww,hh,p,film,filmSize,baseLut,null,false,IDENTITY_CURVE_LUTS),33));
          }
          cache.set(bakeKey,texture);while(cache.size>COLOR_BAKE_MAX)cache.delete(cache.keys().next().value!);
        }
        return texture;
      };
      const full=bake(lut?lut.data:null,lut?lut.size:0);
      if (audit) afterBake = performance.now();
      if(lut&&amount<1){if(!g.setLutMix(full,bake(null,0),33,amount))return null;}
      else if(!g.setLut(full,33,true))return null;
    }
    if (timings) { const now = performance.now(); timings.push(now - stamp); stamp = now; }
    const result = g.drawImage(glowTex, scissor);
    if (timings) timings.push(performance.now() - stamp);
    if (audit && result && audit.samples.length < 180) {
      audit.samples.push({ started, source: beforeBake - started, bake: afterBake - beforeBake, submit: performance.now() - afterBake, missing, basic: useBasicCube });
    }
    return result;
  }catch{realizeGlow(source);return null;}
}
const collagePhotoGpus = new WeakMap<HTMLCanvasElement, LutGpu>();
function collagePhotoGpu(surface: HTMLCanvasElement): LutGpu | null {
  const cached = collagePhotoGpus.get(surface);
  if (cached && !cached.lost) return cached;
  const gl = surfaceGl(surface);
  if (!isWebgl2(gl)) return null;
  const photo = LutGpu.createOn(gl);
  if (photo) collagePhotoGpus.set(surface, photo);
  return photo;
}

const residentOpaqueSource = new WeakMap<object, { w: number; h: number; opaque: boolean }>();
function isOpaqueResidentSource(source: CanvasImageSource, w: number, h: number): boolean {
  const cached = residentOpaqueSource.get(source);
  if (cached?.w === w && cached.h === h) return cached.opaque;
  const pixels = sourcePixels(source, w, h, `${srcToken(source)}|${w}x${h}`);
  if (!pixels) return false;
  let opaque = true;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] !== 255) { opaque = false; break; }
  }
  residentOpaqueSource.set(source, { w, h, opaque });
  return opaque;
}

export function warmResidentCollagePhoto(out: HTMLCanvasElement, source: CanvasImageSource, w: number, h: number, wide: boolean): boolean {
  const record = effectInputs.get(out);
  const global = record && surfaceGpus.get(record.surface);
  if (!record || !record.partialColourKey || !global || global.lost || !isOpaqueResidentSource(source, w, h)) return false;
  const photo = collagePhotoGpu(record.surface);
  if (!photo) return false;
  const image = surfaceColourImage(record.surface, source, w, h, {}, false, true, false, undefined, photo);
  return !!image && global.patchResidentPhoto(image.texture, [0, 0, 1, 1], [0, 0, 1, 1],
    { x: 0, y: 0, w: 1, h: 1 }, wide, 6, true);
}

export function renderResidentCollagePhoto(
  out: HTMLCanvasElement, key: string, source: CanvasImageSource, w: number, h: number, fx: PhotoFx,
  rect: number[], uv: number[], bounds: { x: number; y: number; w: number; h: number }, wide: boolean, sampleMode: number, timings?: number[],
): HTMLCanvasElement | null {
  const start = timings ? performance.now() : 0;
  const record = effectInputs.get(out);
  if (!record || record.partialColourKey !== key || !supportsSceneColourOnly(fx) || !isOpaqueResidentSource(source, w, h)) return null;
  const global = surfaceGpus.get(record.surface), photo = collagePhotoGpu(record.surface);
  if (!global || global.lost || !photo) return null;
  const init = timings ? performance.now() : 0;
  const changed = surfaceColourImage(record.surface, source, w, h, fx, false, true, false, timings, photo);
  const adjusted = timings ? performance.now() : 0;
  if (!changed || !global.patchResidentPhoto(changed.texture, rect, uv, bounds, wide, sampleMode)) return null;
  const patched = timings ? performance.now() : 0;
  const result = global.drawImage(null, true);
  const shown = result && presentFxSource(record.source.getContext('2d')!, result.w, result.h, record.surface, result);
  if (timings) timings.push(init-start, patched-adjusted, performance.now()-patched);
  return shown ? record.surface : null;
}

export function auditResidentCollageStage(out: HTMLCanvasElement, stage: 'photo' | 'global',
  rect: { x: number; y: number; w: number; h: number },
): Uint8Array | null {
  const record = effectInputs.get(out);
  if (!record) return null;
  const renderer = stage === 'photo' ? collagePhotoGpus.get(record.surface) : surfaceGpus.get(record.surface);
  return renderer?.auditPixels(stage === 'photo' ? 'output' : 'source', rect) ?? null;
}

export function supportsSceneColourOnly(fx: PhotoFx): boolean {
  return !hasActiveFx(fx) && !(fx as any).fxLowfi &&
    ![fx.soft, fx.fringeIntensity, fx.leakOpacity, fx.blur, fx.colorNoise, fx.vignette].some(Boolean);
}

/* ── 發光在 GPU 上算、直接交給顏色那一段 ─────────────────────────────
   跟編輯頁（ImageEditor 的 glowGpu）同一套：原圖上傳一次，光畫進同一個 context 的貼圖，
   翻成與原圖同一種列序，顏色那一段取這張。不要每動一格就：光算好 → 複製回 2D 畫布
   （iPhone 上是整張讀回）→ 再整張上傳給顏色那一段。 */
type PendingGlow={source:CanvasImageSource;w:number;h:number;fx:PhotoFx;opts?:{cacheSource?:boolean;gpuSurface?:boolean;out?:HTMLCanvasElement}};
const pendingGlows=new WeakMap<HTMLCanvasElement,PendingGlow>();
const singleGlowKind=(fx:PhotoFx)=>{const f=fx as any;return Number((fx.soft||0)>0)+Number((fx.fringeIntensity||0)>0)+Number(GLOW_FX_IDS.some(id=>(f[id]||0)>0))===1;};
/** 真的要用到「原圖＋光」的像素時（2D 那幾條路）才照原本的方式畫出來 */
function realizeGlow(source:CanvasImageSource){
  const c=source as HTMLCanvasElement,pend=pendingGlows.get(c);if(!pend)return;
  pendingGlows.delete(c);
  stabilityCrumb(`補畫加光 ${pend.w}×${pend.h}`,true);
  glowWork ||= document.createElement('canvas');
  const r=applyPhotoFxRaw(pend.source,pend.w,pend.h,pickGlow(pend.fx) as PhotoFx,{cacheSource:pend.opts?.cacheSource,gpuSurface:pend.opts?.gpuSurface,out:glowWork});
  if(c.width!==pend.w||c.height!==pend.h){c.width=pend.w;c.height=pend.h;}
  const x=c.getContext('2d');if(!x)return;
  x.globalCompositeOperation='copy';x.drawImage(r,0,0,pend.w,pend.h);x.globalCompositeOperation='source-over';
  scheduleGlowWorkIdle();
}
const glowTargets=new WeakMap<HTMLCanvasElement,{tex:WebGLTexture;td:WebGLTexture;w:number;h:number;key:string;gl:WebGLRenderingContext;layer?:HalationLayer;scratch:HTMLCanvasElement}>();
function surfaceGlowTexture(canvas:HTMLCanvasElement,g:LutGpu,source:CanvasImageSource,w:number,h:number,fx:PhotoFx):WebGLTexture|null{
  if(!singleGlowKind(fx))return null;
  const gl=surfaceGl(canvas);if(!gl)return null;
  const id=`${srcToken(source)}|${w}x${h}`,key=`${id}|${glowSig(fx)}`;
  let t=glowTargets.get(canvas);
  if(t&&(t.gl!==gl||t.w!==w||t.h!==h)){try{t.gl.deleteTexture(t.tex);t.gl.deleteTexture(t.td);}catch{/* 舊 context */}t.layer?.dispose();glowTargets.delete(canvas);t=undefined;}
  if(t&&t.key===key)return t.td;
  stabilityCrumb(`加光貼圖 ${w}×${h}${t?'':'（新建）'}`,true);
  const up=g.sourceUpTex();if(!up)return null;
  if(!t){
    const mk=(filter:number)=>{const tex=gl.createTexture()!;gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,filter],[gl.TEXTURE_MAG_FILTER,filter],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);return tex;};
    t={tex:mk(gl.NEAREST),td:mk(gl.LINEAR),w,h,key:'',gl,scratch:document.createElement('canvas')};glowTargets.set(canvas,t);
  }
  const gfx=pickGlow(fx) as PhotoFx,p={...toParams(gfx),...gfx} as any,ctx=t.scratch.getContext('2d')!;
  let ok=false;
  try{
    if((fx.soft||0)>0||(fx.fringeIntensity||0)>0){
      const layer=(t.layer ||= new HalationLayer(canvas));
      layer.sourceImage=up;layer.targetTexture=t.tex;
      try{ok=!!((fx.soft||0)>0?layer.renderSoft(ctx,w,h,`${id}|soft`,p,hslToRgb((gfx.softColor||0)/100,1,.5))
        :layer.render(ctx,w,h,`${id}|halo`,p,hslToRgb((gfx.fringeHue??8)/360,.8,.35)));}
      finally{layer.sourceImage=null;layer.targetTexture=null;}
    }else ok=!!applyGlEffects(ctx,w,h,gfx,`${id}|glow`,canvas,false,undefined,undefined,{image:up,toTexture:t.tex});
    if(ok)ok=g.flipInto(t.tex,t.td,w,h);
  }catch{ok=false;}
  if(!ok){t.key='';return null;}
  t.key=key;return t.td;
}
/* 噪點：WebKit 的貼圖內插跟它 Canvas 的圖樣縮放不一樣，所以噪點層一律先用 2D 畫布照原本的方式
   鋪好（noiseLayerFor），GPU 只做 overlay、逐像素對應 —— 樣子跟 2D 疊出來的完全相同。 */
const noiseLayers=new Map<string,HTMLCanvasElement>();
function noiseLayerFor(w:number,h:number):HTMLCanvasElement|null{
  const k=`${w}x${h}`;let c=noiseLayers.get(k);if(c)return c;
  const pattern=getNoisePattern();c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d')!,fill=g.createPattern(pattern,'repeat'),scale=Math.max(w,h)/1080;if(!fill)return null;
  g.scale(scale,scale);g.fillStyle=fill;g.fillRect(0,0,w/scale,h/scale);
  // 同時開著的照片尺寸不多；舊的放掉（一張一千多萬位元組）
  while(noiseLayers.size>=3){const first=noiseLayers.keys().next().value!;const old=noiseLayers.get(first)!;old.width=old.height=1;noiseLayers.delete(first);}
  noiseLayers.set(k,c);return c;
}
export const supportsResidentPhotoEffects=(fx:PhotoFx={})=>hasActiveFx(fx)||!!(fx.soft||fx.fringeIntensity||fx.leakOpacity||fx.blur||fx.vignette||fx.colorNoise);
/**
 * 預熱的是選中底圖實際用的「同一個」context，不是丟掉就算的縮圖 context。預檢不會改任何像素或特效數值
 */
export function warmPhotoFxSurface(input:HTMLCanvasElement,id:string,scene?:FxScene){
  if(['softLight','halation','lightLeak'].includes(id)){
    let optical=opticalInputs.get(input);
    if(!optical||optical.layer.lost){
      if(optical){optical.layer.dispose();releasePhotoFxSurface(optical.source);optical.source.width=optical.source.height=1;}
      {const lc=opticalSurface();optical={key:'',source:document.createElement('canvas'),layer:new HalationLayer(lc),canvas:lc};}
      opticalInputs.set(input,optical);
    }
    optical.layer.warm();
    return;
  }
  let retained=effectInputs.get(input);
  if(!retained){retained={key:'',source:document.createElement('canvas'),surface:effectSurface()};effectInputs.set(input,retained);}
  warmFx(id,retained.surface);
  if(scene)warmFxScene(retained.surface,scene);
}
/** 閒著時先把「只剩顏色」那一格要用的東西備好（同一個 context：顏色著色器、原圖上傳、場景兩張），
 *  特效拖到 0 的那一格就不必當場編譯、讀原圖。只畫進內部貼圖，畫面上不會有任何變化。 */
export function warmPhotoSceneColour(input:HTMLCanvasElement,source:CanvasImageSource,w:number,h:number,fx:PhotoFx,scene:FxScene){
  let retained=effectInputs.get(input);
  if(!retained){retained={key:'',source:document.createElement('canvas'),surface:effectSurface()};effectInputs.set(input,retained);}
  const colour=Object.fromEntries(Object.entries(fx).filter(([k])=>!k.startsWith('fx')&&!['soft','fringeIntensity','leakOpacity','blur','colorNoise','vignette'].includes(k))) as PhotoFx;
  surfaceColourImage(retained.surface,source,Math.max(1,Math.round(w)),Math.max(1,Math.round(h)),colour,true);
  warmFxScene(retained.surface,scene);
}
/** 這張輸出畫布的「原圖＋光」暫存與光學圖層畫布：管線收掉時一起縮（只交還 GPU 環境的話，畫布還留原尺寸） */
function dropGlowAndOptical(input:HTMLCanvasElement,shrinkLayer=false){
  const glow=glowedSources.get(input);if(glow){pendingGlows.delete(glow.canvas);glow.canvas.width=glow.canvas.height=1;glowedSources.delete(input);}
  const optical=opticalInputs.get(input);if(optical){optical.layer.dispose();releasePhotoFxSurface(optical.source);optical.source.width=optical.source.height=1;if(shrinkLayer&&optical.canvas&&!optical.canvas.isConnected)optical.canvas.width=optical.canvas.height=1;opticalInputs.delete(input);}
}
/** 光學圖層的結果畫布可能還被呼叫端拿去顯示（例如無縫拼圖先放掉管線、畫面還在用結果），所以一般釋放不縮它；
    整個工具都離開時才用這支連它一起縮 */
export function releasePhotoFxSurfaceOnExit(input:HTMLCanvasElement){
  dropGlowAndOptical(input,true);
  releasePhotoFxSurface(input);
}
/* 呼叫端沒給輸出畫布時，這裡替它開一張；那張底下的 GPU 環境要等系統回收才放。
   專業測試（原生比對）一次做幾十組，做完用 releaseAnonymousPhotoFxOutputs 一起收（只給測試用：
   一般畫面上可能還在顯示這些結果，不能收） */
const anonOuts:WeakRef<HTMLCanvasElement>[]=[];
function trackAnonOut(c:HTMLCanvasElement){if(typeof WeakRef!=='undefined'){anonOuts.push(new WeakRef(c));if(anonOuts.length>256)anonOuts.splice(0,anonOuts.length-256);}return c;}
export function releaseAnonymousPhotoFxOutputs(){
  for(const r of anonOuts.splice(0)){const c=r.deref();if(!c)continue;
    const retained=effectInputs.get(c);
    releasePhotoFxSurface(c);releasePhotoFxReadbacks(c);
    if(retained){retained.surface.width=retained.surface.height=1;}
    if(!c.isConnected)c.width=c.height=1;}
}
export function releasePhotoFxSurface(input:HTMLCanvasElement){
  dropGlowAndOptical(input);
  const retained=effectInputs.get(input);if(!retained)return;
  dropEffectSurface(retained.surface);retained.source.width=retained.source.height=1;effectInputs.delete(input);
}
/** 一次性的原尺寸成品（放開滑桿後、閒下來才算的那張）：把結果留在呼叫端自己那張
 *  2D 畫布上，然後把這一趟開的 GPU 管線（WebGL context、原尺寸貼圖）立刻收掉。
 *  不讓每一張編輯過的照片都各自留著一兩個原尺寸的 WebGL context：編輯幾張就超過
 *  iOS 的 context 上限、記憶體也爆掉，分頁被系統重開。下次再改時重新開就好。 */
export function settlePhotoFx(result:HTMLCanvasElement,out:HTMLCanvasElement):HTMLCanvasElement{
  if(result!==out){
    if(out.width!==result.width)out.width=result.width;if(out.height!==result.height)out.height=result.height;
    const g=out.getContext('2d');if(!g)return result;
    g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='copy';g.drawImage(result,0,0);g.globalCompositeOperation='source-over';
  }
  releasePhotoFxSurface(out);releasePhotoFxReadbacks(out);
  return out;
}
/**
 * 呼叫端拿到固定的結果後，原解析度的烘焙就結束了。丟掉 CPU 讀回和重複的混合畫布，不丟結果像素，
 * 也不丟即時編輯的合成器
 */
/** 來源畫布的內容換了（例如影片落了新的一格、畫在同一張畫布上）：
 *  讓它拿一個新編號，GPU 上那張舊貼圖就不會被當成這一格繼續用。 */
export function forgetPhotoFxSource(source:CanvasImageSource){if(source&&typeof source==='object')srcIds.delete(source as object);}
export function releasePhotoFxReadbacks(source:CanvasImageSource){
  const prefix=srcToken(source)+'|';
  for(const key of srcPxCache.keys())if(key.startsWith(prefix))srcPxCache.delete(key);
  if(gpuC0)gpuC0.width=gpuC0.height=1;
  if(gpuC1)gpuC1.width=gpuC1.height=1;
}
export function compactPhotoFxSurface(input:HTMLCanvasElement){
 dropGlowAndOptical(input);
 const retained=effectInputs.get(input);
 if(retained){compactFxSurface(retained.surface);retained.source.width=retained.source.height=1;retained.colourInput=undefined;retained.rawKey=undefined;retained.key='';}
 input.width=input.height=1;
}
const spatialKeys = new Set(FX_DEFS.flatMap(d => [d.id, ...d.params.map(e => e.id)]));
const effectInputKey = (source: CanvasImageSource, w: number, h: number, fx: PhotoFx) =>
  `${srcToken(source)}|${w}x${h}|${JSON.stringify(Object.entries(fx).filter(([k]) => !spatialKeys.has(k)).sort(([a], [b]) => a.localeCompare(b)))}|${getLoadedLut(fx.lut) ? 'ready' : 'pending'}`;
const reuse = (c: HTMLCanvasElement | null, w: number, h: number) => {
  const cv = c || document.createElement('canvas');
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  return cv;
};

const gpuColorChain = (
  ctx: CanvasRenderingContext2D, getSrc: () => Uint8ClampedArray | null, w: number, h: number,
  p: EditorParams, lut: { data: Uint8ClampedArray; size: number } | null,
  amount: number, baseLut: Uint8Array, srcKey: string, colorKey: string, residentStrength=false,
  /** 來源是我們自己畫的「原圖＋光」畫布：直接上傳，不用讀回像素 */
  srcImage?: HTMLCanvasElement,
): boolean => {
  const g = getGpu();
  if (!g || !g.fits(w, h)) return false;
  try {
    /* 只有「換了一張圖」才需要把像素讀出來上傳貼圖。
       拖滑桿時圖沒換，貼圖早就在 GPU 上了 —— 以前照樣每一格
       getImageData 一次再複製一份（1600×1200 就是兩趟 7.7MB），
       那是白花的，而且是連 GPU 這條快路都躲不掉的固定成本。 */
    if (gpuSourceKeys.get(g) !== srcKey) {
      if (!(srcImage && g.setSourceImage(srcImage, w, h))) {
        const src = getSrc();
        if (!src || !g.setSource(src, w, h)) return false;
      }
      gpuSourceKeys.set(g,srcKey);
    }
    // 下游的 HSL 沒變時，底片強度是仿射的。快取兩個端點，不必分別烤 100 種強度。只用在即時的底圖合成器；
    // 存檔維持原本的路線
    if(residentStrength&&lut&&p.hsl.every(b=>!b.h&&!b.s&&!b.l)){
      const params={...p,lutAmount:100},pairKey=JSON.stringify(params)+'|'+srcToken(lut.data);
      let pair=lruGet(strengthPairCache,pairKey);
      if(!pair){
        const bake=(film:Uint8ClampedArray|null)=>bakedToTexture(bakeColorLut((a,d,ww,hh)=>processPixels(a,d,ww,hh,params,film,film?lut.size:0,baseLut,null,false,IDENTITY_CURVE_LUTS),33));
        pair={full:bake(lut.data),plain:bake(null)};strengthPairCache.set(pairKey,pair);
        while(strengthPairCache.size>STRENGTH_PAIR_MAX)strengthPairCache.delete(strengthPairCache.keys().next().value!);
      }
      if(!g.setLutMix(pair.full,pair.plain,33,amount*amount))return false;
      const drawn=g.draw();if(!drawn)return false;
      ctx.clearRect(0,0,w,h);ctx.drawImage(drawn,0,0);return true;
    }
    const paint = (film: Uint8ClampedArray | null, filmSize: number, into: HTMLCanvasElement | null) => {
      const bakeKey = colorKey + '|' + (film ? srcToken(film) : 'none') + '|' + filmSize;
      let texture = colorBakeCache.get(bakeKey);
      if (!texture) {
        texture = bakedToTexture(bakeColorLut(
          (a, d, ww, hh) => processPixels(a, d, ww, hh, p, film, filmSize, baseLut, null, false, IDENTITY_CURVE_LUTS), 33));
        colorBakeCache.set(bakeKey, texture);
        while (colorBakeCache.size > 4) colorBakeCache.delete(colorBakeCache.keys().next().value!);
      }
      if (!g.setLut(texture, 33)) return false;
      const drawn = g.draw();
      if (!drawn) return false;
      // GPU 的畫布下一次 draw 就會被蓋掉，先拓到自己的畫布上
      if (into) into.getContext('2d')!.drawImage(drawn, 0, 0);
      // 只畫一次的時候直接畫進成品：不必先拓一張中間畫布再複製一次（每格少一次整張複製）
      else { ctx.clearRect(0, 0, w, h); ctx.drawImage(drawn, 0, 0); }
      return true;
    };
    const needBlend = !!lut && amount < 1;
    if (!needBlend) return paint(lut ? lut.data : null, lut ? lut.size : 0, null);
    gpuC0 = reuse(gpuC0, w, h); if(!paint(null, 0, gpuC0)) return false;
    gpuC1 = reuse(gpuC1, w, h);
    if (!paint(lut ? lut.data : null, lut ? lut.size : 0, gpuC1)) return false;
    ctx.clearRect(0, 0, w, h);
    if (needBlend) ctx.drawImage(gpuC0, 0, 0);
    ctx.save();
    if (needBlend) ctx.globalAlpha = amount;
    ctx.drawImage(gpuC1, 0, 0);
    ctx.restore();
    return true;
  } catch {
    return false;
  }
};

/** 圖層上存的參數，全部都是可選的，沒動過就不存 */
export interface PhotoFx {
  /** 濾鏡（LUT）id，'none' 或未設定＝原始 */
  lut?: string;
  /** 濾鏡強度 0~100，預設 100 */
  lutAmount?: number;
  brightness?: number;
  exposure?: number;
  contrast?: number;
  highlights?: number;
  /** 白色／黑色 −100～100 */
  whites?: number;
  blacks?: number;
  shadows?: number;
  temp?: number;
  tint?: number;
  sat?: number;
  vib?: number;
  /** 柔光 0~100 */
  soft?: number;
  /** 相容既有儲存值：柔光選取最亮的 (100-softThreshold)% 像素，預設20% */
  softThreshold?: number;
  /** 柔光擴散 20~100，預設 100 */
  softRadius?: number;
  /** 柔光色相 0~100，0 = 不染色 */
  softColor?: number;
  /** 模糊 0~100 */
  blur?: number;
  /** 光暈強度 0~100 */
  fringeIntensity?: number;
  /** 光暈擴散 0~100，預設 10 */
  fringeSize?: number;
  /** 光暈範圍 0~100，預設 100 */
  fringeFeather?: number;
  /** 光暈色相 0~360，預設 8 */
  fringeHue?: number;
  /** 漏光強度 0~100 */
  leakOpacity?: number;
  /** 漏光角度 0~360，預設 45 */
  leakAngle?: number;
  /** 漏光色相 0~360，預設 15 */
  leakHue?: number;
  /** 噪點 0~100 */
  colorNoise?: number;
  /** 暗角 0~200 */
  vignette?: number;
  /* GLSL 特效（動態模糊、色散、螢幕……）的強度與細項參數。
     鍵名跟 utils/glEffects.ts 的 FX_DEFS 完全一致，沒帶到的參數在著色器那邊
     自己會退回預設值，所以這裡照樣是「沒動過就不存」。 */
  [k: `fx${string}`]: number | undefined;
}

export const ADJUST_KEYS = [
  ['brightness', '亮度'],
  ['exposure', '曝光'],
  ['contrast', '對比'],
  ['highlights', '高光'],
  ['shadows', '陰影'],
  ['whites', '白色'],
  ['blacks', '黑色'],
  ['temp', '色溫'],
  ['tint', '色調'],
  ['sat', '飽和度'],
  ['vib', '自然飽和度'],
] as const;

/** 有沒有動過任何一項；沒動過就完全不用跑管線 */
export const hasPhotoFx = (fx?: PhotoFx) => {
  if (!fx) return false;
  if (fx.lut && fx.lut !== 'none' && (fx.lutAmount ?? 100)>0) return true;
  if (fx.soft || fx.blur || fx.colorNoise || fx.vignette || fx.leakOpacity || fx.fringeIntensity) return true;
  if (hasActiveFx(fx)) return true;
  return ADJUST_KEYS.some(([k]) => !!fx[k]);
};

/* ── LUT 載入 ───────────────────────────────────────────────────────
   跟編輯那邊同一種格式：8×8 排列的方塊圖，解出來是 size³ 的查色表。 */
type LutData = { data: Uint8ClampedArray; size: number };
const lutCache = new Map<string, LutData>();
const lutPending = new Map<string, Promise<LutData | null>>();
const eagerLuts = new Set<string>();
let lutDecoder:Worker|null=null;
let lutDecodeSerial=0;
const lutDecodeJobs=new Map<number,(value:LutData|null)=>void>();
const preparedFilterPairs=new Map<string,{tex:Float32Array;plain:Float32Array}>();
let preparedPlainFilter:Float32Array|undefined;
export function getPreparedFilterPair(id:string){return preparedFilterPairs.get(id);}
function decodeLutOffThread(url:string,lutId:string,cached?:LutData):Promise<LutData|null>{
  if(typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')return Promise.resolve(null);
  try{
    if(!lutDecoder){
      lutDecoder=new Worker(new URL('./lutDecode.worker.ts',import.meta.url),{type:'module'});
      lutDecoder.onmessage=({data})=>{const done=lutDecodeJobs.get(data.id);lutDecodeJobs.delete(data.id);done?.(data.error?null:{data:data.data,size:data.size,...{preparedPair:{tex:data.tex,plain:data.plain}}});};
      lutDecoder.onerror=()=>{for(const done of lutDecodeJobs.values())done(null);lutDecodeJobs.clear();lutDecoder?.terminate();lutDecoder=null;};
    }
    const id=++lutDecodeSerial;
    return new Promise(resolve=>{lutDecodeJobs.set(id,value=>{
      const pair=(value as any)?.preparedPair;
      if(pair){preparedPlainFilter??=pair.plain;preparedFilterPairs.set(lutId,{tex:pair.tex,plain:preparedPlainFilter!});}
      resolve(value?{data:value.data,size:value.size}:null);
    });lutDecoder!.postMessage({id,url:new URL(url,document.baseURI).href,cached,params:photoFxParams({lut:lutId,lutAmount:100})});});
  }catch{return Promise.resolve(null);}
}

/* ── 重活的排程 ────────────────────────────────────────────────────
   解一顆濾鏡＝一次 512×512 的 getImageData ＋ 一輪 64³ 的搬運迴圈，
   量到大約 8ms 的同步運算。24 顆一起在背景解，就是 190ms 的主執行緒佔用。
   這些工作本身沒有急迫性（解好會存進 IndexedDB，第二次開 App 就不用再解），
   但只要有一顆卡在手指正在拖的那幾格，畫面就會掉一格 —— 那正是
   「第一次新增符號之後拖起來很卡」的原因：那時候 24 顆正好在背景解。

   所以動手之前先等兩件事：
     ① 使用者的手指沒有在畫面上（工具會呼叫 deferHeavyWork 把時間往後推）
     ② 瀏覽器這一格有空（requestIdleCallback）
   使用者真的點下某一顆濾鏡時走 eager，不等，維持原本的反應速度。 */
export {deferHeavyWork} from './photoInteractionIdle';
import {awaitPhotoIdle as whenIdle} from './photoInteractionIdle';

export function getLoadedLut(id?: string): LutData | null {
  if (!id || id === 'none') return null;
  return lutCache.get(id) || null;
}

export function loadLut(
  id: string,
  url: string,
  /** true＝使用者正在等這一顆（點了濾鏡卡片），不排隊直接解 */
  eager = false,
): Promise<LutData | null> {
  if (!url || id === 'none') return Promise.resolve(null);
  const hit = lutCache.get(id);
  if (hit) return Promise.resolve(hit);
  if (eager) eagerLuts.add(id);
  const pending = lutPending.get(id);
  if (pending) return pending;

  const task = (async (): Promise<LutData | null> => {
    // 先問本機：解過的表直接讀回來，不用下載也不用重新解碼
    const cacheUrl=needsLutAtlasRepair(url)?url+'#'+LUT_ATLAS_REPAIR_REVISION:url;
    const cached = await loadCachedLut(id, cacheUrl);
    const decoded=await decodeLutOffThread(url,id,cached||undefined);
    if(decoded){lutCache.set(id,decoded);saveCachedLut(id,cacheUrl,decoded.data,decoded.size);return decoded;}
    if(cached){lutCache.set(id,cached);return cached;}
    return new Promise<LutData | null>(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { (async () => {
      // 背景預載：等手指放開、等這一格有空，才做這一塊同步運算
      if (!eagerLuts.has(id)) await whenIdle();
      try {
        const size = img.width === img.height ? img.width / 8 : 64;
        const size2 = size * size;
        const c = document.createElement('canvas');
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0);
        const originalPx = ctx.getImageData(0, 0, img.width, img.height).data;
        const px=needsLutAtlasRepair(url)?repairLutAtlas(originalPx,img.width,img.height).data:originalPx;
        const data = new Uint8ClampedArray(size * size * size * 3);
        for (let b = 0; b < size; b++) {
          for (let g = 0; g < size; g++) {
            for (let r = 0; r < size; r++) {
              const blockX = (b % 8) * size;
              const blockY = ((b / 8) | 0) * size;
              const pxIdx = ((blockY + g) * img.width + (blockX + r)) * 4;
              const lutIdx = (b * size2 + g * size + r) * 3;
              data[lutIdx] = px[pxIdx];
              data[lutIdx + 1] = px[pxIdx + 1];
              data[lutIdx + 2] = px[pxIdx + 2];
            }
          }
        }
        const out = { data, size };
        lutCache.set(id, out);
        saveCachedLut(id, cacheUrl, data, size);
        resolve(out);
      } catch {
        resolve(null);
      }
    })(); };
    img.onerror = () => resolve(null);
    img.src = url;
    });
  })();
  lutPending.set(id, task);
  return task;
}

/**
 * 任何濾鏡面板打開之前，就開始準備編輯器實際用的 LUT 快取。只預抓相機的圖片不會準備這些解碼好的色彩表
 */
export async function warmEditorLuts(list: readonly {id:string;url:string}[]): Promise<void> {
  let next=0;
  const entries=list.filter(l=>l.url&&l.id!=='none');
  await Promise.all(Array.from({length:3},async()=>{
    while(next<entries.length){const l=entries[next++];await loadLut(l.id,l.url);}
  }));
}

/* ── 套用 ──────────────────────────────────────────────────────────── */

const IDENTITY_CURVE_LUTS = {
  rgb: generateCurveLut([{ x: 0, y: 0 }, { x: 255, y: 255 }] as any),
  r: generateCurveLut([{ x: 0, y: 0 }, { x: 255, y: 255 }] as any),
  g: generateCurveLut([{ x: 0, y: 0 }, { x: 255, y: 255 }] as any),
  b: generateCurveLut([{ x: 0, y: 0 }, { x: 255, y: 255 }] as any),
};

/* ── 背景執行緒先烤好色彩表 ─────────────────────────────────────────
   拼圖「全部照片」一起調的時候，每一種不同的調整每一格都要烤一張色彩表（一張約 6 毫秒），
   幾張照片各有自己的調整時，主執行緒一格要烤好幾張 —— 就是卡頓。改成先丟給幾個背景執行緒
   同時烤（結果跟主執行緒烤的逐位元一樣），烤好放進同一個快取，畫的時候直接拿。 */
let bakeWorkers: Worker[] | null = null, bakeBroken = false, bakeId = 0;
/** 每個執行緒手上還有幾顆沒烤完 */
let bakeLoad = new Map<Worker, number>();
/** 派給手上最少的那個。以前是輪流派：每顆花的時間不一樣，會派給還在忙的、旁邊的卻閒著（第六十二輪手機：HSL 拖 39 步只更新 27 次） */
const leastBusy = (pool: Worker[]): Worker => pool.reduce((a, b) => (bakeLoad.get(b) ?? 0) < (bakeLoad.get(a) ?? 0) ? b : a);
const giveBake = (w: Worker, msg: object): void => { w.postMessage(msg); bakeLoad.set(w, (bakeLoad.get(w) ?? 0) + 1); };
const bakeWaiting = new Map<number, (tex: Uint8Array | null) => void>();
const bakeInFlight = new Map<string, Promise<void>>();
function colourBakePool(): Worker[] | null {
  if (bakeBroken) return null;
  if (bakeWorkers) return bakeWorkers;
  if (typeof Worker !== 'function') { bakeBroken = true; return null; }
  const n = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  try {
    bakeWorkers = Array.from({ length: n }, () => new Worker(new URL('./colourBake.worker.ts', import.meta.url), { type: 'module' }));
  } catch { bakeBroken = true; bakeWorkers = null; return null; }
  const dither = copyPixelDither();
  for (const w of bakeWorkers) {
    w.postMessage({ dither });
    w.onmessage = (e: MessageEvent) => { bakeLoad.set(w, Math.max(0, (bakeLoad.get(w) ?? 0) - 1)); const cb = bakeWaiting.get(e.data.id); bakeWaiting.delete(e.data.id); cb?.(e.data.tex ?? null); };
    w.onerror = () => { bakeBroken = true; for (const cb of bakeWaiting.values()) cb(null); bakeWaiting.clear(); };
  }
  return bakeWorkers;
}
/** 收掉背景烤色彩表的執行緒（離開拼圖時；閒著也佔記憶體） */
export function releaseColourBakers(): void {
  const p = bakeWorkers; bakeWorkers = null; bakeLoad = new Map();
  for (const cb of bakeWaiting.values()) cb(null);
  bakeWaiting.clear();
  p?.forEach(w => { try { w.terminate(); } catch { /* 已經收掉了 */ } });
}
/** 預熱背景烤色彩表的執行緒：先把程式跑熱（iPhone 的引擎一開始是直譯在跑，同一段跑過很多次才會變快），
 *  第一次拖「全部照片」的滑桿就是正常速度。結果丟掉、不進快取 */
export function warmColourBakers(): void {
  const pool = colourBakePool();
  if (!pool) return;
  const keys = ['exposure', 'contrast', 'brightness', 'highlights', 'shadows', 'whites', 'blacks', 'temp', 'tint', 'sat', 'vib'];
  pool.forEach((w, wi) => {
    /* 先跑幾次「每一種調整都開著」：引擎是照跑過的路編譯的，之後第一次碰到沒跑過的那段（色溫、HSL、曲線）會退回慢的重編，
       12/30 實機量到一顆 20～30 毫秒（平常 5～8），算好時已經過時被丟掉，拖動時照片就少更新幾次 */
    for (let i = 0; i < 10; i++) {
      const id = -(++bakeId), v = 8 + i * 5 + wi, s = i % 2 ? 1 : -1, params: any = toParams({ exposure: v * s, contrast: v, brightness: -v * s, highlights: v, shadows: -v, whites: v, blacks: v, temp: v * s, tint: -v * s, sat: v * s, vib: v * s } as any);
      params.hsl = params.hsl.map((_: any, k: number) => ({ h: v * s - k, s: k * 6 - 20, l: 10 - k * 3 }));
      if (i % 3 === 0) params.temp = params.tint = 0;
      bakeWaiting.set(id, () => {});
      giveBake(w, { id, params, film: null, filmSize: 0, curves: IDENTITY_CURVE_LUTS, reuseTonePermutations: true });
    }
    for (let i = 0; i < 14; i++) {
      const id = -(++bakeId);
      const fx: any = { [keys[(i + wi) % keys.length]]: i % 2 ? 40 : -40, exposure: (i * 7) % 50 };
      bakeWaiting.set(id, () => {});
      const params = toParams(fx);
      if (i % 4 === 3) params.hsl = params.hsl.map((h, k) => k === (i + wi) % 8 ? { h: 10, s: i % 8 === 3 ? 30 : -30, l: 10 } : h);   // HSL 那段也要跑熱
      giveBake(w, { id, params, film: null, filmSize: 0, curves: IDENTITY_CURVE_LUTS, reuseTonePermutations: i < 3 });
    }
  });
}
/** 這組 fx 要的色彩表是不是都已經烤好在快取裡（拖滑桿時：沒烤好就先顯示上一格，交給背景執行緒烤，主執行緒不烤） */
export function coloursBaked(fx: PhotoFx): boolean {
  if (!fx || (!getLoadedLut(fx.lut) && ADJUST_KEYS.every(([k]) => !fx[k]))) return true;
  const lut = getLoadedLut(fx.lut), amount = (fx.lutAmount ?? 100) / 100, colorKey = colorKeyOf(fx);
  const want: [Uint8ClampedArray | null, number][] = [[lut ? lut.data : null, lut ? lut.size : 0]];
  if (lut && amount < 1) want.push([null, 0]);
  return want.every(([film, filmSize]) => colorBakeCache.has(colorKey + '|' + (film ? srcToken(film) : 'none') + '|' + filmSize));
}
/** 這些 fx 要用到、快取裡還沒有的色彩表，交給背景執行緒同時烤好放進快取。
 *  回傳 false＝背景執行緒用不了（呼叫端照舊在主執行緒烤）。烤失敗的那幾張畫的時候會在主執行緒補烤，不會壞 */
export function prebakeColours(list: PhotoFx[], reuseTonePermutations = false): Promise<boolean> {
  const jobs = new Map<string, { p: EditorParams; film: Uint8ClampedArray | null; filmSize: number }>();
  for (const fx of list) {
    if (!fx || (!getLoadedLut(fx.lut) && ADJUST_KEYS.every(([k]) => !fx[k]))) continue;
    const p = toParams(fx), lut = getLoadedLut(fx.lut), amount = (fx.lutAmount ?? 100) / 100, colorKey = colorKeyOf(fx);
    const want: [Uint8ClampedArray | null, number][] = [[lut ? lut.data : null, lut ? lut.size : 0]];
    if (lut && amount < 1) want.push([null, 0]);
    for (const [film, filmSize] of want) {
      const key = colorKey + '|' + (film ? srcToken(film) : 'none') + '|' + filmSize;
      if (!colorBakeCache.has(key) && !jobs.has(key)) jobs.set(key, { p, film, filmSize });
    }
  }
  if (!jobs.size) return Promise.resolve(true);
  if (jobs.size > COLOR_BAKE_MAX) return Promise.resolve(false);
  const pool = colourBakePool();
  if (!pool) return Promise.resolve(false);
  const waits: Promise<void>[] = [];
  for (const [key, job] of jobs) {
    let wait = bakeInFlight.get(key);
    if (!wait) {
      const id = ++bakeId, worker = leastBusy(pool);
      wait = new Promise<void>(resolve => {
        const timer = setTimeout(() => { bakeWaiting.delete(id); resolve(); }, 2000);
        bakeWaiting.set(id, tex => {
          clearTimeout(timer);
          if (tex) { colorBakeCache.set(key, tex); while (colorBakeCache.size > COLOR_BAKE_MAX) colorBakeCache.delete(colorBakeCache.keys().next().value!); }
          resolve();
        });
        giveBake(worker, { id, params: job.p, film: job.film, filmSize: job.filmSize, curves: IDENTITY_CURVE_LUTS, reuseTonePermutations });
      }).finally(() => { bakeInFlight.delete(key); });
      bakeInFlight.set(key, wait);
    }
    waits.push(wait);
  }
  return Promise.all(waits).then(() => true);
}

/** 12/21 第三輪：修圖預覽拖滑桿中，原生每格要一顆新色表（編輯器參數、33³）。主執行緒烤一顆實測 4～34ms（調節多時一格就超過），
 *  改交給同一組背景執行緒：同一支 processPixels、同一張抖色表、同樣的長條排法，結果逐位元一樣。用不了回 null（呼叫端改在主執行緒烤） */
export function bakeEditorCubeAsync(params: EditorParams, film: Uint8ClampedArray | null, filmSize: number,
  curves: { rgb: Uint8Array; r: Uint8Array; g: Uint8Array; b: Uint8Array }): Promise<Uint8Array | null> | null {
  const pool = colourBakePool();
  if (!pool) return null;
  const id = ++bakeId, worker = leastBusy(pool);
  return new Promise<Uint8Array | null>(resolve => {
    const timer = setTimeout(() => { bakeWaiting.delete(id); resolve(null); }, 1500);
    bakeWaiting.set(id, tex => { clearTimeout(timer); resolve(tex); });
    try { giveBake(worker, { id, params, film, filmSize, curves, reuseTonePermutations: true }); } catch { clearTimeout(timer); bakeWaiting.delete(id); resolve(null); }
  });
}

/** 12/8：bakePhotoFxLut（33³）交給背景執行緒烤 —— 同一支 processPixels、同一組參數與抖色表、同樣的濾鏡強度混法，結果逐位元一樣。
 *  拖滑桿時原生照片層用它：主執行緒不烤（實機一格 10～21ms），烤好再重畫。背景執行緒用不了回 null（呼叫端改在主執行緒烤） */
export function bakePhotoFxLutAsync(fx?: PhotoFx): Promise<{ tex: Uint8Array; size: number } | null> {
  if (!fx || !hasPhotoFx(fx)) return Promise.resolve(null);
  const pool = colourBakePool();
  if (!pool) return Promise.resolve(null);
  const p = toParams(fx), film = getLoadedLut(fx.lut), amt = (fx.lutAmount ?? 100) / 100;
  const one = (f: LutData | null) => new Promise<Uint8Array | null>(resolve => {
    const id = ++bakeId, worker = leastBusy(pool);
    const timer = setTimeout(() => { bakeWaiting.delete(id); resolve(null); }, 3000);
    bakeWaiting.set(id, tex => { clearTimeout(timer); resolve(tex && tex.length === 33 * 33 * 33 * 4 ? tex : null); });
    giveBake(worker, { id, params: p, film: f ? f.data : null, filmSize: f ? f.size : 0, curves: IDENTITY_CURVE_LUTS });
  });
  if (!film || amt >= 1) return one(film).then(t => t ? { tex: t, size: 33 } : null);
  return Promise.all([one(film), one(null)]).then(([a, b]) => {
    if (!a || !b) return null;
    const mixed = new Uint8ClampedArray(a.length);
    for (let i = 0; i < a.length; i++) mixed[i] = b[i] + (a[i] - b[i]) * amt;
    return { tex: new Uint8Array(mixed.buffer), size: 33 };
  });
}

const toParams = (fx: PhotoFx): EditorParams => ({
  ...DEFAULT_PARAMS,
  brightness: fx.brightness || 0,
  exposure: fx.exposure || 0,
  contrast: fx.contrast || 0,
  highlights: fx.highlights || 0,
  shadows: fx.shadows || 0,
  whites: fx.whites || 0,
  blacks: fx.blacks || 0,
  temp: fx.temp || 0,
  tint: fx.tint || 0,
  sat: fx.sat || 0,
  vib: fx.vib || 0,
  lutAmount: fx.lutAmount ?? 100,
});
export const photoFxParams = toParams;

/**
 * 把「這一組調整的整條顏色鏈」烤成一顆 33³ 查色表，交給 GPU 用。
 *
 * 為什麼要獨立出這一支：影片。
 * ────────────────────────────────────────────────────────────────
 * applyPhotoFx 的第一個動作是 `drawImage(來源, …)` 把來源畫進 2D 畫布。
 * 來源是圖片時那是一次性的；來源是**影片**時，那是每一格都要付的錢，
 * 而且貴得離譜 —— 實測一段 1080p 的影片，光是這一個 drawImage 就要 20.9ms
 * （手機等級的 CPU），一秒 30 格根本不可能。
 *
 * 但這裡有個關鍵：整條顏色鏈是純粹的 RGB→RGB 函數（見 lutBake 的說明），
 * 所以它可以整條收進一顆表。表烤好之後，影片那一格根本不需要進 CPU ——
 * 直接把影格上成 GPU 材質、查一次表就畫完了（實測 4.9ms，而且不佔主執行緒）。
 *
 * 顏色從哪裡來：**還是 processPixels 那一份 CPU 程式碼**，一行都沒有重寫。
 * 這一支只是餵它 33³ 個格點而已，所以影片跟照片套同一顆濾鏡，顏色是同一個。
 *
 * lutAmount（濾鏡強度）也直接烤進去：兩顆表本身就是純查表函數，
 * 「先各查一次再按比例混」跟「先把兩顆表按比例混再查一次」結果完全一樣，
 * 所以這裡混表、只留一顆，GPU 那邊就只要一個 draw call。
 *
 * ── size：拖滑桿時要用小一點的表 ──────────────────────────────────
 * 烤一顆 33³ 的表要跑 35937 個格點過整條像素管線 —— 實測在「手機等級」
 * 的 CPU 上是 **8～11 毫秒**（挑了濾鏡而強度又不是 100 時要烤兩顆，×2）。
 * 而拖滑桿時每一個影格都會換一次數值，也就是每一格都要付這筆錢，
 * 一秒 30 格就吃掉三分之一條主執行緒 —— 那正是「影片的調整滑桿很卡」。
 *
 * 17³ 只有 4913 個格點（33³ 的 13.7%），烤起來一點三毫秒左右。
 * 三線性內插之下 17³ 與 33³ 肉眼幾乎分不出來（很多專業軟體出的表就是 17³），
 * 所以呼叫端的做法是：**手指在動的時候用 17³，手一停再補一顆 33³**。
 * 停下來之後看到的、以及匯出的，永遠是完整的那一顆。
 *
 * @returns 給 sampler3D 用的 RGBA8 資料與邊長；沒有任何顏色調整時回 null
 *          （呼叫端看到 null 就知道「原樣顯示就好」，連查表都不必）。
 */
export function bakePhotoFxLut(fx?: PhotoFx, size = 33): { tex: Uint8Array; size: number } | null {
  if (!fx || !hasPhotoFx(fx)) return null;
  const n = Math.max(9, Math.min(65, Math.round(size)));
  const p = toParams(fx);
  const film = getLoadedLut(fx.lut);
  const amt = (fx.lutAmount ?? 100) / 100;
  const baseLut = new Uint8Array(256);
  generateBaseCorrectionLut(p.exposure, p.contrast, p.brightness, baseLut);
  const bake = (f: LutData | null) => bakeColorLut(
    (a, d, ww, hh) => processPixels(
      a, d, ww, hh, p, f ? f.data : null, f ? f.size : 0, baseLut, null, false, IDENTITY_CURVE_LUTS,
    ),
    n,
  );
  const withFilm = bake(film);
  /* 強度 100% 或根本沒挑濾鏡：一顆表就夠 */
  if (!film || amt >= 1) return { tex: bakedToTexture(withFilm), size: n };
  /* 這裡的混合方式**刻意跟 applyPhotoFx 一模一樣**（那是照片與匯出走的路）。
     兩邊用同一種算法，影片跟照片、預覽跟成品才會是同一個顏色 ——
     這一段看起來可以合併成一次，但那會讓濾鏡的濃淡跟現有成品對不上。 */
  const noFilm = bake(null);
  const a = withFilm.data, b = noFilm.data;
  const mixed = new Uint8ClampedArray(a.length);
  for (let i = 0; i < a.length; i++) mixed[i] = b[i] + (a[i] - b[i]) * amt;
  return { tex: bakedToTexture({ size: n, data: mixed }), size: n };
}

/* 「原圖＋光」那張，跟著輸出畫布（沒有的話跟著來源）各留一張。
   同一張來源、同一組發光參數就直接重用 —— 調色、換濾鏡時光不重算。
   內容一換就給它新的來源編號，下游以來源編號為鍵的快取（像素、GPU 貼圖）
   自然失效，不會拿到舊的那張。 */
const glowedSources = new WeakMap<object, { key: string; canvas: HTMLCanvasElement }>();
/** 這些畫布是 glowedSource 畫出來的（不透明、sRGB），可以直接上傳成貼圖 */
const glowedCanvases = new WeakSet<object>();
/* 算光的那一趟大家共用一張工作畫布（也就共用一組 GPU context），
   算好就複製到各自那張 —— 不會因為照片多就多開 context。 */
let glowWork: HTMLCanvasElement | null = null;
/* 這張共用工作畫布連同它的特效管線（光學圖層、特效表面）都是原尺寸，以前一直留著、離開工具也不放（本機重現約 60MB）。
   閒置 8 秒就縮掉：只縮畫布和大暫存，GPU 環境和編譯好的著色器都留著，下次用會長回原尺寸、不用重新編譯。
   每次用完結果都已經複製到各自的畫布上，縮掉它不影響任何畫面 */
let glowIdleTimer = 0;
function scheduleGlowWorkIdle() {
  if (typeof window === 'undefined') return;
  window.clearTimeout(glowIdleTimer);
  glowIdleTimer = window.setTimeout(() => { if (glowWork) compactKeepingContexts(glowWork); }, 8000);
}
/** 離開工具時呼叫：共用工作畫布不等 8 秒，立刻縮掉 */
export function releaseIdlePhotoFxWork() {
  if (typeof window !== 'undefined') window.clearTimeout(glowIdleTimer);
  if (glowWork) compactKeepingContexts(glowWork);
  /* 顆粒圖層（每張最多原尺寸，最多三張）離開工具後就沒人用了：之前會一直留著（本機實測回主頁後還佔 28MB），
     要用時 noiseLayerFor 會再做一張，成品一樣 */
  for (const c of noiseLayers.values()) c.width = c.height = 1;
  noiseLayers.clear();
}
/** 把某張輸出畫布底下的原尺寸暫存縮成 1×1，但保留 GPU 環境與著色器（換回來不必重新編譯） */
function compactKeepingContexts(out: HTMLCanvasElement) {
  const optical = opticalInputs.get(out);
  if (optical) {
    optical.source.width = optical.source.height = 1; optical.key = '';
    if (optical.canvas && !optical.canvas.isConnected) { invalidateFxSurface(optical.canvas); optical.canvas.width = optical.canvas.height = 1; }
  }
  const retained = effectInputs.get(out);
  if (retained && !retained.surface.isConnected) { compactFxSurface(retained.surface); retained.source.width = retained.source.height = 1; retained.colourInput = undefined; retained.rawKey = undefined; retained.key = ''; }
  if (!out.isConnected) out.width = out.height = 1;
}
let lastFxCrumb='';
function glowedSource(source: CanvasImageSource, w: number, h: number, fx: PhotoFx,
  opts?: { cacheSource?: boolean; gpuSurface?: boolean; out?: HTMLCanvasElement }): HTMLCanvasElement | null {
  const owner = (opts?.out || source) as object;
  let rec = glowedSources.get(owner);
  if (!rec) { rec = { key: '', canvas: document.createElement('canvas') }; glowedSources.set(owner, rec); glowedCanvases.add(rec.canvas); }
  // 來源會變（影片）的時候不能沿用
  const key = opts?.cacheSource ? `${srcToken(source)}|${w}x${h}|${glowSig(fx)}` : '';
  /* GPU 預覽：先不畫，交給顏色那一段在 GPU 上直接算（見 surfaceColourImage）。
     有哪一條路真的要讀這張的像素，會先 realizeGlow 照原本的方式補畫。 */
  const defer = !!key && !!opts?.gpuSurface && singleGlowKind(fx);
  if (key && rec.key === key) { if (!defer) realizeGlow(rec.canvas); return rec.canvas; }
  if (defer) {
    stabilityCrumb(`加光（GPU 延後）${w}×${h}`,true);
    rec.key = key;
    if (rec.canvas.width !== w || rec.canvas.height !== h) { rec.canvas.width = w; rec.canvas.height = h; }
    pendingGlows.set(rec.canvas, { source, w, h, fx, opts });
    srcIds.delete(rec.canvas);
    return rec.canvas;
  }
  pendingGlows.delete(rec.canvas);
  rec.key = '';
  stabilityCrumb(`先在原圖加光 ${w}×${h}`,true);
  const c = rec.canvas;
  glowWork ||= document.createElement('canvas');
  const r = applyPhotoFxRaw(source, w, h, pickGlow(fx) as PhotoFx, { cacheSource: opts?.cacheSource, gpuSurface: opts?.gpuSurface, out: glowWork });
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d');
  if (!x) return null;
  x.globalCompositeOperation = 'copy'; x.drawImage(r, 0, 0, w, h); x.globalCompositeOperation = 'source-over';
  scheduleGlowWorkIdle();
  srcIds.delete(c);
  rec.key = key;
  return c;
}

/**
 * 把調整套到來源圖上，回傳一張畫好的 canvas。
 * w / h 是要輸出的像素大小（呼叫端自己決定預覽用小張、匯出用大張）。
 */
/* 去背（有透明像素）的圖片：濾鏡、調節、特效的著色器大多把透明度寫成 1，
   透明的地方算完會變成一整塊黑。這裡在出口統一補回來 —— 結果再用原圖的透明度裁一次
   （destination-in）。只看「圖片」來源（<img>／ImageBitmap），畫布來源內容會變、
   通常是呼叫端自己合成的，不在這裡判斷。沒有透明像素的照片一個步驟都不會多。 */
const alphaOfSource = new WeakMap<object, boolean>();
export function sourceHasAlpha(source: CanvasImageSource): boolean {
  const isImg = typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement;
  const isBmp = typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap;
  if (!isImg && !isBmp) return false;
  const known = alphaOfSource.get(source as object);
  if (known !== undefined) return known;
  const sw = isImg ? (source as HTMLImageElement).naturalWidth : (source as ImageBitmap).width;
  const sh = isImg ? (source as HTMLImageElement).naturalHeight : (source as ImageBitmap).height;
  if (!sw || !sh) return false;            // 還沒解碼：先不記，下次再看
  let has = false;
  try {
    const k = Math.min(1, 128 / Math.max(sw, sh));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g) {
      g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      /* 去背圖一定同時有「不透明」和「透明」的像素。整張畫出來一個不透明像素都沒有＝
         圖還沒解碼完（iPhone 第一次畫超大圖，例如 RAW 沖出來的 2400 萬像素以上，會先畫成一片透明），
         不是去背圖：這次當不透明、不記結果，下次再看。以前會把 RAW 誤判成去背圖並永久記住，
         跨頁拼圖的編輯面板就少了特效、造型只剩描邊／發光。 */
      let opaque = false, clear = false;
      for (let i = 3; i < d.length; i += 4) { if (d[i] === 255) opaque = true; else clear = true; if (opaque && clear) break; }
      if (!opaque) { c.width = c.height = 0; return false; }
      has = clear;
    }
    c.width = c.height = 0;
  } catch { has = false; }
  alphaOfSource.set(source as object, has);
  return has;
}
const alphaFixOf = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();
function restoreSourceAlpha(r: HTMLCanvasElement, source: CanvasImageSource): HTMLCanvasElement {
  let g = r.getContext('2d');
  let out = r;
  if (!g) {
    /* 結果是 GPU（WebGL）那張：不能在上面做 2D 合成，抄一張 2D 的再裁 */
    out = alphaFixOf.get(r) || document.createElement('canvas');
    alphaFixOf.set(r, out);
    if (out.width !== r.width || out.height !== r.height) { out.width = r.width; out.height = r.height; }
    g = out.getContext('2d');
    if (!g) return r;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.drawImage(r, 0, 0);
  }
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, out.width, out.height);
  g.restore();
  return out;
}

export function applyPhotoFx(
  source: CanvasImageSource, w: number, h: number, fx: PhotoFx,
  opts?: Parameters<typeof applyPhotoFxRaw>[4],
): HTMLCanvasElement {
  if (opts?.out) touchPipe(opts.out);
  const pf = (globalThis as any).__abaiFxProf as { n: number; ms: number; px: number } | undefined, pt = pf ? performance.now() : 0;
  const r = applyPhotoFxRaw(source, w, h, fx, opts);
  if (pf) { pf.n++; pf.ms += performance.now() - pt; pf.px += w * h; }
  if (opts?.out) { const op = opticalInputs.get(opts.out); pipeKind.set(opts.out, op && op.canvas === r ? 'optical' : 'effect'); }
  if (!sourceHasAlpha(source)) return r;
  /* 結果在 GPU 上、而且沒有特效（只有濾鏡／調節）：顏色著色器本來就保留原圖的透明度
     （utils/lutGpu 寫的是 src.a），不必再抄一份 —— 抄 GPU 那張在 iPhone 上等於整張讀回，
     就是拖調節滑桿卡的原因。2D 的結果直接在原地裁，成本很小。 */
  if (!r.getContext('2d') && !hasActiveFx(fx)) return r;
  return restoreSourceAlpha(r, source);
}

function applyPhotoFxRaw(
  source: CanvasImageSource,
  w: number,
  h: number,
  fx: PhotoFx,
  /** cacheSource：來源是固定不變的圖，像素可以留著重用。
   *  fast：手指還在滑桿上的那幾格，顏色鏈用最近鄰取樣（跟編輯頁互動時同一招）。
   *        手一停呼叫端會用 fast=false 重算一張，停下來看到的、匯出的都是完整版。
   *  out：畫在呼叫端給的這張畫布上，不要每次都開一張新的。
   *       來源是影片的時候一秒要跑幾十次，每次開一張幾百萬像素的畫布，
   *       手機的畫布記憶體幾秒就會被系統收走（＝閃退回主畫面）。
   *       尺寸一樣就直接沿用，連 width 都不重設（重設等於重新配置一次）。 */
  opts?: { cacheSource?: boolean; fast?: boolean; out?: HTMLCanvasElement; preferSeparableCpu?: boolean; gpuSurface?: boolean; scene?: FxScene;
    /** 拼圖照片格：只有顏色時跟其他照片共用一個 GPU context（結果留在 out 這張 2D 畫布上） */
    sharedColour?: boolean;
    /** 內部用：這一趟的來源已經是「原圖＋光」 */
    afterGlow?: boolean;
    /** 只有顏色、要畫進 scene：在效果表面自己的 context 裡算顏色、直接合成進場景（同上面那條） */
    sceneColour?: boolean;
    /** 手指還在滑桿上的即時預覽：濾鏡強度改用「兩端色表在著色器裡混合」（跟編輯器、拼圖照片格的即時路線同一套），
     *  不必每一格在 CPU 上重烤兩張色表、畫兩次再用 2D 疊一次。放手後呼叫端會用一般路線正式重畫一次 */
    liveStrength?: boolean;
    partialColourKey?: string;
    onColourTiming?: (phases: number[]) => void;
    onPartialColour?: () => void },
): HTMLCanvasElement {
  // 還沒畫出來的「原圖＋光」被當成一般來源（不是發光那一趟）：先照原本的方式畫出來
  if (!opts?.afterGlow) realizeGlow(source);
  const out = opts?.out || trackAnonOut(document.createElement('canvas'));
  const oW = Math.max(1, Math.round(w)), oH = Math.max(1, Math.round(h));
  /* 尺寸沒變就一個字都不要寫 —— 寫 width 等於重新配置一張畫布，
     那正是「來源是影片」時每一格都會發生、又完全不必要的那一次配置。 */
  const resized = out.width !== oW || out.height !== oH;
  if (resized) { out.width = oW; out.height = oH; }
  /* 發光類在原圖上算（見 utils/glowFx.ts）：先做一張「原圖＋光」，濾鏡、調節與
     其他特效再套在那張上。只有發光、沒有別的時，兩種順序本來就一樣，照舊一趟。 */
  /* 這張照片之前套過發光類（柔光／光暈／曝光溢出…），現在換成別的：那張原尺寸的「原圖＋光」用不到了，先縮掉
     （換回來會依鍵值重畫）。不縮的話連按特效時每張照片都多留一張原尺寸，四張照片就多 50MB 以上 */
  if (!opts?.afterGlow && opts?.out && !hasGlow(fx)) {
    const idleGlow = glowedSources.get(opts.out);
    if (idleGlow && idleGlow.canvas.width > 1 && !idleGlow.canvas.isConnected) {
      pendingGlows.delete(idleGlow.canvas); idleGlow.canvas.width = idleGlow.canvas.height = 1; idleGlow.key = '';
    }
  }
  if (hasGlow(fx) && hasPhotoFx(stripGlow(fx))) {
    const glowed = glowedSource(source, oW, oH, fx, opts);
    if (glowed) return applyPhotoFxRaw(glowed, oW, oH, stripGlow(fx), { ...opts, afterGlow: true });
  }
  /* 「原圖＋光」之後只剩顏色、又要畫進場景（拼圖編輯底圖）：顏色在效果表面自己的
     GPU context 裡算，直接合成進場景 —— 跟只有顏色的照片走的那條一樣，不經過 2D。 */
  const fxl = fx as any;
  if ((opts?.afterGlow || opts?.sceneColour && !fx.soft && !fx.fringeIntensity) && opts.scene && opts.gpuSurface && opts.cacheSource && !hasActiveFx(fx) && !fxl.fxLowfi
    && ![fx.blur, fx.colorNoise, fx.vignette, fx.leakOpacity].some(Boolean)) {
    const record: EffectInput = inputRecord(out);
    const image = surfaceColourImage(record.surface, source, oW, oH, fx, true);
    const gl = image ? surfaceGl(record.surface) : null;
    if (image && gl) {
      const sc = opts.scene;
      if (record.surface.width !== sc.black.width) record.surface.width = sc.black.width;
      if (record.surface.height !== sc.black.height) record.surface.height = sc.black.height;
      invalidateFxSurface(record.surface);
      if (composeFxScene(gl, image.texture, sc)) {
        record.key = ''; record.viaImage = true; record.colourInput = undefined; record.rawKey = undefined;
        effectInputs.set(out, record);
        return record.surface;
      }
    }
  }
  // 一種光學特效（柔光／光暈／漏光／朦朧），或只有噪點＋暗角（simple）
  if(opts?.gpuSurface&&opts.cacheSource&&!hasActiveFx(fx)&&((n:number,simple:boolean)=>n===1&&!simple||!n&&simple)([fx.soft,fx.fringeIntensity,fx.leakOpacity,fx.blur].filter(Boolean).length,!!(fx.colorNoise||fx.vignette))){
    const kind=fx.soft?'soft':fx.fringeIntensity?'halo':fx.leakOpacity?'leak':fx.blur?'blur':'simple';
    // 光學類別共用一個來源和一個 context。目前的種類屬於繪製鍵，「不」屬於配置鍵：
    // 不然切換柔光、光暈、漏光時每次都要釋放、重新編譯整個 WebGL 繪製
    const baseFx=Object.fromEntries(Object.entries(fx).filter(([k])=>!opticalKeys.has(k))) as PhotoFx;
    const sourceKey=effectInputKey(source,oW,oH,baseFx);
    const key=sourceKey+'|'+kind;
    let optical=opticalInputs.get(out);
    if(!optical||optical.layer.lost){
      if(optical){optical.layer.dispose();releasePhotoFxSurface(optical.source);optical.source.width=optical.source.height=1;}
      {stabilityCrumb(`新建光學圖層 ${w}×${h}`,true);trimIdlePipes(out);const lc=opticalSurface();optical={key:'',source:document.createElement('canvas'),layer:new HalationLayer(lc),canvas:lc};}opticalInputs.set(out,optical);
    }
    /* 色彩階段放在圖層自己的 GPU context：圖層把色彩結果當貼圖讀（見 surfaceColourImage）。
       不然每種色彩狀態把結果畫進 optical.source 一次 */
    const plainColour=!getLoadedLut(baseFx.lut)&&ADJUST_KEYS.every(([k])=>!baseFx[k]);
    const image=!plainColour&&optical.canvas?surfaceColourImage(optical.canvas,source,oW,oH,baseFx,!!opts?.liveStrength):null;
    if(image)optical.key='';
    else if(optical.key!==sourceKey){
      applyPhotoFxRaw(source,oW,oH,baseFx,{cacheSource:true,out:optical.source,gpuSurface:true});
      optical.key=sourceKey;
    }
    /* 這張照片之前用過一般特效（另一套 GPU 管線、原尺寸貼圖）：現在換成光學特效，那一套用不到了，
       先把它的大貼圖和暫存畫布縮掉（保留 context 和編譯好的著色器，換回來不用重新編譯）。
       不縮的話連按幾個特效後每張照片同時佔著兩套原尺寸管線 —— 專業測試「連按特效」到柔光就被 iOS 關掉 */
    const idle=effectInputs.get(out);
    if(idle&&!idle.surface.isConnected&&idle.surface.width>1){compactFxSurface(idle.surface);idle.source.width=idle.source.height=1;idle.colourInput=undefined;idle.rawKey=undefined;idle.key='';}
    const layer=optical.layer;
    if(key!==lastFxCrumb){lastFxCrumb=key;stabilityCrumb(`光學特效 ${kind} ${oW}×${oH}｜由 ${(new Error().stack||'').split('\n').slice(2,6).map(l=>l.replace(/^.*\/assets\//,'').replace(/\)$/,'')).join('←')}`,true);}
    layer.releaseUnusedFor(kind);
    layer.setScene(opts.scene);const p={...toParams(fx),...fx},ctx=optical.source.getContext('2d')!;
    layer.sourceImage=image;
    let result:HTMLCanvasElement|null=null;
    try{
      result=kind==='soft'?layer.renderSoft(ctx,oW,oH,key,p,hslToRgb((fx.softColor||0)/100,1,.5)):
        kind==='halo'?layer.render(ctx,oW,oH,key,p,hslToRgb((fx.fringeHue??8)/360,.8,.35)):
        kind==='leak'?layer.renderLeak(ctx,oW,oH,key,p,hslToRgb((fx.leakHue??15)/360,1,.5)):
        kind==='blur'?layer.renderBlur(ctx,oW,oH,key,fx.blur!):layer.renderSimple(ctx,oW,oH,key,p,getNoisePattern(),fx.colorNoise?noiseLayerFor(oW,oH):null);
    }finally{layer.sourceImage=null;}
    /* 色彩結果直接當貼圖用（image）時，optical.source 這張原尺寸畫布用不到（顯示模式只讀貼圖）。
       之前這張照片沒調色、用過它的話會一直佔著原尺寸 —— 縮掉；key 已清空，之後又需要時會照鍵值重畫 */
    if(result&&image&&optical.source.width>1&&!optical.source.isConnected){optical.source.width=optical.source.height=1;optical.key='';}
    if(result)return result;
  }
  const residentEffects = !!opts?.gpuSurface && !!opts.cacheSource && hasActiveFx(fx);
  const inputKey = residentEffects ? effectInputKey(source, oW, oH, fx) : '';
  const retained = residentEffects ? effectInputs.get(out) : undefined;
  /* 反過來：換成一般特效時，光學特效那張原尺寸的來源畫布用不到了，先縮掉（下次用到會依鍵值重畫） */
  const idleOptical = residentEffects && out ? opticalInputs.get(out) : undefined;
  if (idleOptical && idleOptical.source.width > 1 && !idleOptical.source.isConnected) { idleOptical.source.width = idleOptical.source.height = 1; idleOptical.key = ''; }
  /* 光學圖層自己那張原尺寸畫布也縮掉（保留 context 和編譯好的著色器，換回光學特效時會長回原尺寸、不用重新編譯） */
  if (idleOptical?.canvas && idleOptical.canvas.width > 1 && !idleOptical.canvas.isConnected) { invalidateFxSurface(idleOptical.canvas); idleOptical.canvas.width = idleOptical.canvas.height = 1; idleOptical.layer.shrinkTextures(); }
  if (retained?.key === inputKey && !retained.viaImage) {
    const result = applyGlEffects(retained.source.getContext('2d')!, oW, oH, fx, inputKey, retained.surface, false, opts?.scene,retained.colourInput);
    if (result) return result;
  }
  // 濾鏡加空間特效時，不要每次調強度都 GPU → CPU 畫布 → GPU 跑一趟。來源和 LUT 留在特效的 context 裡
  const residentFilm=opts?.scene&&residentEffects?getLoadedLut(fx.lut):null;
  if(residentFilm&&![fx.soft,fx.fringeIntensity,fx.leakOpacity,fx.blur,fx.colorNoise,fx.vignette].some(Boolean)&&toParams(fx).hsl.every(b=>!b.h&&!b.s&&!b.l)){
    const started=import.meta.env.DEV?performance.now():0;
    const record:EffectInput=retained||inputRecord(out);
    const rawKey=`${srcToken(source)}|${oW}x${oH}`,params={...toParams(fx),lutAmount:100},base=new Uint8Array(256);
    generateBaseCorrectionLut(params.exposure,params.contrast,params.brightness,base);
    const pairKey=JSON.stringify(params)+'|'+srcToken(residentFilm.data);
    let pair=lruGet(strengthPairCache,pairKey);
    if(!pair){const bake=(film:Uint8ClampedArray|null)=>bakedToTexture(bakeColorLut((a,d,ww,hh)=>processPixels(a,d,ww,hh,params,film,film?residentFilm.size:0,base,null,false,IDENTITY_CURVE_LUTS),33));pair={full:bake(residentFilm.data),plain:bake(null)};strengthPairCache.set(pairKey,pair);while(strengthPairCache.size>STRENGTH_PAIR_MAX)strengthPairCache.delete(strengthPairCache.keys().next().value!);}
    if(record.rawKey!==rawKey){realizeGlow(source);record.source.width=oW;record.source.height=oH;{const rg=record.source.getContext('2d')!;rg.imageSmoothingQuality='high';rg.drawImage(source,0,0,oW,oH);}record.rawKey=rawKey;}
    record.colourInput={...pair,amount:((fx.lutAmount??100)/100)**2,sourceKey:rawKey};record.key=inputKey;record.viaImage=false;effectInputs.set(out,record);
    const result=applyGlEffects(record.source.getContext('2d')!,oW,oH,fx,inputKey,record.surface,false,opts!.scene,record.colourInput);
    if(result){if(import.meta.env.DEV)result.dataset.colourFxTiming=JSON.stringify({total:performance.now()-started,phases:result.dataset.fxPhases});return result;}
  }
  // 色彩階段放在特效畫布自己的 context 裡（見 surfaceColourImage）
  const colourOnly=!getLoadedLut(fx.lut)&&ADJUST_KEYS.every(([k])=>!fx[k]);
  if(residentEffects&&!colourOnly&&!(fx as any).fxLowfi&&![fx.soft,fx.fringeIntensity,fx.leakOpacity,fx.blur,fx.colorNoise,fx.vignette].some(Boolean)){
    const record:EffectInput=retained||inputRecord(out);
    const image=surfaceColourImage(record.surface,source,oW,oH,fx,!!opts?.scene||!!opts?.liveStrength);
    if(image){
      record.key=inputKey;record.viaImage=true;record.colourInput=undefined;record.rawKey=undefined;effectInputs.set(out,record);
      const result=applyGlEffects(record.source.getContext('2d')!,oW,oH,fx,inputKey,record.surface,false,opts?.scene,undefined,{image});
      if(result)return result;
      record.key='';record.viaImage=false;
    }
  }
  /* 只有調色（曝光、色溫、濾鏡…）、沒有任何特效，而且呼叫端要的是 GPU 畫面：
     顏色在效果表面自己的 GPU context 裡算，結果直接畫在那張 GPU 畫布上回傳 ——
     跟主頁編輯同一招（presentFxSource）。不走下面的 2D 路，不然每動一格都把 GPU
     的結果複製進 2D 畫布（iPhone 上是一次整張讀回）。 */
  /* 拼圖的照片格（sharedColour）：所有照片共用同一個 GPU context，每張照片的貼圖常駐在上面。
     顏色在 GPU 上算好，畫到共用畫布，再搬進這張照片自己的畫布（out）留著 ——
     同一格畫面裡下一張照片會覆寫共用畫布，所以每張的結果要各自留一份 */
  if(opts?.sharedColour&&opts.gpuSurface&&opts.cacheSource&&!opts.scene&&!colourOnly&&!hasActiveFx(fx)&&!(fx as any).fxLowfi
    &&![fx.soft,fx.fringeIntensity,fx.leakOpacity,fx.blur,fx.colorNoise,fx.vignette].some(Boolean)){
    /* 共用的 context 被系統收掉了（iOS 記憶體吃緊時會）：換一個新的，不要從此都走舊路 */
    if(sharedColourSurface){try{if(surfaceGl(sharedColourSurface)?.isContextLost()){surfaceGpus.delete(sharedColourSurface);sharedColourSurface.width=sharedColourSurface.height=1;sharedColourSurface=null;}}catch{sharedColourSurface=null;}}
    const surf=(sharedColourSurface ||= newSurface());
    const image=surfaceColourImage(surf,source,oW,oH,fx,false,true);
    const g2=image&&out.getContext('2d');
    if(image&&g2&&presentFxSource(g2,oW,oH,surf,image)){
      g2.setTransform(1,0,0,1,0,0);g2.globalAlpha=1;g2.globalCompositeOperation='copy';
      g2.drawImage(surf,0,0,oW,oH);g2.globalCompositeOperation='source-over';
      /* 這張照片以前自己開過的 GPU 管線（例如之前套過特效）：用不到了，收掉 */
      if(effectInputs.has(out)||opticalInputs.has(out))releasePhotoFxSurface(out);
      return out;
    }
  }
  if(opts?.gpuSurface&&opts.cacheSource&&!opts.scene&&!colourOnly&&!hasActiveFx(fx)&&!(fx as any).fxLowfi
    &&![fx.soft,fx.fringeIntensity,fx.leakOpacity,fx.blur,fx.colorNoise,fx.vignette].some(Boolean)){
    const record:EffectInput=retained||inputRecord(out);
    const photoPreview = !!opts.out && !opts.fast && !opts.liveStrength;
    const scissor = !!opts.partialColourKey && record.partialColourKey === opts.partialColourKey
      && record.surface.width === oW && record.surface.height === oH;
    const phases = opts.onColourTiming ? [] as number[] : undefined;
    const image=surfaceColourImage(record.surface,source,oW,oH,fx,!!opts?.liveStrength,false,scissor,phases,undefined,photoPreview);
    const presentStart = phases ? performance.now() : 0;
    if(image&&presentFxSource(record.source.getContext('2d')!,oW,oH,record.surface,image)){
      if (phases) opts.onColourTiming?.(phases.concat(performance.now() - presentStart));
      record.partialColourKey = opts.partialColourKey;
      if (image.dirty) opts.onPartialColour?.();
      record.key='';record.viaImage=true;record.colourInput=undefined;record.rawKey=undefined;effectInputs.set(out,record);
      return record.surface;
    }
    record.partialColourKey = undefined;
  }
  // 輸出用 CPU 畫布的話，每格滑桿都要把 GPU 結果搬回主記憶體。快取的照片來源只讀一次，
  // 即時輸出要留在 GPU 上；其他呼叫端維持原本的 CPU 行為
  realizeGlow(source);
  const ctx = out.getContext('2d', { willReadFrequently: !opts?.gpuSurface })!;
  /* 沿用上一輪那張畫布時，裡面的東西還在。下面的 drawImage 是「整張鋪滿」，
     不透明的來源會自己蓋掉，但去背的 PNG 會疊在舊的上面 —— 所以要先清乾淨。
     剛換過尺寸的畫布本來就是空的，那一趟就不必清。 */
  if (!resized && opts?.out) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, oW, oH);
  }
  const px = hasPhotoFx(fx);
  const ck = opts?.cacheSource ? `${srcToken(source)}|${out.width}x${out.height}` : '';
  const hit = ck ? srcPxCache.get(ck) : undefined;
  /* 有快取而且等一下整張都會被 putImageData 蓋掉，就連這一次 drawImage
     都可以省。沒有要跑管線時當然還是得把原圖畫上去。 */
  /* 「原圖＋光」那張會直接上傳給 GPU 顏色鏈，成品整張蓋掉這張畫布：先畫進來是白做的一次
     整張複製。真的要讀像素（退回 CPU）時才補畫。 */
  let deferredSource = !!px && !hit && !!opts?.afterGlow && glowedCanvases.has(source as object);
  ctx.imageSmoothingQuality = 'high';
  if ((!hit || !px) && !deferredSource) ctx.drawImage(source, 0, 0, out.width, out.height);
  const drawDeferred = () => { if (deferredSource) { deferredSource = false; ctx.drawImage(source, 0, 0, out.width, out.height); } };
  if (!px) return out;

  const p = toParams(fx);
  const lut = getLoadedLut(fx.lut);
  /* 像素改成「真的要用才讀」。走 GPU 而且貼圖已經在上面時，
     這兩行完全不會執行 —— 省掉每一格一次 getImageData ＋ 一次整份複製。 */
  let img: ImageData | null = null;
  let src: Uint8ClampedArray | null = null;
  const readPixels = () => {
    if (src) return src;
    if (hit) { src = hit.px; return src; }
    drawDeferred();
    img = ctx.getImageData(0, 0, out.width, out.height);
    src = new Uint8ClampedArray(img.data);
    if (ck) putSrcPx(ck, { px: src, scratch: null, plain: null });
    return src;
  };

  const baseLut = new Uint8Array(256);
  generateBaseCorrectionLut(p.exposure, p.contrast, p.brightness, baseLut);
  // 不改顏色時就是來源本身，包含原本的 alpha。只有空間特效時不能觸發多餘的 LUT 繪製或讀回
  const identityColour = !lut && ADJUST_KEYS.every(([k]) => !fx[k]);
  let gpuOk = identityColour;
  if (identityColour && hit) ctx.drawImage(source, 0, 0, out.width, out.height);
  if (identityColour) drawDeferred();

  /* 先試 GPU。這條路完全不需要把像素讀回來 ——
     後面的噪點、模糊、柔光全部在畫布上合成，沒有人要 dest 那份陣列。
     失敗就原封不動走下面的 CPU，成品一模一樣。 */
  /* 這裡本來也有一套校準（先各量一次 CPU 與 GPU、慢就退回）。拿掉了 ——
     軟體模擬的 GL 已經在 LutGpu.create() 就被擋掉，這裡不需要再猜一次；
     而只憑一次取樣下永久判斷，反而會在真手機上誤判成「不要用 GPU」。 */
  if (!identityColour) {
    const amt = (fx.lutAmount ?? 100) / 100;
    /* 來源鍵：來源物件的身分 ＋ 尺寸。不用「尺寸＋四個取樣點」，
       但取樣點得先把整張像素讀出來 —— 為了算一把鑰匙付一次全圖回讀，
       正是上面要省掉的那一步。改成給每個來源物件一個固定編號（WeakMap），
       同一張圖重畫時鑰匙一樣，貼圖就不必重傳。 */
    const k = `${srcToken(source)}|${out.width}x${out.height}`;
    const separable = !lut && !p.temp && !p.tint && !p.sat && !p.vib && !p.shadows && !p.highlights && !p.whites && !p.blacks;
    if (!(opts?.preferSeparableCpu && separable))
      gpuOk = !!gpuColorChain(ctx, readPixels, out.width, out.height, p, lut, amt, baseLut, k, colorKeyOf(fx),!!opts?.scene||!!opts?.liveStrength,
        source instanceof HTMLCanvasElement && (opts?.afterGlow || directSources.has(source)) ? source : undefined);
  }

  out.dataset.colorBackend = gpuOk ? 'gpu' : 'cpu';   // 專業測試要看走哪條路（正式版也記，只是一個標記）
  if (!gpuOk) {

  readPixels();
  /* processPixels 每一顆像素的四個位元組都會寫（含 alpha 固定 255），
     所以拿一張暫存的 ImageData 來寫，跟拿剛讀回來的那張寫，結果一樣。
     有來源快取時就借那張暫存的，省掉每一格一次一兩 MB 的配置。 */
  const rec = ck ? srcPxCache.get(ck) : undefined;
  if (!img) {
    const sc = rec?.scratch;
    if (sc && sc.width === out.width && sc.height === out.height) img = sc;
    else { img = ctx.createImageData(out.width, out.height); if (rec) rec.scratch = img; }
  } else if (rec && !rec.scratch) rec.scratch = img;
  const dest = img!.data;

  const nearest = !!opts?.fast;
  processPixels(
    src!, dest, out.width, out.height, p,
    lut ? lut.data : null, lut ? lut.size : 0,
    baseLut, null, nearest, IDENTITY_CURVE_LUTS,
  );

  // 濾鏡強度：跟原本沒上濾鏡的結果混合
  const amount = (fx.lutAmount ?? 100) / 100;
  if (lut && amount < 1) {
    let plain = rec?.plain && rec.plain.length === src!.length ? rec.plain : null;
    if (!plain) { plain = new Uint8ClampedArray(src!.length); if (rec) rec.plain = plain; }
    processPixels(
      src!, plain, out.width, out.height, p,
      null, 0, baseLut, null, nearest, IDENTITY_CURVE_LUTS,
    );
    const inv = 1 - amount;
    for (let i = 0; i < dest.length; i += 4) {
      dest[i] = plain[i] * inv + dest[i] * amount;
      dest[i + 1] = plain[i + 1] * inv + dest[i + 1] * amount;
      dest[i + 2] = plain[i + 2] * inv + dest[i + 2] * amount;
    }
  }
  ctx.putImageData(img!, 0, 0);
  }

  // 特效的半徑是以 1080 長邊為基準，換算到目前這張的大小
  const scale = Math.max(out.width, out.height) / 1080;
  const W = out.width, H = out.height;

  // 噪點：彩色雜訊圖樣用 overlay 疊上去（跟編輯同一張圖樣、同一個濃度）
  if (fx.colorNoise) {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = (fx.colorNoise / 100) * 0.63;
    const pat = ctx.createPattern(getNoisePattern(), 'repeat');
    if (pat) {
      ctx.scale(scale, scale);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, W / scale, H / scale);
    }
    ctx.restore();
  }

  // 模糊
  if (fx.blur) {
    ctx.save();
    ctx.globalAlpha = (fx.blur / 240) * 1.5;
    const procScale = Math.min(1, 800 / Math.max(W, H));
    const tw = Math.max(1, (W * procScale) | 0);
    const th = Math.max(1, (H * procScale) | 0);
    const temp = document.createElement('canvas');
    temp.width = tw; temp.height = th;
    const tCtx = temp.getContext('2d', { willReadFrequently: true })!;
    tCtx.drawImage(out, 0, 0, tw, th);
    const tData = tCtx.getImageData(0, 0, tw, th);
    fastBlur(tData, tw, th, (fx.blur / 6) * scale * procScale * 1.5, null);
    tCtx.putImageData(tData, 0, 0);
    ctx.drawImage(temp, 0, 0, W, H);
    ctx.restore();
  }

  // 柔光：把亮部挑出來模糊之後用 screen 疊回去（含擴散與色相，跟編輯同款）
  if (fx.soft) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const softColor = fx.softColor ?? 0;
    ctx.globalAlpha = (fx.soft / 100) * (softColor > 0 ? 3.0 : 1.5);
    const procScale = Math.min(1, 800 / Math.max(W, H));
    const mw = Math.max(1, (W * procScale) | 0);
    const mh = Math.max(1, (H * procScale) | 0);
    const mask = document.createElement('canvas');
    mask.width = mw; mask.height = mh;
    const mCtx = mask.getContext('2d', { willReadFrequently: true })!;
    mCtx.drawImage(out, 0, 0, mw, mh);
    const cur = mCtx.getImageData(0, 0, mw, mh).data;
    const glow = mCtx.createImageData(mw, mh);
    const gd = glow.data;
    const selection = selectHighlights(highlightHistogram(cur),100-(fx.softThreshold ?? DEFAULT_PARAMS.softThreshold));
    let r_c = 0, g_c = 0, b_c = 0;
    if (softColor > 0) {
      const [tr, tg, tb] = hslToRgb(softColor / 100, 1.0, 0.5);
      r_c = tr; g_c = tg; b_c = tb;
    }
    for (let i = 0; i < cur.length; i += 4) {
      gd[i] = softColor > 0 ? r_c : cur[i];
      gd[i + 1] = softColor > 0 ? g_c : cur[i + 1];
      gd[i + 2] = softColor > 0 ? b_c : cur[i + 2];
      gd[i + 3] = 255*highlightWeight(luminanceBin(cur[i],cur[i+1],cur[i+2]),selection);
    }
    fastBlur(glow, mw, mh, ((fx.softRadius ?? 100) / 100) * 80 * scale * procScale, null);
    mCtx.putImageData(glow, 0, 0);
    ctx.drawImage(mask, 0, 0, W, H);
    ctx.restore();
  }

  // 漏光：斜向的彩色漸層用 screen 疊上去
  if (fx.leakOpacity) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const angle = fx.leakAngle ?? 45;
    const hue = fx.leakHue ?? 15;
    const rad = (angle - 180) * (Math.PI / 180);
    const r = Math.max(W, H) * 1.5;
    const cx = W / 2, cy = H / 2;
    const grad = ctx.createLinearGradient(
      cx + Math.cos(rad) * r, cy + Math.sin(rad) * r,
      cx - Math.cos(rad) * r, cy - Math.sin(rad) * r,
    );
    const [lr, lg, lb] = hslToRgb(hue / 360, 1.0, 0.5);
    grad.addColorStop(0, `rgba(${lr},${lg},${lb},${fx.leakOpacity / 100})`);
    grad.addColorStop(0.5, `rgba(${lr},${lg},${lb},0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 光暈：亮部暈開後只染在暗部旁邊，跟編輯同一套演算法
  if (fx.fringeIntensity) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const procScale = Math.min(1, 800 / Math.max(W, H));
    const hw = Math.max(1, (W * procScale) | 0);
    const hh = Math.max(1, (H * procScale) | 0);
    const hCanvas = document.createElement('canvas');
    hCanvas.width = hw; hCanvas.height = hh;
    const hCtx = hCanvas.getContext('2d', { willReadFrequently: true })!;
    hCtx.drawImage(out, 0, 0, hw, hh);
    const srcData = hCtx.getImageData(0, 0, hw, hh).data;
    const len = srcData.length;
    const highData = new Uint8ClampedArray(len);
    const threshold = 160;
    for (let i = 0; i < len; i += 4) {
      const luma = srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114;
      if (luma > threshold) {
        const intensity = Math.pow((luma - threshold) / (255 - threshold), 1.5);
        highData[i] = 255; highData[i + 1] = 255; highData[i + 2] = 255;
        highData[i + 3] = intensity * 255;
      }
    }
    const highImgData = new ImageData(highData, hw, hh);
    const maxBlur = hw * 0.08 * 0.8553125;
    fastBlur(highImgData, hw, hh, Math.max(1, maxBlur * ((fx.fringeSize ?? 10) / 100)), null);
    const glowImgData = new ImageData(new Uint8ClampedArray(len), hw, hh);
    const glowPixels = glowImgData.data;
    const blurred = highImgData.data;
    const [fR, fG, fB] = hslToRgb((fx.fringeHue ?? 8) / 360, 0.8, 0.35);
    const globalIntensity = (fx.fringeIntensity / 50) * 3.0;
    const falloffCurve = 1.0 + ((100 - (fx.fringeFeather ?? 100)) / 100) * 4.0;
    for (let i = 0; i < len; i += 4) {
      const alpha = blurred[i + 3] / 255;
      if (alpha > 0.005) {
        const luma = srcData[i] * 0.299 + srcData[i + 1] * 0.587 + srcData[i + 2] * 0.114;
        const darkMask = Math.pow(Math.max(0, 255 - luma) / 255, falloffCurve);
        const strength = Math.min(1.0, alpha * darkMask * globalIntensity);
        if (strength > 0.001) {
          glowPixels[i] = fR * strength;
          glowPixels[i + 1] = fG * strength;
          glowPixels[i + 2] = fB * strength;
          glowPixels[i + 3] = 255;
        }
      }
    }
    hCtx.putImageData(glowImgData, 0, 0);
    ctx.drawImage(hCanvas, 0, 0, W, H);
    ctx.restore();
  }

  // 暗角：放射狀漸層用 multiply 壓上去
  if (fx.vignette) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const v = document.createElement('canvas');
    v.width = W; v.height = H;
    const vCtx = v.getContext('2d')!;
    const grad = vCtx.createRadialGradient(W / 2, H / 2, W / 3, W / 2, H / 2, Math.max(W, H));
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,1.0)');
    vCtx.fillStyle = grad;
    vCtx.fillRect(0, 0, W, H);
    const strength = fx.vignette / 100;
    ctx.globalAlpha = Math.min(1.0, strength * 0.8);
    ctx.drawImage(v, 0, 0, W, H);
    if (strength > 1.25) {
      ctx.globalAlpha = Math.min(1.0, (strength - 1.25) * 0.8);
      ctx.drawImage(v, 0, 0, W, H);
    }
    ctx.restore();
  }

  /* GLSL 特效接在整條管線的最後面，跟「編輯」那邊同一個順序、同一支函式，
     所以兩邊調同一個特效會得到同一張圖。全部都是 0 就整段跳過。 */
  if (hasActiveFx(fx)) {
    if (residentEffects) {
      const record = retained || inputRecord(out);
      if (record.source.width !== W) record.source.width = W;
      if (record.source.height !== H) record.source.height = H;
      const input = record.source.getContext('2d')!;
      input.clearRect(0, 0, W, H);
      input.drawImage(out, 0, 0);
      record.key = inputKey;
      record.colourInput=undefined;record.rawKey=undefined;record.viaImage=false;
      effectInputs.set(out, record);
      const result = applyGlEffects(input, W, H, fx, inputKey, record.surface, false, opts?.scene);
      if (result) return result;
    }
    applyGlEffects(ctx, W, H, fx);
  }

  return out;
}

/** 噪點圖樣只做一次就重複用 */
let noisePattern: HTMLCanvasElement | null = null;
/** 噪點圖樣。影片那條路（utils/videoFxCpu）要把同一張圖樣上成材質，所以匯出。 */
export function getNoisePattern() {
  if (!noisePattern) noisePattern = generateNoisePattern('color');
  return noisePattern;
}


/**
 * 每一顆濾鏡「一挑就套」的預設強度。
 *
 * 這份表本來只寫在編輯頁裡面，所以拼圖那邊挑同一顆濾鏡會是 100 ——
 * 同一個名字、同一張圖，兩邊濃淡卻不一樣。抽出來共用之後，
 * 挑 F3 在哪裡都是 70。沒列在這裡的就是 100。
 */
/* 每顆濾鏡的「最大強度」（實際強度）。滑桿一律看起來是 0～100：滑桿 100 就是這個值，
   中間照比例換算（見 utils/effectControlValues 的 lutAmount）。沒列的就是 100。
   鍵是濾鏡的內部編號（f1…f23），不是畫面上的名字（刪掉 F18 之後，f19 以後的名字都往前一號）。 */
export const LUT_MAX_AMOUNT: Record<string, number> = {
  f3: 70, f12: 50, f13: 60, f14: 50, f15: 90, f17: 80, f19: 70, f20: 60, f22: 70, f23: 90,
};
/** 濾鏡最大強度（實際強度） */
export const lutMaxAmount = (lutId?: string) => (lutId ? LUT_MAX_AMOUNT[lutId] : undefined) ?? 100;
/* 一挑就套的預設強度＝滑桿 100＝最大強度 */
export const LUT_DEFAULT_AMOUNT: Record<string, number> = { ...LUT_MAX_AMOUNT };
/** 挑這顆濾鏡時該用的強度 */
export const lutDefaultAmount = (lutId?: string) =>
  (lutId ? LUT_DEFAULT_AMOUNT[lutId] : undefined) ?? 100;

/**
 * 「這包 fx 裡跟**顏色**有關的部分」的指紋。
 *
 * 查色表只吃這幾個欄位（見 toParams）。GPU 那邊不拿整包 fx 當快取鍵，
 * 所以拖「特效強度」「圓角」「羽化」這些跟顏色完全無關的滑桿時，
 * 每一格也會重烤一顆表 —— 白花 8～11 毫秒。
 */
export const colorKeyOf = (fx?: PhotoFx): string => {
  if (!fx) return '';
  const k = ['lut', 'lutAmount', ...ADJUST_KEYS.map(([a]) => a)] as const;
  return k.map(n => String((fx as any)[n] ?? '')).join(',');
};
