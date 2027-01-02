/**
 * 每一段疊放順序只用一套座標、一張螢幕密度的畫布。物件線條的位置不靠互動用的 DOM 去量；
 * 雙指縮放、捲動、動畫都重畫同一組邏輯座標
 */
import { ClassicPhotoLayer, type PhotoPaint } from './ClassicPhotoLayer';
import {disposeBackdropMasks} from '../utils/backdropMasks';
import {screenCTM} from '../utils/screenCTM';
import {withTextDetail} from '../utils/stableText';

export type SceneBounds = { x: number; y: number; width: number; height: number };
export const sceneRectBounds = (ctx: CanvasRenderingContext2D, x: number, y: number,
  width: number, height: number, pixelPad = 2): SceneBounds => {
  const m = ctx.getTransform();
  const points = [[x,y],[x+width,y],[x,y+height],[x+width,y+height]]
    .map(([px,py]) => [m.a*px+m.c*py+m.e,m.b*px+m.d*py+m.f]);
  const left = Math.floor(Math.min(...points.map(p=>p[0]))-pixelPad);
  const top = Math.floor(Math.min(...points.map(p=>p[1]))-pixelPad);
  return {x:left,y:top,width:Math.ceil(Math.max(...points.map(p=>p[0]))+pixelPad)-left,
    height:Math.ceil(Math.max(...points.map(p=>p[1]))+pixelPad)-top};
};
export const unionSceneBounds = (a: SceneBounds, b: SceneBounds): SceneBounds => {
  if (!a.width || !a.height) return b;
  if (!b.width || !b.height) return a;
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
  return {x,y,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y};
};

export type SceneEntry = {
  nativePhoto?: string;
  z: number;
  opacity?: number | (() => number);
  /** 跟下面的東西怎麼混合（CSS 與畫布同名的模式）；沒給＝一般蓋上去 */
  blend?: GlobalCompositeOperation & string;
  animateUntil?: number | (() => number);
  /** 下層線條的版本號；undefined 表示內容是動態或不明的，不快取 */
  backdropKey?: () => unknown;
  /** 現在這個樣子的版本：跟上次一樣就不用重畫。null／沒給＝正在動或說不準，照舊整張重畫 */
  still?: () => string | null;
  /** 疊在最上面的線（分割線）：這一塊有沒有避開它。避開了，新東西就可以直接加畫上去 */
  clear?: (area: { l: number; t: number; r: number; b: number }) => boolean;
  paint: (ctx: CanvasRenderingContext2D, pixelsPerUnit: number) => void | SceneBounds;
};

/** 畫面上用螢幕的幾倍細緻度畫 */
const SCENE_SUPERSAMPLE = 1.5;
/** 畫面外多畫的一圈（CSS px）：快速滑動時剛滑進來的部分已經畫好了 */
const SCENE_MARGIN = 64;

/** 一件東西整體怎麼疊：of＝同一件東西；mix＝混合模式；alpha＝整體透明度；fade＝這一塊要乘的透明度（併成一張時是 1）；whole＝自己一塊就要先畫成一張 */
type SceneLook={of:object;mix:GlobalCompositeOperation|null;alpha:number;fade:number;whole?:boolean};
type SceneJob={z:number;own?:string|null;line?:boolean;look?:SceneLook;/** 影片現在這一格 */film?:boolean;paint:()=>void};
/** 一支影片現在顯示的是哪一個：縮到螢幕像素的那張、有濾鏡的那張、或影片本身 */
const filmFace=(v:HTMLVideoElement):HTMLVideoElement|HTMLCanvasElement=>{
  const crisp=v.parentElement?.querySelector<HTMLCanvasElement>(':scope > [data-film-crisp]');if(crisp?.dataset.live==='1')return crisp;
  const gl=v.parentElement?.querySelector<HTMLCanvasElement>(':scope > div > canvas');return gl&&Number(getComputedStyle(gl.parentElement!).opacity)>0?gl:v;
};
/** 外形、羽化的影片是用 CSS 遮罩圖切的：要畫進圖裡時自己套 */
const maskPics=new Map<string,HTMLImageElement>();
const maskPic=(url:string)=>{let im=maskPics.get(url);if(!im){if(maskPics.size>12)maskPics.delete(maskPics.keys().next().value!);im=new Image();im.src=url;maskPics.set(url,im);}return im;};
const maskUrlOf=(n:HTMLElement)=>/url\(["']?(.+?)["']?\)/.exec(n.style.maskImage||(n.style as any).webkitMaskImage||'')?.[1];

type DrawnItem = { id: string; entry: SceneEntry; key: string | null };
/** 這張畫布上次畫的跟這次要畫的比：只多了幾樣、而且上面沒有東西會蓋到它們 → 回那幾樣；完全一樣 → 空的；其他 → null（整張重畫） */
export const freshEntries = (old: DrawnItem[], now: DrawnItem[], boundsOf: (id: string) => { l: number; t: number; r: number; b: number } | null): SceneEntry[] | null => {
  const added: SceneEntry[] = [], areas: ({ l: number; t: number; r: number; b: number } | null)[] = []; let i = 0;
  for (const item of now) {
    const was = old[i];
    if (was && was.id === item.id) {
      if (was.key !== item.key || was.entry.z !== item.entry.z) return null;
      if (added.length && !(item.entry.clear && areas.every(a => a && item.entry.clear!(a)))) return null;
      i++; continue;
    }
    added.push(item.entry); areas.push(boundsOf(item.id));
  }
  return i === old.length ? added : null;
};

export class ClassicVectorScene {
  private entries = new Map<string, SceneEntry>();
  private surfaces: HTMLCanvasElement[] = [];
  private damage = new WeakMap<HTMLCanvasElement, SceneBounds | null>();
  private host: HTMLElement | null = null;
  private viewport: HTMLElement | null = null;
  private frame = 0;
  private alphaSurface: HTMLCanvasElement | null = null;
  private observer: ResizeObserver | null = null;
  private scale = () => 1;
  private photos = new Map<string, ClassicPhotoLayer>();
  private photoContext: CanvasRenderingContext2D | null = null;
  private activePhoto: ClassicPhotoLayer | null = null;
  private pageMatrices: DOMMatrixReadOnly[] = [];
  private pageRects: { x: number; y: number; width: number; height: number }[] = [];
  private paintedScrollLeft = NaN;
  private paintedScrollTop = NaN;
  imageResolver: (src: string) => HTMLImageElement = src => { const image=new Image();image.src=src;return image; };
  pagePatternPainter?: (ctx:CanvasRenderingContext2D,id:string,width:number,height:number)=>void;
  pagePatternKey?: (id:string)=>unknown;
  /** 這件東西真正有顏色的範圍（場景座標）；null＝不確定，當成整個畫面 */
  boundsOf?: (id:string)=>{l:number;t:number;r:number;b:number}|null;
  /** 每一層（z）各自一張底圖：多個遮罩互相不會把對方抓好的那張蓋掉 */
  private backdropSlots = new Map<number,{canvas:HTMLCanvasElement;view:string;stamp:string|undefined}>();
  /** 切換頁面比例途中：畫面上的頁面框是新頁面的幾倍寬、幾倍高（null＝沒有在過渡） */
  pageMorph: { x: number; y: number } | null = null;
  private capturingBackdrop = false;
  backdropCacheStamp: string | undefined;
  private backdropTokens = new WeakMap<object,number>();
  private backdropSerial = 0;

  /**
   * 把下層線條重播到同一個實體 viewport。DOM 照片、版面和向量物件共用這份快照；
   * 介面、參考線和上層線條不算在內
   */
  /** frozen：手指正拖著／縮放這個遮罩本身 —— 它底下的東西不可能變，同一個視角就沿用
      上一格抓好的底圖，不再每一格把整個下層場景重畫一次（多遮罩時這是最大的成本）。 */
  backdrop(target: CanvasRenderingContext2D, z: number, density: number, root: DOMMatrix, frozen=false) {
    /* 正在把整疊依序畫進同一張：每畫完一個玻璃，底圖就變了，不能說「跟上一次一樣」（不然疊在上面的玻璃會看不到下面那個） */
    if(this.capturingBackdrop || !this.host){this.backdropCacheStamp=undefined;return target.canvas;}
    const host=this.host, hr=host.getBoundingClientRect(), k=Math.max(.0001,this.scale());
    const view=JSON.stringify([z,density,root.toString(),hr.left,hr.top,k,target.canvas.width,target.canvas.height]);
    
    let slot=this.backdropSlots.get(z);
    if(frozen&&slot&&slot.view===view){this.backdropSlots.delete(z);this.backdropSlots.set(z,slot);this.backdropCacheStamp=slot.stamp;return slot.canvas;}
    if(!slot){
      // 最多留四層；最舊的那張收掉
      while(this.backdropSlots.size>=4){const [oldZ,old]=this.backdropSlots.entries().next().value!;disposeBackdropMasks(old.canvas);old.canvas.width=old.canvas.height=1;this.backdropSlots.delete(oldZ);}
      slot={canvas:document.createElement('canvas'),view:'',stamp:undefined};
    }
    this.backdropSlots.delete(z);this.backdropSlots.set(z,slot);
    slot.view=frozen?view:'';
    const canvas=slot.canvas;
    if(canvas.width!==target.canvas.width)canvas.width=target.canvas.width;
    if(canvas.height!==target.canvas.height)canvas.height=target.canvas.height;
    const g=canvas.getContext('2d')!;
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);
    const keys:unknown[]=[z,density,root.toString(),hr.left,hr.top,k,canvas.width,canvas.height];
    const {jobs,cacheable}=this.collect(host,g,z,density,root,k,hr,keys);
    // 凍住的底圖整段手勢都不變：給它一個固定戳記，遮罩就不必每格重新上傳、重算模糊
    this.backdropCacheStamp=cacheable?JSON.stringify(keys):frozen?`frozen#${++this.backdropSerial}`:undefined;
    slot.stamp=this.backdropCacheStamp;
    this.replay(g,jobs);this.backdropCacheStamp=slot.stamp;
    return canvas;
  }

  private whiteFilm=false;private filmCut:{ids:string[];slot:number}|null=null;
  /** 只畫這幾支影片之間的某一層（見 captureNow 的 filmCut） */
  captureBetweenFilms(target:HTMLCanvasElement,region:SceneBounds,ids:string[],slot:number,skipLines?:Set<string>,whole?:Parameters<ClassicVectorScene['captureNow']>[5]){this.filmCut={ids,slot};try{return this.capture(target,region,400000,skipLines,undefined,whole);}finally{this.filmCut=null;}}
  /** 一支影片看得到的形狀（白色）：裁切、圓角、外形、羽化、透明度都算在裡面 */
  captureFilmShape(target:HTMLCanvasElement,region:SceneBounds,id:string){this.whiteFilm=true;try{return this.capture(target,region,400000,undefined,{only:(own,_l,film)=>!!film&&own===id} as any);}finally{this.whiteFilm=false;}}
  /** 每支影片現在在整排頁面的哪裡 */
  films():{id:string;el:HTMLVideoElement;m:number[];w:number;h:number;alpha:number;cut:boolean}[]{
    const host=this.host;if(!host)return [];const g=(this.probe??=document.createElement('canvas')).getContext('2d')!,k=Math.max(.0001,this.scale()),c=this.collect(host,g,400000,1,new DOMMatrix(),k,host.getBoundingClientRect(),[]);
    return [...host.querySelectorAll<HTMLElement>('[data-floating-id]')].flatMap(f=>{const el=f.querySelector<HTMLVideoElement>('video');if(!el||!f.getBoundingClientRect().width)return [];
      const face=filmFace(el),at=c.cssMatrix(face),m=c.screenToScene.multiply(at.m);let cut=false;for(let n:HTMLElement|null=face.parentElement;n&&n!==f.parentElement;n=n.parentElement){const o=getComputedStyle(n).overflow;if(o==='hidden'||o==='clip'||maskUrlOf(n))cut=true;}
      return [{id:f.dataset.floatingId!,el,m:[m.a,m.b,m.c,m.d,m.e,m.f],w:at.w,h:at.h,alpha:c.alpha(face),cut}];});
  }
  private probe:HTMLCanvasElement|null=null;
  private maskUnder:HTMLCanvasElement|null=null;
  /** 先單獨畫好、用遮罩切，再疊回去（外形、羽化的影片） */
  private paintMasked(g:CanvasRenderingContext2D,draw:()=>void,mask:()=>void){
    const c=g.canvas,mix=g.globalCompositeOperation,under=this.maskUnder??=document.createElement('canvas'),plain=()=>{g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.filter='none';};
    if(under.width!==c.width)under.width=c.width;if(under.height!==c.height)under.height=c.height;
    const u=under.getContext('2d')!;u.setTransform(1,0,0,1,0,0);u.globalAlpha=1;u.globalCompositeOperation='source-over';u.clearRect(0,0,c.width,c.height);u.drawImage(c,0,0);
    g.save();plain();g.clearRect(0,0,c.width,c.height);g.restore();
    g.save();g.globalCompositeOperation='source-over';draw();g.restore();
    g.save();g.globalAlpha=1;g.globalCompositeOperation='destination-in';mask();g.restore();
    u.globalCompositeOperation=mix;u.drawImage(c,0,0);
    g.save();plain();g.clearRect(0,0,c.width,c.height);g.drawImage(under,0,0);g.restore();under.width=under.height=1;
  }

  /** 照疊放順序重播收集到的每一筆 */
  private replay(g:CanvasRenderingContext2D,jobs:SceneJob[]) {
    const active=this.activePhoto;this.activePhoto=null;this.capturingBackdrop=true;let under:HTMLCanvasElement|null=null;
    const one=(job:SceneJob)=>{g.save();try{job.paint();}finally{g.restore();}};
    try{
      const list=jobs.sort((a,b)=>a.z-b.z);
      for(let i=0;i<list.length;){
        const look=list[i].look;let n=1;while(look&&i+n<list.length&&list[i+n].look?.of===look.of)n++;
        /* 同一件東西分成影子、照片幾塊：有混合或半透明時先併成一張，再整張疊上去（畫面和成品都是這個順序）。
           各自疊的話，照片會跟自己的影子再混一次 */
        if(!look||!(look.whole||n>1)||!look.mix&&look.alpha>=1){for(let j=0;j<n;j++){const l=list[i+j].look;g.save();try{if(l){if(l.mix)g.globalCompositeOperation=l.mix;l.fade=l.alpha;}one(list[i+j]);}finally{g.restore();}}i+=n;continue;}
        const c=g.canvas,all=(t:CanvasRenderingContext2D)=>{t.setTransform(1,0,0,1,0,0);t.globalAlpha=1;t.globalCompositeOperation='source-over';t.filter='none';};
        under??=document.createElement('canvas');if(under.width!==c.width)under.width=c.width;if(under.height!==c.height)under.height=c.height;
        const u=under.getContext('2d')!;all(u);u.clearRect(0,0,c.width,c.height);u.drawImage(c,0,0);
        g.save();all(g);g.clearRect(0,0,c.width,c.height);g.restore();
        for(let j=0;j<n;j++){list[i+j].look!.fade=1;one(list[i+j]);}
        u.globalAlpha=look.alpha;if(look.mix)u.globalCompositeOperation=look.mix;u.drawImage(c,0,0);
        g.save();all(g);g.clearRect(0,0,c.width,c.height);g.drawImage(under,0,0);g.restore();i+=n;
      }
    }finally{if(under)under.width=under.height=1;this.capturingBackdrop=false;this.activePhoto=active;}
  }

  /** 把 z 以下的內容（頁面底色、紋理、佈局、照片、影片、文字、圖形）照目前的樣子畫進 target：交給原生縮放、捲動、排序用的圖。
      region 是場景座標（一倍時的 CSS 點），密度＝target 寬 ÷ region 寬。跟畫面、玻璃遮罩用同一套繪製，不另外寫一份 */
  /** part：只畫某個物件（object），或它下面（below）、上面（above）的東西。上面沒有東西時回 false */
  /** between：只畫疊在 between[0] 上面、between[1] 下面的東西（between[1] 沒有＝一直到最上面） */
  capture(...a: Parameters<ClassicVectorScene['captureNow']>) { return withTextDetail(SCENE_SUPERSAMPLE, () => this.captureNow(...a)); }
  private captureNow(target: HTMLCanvasElement, region: SceneBounds, z = 400000, skipLines?: Set<string>, part?: { between: [string, string | null]; only?: undefined; own?: undefined; side?: undefined; self?: undefined } | { own: string; side: 'below' | 'object' | 'above'; /** 下面那張連它自己平常的樣子一起畫 */ self?: boolean; only?: undefined; between?: undefined } | { only: (own: string | null | undefined, line?: boolean, film?: boolean) => boolean; own?: undefined; side?: undefined; self?: undefined; between?: undefined }, /** 佈局的照片直接從原圖照這張的大小畫（unit：佈局的 0～1 → 像素），不抄畫面上那張：那張的清楚度跟著目前的倍率走 */ whole?: (layout: string, unit: DOMMatrix, W: number, H: number) => HTMLCanvasElement | null) {
    const host=this.host; if(!host||this.capturingBackdrop)return false;
    const g=target.getContext('2d')!,hr=host.getBoundingClientRect(),k=Math.max(.0001,this.scale());
    const sx=target.width/region.width,sy=target.height/region.height,root=new DOMMatrix([sx,0,0,sy,-region.x*sx,-region.y*sy]);
    g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,target.width,target.height);g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
    const {jobs,setScreen,level}=this.collect(host,g,z,sx,root,k,hr,[],whole);
    /* 空佈局的虛線和加號（玻璃遮罩的底圖不含它們，所以只在這裡加） */
    for(const node of host.querySelectorAll<SVGPathElement>('[data-layout-overlay] path')){
      const dash=node.getAttribute('data-grid-dash'),own=node.closest<HTMLElement>('[data-layout-overlay]')!,m=screenCTM(node);
      if(!m||(dash&&skipLines?.has(own.dataset.layoutOverlay!)))continue;
      jobs.push({z:level(node)+.5,own:own.dataset.layoutOverlay,line:true,paint:()=>{
        setScreen(m);const path=new Path2D(node.getAttribute('d')||'');
        if(!dash){g.globalAlpha=Number(node.closest('g')?.getAttribute('opacity')??1);g.fillStyle='white';g.fill(path);return;}
        g.strokeStyle=node.getAttribute('stroke')||'';g.lineWidth=1/Math.max(.0001,Math.hypot(m.a,m.b));g.setLineDash((node.getAttribute('stroke-dasharray')||'').split(/[ ,]+/).map(Number));g.stroke(path);
      }});
    }
    if(part?.between){
      const at=(id:string)=>jobs.filter(j=>j.own===id).map(j=>j.z),[a,b]=part.between,low=at(a),high=b===null?[Infinity]:at(b);if(!low.length||!high.length)return false;
      const lo=Math.min(...low),hi=Math.min(...high),want=jobs.filter(j=>j.z>lo&&j.z<hi&&j.own!==a&&j.own!==b);if(want.length)this.replay(g,want);return want.length>0;
    }
    /* 影片之間的東西：slot 0＝最下面那支影片底下的全部、1＝第一支和第二支之間…最後＝最上面那支上面的 */
    const cut=this.filmCut;
    if(cut){const list=jobs.sort((a,b)=>a.z-b.z),at=cut.ids.map(id=>list.findIndex(j=>j.film&&j.own===id));if(at.some(v=>v<0))return false;at.sort((a,b)=>a-b);
      const from=cut.slot?at[cut.slot-1]:-1,to=at[cut.slot]??list.length,want=list.filter((j,i)=>i>from&&i<to&&!j.film);if(want.length)this.replay(g,want);return want.length>0;}
    if(part?.only){const want=jobs.filter(j=>part.only(j.own,j.line,j.film));if(want.length)this.replay(g,want);return true;}
    if(part){
      const mine=jobs.filter(j=>j.own===part.own);if(!mine.length)return false;
      const at=Math.min(...mine.map(j=>j.z)),want=part.side==='object'?mine:jobs.filter(j=>j.own===part.own?!!part.self&&part.side==='below':(part.side==='above')===(j.z>at));
      if(part.side!=='below'&&!want.length)return false;
      this.replay(g,want);return true;
    }
    this.replay(g,jobs);
    return true;
  }

  /** 只畫一件浮在上面的東西（照片、文字、圖形），不必把整個場景收集一遍；不是這裡管的（或有混合模式）回 false */
  paintOne(g: CanvasRenderingContext2D, id: string, region: SceneBounds, w: number, h: number) {
    const e=this.entries.get(id);if(!e||e.blend||this.capturingBackdrop)return false;
    const at=g.getTransform(),sx=w/region.width,sy=h/region.height,active=this.activePhoto;g.save();this.activePhoto=null;this.capturingBackdrop=true;
    try{g.setTransform(at.multiply(new DOMMatrix([sx,0,0,sy,-region.x*sx,-region.y*sy])));g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.globalAlpha=typeof e.opacity==='function'?e.opacity():e.opacity??1;withTextDetail(SCENE_SUPERSAMPLE,()=>e.paint(g,sx));}
    finally{this.capturingBackdrop=false;this.activePhoto=active;g.restore();}
    return true;
  }

  /** 收集 z 以下每一樣東西怎麼畫（backdrop 與 capture 共用） */
  private collect(host:HTMLElement,g:CanvasRenderingContext2D,z:number,density:number,root:DOMMatrix,k:number,hr:DOMRect,keys:unknown[],whole?:(layout:string,unit:DOMMatrix,W:number,H:number)=>HTMLCanvasElement|null) {
    const sheets=new Map<HTMLElement,boolean>();
    const screenToScene=new DOMMatrix([1/k,0,0,1/k,-hr.left/k,-hr.top/k]);
    const jobs:SceneJob[]=[],ownOf=(node:Element)=>{const w=node.closest<HTMLElement>('[data-layout-wrapper], [data-floating-id]');return w?.dataset.floatingId??w?.dataset.layoutId;};
    const tokens=this.backdropTokens,token=(o:object)=>{if(!tokens.has(o))tokens.set(o,++this.backdropSerial);return tokens.get(o);};
    let cacheable=true;
    const cssMatrix=(node:Element,exactW=0,exactH=0)=>{
      let linear=new DOMMatrix();
      for(let n:Element|null=node;n;n=n.parentElement){const t=getComputedStyle(n).transform;if(t!=='none')linear=new DOMMatrix(t).multiply(linear);}
      linear.e=linear.f=0;
      const rect=node.getBoundingClientRect(),w=exactW||(node as HTMLElement).offsetWidth||rect.width,h=exactH||(node as HTMLElement).offsetHeight||rect.height;
      const corners=[[0,0],[w,0],[0,h],[w,h]].map(([x,y])=>linear.transformPoint({x,y}));
      const minX=Math.min(...corners.map(p=>p.x)),minY=Math.min(...corners.map(p=>p.y));
      const spanX=Math.max(...corners.map(p=>p.x))-minX,spanY=Math.max(...corners.map(p=>p.y))-minY;
      const q=spanX>0?rect.width/spanX:spanY>0?rect.height/spanY:1;
      return {m:new DOMMatrix([linear.a*q,linear.b*q,linear.c*q,linear.d*q,rect.left-minX*q,rect.top-minY*q]),w,h};
    };
    const setScreen=(m:DOMMatrix)=>g.setTransform(root.multiply(screenToScene).multiply(m));
    const alpha=(node:Element)=>{let a=1;for(let n:Element|null=node;n&&n!==host;n=n.parentElement)a*=Number(getComputedStyle(n).opacity);return a;};
    const level=(node:Element)=>{
      const wrapper=node.closest<HTMLElement>('[data-layout-wrapper], [data-floating-id]');
      const ink=Number(wrapper?.style.zIndex||0),page=Number(node.closest<HTMLElement>('[data-page-id]')?.style.zIndex||0);
      return page>ink?page+ink:ink;
    };
    const owned=(node:Element)=>{const id=node.closest('[data-floating-id]')?.getAttribute('data-floating-id');return !!id&&this.entries.has(id);};
    for(const page of host.querySelectorAll<HTMLElement>(':scope > [data-page-id]')){
      const pageZ=Number(page.style.zIndex||-1000);if(pageZ>=z)continue;
      const pose=cssMatrix(page);keys.push(['page',page.dataset.pageId,pageZ,pose.m.toString(),pose.w,pose.h,getComputedStyle(page).backgroundColor,this.pagePatternPainter&&token(this.pagePatternPainter),this.pagePatternKey?.(page.dataset.pageId!)]);
      jobs.push({z:pageZ,paint:()=>{const {m,w,h}=cssMatrix(page);setScreen(m);g.fillStyle=getComputedStyle(page).backgroundColor;g.fillRect(0,0,w,h);this.pagePatternPainter?.(g,page.dataset.pageId!,w,h);}});
    }
    // 版面 SVG 圖片的 CTM 已經包含格子裁切、旋轉、頁面姿態和縮放
    for(const node of host.querySelectorAll<SVGGraphicsElement>('[data-layout-wrapper] svg image, [data-layout-wrapper] svg rect')){
      if(node.closest('defs')||owned(node)||level(node)>=z)continue;
      // 版面的裁切和材質可能自己更新，跟物件登記無關
      cacheable=false;
      jobs.push({z:level(node),own:ownOf(node),paint:()=>{
        const m=screenCTM(node);if(!m)return;g.globalAlpha=alpha(node);
        for(let n:Element|null=node.parentElement;n&&n!==host;n=n.parentElement){
          const clip=n.getAttribute('clip-path')?.match(/url\(#(.+)\)/)?.[1];
          if(!clip)continue;
          const definition=document.getElementById(clip),nm=screenCTM(n as SVGGraphicsElement);
          if(!definition||!nm)continue;setScreen(nm);g.beginPath();
          for(const r of definition.querySelectorAll('rect'))g.roundRect(r.x.baseVal.value,r.y.baseVal.value,r.width.baseVal.value,r.height.baseVal.value,r.rx.baseVal.value||0);
          g.clip();
        }
        setScreen(m);
        if(node.tagName==='image'){
          const image=node as SVGImageElement,src=this.imageResolver(image.href.baseVal);
          if(src.complete&&src.naturalWidth)g.drawImage(src,image.x.baseVal.value,image.y.baseVal.value,image.width.baseVal.value,image.height.baseVal.value);
        }else{const rect=node as SVGRectElement;g.fillStyle=getComputedStyle(rect).fill;g.beginPath();g.roundRect(rect.x.baseVal.value,rect.y.baseVal.value,rect.width.baseVal.value,rect.height.baseVal.value,rect.rx.baseVal.value||0);g.fill();}
      }});
    }
    for(const node of host.querySelectorAll<HTMLCanvasElement|HTMLImageElement|HTMLVideoElement>('[data-layout-wrapper] canvas, [data-floating-id] canvas, [data-floating-id] img, [data-floating-id] video')){
      if(owned(node)||level(node)>=z||!node.getBoundingClientRect().width||getComputedStyle(node).visibility==='hidden')continue;
      cacheable=false;
      /* 同一支影片疊了好幾張（解碼用的、縮好的、有濾鏡的）：只畫真的在顯示的那一張 */
      const film=node instanceof HTMLVideoElement?node:node.parentElement?.querySelector<HTMLVideoElement>(':scope > video')??node.parentElement?.parentElement?.querySelector<HTMLVideoElement>(':scope > video')??null;
      if(film&&filmFace(film)!==node)continue;
      const float=node.closest<HTMLElement>('[data-floating-id]'),look:SceneLook|undefined=float?{of:float,mix:(float.style.mixBlendMode||null) as GlobalCompositeOperation|null,alpha:Number(getComputedStyle(float).opacity),fade:1}:undefined;
      jobs.push({z:level(node),own:ownOf(node),look,film:!!film,paint:()=>{
        const put=()=>{
        if(node instanceof HTMLImageElement&&(!node.complete||!node.naturalWidth))return;
        if(node instanceof HTMLVideoElement&&node.readyState<2)return;
        for(let n:HTMLElement|null=node.parentElement;n&&n!==host;n=n.parentElement){const style=getComputedStyle(n);if(style.overflow==='hidden'||style.overflow==='clip'){const c=cssMatrix(n);setScreen(c.m);g.beginPath();const br=Math.min(parseFloat(style.borderRadius)||0,c.w/2,c.h/2);
          // 直角的裁切框往外對齊到整數像素：小數位置的裁切線會被抗鋸齒，邊上那一排透出底下的頁面白底
          const mm=g.getTransform();
          if(!br&&Math.abs(mm.b)<1e-9&&Math.abs(mm.c)<1e-9&&mm.a>0&&mm.d>0){const X0=Math.floor(mm.e),Y0=Math.floor(mm.f),X1=Math.ceil(mm.a*c.w+mm.e),Y1=Math.ceil(mm.d*c.h+mm.f);g.rect((X0-mm.e)/mm.a,(Y0-mm.f)/mm.d,(X1-X0)/mm.a,(Y1-Y0)/mm.d);}
          else g.roundRect(0,0,c.w,c.h,br);
          g.clip();}}
        const sheet=whole?node.closest<HTMLElement>('[data-layout-photo-clip]'):null;
        if(sheet){if(!sheets.has(sheet))sheets.set(sheet,this.paintSheet(sheet,g,whole!,cssMatrix,setScreen,alpha));if(sheets.get(sheet))return;}
        const {m,w,h}=cssMatrix(node);setScreen(m);
        /* 佈局的底圖四邊多畫了一圈、靠自己的 clip-path 裁掉：這裡也要照裁，不然沒有間距的佈局會大一圈 */
        const cut=/^polygon\((?:[a-z]+,)?(.+)\)$/.exec(getComputedStyle(node).clipPath)?.[1].split(',').map(p=>p.trim().split(/ +/).map(parseFloat));
        if(cut&&cut.length>2&&cut.every(p=>p.length===2&&p.every(Number.isFinite))){g.beginPath();cut.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.clip();}
        g.globalAlpha=look?look.alpha>0?alpha(node)/look.alpha*look.fade:0:alpha(node);if(film&&this.whiteFilm){g.fillStyle='#fff';g.fillRect(0,0,w,h);}else g.drawImage(node,0,0,w,h);
        };
        if(film){let n:HTMLElement|null=node.parentElement,url:string|undefined;for(;n&&n!==host&&!(url=maskUrlOf(n));n=n.parentElement);const im=url&&n&&n!==host?maskPic(url):null;if(im?.complete&&im.naturalWidth){const at=cssMatrix(n!);this.paintMasked(g,()=>put(),()=>{setScreen(at.m);g.drawImage(im,0,0,at.w,at.h);});return;}}
        put();
      }});
    }
    for(const [entryId,entry] of this.entries)if(entry.z<z){
      const revision=entry.backdropKey?.();if(revision===undefined)cacheable=false;
      keys.push([token(entry),entry.z,revision,typeof entry.opacity==='function'?entry.opacity():entry.opacity??1]);
      const see=typeof entry.opacity==='function'?entry.opacity():entry.opacity??1,look:SceneLook|undefined=entry.blend?{of:entry,mix:entry.blend as GlobalCompositeOperation,alpha:see,fade:1,whole:true}:undefined;
      jobs.push({z:entry.z,own:entryId,look,paint:()=>{g.setTransform(root);g.globalAlpha=look?look.fade:see;entry.paint(g,density);}});
    }
    return {jobs,cacheable,setScreen,level,cssMatrix,screenToScene,alpha};
  }

  /** 整個佈局的照片照這張圖的大小畫上去；一次畫一段，不必開很大的暫存。回 false＝畫不了（照舊抄畫面上那張） */
  private paintSheet(sheet:HTMLElement,g:CanvasRenderingContext2D,whole:(layout:string,unit:DOMMatrix,W:number,H:number)=>HTMLCanvasElement|null,cssMatrix:(n:Element,w?:number,h?:number)=>{m:DOMMatrix;w:number;h:number},setScreen:(m:DOMMatrix)=>void,alpha:(n:Element)=>number){
    const id=sheet.closest<HTMLElement>('[data-layout-wrapper]')?.dataset.layoutId,w=parseFloat(sheet.style.width),h=parseFloat(sheet.style.height);if(!id||!(w>0)||!(h>0))return false;
    setScreen(cssMatrix(sheet,w,h).m);const t=g.getTransform().scale(w,h),p=[[0,0],[1,0],[0,1],[1,1]].map(([x,y])=>t.transformPoint({x,y}));
    const x0=Math.max(0,Math.floor(Math.min(...p.map(q=>q.x)))-1),y0=Math.max(0,Math.floor(Math.min(...p.map(q=>q.y)))-1),x1=Math.min(g.canvas.width,Math.ceil(Math.max(...p.map(q=>q.x)))+1),y1=Math.min(g.canvas.height,Math.ceil(Math.max(...p.map(q=>q.y)))+1);if(x1<=x0||y1<=y0)return true;
    const step=Math.max(64,Math.floor(3e6/(x1-x0)));g.globalAlpha=alpha(sheet);
    for(let y=y0;y<y1;y+=step){const H=Math.min(step,y1-y),c=whole(id,new DOMMatrix([1,0,0,1,-x0,-y]).multiply(t),x1-x0,H);if(!c)return false;g.setTransform(1,0,0,1,0,0);g.drawImage(c,x0,y);c.width=c.height=1;}
    return true;
  }

  /** 系統捲動時（每秒 120 格，不等網頁）多畫的寬度，全部放在正在滑過去的那一邊；停著時左右各半 */
  private travel = 0; private seenLeft = NaN; private stepped = 0; private rest: ReturnType<typeof setTimeout> | undefined;
  private lead() { return Math.min(Number(this.viewport?.dataset.sceneLead) || 0, this.leadMost); }
  /** 整張畫布最多這麼大（比以前大不到 4%）：記憶體不必跟著增加，大螢幕機型也不會超過系統上限（16777216 像素） */
  private leadMost = Infinity;
  /** 上下多畫多少：畫面不能上下捲時只留一點點，省下來的面積給左右（從靜止用力甩要左右各約 280 點才來得及）；放大到能上下捲時換回來 */
  private marginY = SCENE_MARGIN;
  /** 後面那一邊只留一點點，其餘全部給前面；總寬不變，畫布不用重新配置 */
  private margins() { const e = this.lead(), d = e ? this.travel : 0, all = SCENE_MARGIN * 2 + e, back = 12; return { l: d < 0 ? all - back : d > 0 ? back : all / 2, r: d > 0 ? all - back : d < 0 ? back : all / 2 }; }
  private onScroll = () => {
    const viewport = this.viewport;
    if (viewport && this.lead()) { const now = viewport.scrollLeft; if (Math.abs(now - this.seenLeft) > .5) this.stepped = Math.abs(now - this.seenLeft); if (Math.abs(now - this.seenLeft) > .5) this.travel = Math.sign(now - this.seenLeft) || 0; this.seenLeft = now;
      /* 停下來就換回左右各半：下一次不管往哪邊滑，一開始都已經畫好了 */
      clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.travel && this.viewport) { this.travel = 0; this.stepped = 0; this.invalidate(); } }, 160); }
    // 雙指縮放時先設 scrollLeft、馬上畫最後的姿態，瀏覽器之後才送 scroll 事件；這時再畫一次，
    // 同一個手勢每層都會畫兩遍
    if (!viewport || (viewport.scrollLeft === this.paintedScrollLeft
      && viewport.scrollTop === this.paintedScrollTop)) return;
    /* 單純捲動（倍率沒變）而且畫面外多畫的那圈還蓋得住：不必重畫，畫布本來就跟著內容走。
       快速滑動時捲動事件常晚一兩格才到，那一圈就是讓剛滑進來的部分不會先空白一下。 */
    const painted = this.paintedRegion, host = this.host;
    if (painted && host) {
      const k = Math.max(.0001, this.scale());
      if (Math.abs(k - painted.k) <= 1e-9 * k) {
        const hr = host.getBoundingClientRect(), vr = viewport.getBoundingClientRect(), m = SCENE_MARGIN / 2, my = this.marginY / 2;
        const want = this.lead() ? (SCENE_MARGIN * 2 + this.lead()) * (this.stepped > 30 ? .85 : .55) : m, ml = this.travel < 0 ? want : this.lead() ? 4 : m, mr = this.travel > 0 ? want : this.lead() ? 4 : m;
        const x0 = (vr.left - hr.left - ml) / k, y0 = (vr.top - hr.top - my) / k;
        const x1 = (vr.right - hr.left + mr) / k, y1 = (vr.bottom - hr.top + my) / k;
        if (x0 >= painted.x && y0 >= painted.y && x1 <= painted.x + painted.w && y1 <= painted.y + painted.h) return;
      }
    }
    this.invalidate();
  };
  /** 上一次畫出來的範圍（host 座標）與當時的倍率 */
  private paintedRegion: { x: number; y: number; w: number; h: number; k: number } | null = null;

  pageBounds() {
    return this.pageRects;
  }

  pageTransform(index: number) {
    return this.pageMatrices[index];
  }

  paintPhoto(ctx: CanvasRenderingContext2D, photo: PhotoPaint) {
    if (!this.activePhoto) return false;
    this.activePhoto.update(ctx.getTransform(), photo);
    return true;
  }


  attach(host: HTMLElement, viewport: HTMLElement, scale: () => number) {
    this.detach();
    this.host = host;
    this.viewport = viewport;
    this.scale = scale;
    viewport.addEventListener('scroll', this.onScroll, { passive: true });
    // 幾何變了一定要在同一格合成前重畫，再排一次 rAF 會讓舊的反向縮放多留一格
    host.parentElement?.addEventListener('abai-preview-transform', this.flush);
    this.observer = new ResizeObserver(this.invalidate);
    this.observer.observe(viewport);
    this.invalidate();
    return () => this.detach();
  }

  set(id: string, entry: SceneEntry) {
    this.entries.set(id, entry);
    this.schedule();
  }

  remove(id: string) {
    this.entries.delete(id);
    this.schedule();
  }

  /* 只畫有變的：一次提交（加一個符號、換選取）只有一兩樣東西不同，沒變的照片層和畫布留著，新加在最上面的直接補畫上去。
     以前每加一個就把全部重畫一遍，手機上 60 個符號時一格從 15 慢到 44 毫秒。
     捲動、縮放、字體載好、畫面恢復這些（invalidate、flush）一律整張重畫；補畫完靜下來再整張核對一次。 */
  private whole = true;
  private drawn = new WeakMap<HTMLCanvasElement, { geo: string; items: DrawnItem[] }>();
  private photoDrawn = new Map<string, { geo: string; entry: SceneEntry }>();
  private settle: ReturnType<typeof setTimeout> | undefined;
  private schedule() { if (!this.frame) this.frame = requestAnimationFrame(this.draw); }

  invalidate = () => {
    this.whole = true;
    this.schedule();
  };

  flush = () => {
    this.whole = true;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.draw();
  };

  /* 同一個工作裡（一次 React commit 會有好幾個 layout effect 各自要求重畫）只畫一次：
     排在 microtask 裡，仍然在瀏覽器合成這一格之前畫完，不會晚一格；但多個遮罩時，
     不會每一個 effect 都把每個遮罩的底圖重抓、重算一次。之後若有同步 flush 已經畫過，
     這一次就省掉。 */
  private soonQueued = false;
  flushSoon = () => {
    if (this.soonQueued) return;
    this.soonQueued = true;
    queueMicrotask(() => {
      if (!this.soonQueued) return;
      this.soonQueued = false;
      if (this.frame) cancelAnimationFrame(this.frame);
      this.draw();
    });
  };

  private detach() {
    clearTimeout(this.rest); clearTimeout(this.settle); this.whole = true; this.photoDrawn.clear();
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.viewport?.removeEventListener('scroll', this.onScroll);
    this.host?.parentElement?.removeEventListener('abai-preview-transform', this.flush);
    this.observer?.disconnect();
    this.surfaces.forEach(canvas => { disposeBackdropMasks(canvas);canvas.remove(); canvas.width = canvas.height = 1; });
    for(const slot of this.backdropSlots.values()){disposeBackdropMasks(slot.canvas);slot.canvas.width=slot.canvas.height=1;}
    this.backdropSlots.clear();
    this.surfaces = [];
    this.photos.forEach(photo => photo.remove()); this.photos.clear();
    this.photoContext = null; this.activePhoto = null;
    this.pageMatrices = [];
    this.pageRects = [];
    this.paintedScrollLeft = this.paintedScrollTop = NaN;
    this.paintedRegion = null;
    if (this.alphaSurface) {disposeBackdropMasks(this.alphaSurface);this.alphaSurface.width = this.alphaSurface.height = 1;}
    this.alphaSurface = null;
    this.host = this.viewport = null;
  }

  /** 這一段有東西的那一塊（以整張畫布的左上角為原點，CSS 點）；位置取 8 的倍數＝還是對齊螢幕像素 */
  private inkArea(run: SceneEntry[], idOf: Map<SceneEntry, string>, v: { x: number; y: number; w: number; h: number; k: number }, canvas: HTMLCanvasElement, dpr: number) {
    const full = { l: 0, t: 0, w: v.w, h: v.h }; let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const e of run) { const q = this.boundsOf?.(idOf.get(e)!); if (!q) return full; l = Math.min(l, q.l); t = Math.min(t, q.t); r = Math.max(r, q.r); b = Math.max(b, q.b); }
    const pad = 12, L = Math.max(0, Math.floor(((l - v.x) * v.k - pad) / 8) * 8), T = Math.max(0, Math.floor(((t - v.y) * v.k - pad) / 8) * 8), R = Math.min(v.w, (r - v.x) * v.k + pad), B = Math.min(v.h, (b - v.y) * v.k + pad);
    const size = (need: number, had: number, most: number) => { const n = Math.ceil(Math.max(8, need) / 64) * 64; return Math.min(most, had >= need && had <= n + 192 ? had : n); };
    return { l: L, t: T, w: size(R - L, Math.round(canvas.width / dpr), v.w), h: size(B - T, Math.round(canvas.height / dpr), v.h) };
  }

  private draw = () => {
    this.frame = 0;
    this.soonQueued = false;
    const host = this.host, viewport = this.viewport;
    if (!host || !viewport) return;
    const cost = (window as any).__abaiSceneCost as number[][] | undefined, c0 = cost ? performance.now() : 0;   // 測試：每次重畫花在哪
    const whole = this.whole; this.whole = false; let partial = false;
    const k = Math.max(.0001, this.scale());
    const hr = host.getBoundingClientRect(), vr = viewport.getBoundingClientRect();
    this.paintedScrollLeft = viewport.scrollLeft;
    this.paintedScrollTop = viewport.scrollTop;
    // 任何照片／SVG／畫布寫入前先拍下幾何。同一頁的物件都用同一個姿態，
    // 拖頁面和回彈時才不會每格讀寫交錯、版面重算 N 次（很小的形狀也一樣）
    const pages = Array.from(host.querySelectorAll<HTMLElement>(':scope > [data-page-id]'));
    this.pageMatrices = pages.map(page => {
      const transform = getComputedStyle(page).transform;
      return new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
    });
    // 分隔線跟頁面內容用同一份繪製前的快照。更新原生 SVG 照片之後才去讀邊界，會在繪製中強迫版面重算
    this.pageRects = pages.map(page => {
      const rect = page.getBoundingClientRect();
      return { x: (rect.left - hr.left) / k, y: (rect.top - hr.top) / k,
        width: rect.width / k, height: rect.height / k };
    });
    // 手勢、動畫、靜止時都用同樣的超取樣
    const dpr = Math.max(1, window.devicePixelRatio || 1) * SCENE_SUPERSAMPLE;
    // 暫存畫布固定是螢幕大小，不跟著物件大小。物件再大也不會配出巨大的點陣，放開手指時解析度也不變
    // 取 8 的倍數：左右平分後畫布還是對齊螢幕像素（差半格的話整張會糊一點點）
    this.marginY = Number(viewport.dataset.sceneLead) > 0 && !(viewport.scrollHeight > viewport.clientHeight + 1) ? 16 : SCENE_MARGIN;
    this.leadMost = Math.max(0, Math.floor((15.3e6 / (dpr * dpr * (vr.height + this.marginY * 2 + 1)) - vr.width - SCENE_MARGIN * 2 - 1) / 8) * 8);
    const side = this.margins(), w = Math.max(1, Math.ceil(vr.width + side.l + side.r));
    const h = Math.max(1, Math.ceil(vr.height + this.marginY * 2));
    const x = (vr.left - hr.left - side.l) / k;
    { const log = (window as any).__abaiScenePaints; if (log) log.push([performance.timeOrigin + performance.now(), viewport.scrollLeft - side.l, viewport.scrollLeft - side.l + w]); }   // 測試：畫到哪裡
    const y = (vr.top - hr.top - this.marginY) / k;
    this.paintedRegion = { x, y, w: w / k, h: h / k, k };
    const idOf = new Map<SceneEntry, string>(); for (const [id, e] of this.entries) idOf.set(e, id);
    const entries = [...this.entries.values()].sort((a, b) => a.z - b.z);
    const photoIds = new Set(entries.map(e => e.nativePhoto).filter(Boolean));
    for (const [id, photo] of this.photos) if (!photoIds.has(id)) { photo.remove(); this.photos.delete(id); this.photoDrawn.delete(id); }
    const barriers = [...host.children, ...host.querySelectorAll('[data-layout-wrapper]')]
      .filter(node => !(node instanceof HTMLCanvasElement && node.dataset.classicScene))
      .filter(node => !(node as SVGSVGElement).dataset.classicPhoto)
      .filter(node => !(node as HTMLElement).dataset.classicSceneHit)
      .map(node => Number((node as HTMLElement).style.zIndex)).filter(Number.isFinite);
    // 原生照片是疊放順序的分界，不是 2D 畫布裡的像素
    barriers.push(...entries.filter(e => e.nativePhoto).map(e => e.z));
    const geo = JSON.stringify([k, dpr, hr.left - vr.left, hr.top - vr.top, x, y, w, h, this.pageRects, this.pageMatrices.map(m => m.toString()), this.pageMorph]);
    const c1 = cost ? performance.now() : 0;
    for (const entry of entries) if (entry.nativePhoto) {
      const last = this.photoDrawn.get(entry.nativePhoto), rest = entry.still?.() ?? null;
      if (!whole && rest !== null && last?.entry === entry && last.geo === geo) { partial = true; continue; }
      if (rest !== null) this.photoDrawn.set(entry.nativePhoto, { geo, entry }); else this.photoDrawn.delete(entry.nativePhoto);
      let photo = this.photos.get(entry.nativePhoto);
      if (!photo) { photo = new ClassicPhotoLayer(host); this.photos.set(entry.nativePhoto, photo); }
      photo.root.dataset.classicPhoto = entry.nativePhoto;
      photo.root.style.zIndex = String(entry.z);
      photo.root.style.opacity = String(typeof entry.opacity === 'function' ? entry.opacity() : entry.opacity ?? 1);
      photo.root.style.mixBlendMode = entry.blend ?? '';
      // 這個 1×1 的 context 只拿來當仿射變換堆疊，什麼都不畫進去。排序和動態完全沿用場景原本的變換
      if (!this.photoContext) {
        const scratch = document.createElement('canvas'); scratch.width = scratch.height = 1;
        this.photoContext = scratch.getContext('2d')!;
      }
      const ctx = this.photoContext; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.activePhoto = photo;
      try { entry.paint(ctx, dpr * k); } finally { this.activePhoto = null; ctx.restore(); }
    }
    const c2 = cost ? performance.now() : 0;
    const runs: SceneEntry[][] = [];
    for (const entry of entries) {
      if (entry.nativePhoto) continue;
      const run = runs[runs.length - 1];
      if (!run || barriers.some(z => z > run[run.length - 1].z && z <= entry.z)) runs.push([entry]);
      else run.push(entry);
    }
    while (this.surfaces.length > runs.length) {
      const canvas = this.surfaces.pop()!;
      disposeBackdropMasks(canvas);canvas.remove(); canvas.width = canvas.height = 1;
    }
    // 先準備好每一層畫布，再一起量。照片和向量層交錯時，不這樣做每個縮放、排序的畫格每一層都要重排一次版面，
    // 就算向量只有幾個像素大
    const prepared = runs.map((run, i) => {
      let canvas = this.surfaces[i];
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.dataset.classicScene = String(i);
        canvas.style.cssText = 'position:absolute;pointer-events:none;transform-origin:0 0;max-width:none;';
        host.appendChild(canvas);
        this.surfaces[i] = canvas;
      }
      const nativeZoom = !!(host.parentElement?.style as any)?.zoom;
      // 在畫布本身抵消原生的版面縮放。一直改 width / k 的話，WebKit 每一步縮放的寬度捨入都不一樣，
      // 合成時還會再重新取樣一次
      (canvas.style as any).zoom = nativeZoom ? String(1 / k) : '';
      canvas.style.left = '0px';
      canvas.style.top = '0px';
      // 縮放時 CSS 版面和暫存畫布的尺寸都不變。在同一個仿射變換裡抵消上層的縮放，
      // 避免 width/k、height/k、left、top 各自捨入
      /* 照片跟文字一層一層交錯時每一段都要自己一張畫布：全部開成整個螢幕的話一張三十幾 MB，十幾層就會被系統收掉。
         超過三張就只開到「有東西的那一塊」；大小一段一段跳，縮放途中不會每一格重新配置 */
      const box = runs.length > 3 ? this.inkArea(run, idOf, { x, y, w, h, k }, canvas, dpr) : { l: 0, t: 0, w, h };
      canvas.style.width = `${box.w}px`;
      canvas.style.height = `${box.h}px`;
      canvas.style.transform = nativeZoom ? 'none' : `translate(${x + box.l / k}px, ${y + box.t / k}px) scale(${1 / k})`;
      if (nativeZoom) {
        const origin = canvas.getBoundingClientRect();
        const localToScreen = origin.width / box.w;
        canvas.style.left = `${(vr.left - side.l + box.l - origin.left) / localToScreen}px`;
        canvas.style.top = `${(vr.top - this.marginY + box.t - origin.top) / localToScreen}px`;
      }
      canvas.style.zIndex = String(run[0].z);
      const pw = Math.ceil(box.w * dpr), ph = Math.ceil(box.h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw; canvas.height = ph;
        this.damage.delete(canvas);
      }
      return { run, canvas, pw, ph };
    });
    const measured = prepared.map(surface => ({ ...surface, rect: surface.canvas.getBoundingClientRect() }));
    const c3 = cost ? performance.now() : 0;
    measured.forEach(({ run, canvas, pw, ph, rect }) => {
      // WebKit 會把 CSS 版面取整數，所以用畫布實際的矩形換回場景座標，不假設設下去的值原封不動
      const sx = pw / Math.max(.0001, rect.width);
      const sy = ph / Math.max(.0001, rect.height);
      const matrix: [number, number, number, number, number, number] =
        [sx * k, 0, 0, sy * k, (hr.left - rect.left) * sx, (hr.top - rect.top) * sy];
      // 這張畫布左上角在螢幕上的實體像素位置（可能有小數）：要對齊實體像素格的線條（頁面分割線）會用到
      canvas.dataset.deviceLeft = String(rect.left * Math.max(1, window.devicePixelRatio || 1));
      const ctx = canvas.getContext('2d')!;
      const mark = geo + matrix.join() + `,${pw},${ph}`, before = this.drawn.get(canvas);
      const items: DrawnItem[] = run.map(entry => ({ id: idOf.get(entry)!, entry, key: entry.still?.() ?? null }));
      const sure = items.every(v => v.key !== null);
      if (sure) this.drawn.set(canvas, { geo: mark, items }); else this.drawn.delete(canvas);
      const fresh = whole || !sure || before?.geo !== mark ? null : freshEntries(before.items, items, id => this.boundsOf?.(id) ?? null);
      if (fresh) partial = true;
      if (fresh && !fresh.length) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      // 只擦掉上一次線條佔的範圍，不為了幾個小圓圈清整個高密度畫面。像素密度和向量繪製不變；
      // 不明或有動畫的繪製照樣整張清
      const old = this.damage.get(canvas);
      if (fresh) { /* 舊的都留著，只補畫新的 */ } else if (old) {
        const left=Math.max(0,old.x),top=Math.max(0,old.y);
        ctx.clearRect(left,top,Math.max(0,Math.min(pw,old.x+old.width)-left),
          Math.max(0,Math.min(ph,old.y+old.height)-top));
      } else ctx.clearRect(0, 0, pw, ph);
      let damage: SceneBounds | null = fresh ? old ?? null : {x:0,y:0,width:0,height:0};
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.setTransform(...matrix);
      for (const entry of fresh ?? run) {
        const opacity = Math.max(0, Math.min(1,
          typeof entry.opacity === 'function' ? entry.opacity() : entry.opacity ?? 1));
        if (opacity === 0) continue;
        ctx.save();
        if (opacity < 1) {
          damage = null;
          const scratch = this.alphaSurface ?? (this.alphaSurface = document.createElement('canvas'));
          // 每一段大小可能不同：只放大不縮小，不然輪流用會一直重新配置。多出來的部分落在畫布外面，不會畫到
          if (scratch.width < pw) scratch.width = pw;
          if (scratch.height < ph) scratch.height = ph;
          const sg = scratch.getContext('2d')!;
          sg.setTransform(1, 0, 0, 1, 0, 0); sg.clearRect(0, 0, pw, ph);
          sg.save();
          sg.setTransform(...matrix);
          entry.paint(sg, dpr * k);
          sg.restore();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = opacity;
          ctx.drawImage(scratch, 0, 0);
        } else {
          const bounds = entry.paint(ctx, dpr * k);
          damage = damage && bounds ? unionSceneBounds(damage, bounds) : null;
        }
        ctx.restore();
      }
      this.damage.set(canvas, damage);
    });
    cost?.push([c1 - c0, c2 - c1, c3 - c2, performance.now() - c3]);
    if (partial) { clearTimeout(this.settle); this.settle = setTimeout(this.invalidate, 400); }
    if (entries.some(entry => (typeof entry.animateUntil === 'function'
      ? entry.animateUntil() : entry.animateUntil ?? 0) > performance.now())) this.invalidate();
  };
}
